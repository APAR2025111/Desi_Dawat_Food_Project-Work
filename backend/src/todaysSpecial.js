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
  const category = String(raw.main_category || raw.category || "").trim();
  return {
    id: String(raw.id || raw.item_id || `special-${index + 1}`),
    item_id: raw.item_id != null && raw.item_id !== "" ? Number(raw.item_id) || raw.item_id : null,
    item_name: itemName,
    item_name_fi: String(raw.item_name_fi || "").trim(),
    price_eur: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Number(parsedPrice.toFixed(2)) : 0,
    image_url: String(raw.image_url || "").trim(),
    short_information: String(raw.short_information || "").trim(),
    short_information_fi: String(raw.short_information_fi || "").trim(),
    ...(category ? { main_category: category } : {}),
    shown: Boolean(raw.shown),
  };
}

export function createTodaysSpecialStore({ filePath, pool } = {}) {
  const targetFile = filePath || path.resolve(process.cwd(), "data", "todays-special.json");
  let tableReady = false;

  async function ensureTable() {
    if (!pool || tableReady) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS todays_special_settings (
        id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
        payload LONGTEXT NOT NULL,
        updated_at VARCHAR(40) NULL
      )
    `);
    tableReady = true;
  }

  async function readFromFile() {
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

  async function readSettings() {
    if (pool) {
      await ensureTable();
      const [rows] = await pool.query(
        "SELECT payload, updated_at FROM todays_special_settings WHERE id = 1 LIMIT 1"
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const row = rows[0];
        const parsed = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
        const items = Array.isArray(parsed?.items)
          ? parsed.items.map(normalizeItem).filter(Boolean)
          : Array.isArray(parsed)
            ? parsed.map(normalizeItem).filter(Boolean)
            : [];
        return {
          items,
          updated_at: row.updated_at || parsed?.updated_at || null,
        };
      }
      return { ...DEFAULT_TODAYS_SPECIAL, items: [] };
    }
    return readFromFile();
  }

  async function writeSettings(payload = {}) {
    const rawItems = Array.isArray(payload) ? payload : Array.isArray(payload.items) ? payload.items : [];
    const items = rawItems.map(normalizeItem).filter(Boolean);
    const next = {
      items,
      updated_at: new Date().toISOString(),
    };

    if (pool) {
      await ensureTable();
      await pool.query(
        `INSERT INTO todays_special_settings (id, payload, updated_at)
         VALUES (1, ?, ?)
         ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = VALUES(updated_at)`,
        [JSON.stringify(next), next.updated_at]
      );
      return next;
    }

    await fs.mkdir(path.dirname(targetFile), { recursive: true });
    await fs.writeFile(targetFile, JSON.stringify(next, null, 2), "utf8");
    return next;
  }

  return { filePath: targetFile, readSettings, writeSettings };
}

export function registerTodaysSpecialRoutes(app, { requireAdmin, store, pool } = {}) {
  const todaysSpecialStore = store || createTodaysSpecialStore({ pool });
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
