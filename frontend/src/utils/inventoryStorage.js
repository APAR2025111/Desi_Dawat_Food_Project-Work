export const STORAGE_ZONES = ["fridge", "freezer", "normal"];
const LABELS = {
  fridge: { fi: "Jääkaappituotteet (alle 8 °C)", en: "Fridge Foods (below 8 °C)", short: "< 8 °C" },
  freezer: { fi: "Pakastetuotteet (alle −16 °C)", en: "Freezer Foods (below −16 °C)", short: "< −16 °C" },
  normal: { fi: "Normaali säilytys", en: "Normal Storage Foods", short: "Normal" },
};
export function itemStorageZone(item) {
  if (item?.item_category !== "food_item") return null;
  return STORAGE_ZONES.includes(item.storage_zone) ? item.storage_zone : "fridge";
}
export function storageZoneLabel(zone, t) {
  const label = LABELS[zone] || LABELS.fridge;
  return t(label.fi, label.en);
}
export function storageZoneShortLabel(zone) {
  return (LABELS[zone] || LABELS.fridge).short;
}
export function countInventoryByZone(items) {
  const counts = { fridge: 0, freezer: 0, normal: 0 };
  for (const item of items || []) {
    const zone = itemStorageZone(item);
    if (zone) counts[zone] += 1;
  }
  return counts;
}
