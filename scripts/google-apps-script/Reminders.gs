/** Desi Dawat email gateway. Deploy only from desidawat.food@gmail.com.
 * Secrets belong in Project Settings > Script properties, never in this file.
 * Required: REMINDERS_SHARED_SECRET, PASSWORD_RESET_ORIGIN, API_BASE_URL.
 */
function settings_() {
  var p=PropertiesService.getScriptProperties();
  var secret=p.getProperty('REMINDERS_SHARED_SECRET') || '';
  if(secret.length<32)throw new Error('Set a strong REMINDERS_SHARED_SECRET first.');
  if(Session.getEffectiveUser().getEmail().toLowerCase()!=='desidawat.food@gmail.com')throw new Error('Run this project as desidawat.food@gmail.com.');
  return {properties:p,secret:secret};
}
function signature_(value,secret) {
  return Utilities.computeHmacSha256Signature(value,secret,Utilities.Charset.UTF_8).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
}
function signed_(payload,secret) {
  var message={timestamp:Date.now(),nonce:Utilities.getUuid(),payload:JSON.stringify(payload)};
  message.signature=signature_(message.timestamp+'.'+message.nonce+'.'+message.payload,secret);return message;
}
function verify_(message,secret) {
  if(!message || !Number.isSafeInteger(message.timestamp) || Math.abs(Date.now()-message.timestamp)>300000 || !/^[a-f0-9-]{36}$/i.test(message.nonce || '') || typeof message.payload!=='string' || message.payload.length>60000 || !/^[a-f0-9]{64}$/.test(message.signature || ''))throw new Error('Invalid request.');
  var expected=signature_(message.timestamp+'.'+message.nonce+'.'+message.payload,secret),difference=0;
  for(var i=0;i<64;i++)difference|=expected.charCodeAt(i)^message.signature.charCodeAt(i);
  if(difference!==0)throw new Error('Invalid request.');return JSON.parse(message.payload);
}
function output_(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function resetMessage_(payload,settings) {
  var origin=settings.properties.getProperty('PASSWORD_RESET_ORIGIN');
  var prefix=origin+'/order-now/reset-password#token=';
  if(!/^https:\/\//.test(origin || '') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || ''))throw new Error('Set PASSWORD_RESET_ORIGIN.');
  if(typeof payload.to!=='string' || payload.to.length>254 || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(payload.to) || typeof payload.resetUrl!=='string' || payload.resetUrl.indexOf(prefix)!==0 || !/^[a-f0-9]{64}$/.test(payload.resetUrl.slice(prefix.length)))throw new Error('Invalid reset message.');
  return {to:payload.to,subject:'Desi Dawat – Reset your password / Salasanan vaihtaminen',body:'Use this single-use link within 30 minutes to reset your Desi Dawat password:\n\n'+payload.resetUrl+'\n\nIf you did not request this, ignore this email. Your password has not changed.\n\nVaihda Desi Dawat -salasanasi yllä olevasta linkistä 30 minuutin kuluessa. Linkki toimii vain kerran. Jos et pyytänyt vaihtoa, voit ohittaa tämän viestin.',name:'Desi Dawat',replyTo:'desidawat.food@gmail.com'};
}
function expiryMessage_(digest) {
  var lines=digest.entries.map(function(entry){return (entry.expired?'EXPIRED / VANHENTUNUT: ':'')+entry.date+' | '+entry.name+' | Qty / Määrä: '+entry.quantity+' | '+(entry.category==='food_item'?'Food / Elintarvike':'Packing / Pakkaus');});
  return {to:'desidawat.food@gmail.com',subject:'Desi Dawat – Inventory expiry reminder '+digest.date,body:'Inventory expiry check / Varaston päiväystarkistus\n'+digest.date+' – '+digest.through+'\n\n'+lines.join('\n')+'\n\nCheck labels and stock before use. Review expired items separately. / Tarkista pakkaukset ja varasto ennen käyttöä. Tarkista vanhentuneet tuotteet erikseen.',name:'Desi Dawat'};
}
function cleanNonces_(properties) {
  var all=properties.getProperties();Object.keys(all).forEach(function(key){if(key.indexOf('mail_nonce_')===0 && Number(all[key])<Date.now()-600000)properties.deleteProperty(key);});
}
function doPost(event) {
  var lock=LockService.getScriptLock();
  try {
    var settings=settings_(),message=JSON.parse(event.postData.contents),payload=verify_(message,settings.secret);
    if(payload.kind!=='password-reset')throw new Error('Unsupported request.');
    var mail=resetMessage_(payload,settings);
    if(!lock.tryLock(20000))throw new Error('Busy.');
    cleanNonces_(settings.properties);
    var key='mail_nonce_'+message.nonce;
    if(settings.properties.getProperty(key))return output_({ok:true,duplicate:true});
    if(MailApp.getRemainingDailyQuota()<1)throw new Error('Daily email quota reached.');
    // At-most-once delivery: record the nonce before sending. Never log the body.
    settings.properties.setProperty(key,String(Date.now()));MailApp.sendEmail(mail);
    return output_({ok:true});
  }catch(error){return output_({ok:false,error:'Email unavailable. Check project settings, permissions and daily quota.'});}
  finally{if(lock.hasLock())lock.releaseLock();}
}
/** Run manually once to test. No customer data/passwords are copied to a Sheet. */
function checkExpiryReminders() {
  var settings=settings_(),api=settings.properties.getProperty('API_BASE_URL') || '';
  if(!/^https:\/\/[^?#]+\/api$/.test(api))throw new Error('API_BASE_URL must be the public HTTPS backend URL ending in /api. Google cannot reach localhost.');
  var lock=LockService.getScriptLock();if(!lock.tryLock(20000))throw new Error('Busy.');
  try {
    var response=UrlFetchApp.fetch(api+'/reminders/expiry-digest',{method:'post',contentType:'application/json',payload:JSON.stringify(signed_({kind:'expiry-digest'},settings.secret)),muteHttpExceptions:true});
    if(response.getResponseCode()!==200)throw new Error('Expiry endpoint unavailable. Check backend migration/configuration.');
    var digest=JSON.parse(response.getContentText());
    if(!Array.isArray(digest.entries)||!/^\d{4}-\d{2}-\d{2}$/.test(digest.date))throw new Error('Invalid expiry response.');
    cleanNonces_(settings.properties);
    if(settings.properties.getProperty('LAST_EXPIRY_DATE')===digest.date)return;
    if(digest.entries.length){if(MailApp.getRemainingDailyQuota()<1)throw new Error('Daily email quota reached.');MailApp.sendEmail(expiryMessage_(digest));}
    settings.properties.setProperty('LAST_EXPIRY_DATE',digest.date);
  }finally{lock.releaseLock();}
}
/** Install only after checkExpiryReminders succeeds. Uses Helsinki local time. */
function installDailyExpiryTrigger() {
  settings_();
  ScriptApp.getProjectTriggers().forEach(function(trigger){if(trigger.getHandlerFunction()==='checkExpiryReminders')ScriptApp.deleteTrigger(trigger);});
  ScriptApp.newTrigger('checkExpiryReminders').timeBased().everyDays(1).atHour(8).inTimezone('Europe/Helsinki').create();
}
