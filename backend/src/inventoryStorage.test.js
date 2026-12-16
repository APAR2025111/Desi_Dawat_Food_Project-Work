import assert from "node:assert/strict";
import test from "node:test";
import { parseInventoryStorageZone, presentStorageZone, storageZoneForCategory } from "./inventoryStorage.js";

test("parseInventoryStorageZone accepts fridge and freezer and flags bad values", () => {
  assert.equal(parseInventoryStorageZone("fridge"), "fridge");
  assert.equal(parseInventoryStorageZone(" Freezer "), "freezer");
  assert.equal(parseInventoryStorageZone(undefined), undefined);
  assert.equal(parseInventoryStorageZone(null), undefined);
  assert.equal(parseInventoryStorageZone(""), undefined);
  assert.equal(parseInventoryStorageZone("pantry"), null);
  assert.equal(parseInventoryStorageZone(5), null);
});

test("storageZoneForCategory defaults food to fridge and packing to NULL", () => {
  assert.equal(storageZoneForCategory("food", undefined), "fridge");
  assert.equal(storageZoneForCategory("food", "freezer"), "freezer");
  assert.equal(storageZoneForCategory("packing", "freezer"), null);
});

test("presentStorageZone treats existing food rows without a zone as fridge", () => {
  assert.equal(presentStorageZone("food", null), "fridge");
  assert.equal(presentStorageZone("food", "freezer"), "freezer");
  assert.equal(presentStorageZone("packing", "fridge"), null);
});
