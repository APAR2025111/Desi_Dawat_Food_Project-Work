import express from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { emailConfigured, sendEmail } from "./emailService.js";
import { passwordTag } from "./sessionSecurity.js";
const hash = value => createHash("sha256").update(value).digest("hex");
const genericMessage="If an account exists for that email, a password-reset link will be sent shortly. Check your spam folder too.";
export function resetOrigin(env=process.env) {
  try {
    const url=new URL(env.PASSWORD_RESET_ORIGIN || "");
    const local=["localhost","127.0.0.1"].includes(url.hostname);
    if(url.origin!==env.PASSWORD_RESET_ORIGIN || (url.protocol!=="https:" && !(env.NODE_ENV!=="production" && local && url.protocol==="http:"))) return null;
    return url.origin;
  } catch{return null;}
}
export function createPasswordRecoveryRouter({pool,env=process.env,send=sendEmail,dispatch=fn=>setImmediate(fn),logger=console}) {
  const router=express.Router();
  router.use((_req,res,next)=>{res.set("Cache-Control","no-store");next();});
  router.post("/forgot-password",async(req,res)=>{
    const origin=resetOrigin(env);
    if(!emailConfigured(env)||!origin)return res.status(503).json({error:"Password recovery is not available yet. Please contact Desi Dawat."});
    const email=String(req.body?.email || "").trim().toLowerCase();
    if(email.length>254||!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email))return res.status(400).json({error:"Enter a valid email address."});
    let connection;
    try {
      connection=await pool.getConnection();await connection.beginTransaction();
      // Persistent limits survive process restarts. Fixed hourly windows are UTC.
      const window=Math.floor(Date.now()/3600000);
      for(const [key,limit] of [[hash(`ip:${req.ip}`),10],[hash(`email:${email}`),3]]) {
        await connection.execute("INSERT INTO reminder_request_limits (limit_key, window_id, attempts) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE attempts = IF(window_id = VALUES(window_id), attempts + 1, 1), window_id = VALUES(window_id)",[key,window]);
        const [counts]=await connection.execute("SELECT attempts FROM reminder_request_limits WHERE limit_key = ? FOR UPDATE",[key]);
        if(Number(counts[0].attempts)>limit){await connection.commit();return res.json({message:genericMessage});}
      }
      const [accounts]=await connection.execute("SELECT customer_id, login_email FROM customers WHERE login_email = ? AND is_registered = TRUE LIMIT 1",[email]);
      let message;
      if(accounts.length) {
        const account=accounts[0],token=randomBytes(32).toString("hex");
        await connection.execute("INSERT INTO customer_password_resets (token_hash, customer_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 30 MINUTE))",[hash(token),account.customer_id]);
        // Fragment keeps the secret out of server access logs and referrer URLs.
        message={kind:"password-reset",to:account.login_email,resetUrl:`${origin}/order-now/reset-password#token=${token}`};
      }
      await connection.commit();
      res.json({message:genericMessage});
      if(message)dispatch(()=>{Promise.resolve().then(()=>send(message,{env})).catch(()=>logger.error("Password-reset email failed. Check reminder configuration/quota; no email addresses or tokens are logged."));});
    } catch(error) {
      if(connection)await connection.rollback();
      logger.error("Password recovery request failed:",error.code || "UNKNOWN");
      if(!res.headersSent)res.status(503).json({error:"Password recovery is temporarily unavailable. Please try again later."});
    } finally {connection?.release();}
  });
  const resetAttempts=new Map();
  router.post("/reset-password",async(req,res)=>{
    const now=Date.now();
    for(const [key,value] of resetAttempts)if(value.until<=now)resetAttempts.delete(key);
    const key=hash(String(req.ip)),previous=resetAttempts.get(key);
    if((previous?.count || 0)>=10 || (!previous && resetAttempts.size>=10000))return res.status(429).json({error:"Too many reset attempts. Please try again in 15 minutes."});
    resetAttempts.set(key,{count:(previous?.count || 0)+1,until:previous?.until || now+900000});
    const token=String(req.body?.token || ""),password=req.body?.password;
    if(!/^[a-f0-9]{64}$/.test(token)||typeof password!=="string"||password.length<8||Buffer.byteLength(password,"utf8")>72)return res.status(400).json({error:"Use a valid reset link and a password of at least 8 characters (up to 72 bytes)."});
    let connection;
    try {
      // Hash before opening/locking the transaction.
      const newHash=await bcrypt.hash(password,12);
      connection=await pool.getConnection();await connection.beginTransaction();
      const [resets]=await connection.execute("SELECT customer_id FROM customer_password_resets WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP(3) LIMIT 1",[hash(token)]);
      if(!resets.length){await connection.rollback();return res.status(400).json({error:"This reset link has expired or was already used. Please request a new link."});}
      const customerId=resets[0].customer_id;
      // Serialize all resets for this account, even two different valid links.
      const [accounts]=await connection.execute("SELECT customer_id FROM customers WHERE customer_id = ? AND is_registered = TRUE FOR UPDATE",[customerId]);
      const [valid]=await connection.execute("SELECT token_hash FROM customer_password_resets WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP(3) FOR UPDATE",[hash(token)]);
      if(!accounts.length||!valid.length){await connection.rollback();return res.status(400).json({error:"This reset link has expired or was already used. Please request a new link."});}
      await connection.execute("UPDATE customers SET password_hash = ? WHERE customer_id = ?",[newHash,customerId]);
      await connection.execute("INSERT INTO customer_session_security (customer_id, password_tag) VALUES (?, ?) ON DUPLICATE KEY UPDATE password_tag = VALUES(password_tag)",[customerId,passwordTag(newHash)]);
      await connection.execute("UPDATE customer_password_resets SET consumed_at = UTC_TIMESTAMP(3) WHERE customer_id = ? AND consumed_at IS NULL",[customerId]);
      await connection.commit();
      return res.json({message:"Your password has been updated. Please log in again."});
    } catch(error){if(connection)await connection.rollback();logger.error("Password reset failed:",error.code || "UNKNOWN");return res.status(503).json({error:"Could not reset the password. Please try again later."});}
    finally{connection?.release();}
  });
  return router;
}
