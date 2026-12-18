import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HOLIDAY_SETTINGS,
  normalizeHolidaySettings,
  validateHolidaySettings,
  isValidIsoDate,
  isHolidayConfigured,
  isDateInHolidayRange,
  isHolidayActiveToday,
  getReopenDate,
  getEarliestBookableDate,
  formatHolidayDateRange,
  formatReopenDate,
  getHolidayNoticeContent,
  getHolidayPopupStorageKey,
} from "./holidaySettings.js";

const christmasHoliday = {
  enabled: true,
  from_date: "2026-12-23",
  to_date: "2026-12-27",
  cue_en: "Christmas",
  cue_fi: "Joululoma",
};

test("DEFAULT_HOLIDAY_SETTINGS has expected defaults", () => {
  assert.deepEqual(DEFAULT_HOLIDAY_SETTINGS, {
    enabled: false,
    from_date: "",
    to_date: "",
    cue_en: "Vacation",
    cue_fi: "Loma",
  });
});

test("isValidIsoDate validates real calendar dates strictly", () => {
  assert.equal(isValidIsoDate("2026-12-23"), true);
  assert.equal(isValidIsoDate("2028-02-29"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("23-12-2026"), false);
  assert.equal(isValidIsoDate(""), false);
});

test("normalizeHolidaySettings falls back to Vacation / Loma cues when blank", () => {
  const result = normalizeHolidaySettings({
    enabled: 1,
    from_date: " 2026-12-23 ",
    to_date: "2026-12-27",
    cue_en: "   ",
    cue_fi: "",
  });
  assert.deepEqual(result, {
    enabled: true,
    from_date: "2026-12-23",
    to_date: "2026-12-27",
    cue_en: "Vacation",
    cue_fi: "Loma",
  });
});

test("validateHolidaySettings checks required range when enabled", () => {
  assert.equal(validateHolidaySettings({ enabled: false, from_date: "", to_date: "" }), "");
  assert.match(validateHolidaySettings({ enabled: true, from_date: "", to_date: "2026-12-27" }), /both From Date and To Date/);
  assert.match(validateHolidaySettings({ enabled: true, from_date: "2026-12-28", to_date: "2026-12-27" }), /on or before/);
  assert.equal(validateHolidaySettings(christmasHoliday), "");
});

test("isHolidayConfigured requires enabled=true and valid from_date <= to_date", () => {
  assert.equal(isHolidayConfigured(christmasHoliday), true);
  assert.equal(isHolidayConfigured({ ...christmasHoliday, enabled: false }), false);
  assert.equal(isHolidayConfigured({ ...christmasHoliday, from_date: "2026-12-28" }), false);
  assert.equal(isHolidayConfigured({ ...christmasHoliday, to_date: "" }), false);
  assert.equal(isHolidayConfigured({ enabled: true, from_date: "2026-12-25", to_date: "2026-12-25" }), true);
});

test("isDateInHolidayRange and isHolidayActiveToday check inclusive bounds", () => {
  assert.equal(isDateInHolidayRange("2026-12-22", christmasHoliday), false);
  assert.equal(isDateInHolidayRange("2026-12-23", christmasHoliday), true);
  assert.equal(isDateInHolidayRange("2026-12-25", christmasHoliday), true);
  assert.equal(isDateInHolidayRange("2026-12-27", christmasHoliday), true);
  assert.equal(isDateInHolidayRange("2026-12-28", christmasHoliday), false);
  assert.equal(isHolidayActiveToday(christmasHoliday, "2026-12-24"), true);
  assert.equal(isHolidayActiveToday(christmasHoliday, "2026-12-28"), false);
  assert.equal(isHolidayActiveToday({ ...christmasHoliday, enabled: false }, "2026-12-24"), false);
});

test("getReopenDate advances cleanly across month and year boundaries", () => {
  assert.equal(getReopenDate(christmasHoliday), "2026-12-28");
  assert.equal(
    getReopenDate({ enabled: true, from_date: "2026-12-30", to_date: "2026-12-31" }),
    "2027-01-01"
  );
  assert.equal(
    getReopenDate({ enabled: true, from_date: "2028-02-28", to_date: "2028-02-29" }),
    "2028-03-01"
  );
  assert.equal(getReopenDate({ ...christmasHoliday, enabled: false }), "");
});

test("getEarliestBookableDate skips active holiday range when today is inside it", () => {
  assert.equal(getEarliestBookableDate("2026-12-20", christmasHoliday), "2026-12-20");
  assert.equal(getEarliestBookableDate("2026-12-23", christmasHoliday), "2026-12-28");
  assert.equal(getEarliestBookableDate("2026-12-27", christmasHoliday), "2026-12-28");
  assert.equal(getEarliestBookableDate("2026-12-28", christmasHoliday), "2026-12-28");
  assert.equal(getEarliestBookableDate("2026-12-24", { ...christmasHoliday, enabled: false }), "2026-12-24");
});

test("bilingual date formatting and Holiday Notice content", () => {
  assert.equal(formatHolidayDateRange(christmasHoliday, "en"), "23 Dec – 27 Dec 2026");
  assert.equal(formatReopenDate(christmasHoliday, "en"), "28 Dec 2026");
  assert.equal(formatHolidayDateRange(christmasHoliday, "fi"), "23.12. – 27.12.2026");
  assert.equal(formatReopenDate(christmasHoliday, "fi"), "28.12.2026");

  const crossYear = { enabled: true, from_date: "2026-12-29", to_date: "2027-01-02", cue_en: "Vacation", cue_fi: "Loma" };
  assert.equal(formatHolidayDateRange(crossYear, "en"), "29 Dec 2026 – 2 Jan 2027");
  assert.equal(formatReopenDate(crossYear, "en"), "3 Jan 2027");

  const enNotice = getHolidayNoticeContent(christmasHoliday, "en");
  assert.equal(enNotice.heading, "Holiday Notice");
  assert.equal(enNotice.closedLabel, "Kitchen Closed");
  assert.equal(enNotice.cue, "Christmas");
  assert.equal(enNotice.reopenLabel, "Reopens");

  const fiNotice = getHolidayNoticeContent(christmasHoliday, "fi");
  assert.equal(fiNotice.heading, "Lomatiedote");
  assert.equal(fiNotice.closedLabel, "Keittiö suljettu");
  assert.equal(fiNotice.cue, "Joululoma");
  assert.equal(fiNotice.reopenLabel, "Avoinna");

  assert.equal(getHolidayPopupStorageKey(christmasHoliday), "dd-holiday-popup-seen:2026-12-23:2026-12-27");
});
