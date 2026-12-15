// Food items live in either the fridge (below 8 C) or the freezer (below -16 C).
// Packing materials have no storage zone (NULL).
export const INVENTORY_STORAGE_ZONES = ["fridge", "freezer"];

// undefined = nothing sent, null = invalid value, otherwise "fridge" or "freezer".
export function parseInventoryStorageZone(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  const zone = value.trim().toLowerCase();
  return INVENTORY_STORAGE_ZONES.includes(zone) ? zone : null;
}

// Zone to store for a new/changed row: food defaults to fridge, packing is always NULL.
export function storageZoneForCategory(category, zone) {
  return category === "food" ? (zone || "fridge") : null;
}

// Zone to show in the API response.
export function presentStorageZone(category, zone) {
  if (category !== "food") return null;
  return zone === "freezer" ? "freezer" : "fridge";
}
