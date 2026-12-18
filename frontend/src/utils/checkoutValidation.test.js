import test from "node:test";
import assert from "node:assert/strict";
import { validateCheckoutDetails, validateOrderDateForHoliday } from "./checkoutValidation.js";

const validCustomer = {
  name: "Aino O'Connor",
  phone: "+358 40 123 4567",
  orderType: "delivery",
  address: "Pateniementie 59, 90800 Oulu",
};

const activeHoliday = {
  enabled: true,
  from_date: "2026-12-23",
  to_date: "2026-12-27",
  cue_en: "Vacation",
  cue_fi: "Loma",
};

test("accepts Finnish customer details and delivery address", () => {
  assert.equal(validateCheckoutDetails(validCustomer), "");
});

test("rejects missing or malformed customer names", () => {
  assert.match(validateCheckoutDetails({ ...validCustomer, name: "" }), /valid customer name/);
  assert.match(validateCheckoutDetails({ ...validCustomer, name: "Aino123" }), /valid customer name/);
});

test("rejects phone numbers with too few digits", () => {
  assert.match(validateCheckoutDetails({ ...validCustomer, phone: "+358 12" }), /valid phone number/);
});

test("requires a delivery address but permits takeaway without one", () => {
  assert.match(validateCheckoutDetails({ ...validCustomer, address: "  " }), /delivery address/);
  assert.equal(validateCheckoutDetails({ ...validCustomer, orderType: "takeaway", address: "" }), "");
});

test("blocks ordering on dates inside an active holiday range", () => {
  assert.match(
    validateOrderDateForHoliday("2026-12-24", activeHoliday, "en"),
    /Kitchen Closed.*Reopens 28 Dec 2026/
  );
  assert.match(
    validateOrderDateForHoliday("2026-12-24", activeHoliday, "fi"),
    /Keittiö suljettu.*Avoinna 28.12.2026/
  );
  assert.match(
    validateCheckoutDetails({ ...validCustomer, preferredDate: "2026-12-23", holidaySettings: activeHoliday }),
    /Kitchen Closed/
  );
  assert.equal(
    validateCheckoutDetails({ ...validCustomer, preferredDate: "2026-12-28", holidaySettings: activeHoliday }),
    ""
  );
  assert.equal(
    validateCheckoutDetails({ ...validCustomer, preferredDate: "2026-12-24", holidaySettings: { ...activeHoliday, enabled: false } }),
    ""
  );
});
