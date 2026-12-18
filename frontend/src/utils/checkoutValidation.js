import { isDateInHolidayRange, formatReopenDate } from "./holidaySettings.js";

const CUSTOMER_NAME_PATTERN = /^(?=.*\p{L})[\p{L}\p{M}\p{Zs}'\u2019\u02BC\u2010\u2011-]+$/u;
const CUSTOMER_PHONE_PATTERN = /^[+]?[0-9\s()-]{7,30}$/;

export function validateOrderDateForHoliday(preferredDate, holidaySettings, lang = "en") {
  if (!preferredDate || !isDateInHolidayRange(preferredDate, holidaySettings)) return "";
  const reopen = formatReopenDate(holidaySettings, lang === "fi" ? "fi" : "en");
  if (lang === "fi") {
    return reopen
      ? `Keittiö suljettu valittuna päivänä. Avoinna ${reopen}.`
      : "Keittiö suljettu valittuna päivänä.";
  }
  return reopen
    ? `Kitchen Closed on the selected date. Reopens ${reopen}.`
    : "Kitchen Closed on the selected date.";
}

export function validateCheckoutDetails({ name, phone, orderType, address, preferredDate, holidaySettings, lang = "en" }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanPhone = typeof phone === "string" ? phone.trim() : "";
  const cleanAddress = typeof address === "string" ? address.trim() : "";

  if (!cleanName || cleanName.length < 2 || cleanName.length > 120 || !CUSTOMER_NAME_PATTERN.test(cleanName)) {
    return "Please enter a valid customer name using letters only.";
  }
  if (!CUSTOMER_PHONE_PATTERN.test(cleanPhone) || cleanPhone.replace(/\D/g, "").length < 7) {
    return "Please enter a valid phone number with at least 7 digits.";
  }
  if (orderType === "delivery" && !cleanAddress) {
    return "Please enter your delivery address.";
  }
  if (orderType === "delivery" && cleanAddress.length > 500) {
    return "Please keep your delivery address under 500 characters.";
  }
  if (preferredDate && holidaySettings) {
    const holidayError = validateOrderDateForHoliday(preferredDate, holidaySettings, lang);
    if (holidayError) return holidayError;
  }
  return "";
}
