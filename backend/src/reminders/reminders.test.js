import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";
import express from "express";
import bcrypt from "bcryptjs";
import { signEnvelope, verifyEnvelope, sendEmail } from "./emailService.js";
import { buildExpiryDigest, createExpiryReminderRouter } from "./expiryReminders.js";
import { createPasswordRecoveryRouter, resetOrigin } from "./passwordRecovery.js";
import { passwordTag, isCustomerSessionCurrent } from "./sessionSecurity.js";
const env={NODE_ENV:"test",JWT_SECRET:"test-signing-key",REMINDERS_SHARED_SECRET:"a".repeat(64),GOOGLE_REMINDERS_WEB_APP_URL:"https://script.google.com/macros/s/test/exec",PASSWORD_RESET_ORIGIN:"http://localhost:5173"};
process.env.JWT_SECRET=env.JWT_SECRET;
const quiet={error(){}};
async function withRouter(router,run) {
  const app=express();app.use(express.json());app.use(router);
  const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
  try{await run(`http://127.0.0.1:${server.address().port}`);}finally{await new Promise(resolve=>server.close(resolve));}
}
const post=(base,path,body)=>fetch(base+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
test("signed email envelopes reject tampering, expiry and malformed input",()=>{
  const signed=signEnvelope({kind:"expiry-digest"},env.REMINDERS_SHARED_SECRET);
  assert.equal(verifyEnvelope(signed,env.REMINDERS_SHARED_SECRET).kind,"expiry-digest");
  assert.equal(verifyEnvelope({...signed,payload:'{}'},env.REMINDERS_SHARED_SECRET),null);
  assert.equal(verifyEnvelope(signed,env.REMINDERS_SHARED_SECRET,signed.timestamp+300001),null);
  assert.equal(verifyEnvelope({},env.REMINDERS_SHARED_SECRET),null);
  assert.equal(resetOrigin({...env,PASSWORD_RESET_ORIGIN:"https://evil.invalid/path"}),null);
  assert.equal(resetOrigin({...env,NODE_ENV:"production"}),null);
});
test("batch expiry includes expired/upcoming positive stock and excludes later/empty stock",()=>{
  const result=buildExpiryDigest([
    {item_name:"Rice",category:"food_item",expiry_batches:JSON.stringify([{quantity:2,expiry_date:"2026-12-10"},{quantity:4,expiry_date:"2027-01-20"}])},
    {item_name:"Boxes",quantity:3,expiry_date:"2026-12-26"},
    {item_name:"Empty",quantity:0,expiry_date:"2026-12-12"},
    {item_name:"Unavailable",quantity:4,availability:"out_of_stock",expiry_date:"2026-12-12"},
  ],{today:"2026-12-12",days:14});
  assert.deepEqual(result.entries.map(x=>[x.name,x.quantity,x.expired]),[["Rice",2,true],["Boxes",3,false]]);
});
test("unconfigured recovery is disabled, without exposing whether an account exists",async()=>{
  await withRouter(createPasswordRecoveryRouter({pool:{},env:{},logger:quiet}),async base=>assert.equal((await post(base,"/forgot-password",{email:"x@example.com"})).status,503));
});
test("forgot flow stores only a hash and sends to the registered address; unknown email has same response",async()=>{
  const stored=[],messages=[];let email;
  const connection={beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){},async execute(sql,args){
    if(sql.startsWith("SELECT attempts"))return [[{attempts:1}]];
    if(sql.startsWith("SELECT customer_id")) {email=args[0];return [email==="known@example.com"?[{customer_id:7,login_email:email}]:[]];}
    if(sql.startsWith("INSERT INTO customer_password_resets"))stored.push(args);
    return [{}];
  }};
  await withRouter(createPasswordRecoveryRouter({pool:{getConnection:async()=>connection},env,logger:quiet,dispatch:fn=>fn(),send:async m=>messages.push(m)}),async base=>{
    const known=await post(base,"/forgot-password",{email:"KNOWN@example.com"}),unknown=await post(base,"/forgot-password",{email:"unknown@example.com"});
    assert.deepEqual(await known.json(),await unknown.json());assert.equal(messages.length,1);
    assert.equal(messages[0].to,"known@example.com");const token=messages[0].resetUrl.split("#token=")[1];assert.equal(token.length,64);
    assert.equal(stored[0][0],createHash("sha256").update(token).digest("hex"));assert.notEqual(stored[0][0],token);
  });
});
test("reset persists bcrypt hash, consumes all links and invalidates old/legacy sessions",async()=>{
  let consumed=false,newHash,tag,commits=0;
  const connection={beginTransaction:async()=>{},commit:async()=>{commits++},rollback:async()=>{},release(){},async execute(sql,args){
    if(sql.startsWith("SELECT customer_id FROM customer_password_resets"))return [consumed?[]:[{customer_id:7}]];
    if(sql.startsWith("SELECT customer_id FROM customers"))return [[{customer_id:7}]];
    if(sql.startsWith("SELECT token_hash"))return [consumed?[]:[{token_hash:args[0]}]];
    if(sql.startsWith("UPDATE customers"))newHash=args[0];
    if(sql.startsWith("INSERT INTO customer_session_security"))tag=args[1];
    if(sql.startsWith("UPDATE customer_password_resets"))consumed=true;
    return [{}];
  }};
  await withRouter(createPasswordRecoveryRouter({pool:{getConnection:async()=>connection},env,logger:quiet}),async base=>{
    const body={token:"b".repeat(64),password:"new-test-password"};
    assert.equal((await post(base,"/reset-password",body)).status,200);assert.equal(commits,1);
    assert.equal(await bcrypt.compare(body.password,newHash),true);
    assert.equal((await post(base,"/reset-password",body)).status,400);
    const pool={query:async()=>[[{password_tag:tag}]]};
    assert.equal(await isCustomerSessionCurrent(pool,{customer_id:7}),false);
    assert.equal(await isCustomerSessionCurrent(pool,{customer_id:7,password_tag:passwordTag("old-hash")}),false);
    assert.equal(await isCustomerSessionCurrent(pool,{customer_id:7,password_tag:passwordTag(newHash)}),true);
  });
});
test("signed expiry endpoint rejects unsigned/replayed requests",async()=>{
  const used=new Set();const pool={async execute(sql,args){if(sql.startsWith("INSERT INTO reminder_nonces")){if(used.has(args[0]))throw Object.assign(Error(),{code:"ER_DUP_ENTRY"});used.add(args[0]);}return [{}];},query:async()=>[[]]};
  await withRouter(createExpiryReminderRouter({pool,env}),async base=>{
    assert.equal((await post(base,"/expiry-digest",{})).status,401);
    const envelope=signEnvelope({kind:"expiry-digest"},env.REMINDERS_SHARED_SECRET);
    assert.equal((await post(base,"/expiry-digest",envelope)).status,200);
    assert.equal((await post(base,"/expiry-digest",envelope)).status,409);
  });
});
test("email service requires an explicit Google success and fails on exhausted quota",async()=>{
  await assert.rejects(sendEmail({kind:"password-reset"},{env,fetchImpl:async()=>({ok:true,json:async()=>({ok:false})})}));
  assert.equal((await sendEmail({kind:"password-reset"},{env,fetchImpl:async()=>({ok:true,json:async()=>({ok:true})})})).ok,true);
});
test("actual Apps Script verifies backend signatures, deduplicates mail and refuses foreign reset origins",()=>{
  const properties=new Map([["REMINDERS_SHARED_SECRET",env.REMINDERS_SHARED_SECRET],["PASSWORD_RESET_ORIGIN",env.PASSWORD_RESET_ORIGIN]]),sent=[];
  let locked=false;
  const context={PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k),setProperty:(k,v)=>properties.set(k,v),deleteProperty:k=>properties.delete(k),getProperties:()=>Object.fromEntries(properties)})},Session:{getEffectiveUser:()=>({getEmail:()=>"desidawat.food@gmail.com"})},Utilities:{Charset:{UTF_8:"utf8"},computeHmacSha256Signature:(value,key)=>Array.from(createHmac("sha256",key).update(value).digest())},LockService:{getScriptLock:()=>({tryLock:()=>{locked=true;return true},hasLock:()=>locked,releaseLock:()=>{locked=false}})},MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(m)},ContentService:{MimeType:{JSON:"json"},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}};
  vm.createContext(context);vm.runInContext(fs.readFileSync(new URL("../../../scripts/google-apps-script/Reminders.gs",import.meta.url),"utf8"),context);
  const message=signEnvelope({kind:"password-reset",to:"known@example.com",resetUrl:env.PASSWORD_RESET_ORIGIN+"/order-now/reset-password#token="+"b".repeat(64)},env.REMINDERS_SHARED_SECRET);
  assert.equal(context.doPost({postData:{contents:JSON.stringify(message)}}).ok,true);
  assert.equal(context.doPost({postData:{contents:JSON.stringify(message)}}).duplicate,true);assert.equal(sent.length,1);
  message.payload=message.payload.replace("localhost","evil.invalid");assert.equal(context.doPost({postData:{contents:JSON.stringify(message)}}).ok,false);
});
