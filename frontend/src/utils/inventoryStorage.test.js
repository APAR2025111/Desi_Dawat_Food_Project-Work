import assert from "node:assert/strict";
import test from "node:test";
import { countInventoryByZone, itemStorageZone, storageZoneLabel, storageZoneShortLabel } from "./inventoryStorage.js";
const en = (fi, english) => english;
const fi = (finnish) => finnish;
test("food items map to fridge, freezer, or normal; packing has none", () => {
  assert.equal(itemStorageZone({ item_category: "food_item" }), "fridge");
  assert.equal(itemStorageZone({ item_category: "food_item", storage_zone: "freezer" }), "freezer");
  assert.equal(itemStorageZone({ item_category: "food_item", storage_zone: "normal" }), "normal");
  assert.equal(itemStorageZone({ item_category: "packing_material", storage_zone: "normal" }), null);
});
test("counts split food items across all three storage zones", () => {
  const counts = countInventoryByZone([
    { item_category: "food_item", storage_zone: "fridge" },
    { item_category: "food_item" },
    { item_category: "food_item", storage_zone: "freezer" },
    { item_category: "food_item", storage_zone: "normal" },
    { item_category: "packing_material" },
  ]);
  assert.deepEqual(counts, { fridge: 2, freezer: 1, normal: 1 });
});
test("labels work in English and Finnish", () => {
  assert.equal(storageZoneLabel("normal", en), "Normal Storage Foods");
  assert.equal(storageZoneLabel("normal", fi), "Normaali säilytys");
  assert.equal(storageZoneShortLabel("normal"), "Normal");
});
