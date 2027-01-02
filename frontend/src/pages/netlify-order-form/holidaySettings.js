// Holiday helpers copied from the main Desi Dawat website (frontend/src/utils/holidaySettings.js)
// so the WhatsApp order form blocks exactly the same holiday dates.

export const BUSINESS_TIME_ZONE = "Europe/Helsinki";

// Used only when the live /api/holiday-settings request is blocked or offline.
export const FALLBACK_HOLIDAY_SETTINGS = Object.freeze({
  enabled: true,
  from_date: "2026-12-25",
  to_date: "2027-01-01",
  cue_en: "Vacation",
  cue_fi: "Loma",
  greeting_en: "",
  greeting_fi: "",
});

export function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function normalizeHolidaySettings(input) {
  const raw = input && typeof input === "object" ? input : {};
  const fromDate = typeof raw.from_date === "string" ? raw.from_date.trim() : "";
  const toDate = typeof raw.to_date === "string" ? raw.to_date.trim() : "";
  return {
    enabled: Boolean(raw.enabled),
    from_date: isValidIsoDate(fromDate) ? fromDate : "",
    to_date: isValidIsoDate(toDate) ? toDate : "",
    cue_en: typeof raw.cue_en === "string" && raw.cue_en.trim() ? raw.cue_en.trim().slice(0, 60) : "Vacation",
    cue_fi: typeof raw.cue_fi === "string" && raw.cue_fi.trim() ? raw.cue_fi.trim().slice(0, 60) : "Loma",
    greeting_en: typeof raw.greeting_en === "string" ? raw.greeting_en.trim().slice(0, 250) : "",
    greeting_fi: typeof raw.greeting_fi === "string" ? raw.greeting_fi.trim().slice(0, 250) : "",
  };
}

export function isHolidayConfigured(settings) {
  if (!settings || !settings.enabled) return false;
  return isValidIsoDate(settings.from_date) && isValidIsoDate(settings.to_date) && settings.from_date <= settings.to_date;
}

export function isDateInHolidayRange(dateStr, settings) {
  if (!isHolidayConfigured(settings) || !isValidIsoDate(dateStr)) return false;
  return dateStr >= settings.from_date && dateStr <= settings.to_date;
}

export function addDaysIso(key, days) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getEarliestBookableDate(todayStr, settings) {
  if (!isValidIsoDate(todayStr)) return "";
  if (isDateInHolidayRange(todayStr, settings)) return addDaysIso(settings.to_date, 1);
  return todayStr;
}

function parseIsoNoonUtc(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`);
}

export function formatHolidayDate(dateStr, lang = "en") {
  if (!isValidIsoDate(dateStr)) return "";
  return new Intl.DateTimeFormat(lang === "fi" ? "fi-FI" : "en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "numeric",
    month: lang === "fi" ? "numeric" : "short",
    year: "numeric",
  }).format(parseIsoNoonUtc(dateStr));
}

export function formatHolidayDateRange(settings, lang = "en") {
  if (!isHolidayConfigured(settings)) return "";
  const { from_date: fromDate, to_date: toDate } = settings;
  if (fromDate === toDate) return formatHolidayDate(fromDate, lang);
  const sameYear = fromDate.slice(0, 4) === toDate.slice(0, 4);
  if (lang === "fi") {
    const start = sameYear
      ? new Intl.DateTimeFormat("fi-FI", { timeZone: BUSINESS_TIME_ZONE, day: "numeric", month: "numeric" }).format(parseIsoNoonUtc(fromDate))
      : formatHolidayDate(fromDate, "fi");
    return `${start} – ${formatHolidayDate(toDate, "fi")}`;
  }
  const start = sameYear
    ? new Intl.DateTimeFormat("en-GB", { timeZone: BUSINESS_TIME_ZONE, day: "numeric", month: "short" }).format(parseIsoNoonUtc(fromDate))
    : formatHolidayDate(fromDate, "en");
  return `${start} – ${formatHolidayDate(toDate, "en")}`;
}
