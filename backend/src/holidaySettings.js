import fs from "node:fs/promises";
import path from "node:path";

export const BUSINESS_TIME_ZONE = "Europe/Helsinki";

export const DEFAULT_HOLIDAY_SETTINGS = Object.freeze({
  enabled: false,
  from_date: "",
  to_date: "",
  cue_en: "Vacation",
  cue_fi: "Loma",
  greeting_en: "",
  greeting_fi: "",
  updated_at: null,
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function nextCalendarDate(isoDate) {
  if (!isValidIsoDate(isoDate)) return "";
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

export function normalizeHolidaySettings(input) {
  const raw = input && typeof input === "object" ? input : {};
  const fromDate = typeof raw.from_date === "string" ? raw.from_date.trim() : "";
  const toDate = typeof raw.to_date === "string" ? raw.to_date.trim() : "";
  const cueEn =
    typeof raw.cue_en === "string" && raw.cue_en.trim()
      ? raw.cue_en.trim().slice(0, 60)
      : DEFAULT_HOLIDAY_SETTINGS.cue_en;
  const cueFi =
    typeof raw.cue_fi === "string" && raw.cue_fi.trim()
      ? raw.cue_fi.trim().slice(0, 60)
      : DEFAULT_HOLIDAY_SETTINGS.cue_fi;
  const greetingEn =
    typeof raw.greeting_en === "string"
      ? raw.greeting_en.trim().slice(0, 250)
      : "";
  const greetingFi =
    typeof raw.greeting_fi === "string"
      ? raw.greeting_fi.trim().slice(0, 250)
      : "";

  return {
    enabled: Boolean(raw.enabled),
    from_date: isValidIsoDate(fromDate) ? fromDate : "",
    to_date: isValidIsoDate(toDate) ? toDate : "",
    cue_en: cueEn,
    cue_fi: cueFi,
    greeting_en: greetingEn,
    greeting_fi: greetingFi,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : null,
  };
}

export function validateHolidayPayload(input) {
  const raw = input && typeof input === "object" ? input : {};
  const enabled = Boolean(raw.enabled);
  const fromDate = typeof raw.from_date === "string" ? raw.from_date.trim() : "";
  const toDate = typeof raw.to_date === "string" ? raw.to_date.trim() : "";

  if (fromDate && !isValidIsoDate(fromDate)) {
    return "Invalid from_date. Expected YYYY-MM-DD.";
  }
  if (toDate && !isValidIsoDate(toDate)) {
    return "Invalid to_date. Expected YYYY-MM-DD.";
  }
  if (enabled && (!fromDate || !toDate)) {
    return "Both from_date and to_date are required when holiday mode is enabled.";
  }
  if (fromDate && toDate && fromDate > toDate) {
    return "from_date must be on or before to_date.";
  }
  return "";
}

export function isHolidayConfigured(settings) {
  return (
    Boolean(settings?.enabled) &&
    isValidIsoDate(settings.from_date) &&
    isValidIsoDate(settings.to_date) &&
    settings.from_date <= settings.to_date
  );
}

export function isDateBlockedByHoliday(dateStr, settings) {
  if (!isHolidayConfigured(settings) || !isValidIsoDate(dateStr)) return false;
  return dateStr >= settings.from_date && dateStr <= settings.to_date;
}

export function createHolidayStore({ filePath } = {}) {
  const resolvedPath =
    filePath || path.resolve(process.cwd(), "data", "holiday-settings.json");

  async function readSettings() {
    try {
      const raw = await fs.readFile(resolvedPath, "utf8");
      return normalizeHolidaySettings(JSON.parse(raw));
    } catch (error) {
      if (error && error.code === "ENOENT") {
        return { ...DEFAULT_HOLIDAY_SETTINGS };
      }
      throw error;
    }
  }

  async function writeSettings(payload) {
    const validationError = validateHolidayPayload(payload);
    if (validationError) {
      const err = new Error(validationError);
      err.status = 400;
      throw err;
    }

    const next = {
      ...normalizeHolidaySettings(payload),
      updated_at: new Date().toISOString(),
    };

    await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
    const tempPath = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(next, null, 2) + "\n", "utf8");
    await fs.rename(tempPath, resolvedPath);
    return next;
  }

  async function validateOrderDateNotInHoliday(preferredDate) {
    if (!preferredDate || !isValidIsoDate(preferredDate)) return "";
    const settings = await readSettings();
    if (!isDateBlockedByHoliday(preferredDate, settings)) return "";
    const reopen = nextCalendarDate(settings.to_date);
    return reopen
      ? `Kitchen Closed on ${preferredDate}. Reopens ${reopen}.`
      : `Kitchen Closed on ${preferredDate}.`;
  }

  return {
    filePath: resolvedPath,
    readSettings,
    writeSettings,
    validateOrderDateNotInHoliday,
  };
}

export function registerHolidayRoutes(app, { requireAdmin, store } = {}) {
  const holidayStore = store || createHolidayStore();
  const adminGuard =
    typeof requireAdmin === "function"
      ? requireAdmin
      : (_req, _res, next) => next();

  app.get("/api/holiday-settings", async (_req, res) => {
    try {
      const holiday = await holidayStore.readSettings();
      res.setHeader("Cache-Control", "no-store");
      return res.json(holiday);
    } catch (error) {
      console.error("Failed to read holiday settings:", error);
      return res.status(500).json({ error: "Could not load holiday settings." });
    }
  });

  app.put("/api/admin/holiday-settings", adminGuard, async (req, res) => {
    try {
      const saved = await holidayStore.writeSettings(req.body || {});
      return res.json(saved);
    } catch (error) {
      if (error && error.status === 400) {
        return res.status(400).json({ error: error.message });
      }
      console.error("Failed to save holiday settings:", error);
      return res.status(500).json({ error: "Could not save holiday settings." });
    }
  });

  return holidayStore;
}
