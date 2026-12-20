export const INVENTORY_STORAGE_ZONES = ["fridge", "freezer", "normal"];
export function parseInventoryStorageZone(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  const zone = value.trim().toLowerCase();
  return INVENTORY_STORAGE_ZONES.includes(zone) ? zone : null;
}
export function storageZoneForCategory(category, zone) {
  return category === "food" ? (zone || "fridge") : null;
}
export function presentStorageZone(category, zone) {
  if (category !== "food") return null;
  return INVENTORY_STORAGE_ZONES.includes(zone) ? zone : "fridge";
}
