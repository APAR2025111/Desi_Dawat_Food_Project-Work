import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_HOLIDAY_SETTINGS,
  createHolidayStore,
  isDateBlockedByHoliday,
  registerHolidayRoutes,
  validateHolidayPayload,
} from "./holidaySettings.js";

test("backend holidayStore defaults cleanly when file does not exist", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "dd-holiday-"));
  const store = createHolidayStore({ filePath: path.join(tmpDir, "holiday-settings.json") });
  const initial = await store.readSettings();
  assert.deepEqual(initial, DEFAULT_HOLIDAY_SETTINGS);
  await fs.rm(tmpDir, { recursive: true, force: true });
});

test("backend holidayStore saves, reloads, and blocks orders inside active holiday range", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "dd-holiday-"));
  const store = createHolidayStore({ filePath: path.join(tmpDir, "holiday-settings.json") });

  const saved = await store.writeSettings({
    enabled: true,
    from_date: "2026-12-23",
    to_date: "2026-12-27",
    cue_en: "Christmas",
    cue_fi: "Joululoma",
  });
  assert.equal(saved.enabled, true);
  assert.equal(saved.from_date, "2026-12-23");
  assert.equal(saved.cue_en, "Christmas");
  assert.ok(saved.updated_at);

  const loaded = await store.readSettings();
  assert.equal(loaded.to_date, "2026-12-27");
  assert.equal(isDateBlockedByHoliday("2026-12-25", loaded), true);
  assert.equal(isDateBlockedByHoliday("2026-12-28", loaded), false);

  const blockedMsg = await store.validateOrderDateNotInHoliday("2026-12-24");
  assert.match(blockedMsg, /Kitchen Closed on 2026-12-24. Reopens 2026-12-28./);
  assert.equal(await store.validateOrderDateNotInHoliday("2026-12-28"), "");

  await fs.rm(tmpDir, { recursive: true, force: true });
});

test("validateHolidayPayload rejects invalid date ranges", () => {
  assert.match(validateHolidayPayload({ enabled: true, from_date: "", to_date: "2026-12-27" }), /required/);
  assert.match(validateHolidayPayload({ enabled: true, from_date: "2026-12-29", to_date: "2026-12-27" }), /on or before/);
  assert.match(validateHolidayPayload({ enabled: false, from_date: "2026-02-30", to_date: "" }), /Invalid from_date/);
});

test("registerHolidayRoutes wires GET /api/holiday-settings and PUT /api/admin/holiday-settings", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "dd-holiday-"));
  const store = createHolidayStore({ filePath: path.join(tmpDir, "holiday-settings.json") });
  const routes = {};
  const mockApp = {
    get(route, ...handlers) { routes[`GET ${route}`] = handlers; },
    put(route, ...handlers) { routes[`PUT ${route}`] = handlers; },
  };
  let adminChecked = false;
  const requireAdmin = (_req, _res, next) => { adminChecked = true; next(); };

  registerHolidayRoutes(mockApp, { requireAdmin, store });

  const makeRes = () => {
    const out = { statusCode: 200, headers: {}, body: null };
    out.setHeader = (k, v) => { out.headers[k] = v; };
    out.status = (code) => { out.statusCode = code; return out; };
    out.json = (data) => { out.body = data; return out; };
    return out;
  };

  // PUT /api/admin/holiday-settings
  const putRes = makeRes();
  const [guard, putHandler] = routes["PUT /api/admin/holiday-settings"];
  await new Promise((resolve) => guard({}, putRes, resolve));
  assert.equal(adminChecked, true);
  await putHandler({ body: { enabled: true, from_date: "2026-12-23", to_date: "2026-12-27", cue_en: "Vacation", cue_fi: "Loma" } }, putRes);
  assert.equal(putRes.statusCode, 200);
  assert.equal(putRes.body.enabled, true);

  // GET /api/holiday-settings
  const getRes = makeRes();
  await routes["GET /api/holiday-settings"][0]({}, getRes);
  assert.equal(getRes.statusCode, 200);
  assert.equal(getRes.headers["Cache-Control"], "no-store");
  assert.equal(getRes.body.from_date, "2026-12-23");

  await fs.rm(tmpDir, { recursive: true, force: true });
});
