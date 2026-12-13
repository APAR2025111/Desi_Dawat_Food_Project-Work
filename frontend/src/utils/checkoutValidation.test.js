import test from "node:test";
import assert from "node:assert/strict";
import { validateCheckoutDetails } from "./checkoutValidation.js";

const validCustomer = {
  name: "Aino O'Connor",
  phone: "+358 40 123 4567",
  orderType: "delivery",
  address: "Pateniementie 59, 90800 Oulu",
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

test("rejects excessively long delivery addresses", () => {
  assert.match(validateCheckoutDetails({ ...validCustomer, address: "x".repeat(501) }), /under 500 characters/);
});


test("accepts international names and combining marks", () => {
  for (const name of ["\u0930\u0941\u091a\u093f", "\u0645\u062d\u0645\u062f", "\u674e\u660e", "\u0410\u043d\u043d\u0430", "\u039c\u03b1\u03c1\u03af\u03b1", "Aino-Maija", "O\u2019Connor", "Jose\u0301"]) {
    assert.equal(validateCheckoutDetails({ ...validCustomer, name }), "", name);
  }
});

test("rejects numbers, emoji, markup, and names without letters", () => {
  for (const name of ["Aino123", "Anna\u{1F600}", "<script>", "---", "''", "\u0301\u0301"]) {
    assert.match(validateCheckoutDetails({ ...validCustomer, name }), /valid customer name/, name);
  }
});
