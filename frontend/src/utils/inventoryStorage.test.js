import assert from "node:assert/strict";
import test from "node:test";
import { countInventoryByZone, itemStorageZone, storageZoneLabel, storageZoneShortLabel } from "./inventoryStorage.js";

const en = (fi, english) => english;
const fi = (finnish) => finnish;

test("food items without a zone are fridge items, packing has none", () => {
  assert.equal(itemStorageZone({ item_category: "food_item" }), "fridge");
  assert.equal(itemStorageZone({ item_category: "food_item", storage_zone: "freezer" }), "freezer");
  assert.equal(itemStorageZone({ item_category: "packing_material", storage_zone: "freezer" }), null);
});

test("counts split food items between fridge and freezer", () => {
  const counts = countInventoryByZone([
    { item_category: "food_item", storage_zone: "fridge" },
    { item_category: "food_item" },
    { item_category: "food_item", storage_zone: "freezer" },
    { item_category: "packing_material" },
  ]);
  assert.deepEqual(counts, { fridge: 2, freezer: 1 });
});

test("labels show the temperature limits in English and Finnish", () => {
  assert.equal(storageZoneLabel("fridge", en), "Fridge Foods (below 8 \u00b0C)");
  assert.equal(storageZoneLabel("freezer", en), "Freezer Foods (below \u221216 \u00b0C)");
  assert.equal(storageZoneLabel("fridge", fi), "J\u00e4\u00e4kaappituotteet (alle 8 \u00b0C)");
  assert.equal(storageZoneLabel("freezer", fi), "Pakastetuotteet (alle \u221216 \u00b0C)");
  assert.equal(storageZoneShortLabel("freezer"), "< \u221216 \u00b0C");
});
