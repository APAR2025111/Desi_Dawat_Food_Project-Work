import {businessMidnightEpoch} from "./businessTime.js";
import test from "node:test";
import assert from "node:assert/strict";
import {orderDashboard, pollLiveOrders, reportRefundSql, reportNetSql,liveQueueWindow} from "./orderDashboard.js";
test("bounded history, parameterized dates, full-range aggregates and batched items",async()=>{
 const calls=[];
 const pool={query:async(sql,params=[])=>{
  calls.push({sql,params});
  if(sql.includes("AS cancelled"))return [[{count:70,value:120,discounts:2,delivery:1,cancelled:0}]];
  if(sql==="SELECT COUNT(*) AS count FROM customer_orders")return [[{count:70}]];
  if(sql.includes("AS orders,"))return [[{orders:60,revenue:120,discounts:2}]];
  if(sql.includes("AS date,"))return [[{date:"2026-12-10",value:"120"}]];
  if(sql.includes("MIN(i.item_name)"))return [[{name:"Dish",quantity:"3",revenue:"120"}]];
  if(sql.includes("LIMIT ? OFFSET ?"))return [[{order_id:12}]];
  if(sql.includes("FROM_UNIXTIME(?)") && !sql.includes("LIMIT ? OFFSET ?"))return [[{order_id:13}]];
  return [[{order_id:12,item_name:"Dish"},{order_id:13,item_name:"Other"}]];
 }};
 const result=await orderDashboard(pool,{page:"2",from:"2026-12-01",to:"2026-12-31"});
 assert.equal(result.pages,3); assert.equal(result.sales.revenue,120);
 assert.equal(result.orders[0].items[0].item_name,"Dish");
 assert.equal(result.live[0].items[0].item_name,"Other");
 assert.deepEqual(calls.find(call=>call.sql.includes("LIMIT ? OFFSET ?")).params,[businessMidnightEpoch("2026-12-01"),businessMidnightEpoch("2027-01-01"),25,25]);
 assert.equal(calls.length,8);
});
test("invalid dates never reach the database",async()=>{
 for(const from of ["bad","2026-02-30","2026-12-01' OR 1=1"]){
 await assert.rejects(orderDashboard({query:()=>{throw new Error("must not query")}}, {from}),/Invalid date filter/);
 }
});

test("sales and daily chart deduct refunds while keeping original order values", async()=>{
 const calls=[];
 const pool={query:async(sql)=>{
  calls.push(sql);
  if(sql.includes("AS cancelled"))return [[{count:3,value:"170",refunds:"70",netValue:"100"}]];
  if(sql.includes("AS orders,"))return [[{orders:3,revenue:"100",grossRevenue:"170",refunds:"70"}]];
  if(sql.includes("AS date,"))return [[{date:"2026-12-10",value:"100"}]];
  if(sql.includes("COUNT(*) AS count"))return [[{count:3}]];
  return [[]];
 }};
 const result=await orderDashboard(pool,{});
 assert.equal(result.sales.revenue,100);assert.equal(result.sales.grossRevenue,170);assert.equal(result.sales.refunds,70);
 assert.equal(result.summary.value,170);assert.equal(result.summary.netValue,100);
 assert.equal(result.sales.dailySales[0].value,100);
 const sales=calls.find(sql=>sql.includes("AS orders,"));
 assert.ok(sales.includes(`SUM(${reportNetSql})`));assert.ok(sales.includes(`SUM(${reportRefundSql})`));
 assert.ok(calls.find(sql=>sql.includes("AS date,")).includes(`SUM(${reportNetSql})`));
 assert.match(reportRefundSql,/LEAST\(GREATEST\(COALESCE\(o.refunded_amount,0\),0\),GREATEST\(COALESCE\(o.total_amount,0\),0\)\)/);
});

test("frequent polling never calculates historical totals or receipt ranks", async()=>{
 const calls=[];
 const pool={query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.includes("FROM customer_orders o"))return [[{order_id:12,created_at_epoch:1796941800}]];
  return [[{order_id:12,item_name:"Dish",quantity:1}]];
 }};
 const result=await pollLiveOrders(pool);
 assert.equal(calls.length,2);
 for(const {sql}of calls)assert.doesNotMatch(sql,/ROW_NUMBER|COUNT\(|SUM\(|GROUP BY/);
 assert.ok(calls[0].sql.includes(liveQueueWindow().where));
 assert.deepEqual(calls[0].params,liveQueueWindow().params);
 assert.deepEqual(calls[1].params,[12]);
 assert.equal(result.live[0].items[0].item_name,"Dish");
 assert.match(result.live[0].created_at,/Z$/);
});
test("empty live queue needs only one query",async()=>{
 let queries=0;assert.deepEqual(await pollLiveOrders({query:async()=>{queries++;return [[]];}}),{live:[]});assert.equal(queries,1);
});


test("initial and polled queues use the same scheduled/overdue predicate",async()=>{
 const calls=[];
 const pool={query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.includes("AS cancelled")||sql==="SELECT COUNT(*) AS count FROM customer_orders")return [[{count:0}]];
  if(sql.includes("AS orders,"))return [[{}]];
  return [[]];
 }};
 await orderDashboard(pool,{});await pollLiveOrders(pool);
 const live=calls.filter(call=>call.sql.includes(liveQueueWindow().where));
 assert.equal(live.length,2);assert.deepEqual(live[0].params,live[1].params);
 for(const call of live){assert.match(call.sql,/AS scheduled_date/);assert.match(call.sql,/ORDER BY scheduled_date,o.preferred_time/);}
 const window=liveQueueWindow("2026-12-12");
 assert.deepEqual(window.params,["2026-12-12","2026-12-12",businessMidnightEpoch("2026-12-13"),businessMidnightEpoch("2026-12-12")]);
 assert.match(window.where,/preferred_date < \? AND o.order_status <> 'completed'/);
 assert.match(window.where,/preferred_date IS NULL/);
});
