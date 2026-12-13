import test from "node:test";
import assert from "node:assert/strict";
import { normalizeInventoryBatches as normalize } from "./inventoryBatches.js";
test("batch totals and earliest date remain linked to quantities", () => {
  const result = normalize([{quantity: 3, expiry_date: "2028-12-31"}, {quantity: 4, expiry_date: "2028-09-30"}]);
  assert.equal(result.quantity, 7);
  assert.equal(result.expiry_date, "2028-09-30");
  assert.equal(result.batches[0].quantity, 3);
  assert.throws(() => normalize([{quantity: 1.1}]));
});
test("invalid quantities and dates are rejected, blank dates allowed", () => {
  for (const quantity of [-1, "", null, "invalid", 1.234, 0.5]) assert.throws(() => normalize([{quantity}]));
  assert.throws(() => normalize([{quantity: 1, expiry_date: "2027-02-29"}]));
  assert.throws(() => normalize([]));
  assert.equal(normalize([{quantity: 0, expiry_date: ""}]).expiry_date, null);
});
