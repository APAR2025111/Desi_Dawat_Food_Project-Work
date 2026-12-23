import { BUSINESS_TIME_ZONE, businessDateKey, nextCalendarDate } from "./businessTime.js";

export const DEFAULT_HOLIDAY_SETTINGS = Object.freeze({
  enabled: false,
  from_date: "",
  to_date: "",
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
  const cueEn = typeof raw.cue_en === "string" && raw.cue_en.trim() ? raw.cue_en.trim().slice(0, 60) : DEFAULT_HOLIDAY_SETTINGS.cue_en;
  const cueFi = typeof raw.cue_fi === "string" && raw.cue_fi.trim() ? raw.cue_fi.trim().slice(0, 60) : DEFAULT_HOLIDAY_SETTINGS.cue_fi;
  const greetingEn = typeof raw.greeting_en === "string" ? raw.greeting_en.trim().slice(0, 250) : "";
  const greetingFi = typeof raw.greeting_fi === "string" ? raw.greeting_fi.trim().slice(0, 250) : "";

  return {
    enabled: Boolean(raw.enabled),
    from_date: isValidIsoDate(fromDate) ? fromDate : "",
    to_date: isValidIsoDate(toDate) ? toDate : "",
    cue_en: cueEn,
    cue_fi: cueFi,
    greeting_en: greetingEn,
    greeting_fi: greetingFi,
  };
}

export function validateHolidaySettings(input) {
  const raw = input && typeof input === "object" ? input : {};
  const enabled = Boolean(raw.enabled);
  const fromDate = typeof raw.from_date === "string" ? raw.from_date.trim() : "";
  const toDate = typeof raw.to_date === "string" ? raw.to_date.trim() : "";

  if (!enabled) {
    if (fromDate && !isValidIsoDate(fromDate)) return "Please enter a valid From Date (YYYY-MM-DD).";
    if (toDate && !isValidIsoDate(toDate)) return "Please enter a valid To Date (YYYY-MM-DD).";
    if (fromDate && toDate && fromDate > toDate) return "From Date must be on or before To Date.";
    return "";
  }

  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
    return "Please select both From Date and To Date when Holiday Mode is ON.";
  }
  if (fromDate > toDate) {
    return "From Date must be on or before To Date.";
  }
  return "";
}

export function isHolidayConfigured(settings) {
  if (!settings || !settings.enabled) return false;
  return (
    isValidIsoDate(settings.from_date) &&
    isValidIsoDate(settings.to_date) &&
    settings.from_date <= settings.to_date
  );
}

export function isDateInHolidayRange(dateStr, settings) {
  if (!isHolidayConfigured(settings) || !isValidIsoDate(dateStr)) return false;
  return dateStr >= settings.from_date && dateStr <= settings.to_date;
}

export function isHolidayActiveToday(settings, todayStr = businessDateKey()) {
  return isDateInHolidayRange(todayStr, settings);
}

export function getReopenDate(settings) {
  if (!isHolidayConfigured(settings)) return "";
  return nextCalendarDate(settings.to_date);
}

export function getEarliestBookableDate(todayStr, settings) {
  const today = isValidIsoDate(todayStr) ? todayStr : businessDateKey();
  if (!today) return "";
  if (isDateInHolidayRange(today, settings)) {
    return getReopenDate(settings);
  }
  return today;
}

function parseIsoNoonUtc(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`);
}

export function formatHolidayDate(dateStr, lang = "en") {
  if (!isValidIsoDate(dateStr)) return "";
  const date = parseIsoNoonUtc(dateStr);
  if (lang === "fi") {
    return new Intl.DateTimeFormat("fi-FI", {
      timeZone: BUSINESS_TIME_ZONE,
      day: "numeric",
      month: "numeric",
      year: "numeric",
    }).format(date);
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatHolidayDateRange(settings, lang = "en") {
  if (!isHolidayConfigured(settings)) return "";
  const { from_date: fromDate, to_date: toDate } = settings;
  if (fromDate === toDate) {
    return formatHolidayDate(fromDate, lang);
  }
  const sameYear = fromDate.slice(0, 4) === toDate.slice(0, 4);
  if (lang === "fi") {
    const start = sameYear
      ? new Intl.DateTimeFormat("fi-FI", {
          timeZone: BUSINESS_TIME_ZONE,
          day: "numeric",
          month: "numeric",
        }).format(parseIsoNoonUtc(fromDate))
      : formatHolidayDate(fromDate, "fi");
    const end = formatHolidayDate(toDate, "fi");
    return `${start} – ${end}`;
  }
  const start = sameYear
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: BUSINESS_TIME_ZONE,
        day: "numeric",
        month: "short",
      }).format(parseIsoNoonUtc(fromDate))
    : formatHolidayDate(fromDate, "en");
  const end = formatHolidayDate(toDate, "en");
  return `${start} – ${end}`;
}

export function formatReopenDate(settings, lang = "en") {
  const reopen = getReopenDate(settings);
  if (!reopen) return "";
  return formatHolidayDate(reopen, lang);
}

export function getHolidayNoticeContent(settings, lang = "en") {
  const normalized = normalizeHolidaySettings(settings);
  const fi = lang === "fi";
  const cue = fi ? normalized.cue_fi : normalized.cue_en;
  const greeting = fi ? normalized.greeting_fi : normalized.greeting_en;
  const dateRange = formatHolidayDateRange(normalized, fi ? "fi" : "en");
  const reopenDate = formatReopenDate(normalized, fi ? "fi" : "en");
  const reopenSentence = reopenDate
    ? (fi ? `Avaamme jälleen ${reopenDate}.` : `We will reopen on ${reopenDate}.`)
    : "";
  const closedLabel = fi ? "Keittiö suljettu" : "Kitchen Closed";
  const closedTitle = cue ? `${closedLabel} (${cue})` : closedLabel;
  return {
    heading: fi ? "Lomatiedote" : "Holiday Notice",
    closedLabel,
    closedTitle,
    cue,
    greeting,
    dateRange,
    reopenLabel: fi ? "Avoinna" : "Reopens",
    reopenDate,
    reopenSentence,
    closeLabel: fi ? "Sulje" : "OK",
  };
}

export function getHolidayPopupStorageKey(settings) {
  if (!isHolidayConfigured(settings)) return "";
  return `dd-holiday-popup-seen:${settings.from_date}:${settings.to_date}`;
}
