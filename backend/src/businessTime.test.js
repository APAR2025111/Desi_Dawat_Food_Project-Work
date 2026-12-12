import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {businessDateKey,businessMidnightEpoch,nextCalendarDate,businessDateTime} from "./businessTime.js";
import {normalizeOrderTimestamp} from "./reportingTime.js";
test("Finland business dates ignore browser and server timezone",()=>{
 assert.equal(businessDateKey("2026-12-10T22:30:00Z"),"2026-12-11");
 assert.equal(businessDateKey("2026-07-10T21:30:00Z"),"2026-07-11");
 assert.equal(businessMidnightEpoch("2026-12-11"),Date.parse("2026-12-10T22:00:00Z")/1000);
 assert.equal(businessMidnightEpoch("2026-07-11"),Date.parse("2026-07-10T21:00:00Z")/1000);
 assert.match(businessDateTime("2026-12-10T22:30:00Z"),/11\/12\/2026/);
});
test("DST transitions have 23 and 25 hour local days",()=>{
 for(const [date,hours]of [["2026-03-29",23],["2026-10-25",25]])assert.equal(businessMidnightEpoch(nextCalendarDate(date))-businessMidnightEpoch(date),hours*3600);
 assert.throws(()=>businessMidnightEpoch("2026-02-30"));
 assert.equal(nextCalendarDate("2026-12-31"),"2027-01-01");
});
test("database epochs serialize unambiguously and frontend uses identical helper",()=>{
 assert.equal(normalizeOrderTimestamp({created_at_epoch:1796941800}).created_at,new Date(1796941800000).toISOString());
 assert.equal(fs.readFileSync(new URL("./businessTime.js",import.meta.url),"utf8"),fs.readFileSync(new URL("../../frontend/src/utils/businessTime.js",import.meta.url),"utf8"));
});
