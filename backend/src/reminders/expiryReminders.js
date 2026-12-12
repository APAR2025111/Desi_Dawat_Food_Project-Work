import express from "express";
import { businessDateKey, nextCalendarDate } from "../businessTime.js";
import { verifyEnvelope } from "./emailService.js";
export function buildExpiryDigest(items,{today=businessDateKey(),days=14}={}) {
  days=Math.max(1,Math.min(90,Number.parseInt(days,10)||14));
  let through=today;for(let i=0;i<days;i++)through=nextCalendarDate(through);
  const entries=[];
  for(const item of items) {
    if(item.availability==="out_of_stock")continue;
    let batches=item.expiry_batches;
    if(typeof batches==="string"){try{batches=JSON.parse(batches);}catch{batches=null;}}
    if(!Array.isArray(batches)||!batches.length)batches=[{expiry_date:item.expiry_date,quantity:item.quantity}];
    for(const batch of batches) {
      const date=batch.expiry_date instanceof Date?batch.expiry_date.toISOString().slice(0,10):String(batch.expiry_date || "").slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>through||!Number.isFinite(Number(batch.quantity))||Number(batch.quantity)<=0)continue;
      entries.push({name:String(item.item_name || item.item_name_en || "Item"),date,quantity:Number(batch.quantity),category:item.item_category || item.category || "packing_material",expired:date<today});
    }
  }
  entries.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name));
  return {date:today,through,entries};
}
export async function getExpiryDigest(pool,env=process.env) {
  const [items]=await pool.query("SELECT item_name, category, quantity, DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry_date, expiry_batches, availability FROM inventory_items");
  return buildExpiryDigest(items,{days:env.EXPIRY_REMINDER_DAYS});
}
export function createExpiryReminderRouter({pool,env=process.env}) {
  const router=express.Router();
  router.post("/expiry-digest",async(req,res)=>{
    res.set("Cache-Control","no-store");
    const payload=verifyEnvelope(req.body,env.REMINDERS_SHARED_SECRET);
    if(payload?.kind!=="expiry-digest")return res.status(401).json({error:"Invalid reminder request."});
    try {
      await pool.execute("INSERT INTO reminder_nonces (nonce, expires_at) VALUES (?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))",[req.body.nonce]);
      const digest=await getExpiryDigest(pool,env);
      // Bounded housekeeping: retain consumed reset/session revocations separately.
      await pool.execute("DELETE FROM reminder_nonces WHERE expires_at < UTC_TIMESTAMP() LIMIT 1000");
      await pool.execute("DELETE FROM customer_password_resets WHERE expires_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY) LIMIT 1000");
      await pool.execute("DELETE FROM reminder_request_limits WHERE window_id < ? LIMIT 1000",[Math.floor(Date.now()/3600000)-48]);
      return res.json(digest);
    }catch(error){return res.status(error.code==="ER_DUP_ENTRY"?409:503).json({error:error.code==="ER_DUP_ENTRY"?"Reminder request already used.":"Reminder data is unavailable. Check database migration 032."});}
  });return router;
}
