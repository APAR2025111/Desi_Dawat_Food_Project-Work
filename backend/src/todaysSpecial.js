import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_TODAYS_SPECIAL = Object.freeze({
  items: [],
  updated_at: null,
});

function normalizeItem(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const itemName = String(raw.item_name || "").trim();
  if (!itemName) return null;
  const parsedPrice = Number(raw.price_eur);
  return {
    id: String(raw.id || raw.item_id || `special-${index + 1}`),
    item_id: raw.item_id != null && raw.item_id !== "" ? Number(raw.item_id) || raw.item_id : null,
    item_name: itemName,
    item_name_fi: String(raw.item_name_fi || "").trim(),
    price_eur: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Number(parsedPrice.toFixed(2)) : 0,
    image_url: String(raw.image_url || "").trim(),
    short_information: String(raw.short_information || "").trim(),
    short_information_fi: String(raw.short_information_fi || "").trim(),
    shown: Boolean(raw.shown),
  };
}

export function createTodaysSpecialStore({ filePath } = {}) {
  const targetFile = filePath || path.resolve(process.cwd(), "data", "todays-special.json");

  async function readSettings() {
    try {
      const raw = await fs.readFile(targetFile, "utf8");
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed?.items)
        ? parsed.items.map(normalizeItem).filter(Boolean)
        : [];
      return {
        items,
        updated_at: parsed?.updated_at || null,
      };
    } catch {
      return { ...DEFAULT_TODAYS_SPECIAL, items: [] };
    }
  }

  async function writeSettings(payload = {}) {
    const rawItems = Array.isArray(payload) ? payload : Array.isArray(payload.items) ? payload.items : [];
    const items = rawItems.map(normalizeItem).filter(Boolean);
    const next = {
      items,
      updated_at: new Date().toISOString(),
    };
    await fs.mkdir(path.dirname(targetFile), { recursive: true });
    await fs.writeFile(targetFile, JSON.stringify(next, null, 2), "utf8");
    return next;
  }

  return { filePath: targetFile, readSettings, writeSettings };
}

export function registerTodaysSpecialRoutes(app, { requireAdmin, store } = {}) {
  const todaysSpecialStore = store || createTodaysSpecialStore();
  const adminGuard = typeof requireAdmin === "function" ? requireAdmin : (_req, _res, next) => next();

  app.get("/api/todays-special", async (_req, res) => {
    try {
      const data = await todaysSpecialStore.readSettings();
      res.setHeader("Cache-Control", "no-store");
      return res.json(data);
    } catch (error) {
      console.error("Failed to read Today's Special settings:", error);
      return res.status(500).json({ error: "Could not load Today's Special settings." });
    }
  });

  app.put("/api/admin/todays-special", adminGuard, async (req, res) => {
    try {
      const saved = await todaysSpecialStore.writeSettings(req.body || {});
      return res.json(saved);
    } catch (error) {
      console.error("Failed to save Today's Special settings:", error);
      return res.status(500).json({ error: "Could not save Today's Special settings." });
    }
  });

  return todaysSpecialStore;
}
