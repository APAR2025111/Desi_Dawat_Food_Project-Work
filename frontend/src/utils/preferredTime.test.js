import test from "node:test";
import assert from "node:assert/strict";
import { getPreferredTimeSlots } from "./preferredTime.js";

test("offers pickup times from the configured opening period in half-hour increments", () => {
  const slots = getPreferredTimeSlots({
    morning_open: "12:00:00", morning_close: "14:30:00", morning_closed: 0,
    evening_open: "19:00:00", evening_close: "21:00:00", evening_closed: 0,
  });
  assert.deepEqual(slots, ["12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00"]);
  assert.ok(slots.every((slot) => /^(?:[01]\d|2[0-3]):(?:00|30)$/.test(slot)));
});

test("does not offer times for a closed day", () => {
  assert.deepEqual(getPreferredTimeSlots({ morning_closed: 1, evening_closed: 1 }), []);
});
