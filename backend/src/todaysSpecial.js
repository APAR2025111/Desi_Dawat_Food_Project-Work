import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_TODAYS_SPECIAL = Object.freeze({
  items: [],
  updated_at: null,
});

function resolvePublicImageUrl(rawUrl, req) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:")) return trimmed;
  if (trimmed.startsWith("/") && req) {
    const proto = String(req.headers?.["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = req.get ? req.get("host") : req.headers?.host;
    if (host) return `${proto}://${host}${trimmed}`;
  }
  return trimmed;
}

function normalizeItem(raw, index = 0, req = null) {
  if (!raw || typeof raw !== "object") return null;
  const itemName = String(raw.item_name || "").trim();
  if (!itemName) return null;
  const parsedPrice = Number(raw.price_eur);
  const category = String(raw.main_category || raw.category || "").trim();
  return {
    id: String(raw.id || raw.item_id || `special-${index + 1}`),
    item_id: raw.item_id != null && raw.item_id !== "" ? Number(raw.item_id) || raw.item_id : null,
    item_name: itemName,
    item_name_fi: String(raw.item_name_fi || "").trim(),
    price_eur: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Number(parsedPrice.toFixed(2)) : 0,
    image_url: resolvePublicImageUrl(raw.image_url, req),
    short_information: String(raw.short_information || "").trim(),
    short_information_fi: String(raw.short_information_fi || "").trim(),
    ...(category ? { main_category: category } : {}),
    shown: raw.shown === undefined ? true : Boolean(raw.shown),
  };
}

export function createTodaysSpecialStore({ filePath, pool } = {}) {
  const targetFile = filePath || path.resolve(process.cwd(), "data", "todays-special.json");

  async function readFromFile(req = null) {
    try {
      const raw = await fs.readFile(targetFile, "utf8");
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed?.items)
        ? parsed.items.map((row, idx) => normalizeItem(row, idx, req)).filter(Boolean)
        : [];
      return {
        items,
        updated_at: parsed?.updated_at || null,
      };
    } catch {
      return { ...DEFAULT_TODAYS_SPECIAL, items: [] };
    }
  }

  async function readSettings(req = null) {
    if (pool) {
      const [rows] = await pool.query(
        `SELECT *
         FROM menu_items
         WHERE is_available = 1
           AND REPLACE(REPLACE(LOWER(TRIM(COALESCE(main_category, ''))), ' ', ''), '''', '') IN ('todayspecial', 'todaysspecial', 'dayspecial')
         ORDER BY item_id ASC`
      );
      const items = Array.isArray(rows)
        ? rows.map((row, idx) => normalizeItem({ ...row, shown: true }, idx, req)).filter(Boolean)
        : [];
      return {
        items,
        updated_at: new Date().toISOString(),
      };
    }
    return readFromFile(req);
  }

  async function writeSettings(payload = {}) {
    const rawItems = Array.isArray(payload) ? payload : Array.isArray(payload.items) ? payload.items : [];
    const items = rawItems.map((row, idx) => normalizeItem(row, idx)).filter(Boolean);
    const next = {
      items,
      updated_at: new Date().toISOString(),
    };
    if (!pool) {
      await fs.mkdir(path.dirname(targetFile), { recursive: true });
      await fs.writeFile(targetFile, JSON.stringify(next, null, 2), "utf8");
    }
    return next;
  }

  return { filePath: targetFile, readSettings, writeSettings };
}

export function registerTodaysSpecialRoutes(app, { requireAdmin, store, pool } = {}) {
  const todaysSpecialStore = store || createTodaysSpecialStore({ pool });
  const adminGuard = typeof requireAdmin === "function" ? requireAdmin : (_req, _res, next) => next();

  app.get("/api/todays-special", async (req, res) => {
    try {
      const data = await todaysSpecialStore.readSettings(req);
      res.setHeader("Cache-Control", "no-store");
      return res.json(data);
    } catch (error) {
      console.error("Failed to read Today's Special items:", error);
      return res.status(500).json({ error: "Could not load Today's Special items." });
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
