import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export function signEnvelope(payload, secret, now = Date.now()) {
  const envelope = { timestamp: now, nonce: randomUUID(), payload: JSON.stringify(payload) };
  return { ...envelope, signature: createHmac("sha256", secret).update(`${envelope.timestamp}.${envelope.nonce}.${envelope.payload}`).digest("hex") };
}
export function verifyEnvelope(envelope, secret, now = Date.now()) {
  if (!secret || secret.length < 32 || !envelope || !Number.isSafeInteger(envelope.timestamp) || Math.abs(now-envelope.timestamp)>300000 || !/^[a-f0-9-]{36}$/i.test(envelope.nonce || "") || typeof envelope.payload!=="string" || envelope.payload.length>60000 || !/^[a-f0-9]{64}$/i.test(envelope.signature || "")) return null;
  const expected=createHmac("sha256",secret).update(`${envelope.timestamp}.${envelope.nonce}.${envelope.payload}`).digest();
  if(!timingSafeEqual(expected,Buffer.from(envelope.signature,"hex")))return null;
  try {return JSON.parse(envelope.payload);}catch{return null;}
}
export function emailConfigured(env=process.env) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(env.GOOGLE_REMINDERS_WEB_APP_URL || "") && String(env.REMINDERS_SHARED_SECRET || "").length>=32;
}
export async function sendEmail(payload, { env=process.env, fetchImpl=fetch }={}) {
  if(!emailConfigured(env))throw new Error("Google reminder email is not configured.");
  const response=await fetchImpl(env.GOOGLE_REMINDERS_WEB_APP_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(signEnvelope(payload,env.REMINDERS_SHARED_SECRET)),signal:AbortSignal.timeout(15000),redirect:"follow"});
  const result=await response.json().catch(()=>({}));
  if(!response.ok || result.ok!==true)throw new Error("Google could not accept the email. Check Apps Script setup and quota.");
  return result;
}
