// Food items are stored in the fridge (below 8 \u00b0C) or the freezer (below \u221216 \u00b0C).
export const STORAGE_ZONES = ["fridge", "freezer"];

const LABELS = {
  fridge: { fi: "J\u00e4\u00e4kaappituotteet (alle 8 \u00b0C)", en: "Fridge Foods (below 8 \u00b0C)", short: "< 8 \u00b0C" },
  freezer: { fi: "Pakastetuotteet (alle \u221216 \u00b0C)", en: "Freezer Foods (below \u221216 \u00b0C)", short: "< \u221216 \u00b0C" },
};

// Food rows without a zone (older data) count as fridge items; packing materials have no zone.
export function itemStorageZone(item) {
  if (item?.item_category !== "food_item") return null;
  return item.storage_zone === "freezer" ? "freezer" : "fridge";
}

export function storageZoneLabel(zone, t) {
  const label = LABELS[zone] || LABELS.fridge;
  return t(label.fi, label.en);
}

export function storageZoneShortLabel(zone) {
  return (LABELS[zone] || LABELS.fridge).short;
}

export function countInventoryByZone(items) {
  const counts = { fridge: 0, freezer: 0 };
  for (const item of items || []) {
    const zone = itemStorageZone(item);
    if (zone) counts[zone] += 1;
  }
  return counts;
}
