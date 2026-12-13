import test from "node:test";
import assert from "node:assert/strict";
import {createOrderAttempts} from "./orderAttempts.js";
test("all payment methods reuse the same key until successful completion",()=>{
 let next=0; const values=new Map();const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 for(const payment_method of ["stripe","pay_on_delivery","mobile_scan_pay","iban_transfer"]){
  const attempts=createOrderAttempts(()=>storage,()=>String(++next));const order={payment_method,items:[{item_id:1,quantity:2}]};
  const key=attempts.key(order,"guest");assert.equal(attempts.key(order,"guest"),key);
  assert.equal(createOrderAttempts(()=>storage,()=>"unexpected").key(order,"guest"),key);
  attempts.complete(key);assert.notEqual(attempts.key(order,"guest"),key);
 }
});
test("blocked session storage retains retry protection in memory",()=>{
 let next=0;const attempts=createOrderAttempts(()=>{throw Error("blocked")},()=>String(++next));const order={payment_method:"pay_on_delivery"};
 const key=attempts.key(order,"guest");assert.equal(attempts.key(order,"guest"),key);
 assert.notEqual(attempts.key({...order,quantity:2},"guest"),key);
});
