import fs from "node:fs";
import { fileURLToPath } from "node:url";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { createHmac } from "node:crypto";

// Use throwaway test-only credentials and import the API without starting its
// production listener. No database calls are made by these routes.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "desi-dawat-test-only-secret";
process.env.ADMIN_USERNAME = "test-admin";
process.env.ADMIN_PASSWORD = "test-password-not-used";
process.env.FRONTEND_ORIGIN = "https://desidawat-test.invalid";
process.env.TRUST_PROXY_HOPS = "0";
const { app, buildCustomerReceiptHtml, buildCustomerReceiptPdf, getProductionConfigErrors, calculateDesiDawatDeliveryQuote, stripeRefundStatus, awardCompletedOrderReward, failStripeOrderAndReleaseOffers } = await import("./server.js");
const { pool } = await import("./db.js");
const { getBirthdayOfferYear, isValidDateOfBirth } = await import("./birthdayOffer.js");

// Existing endpoint fixtures predate reset revocation records. Keep them unrevoked;
// dedicated reminder tests cover the security table and session invalidation.
beforeEach(t => {
  const query = pool.query.bind(pool);
  t.mock.method(pool, "query", (sql, ...args) => sql.includes("FROM customer_session_security") ? Promise.resolve([[]]) : query(sql, ...args));
});
let server;
let baseUrl;

before(async () => {
  server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("admin order endpoints reject requests without a valid session", async () => {
  const response = await fetch(`${baseUrl}/api/admin/orders`);
  assert.equal(response.status, 401);
});

test("CORS allows the local frontend and rejects an unrelated origin", async () => {
  const allowed = await fetch(`${baseUrl}/api/menu`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:5173",
      "Access-Control-Request-Method": "GET",
    },
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173");

  const configured = await fetch(`${baseUrl}/api/menu`, {
    method: "OPTIONS",
    headers: {
      Origin: process.env.FRONTEND_ORIGIN,
      "Access-Control-Request-Method": "GET",
    },
  });
  assert.equal(configured.status, 204);
  assert.equal(configured.headers.get("access-control-allow-origin"), process.env.FRONTEND_ORIGIN);

  const rejected = await fetch(`${baseUrl}/api/menu`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://untrusted.invalid",
      "Access-Control-Request-Method": "GET",
    },
  });
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);
});

test("production configuration rejects unsafe or incomplete deployment settings", () => {
  const valid = {
    NODE_ENV: "production",
    DB_HOST: "127.0.0.1", DB_USER: "app", DB_PASSWORD: "db-secret", DB_NAME: "desi_dawat_menu",
    ADMIN_USERNAME: "restaurant-admin", ADMIN_PASSWORD: `$2b$12$${"a".repeat(53)}`,
    JWT_SECRET: "a-long-unique-random-secret-with-more-than-32-chars",
    FRONTEND_ORIGIN: "https://desidawat.example",
    UPLOAD_DIR: fileURLToPath(new URL("../../runtime-data/uploads", import.meta.url)),
    DOCUMENT_STORAGE_DIR: fileURLToPath(new URL("../../runtime-data/documents", import.meta.url)),
    PORT: "3000", GOOGLE_MAPS_API_KEY: "google-test-key", OPENROUTESERVICE_API_KEY: "ors-test-key",
    STRIPE_SECRET_KEY: "sk_live_example", STRIPE_WEBHOOK_SECRET: "whsec_example",
  };
  assert.deepEqual(getProductionConfigErrors(valid), []);
  assert.ok(getProductionConfigErrors({ ...valid, ADMIN_PASSWORD: "plain-text-password" }).some((error) => error.includes("bcrypt")));
  assert.ok(getProductionConfigErrors({ ...valid, FRONTEND_ORIGIN: "https://desidawat.example/" }).some((error) => error.includes("exact HTTPS origins")));
  assert.ok(getProductionConfigErrors({ ...valid, STRIPE_WEBHOOK_SECRET: "" }).some((error) => error.includes("configured together")));
  assert.ok(getProductionConfigErrors({ ...valid, DOCUMENT_STORAGE_DIR: "private-documents" }).some((error) => error.includes("absolute persistent path")));
});

test("Stripe refund amounts map to partial, full, or no refund states", () => {
  assert.equal(stripeRefundStatus(3, 10), "partially_refunded");
  assert.equal(stripeRefundStatus(10, 10), "refunded");
  assert.equal(stripeRefundStatus(0, 10), null);
  assert.equal(stripeRefundStatus(Number.NaN, 10), null);
});

test("Stripe webhook rejects invalid signatures before payment updates", async (t) => {
  const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_only";
  let databaseCalls = 0;
  t.mock.method(pool, "execute", async () => { databaseCalls += 1; return [[], []]; });
  try {
    const response = await fetch(`${baseUrl}/api/stripe/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=invalid" },
      body: JSON.stringify({ type: "charge.refunded", data: { object: {} } }),
    });
    assert.equal(response.status, 400);
    assert.equal(databaseCalls, 0);
  } finally {
    if (originalSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
  }
});

test("Stripe refund webhook records cumulative partial refunds and full refunds", async (t) => {
  const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const secret = "whsec_refund_test";
  process.env.STRIPE_WEBHOOK_SECRET = secret;
  const updates = [];
  t.mock.method(pool, "execute", async (sql, params) => { updates.push({ sql, params }); return [{ affectedRows: 1 }, []]; });
  const send = async (amountRefunded) => {
    const event = { id: `evt_refund_${amountRefunded}`, type: "charge.refunded", data: { object: {
      id: "ch_test", payment_intent: "pi_test", amount: 2599, amount_refunded: amountRefunded,
    } } };
    const body = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    return fetch(`${baseUrl}/api/stripe/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
      body,
    });
  };
  try {
    assert.equal((await send(500)).status, 200);
    assert.equal((await send(2599)).status, 200);
    assert.equal(updates.length, 4);
    assert.deepEqual([updates[0].params, updates[2].params], [
      ["pi_test", 5, 25.99],
      ["pi_test", 25.99, 25.99],
    ]);
    assert.match(updates[0].sql, /ON DUPLICATE KEY UPDATE/);
    assert.deepEqual([updates[1].params, updates[3].params], [
      [5, 5, "pi_test"],
      [25.99, 25.99, "pi_test"],
    ]);
    assert.match(updates[1].sql, /GREATEST\(refunded_amount/);
    assert.match(updates[0].sql, /stripe_payment_intent_id/);
  } finally {
    if (originalSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
  }
});

test("Stripe Checkout success, delayed failure, and expiry update the matching order", async (t) => {
  const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const originalKey = process.env.STRIPE_SECRET_KEY;
  const secret = "whsec_lifecycle_test";
  process.env.STRIPE_WEBHOOK_SECRET = secret;
  process.env.STRIPE_SECRET_KEY = "sk_test_lifecycle";
  const updates = [];
  t.mock.method(pool, "execute", async (sql, params) => { updates.push({ sql, params }); return [{ affectedRows: 1 }, []]; });
  t.mock.method(pool, "getConnection", async () => ({
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async execute(sql, params) {
      if (sql.startsWith("SELECT customer_id FROM customer_orders")) return [[{ customer_id: null }]];
      if (sql.includes("SELECT customer_id, payment_status")) return [[{ customer_id: null, payment_status: "pending" }]];
      if (sql.includes("SELECT * FROM stripe_offer_reservations")) return [[]];
      updates.push({ sql, params }); return [{ affectedRows: 1 }];
    },
  }));
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    if (String(input).startsWith("https://api.stripe.com/")) {
      return new Response(JSON.stringify({
        id: "cs_test_lifecycle",
        metadata: { order_id: "42", accepted: "true", selected_payment_method: "card" },
        payment_intent: { id: "pi_lifecycle", payment_method: { type: "card", card: { brand: "visa", last4: "4242" } } },
      }), { status: 200 });
    }
    return originalFetch(input, init);
  });
  const send = async (type, object) => {
    const body = JSON.stringify({ id: `evt_${type}`, type, data: { object } });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    return fetch(`${baseUrl}/api/stripe/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
      body,
    });
  };
  try {
    const paid = await send("checkout.session.completed", {
      id: "cs_test_lifecycle", payment_status: "paid", payment_intent: "pi_lifecycle",
      metadata: { order_id: "42", accepted: "true" },
    });
    const failed = await send("checkout.session.async_payment_failed", {
      id: "cs_test_failed", metadata: { order_id: "43" },
    });
    const expired = await send("checkout.session.expired", {
      id: "cs_test_expired", metadata: { order_id: "44" },
    });
    assert.deepEqual([paid.status, failed.status, expired.status], [200, 200, 200]);
    assert.match(updates[0].sql, /stripe_payment_intent_id = COALESCE/);
    assert.doesNotMatch(updates[0].sql, /order_status\s*=/i, "successful payment does not replace the restaurant's order workflow status");
    assert.deepEqual(updates[0].params, ["pi_lifecycle", "visa", "4242", 42, "cs_test_lifecycle"]);
    const failedUpdate = updates.find(x => x.params[0] === "failed");
    const expiredUpdate = updates.find(x => x.params[0] === "expired");
    assert.match(failedUpdate.sql, /payment_status = \?/);
    assert.deepEqual(failedUpdate.params, ["failed", 43, "cs_test_failed"]);
    assert.deepEqual(expiredUpdate.params, ["expired", 44, "cs_test_expired"]);
  } finally {
    if (originalSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
    if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalKey;
  }
});

test("delivery quote uses Google Routes first and preserves the existing fee rules", async (t) => {
  const oldGoogleKey = process.env.GOOGLE_MAPS_API_KEY;
  const oldOrsKey = process.env.OPENROUTESERVICE_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "google-test-key";
  process.env.OPENROUTESERVICE_API_KEY = "ors-test-key";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls += 1;
    assert.equal(String(url), "https://routes.googleapis.com/directions/v2:computeRoutes");
    assert.equal(options.headers["X-Goog-Api-Key"], "google-test-key");
    assert.equal(options.headers["X-Goog-FieldMask"], "routes.distanceMeters");
    const body = JSON.parse(options.body);
    assert.match(body.origin.address, /Lidl Pateniemi/);
    assert.match(body.destination.address, /Oulu, Finland/);
    return new Response(JSON.stringify({ routes: [{ distanceMeters: 2500 }] }), { status: 200 });
  });
  try {
    const quote = await calculateDesiDawatDeliveryQuote("Pateniementie 59, Oulu", 10);
    assert.equal(calls, 1);
    assert.equal(quote.delivery_charge, 2);
    assert.equal(quote.total_amount, 12);
  } finally {
    if (oldGoogleKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = oldGoogleKey;
    if (oldOrsKey === undefined) delete process.env.OPENROUTESERVICE_API_KEY;
    else process.env.OPENROUTESERVICE_API_KEY = oldOrsKey;
  }
});

test("delivery quote falls back to openrouteservice when Google Routes is unavailable", async (t) => {
  const oldGoogleKey = process.env.GOOGLE_MAPS_API_KEY;
  const oldOrsKey = process.env.OPENROUTESERVICE_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "google-test-key";
  process.env.OPENROUTESERVICE_API_KEY = "ors-test-key";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const parsedUrl = new URL(String(url));
    calls.push(parsedUrl.toString());
    if (parsedUrl.hostname === "routes.googleapis.com") {
      return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
    }
    if (parsedUrl.pathname === "/pelias/v1/search") {
      return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [25.5, 65.1] } }] }), { status: 200 });
    }
    assert.equal(parsedUrl.pathname, "/openrouteservice/v2/directions/driving-car");
    return new Response(JSON.stringify({ routes: [{ summary: { distance: 9000 } }] }), { status: 200 });
  });
  try {
    const quote = await calculateDesiDawatDeliveryQuote("Pateniementie 59, Oulu", 20);
    assert.equal(calls.length, 4);
    assert.equal(calls[0], "https://routes.googleapis.com/directions/v2:computeRoutes");
    assert.equal(quote.delivery_charge, 6);
    assert.equal(quote.total_amount, 26);
  } finally {
    if (oldGoogleKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = oldGoogleKey;
    if (oldOrsKey === undefined) delete process.env.OPENROUTESERVICE_API_KEY;
    else process.env.OPENROUTESERVICE_API_KEY = oldOrsKey;
  }
});

test("order endpoint rejects malformed customer input before accessing the database", async () => {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer_name: 42,
      customer_phone: "not a phone",
      order_type: "delivery",
      payment_method: "pay_on_delivery",
      items: [{ item_id: 1, quantity: 1 }],
    }),
  });
  assert.equal(response.status, 400);
});

test("order endpoint requires a preferred time before saving", async () => {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer_name: "Test Customer",
      customer_phone: "+358401234567",
      order_type: "takeaway",
      payment_method: "pay_on_delivery",
      items: [{ item_id: 1, quantity: 1 }],
    }),
  });
  assert.equal(response.status, 400);
});

test("checkout saves only a verified account ID and leaves guest orders unlinked without issuing rewards", async (t) => {
  const savedCustomerIds = [];
  let guestProfileWrites = 0;
  let rollbacks = 0;
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() { rollbacks += 1; },
    release() {},
    async execute(sql, params) {
      if (sql.startsWith("SELECT customer_id, signup_offer_used_at")) {
        assert.match(sql, /is_registered = TRUE/);
        return [params[0] === 42 ? [{ customer_id: 42 }] : []];
      }
      if (sql.startsWith("INSERT INTO customers")) {
        guestProfileWrites += 1;
        assert.equal(params[2], "358401234567");
        return [{}];
      }
      if (sql.includes("FROM menu_items")) {
        return [[{ item_id: 1, item_name: "Aloo Paratha", price_eur: 33.99 }]];
      }
      if (sql.startsWith("INSERT INTO customer_orders")) {
        assert.match(sql, /\(customer_id, customer_name, customer_phone/);
        savedCustomerIds.push(params[0]);
        return [{ insertId: savedCustomerIds.length }];
      }
      assert.match(sql, /^INSERT INTO customer_order_items/);
      return [{}];
    },
  };
  t.mock.method(pool, "query", async () => [[]]);
  t.mock.method(pool, "getConnection", async () => connection);

  const order = {
    customer_id: 999,
    customer_name: "Test Customer",
    customer_phone: "+358401234567",
    order_type: "takeaway",
    payment_method: "pay_on_delivery",
    preferred_time: "19:00",
    items: [{ item_id: 1, quantity: 1 }],
  };
  const submit = (token) => fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(order),
  });
  const sign = (payload, options) => jwt.sign(payload, process.env.JWT_SECRET, options);

  assert.equal((await submit(sign({ role: "customer", customer_id: 42 }))).status, 201);
  const guestResponse = await submit();
  assert.equal(guestResponse.status, 201);
  const guestConfirmation = await guestResponse.json();
  const capability = jwt.verify(guestConfirmation.confirmation_token, process.env.JWT_SECRET);
  assert.equal(capability.purpose, "order-confirmation");
  assert.equal(capability.orderId, guestConfirmation.order_id);
  assert.equal(capability.exp - capability.iat, 30 * 24 * 60 * 60);
  assert.equal((await submit(sign({ role: "customer", customer_id: 42 }, { expiresIn: -1 }))).status, 401);
  assert.equal((await submit(sign({ role: "customer", customer_id: 999 }))).status, 401);
  assert.equal((await submit(sign({ role: "admin" }))).status, 403);
  assert.deepEqual(savedCustomerIds, [42, null]);
  assert.equal(guestProfileWrites, 1);
  assert.equal(rollbacks, 1);
});

test("My Orders requires a customer session and scopes history to that account", async (t) => {
  const accountIds = [];
  const ownOrder = { order_id: 123, order_type: "takeaway", order_status: "pending", total_amount: "12.00" };
  t.mock.method(pool, "execute", async (sql, params) => {
    assert.match(sql, /c\.customer_id = o\.customer_id AND c\.is_registered = TRUE/);
    assert.match(sql, /WHERE o\.customer_id = \?/);
    assert.match(sql, /ORDER BY o\.created_at DESC, o\.order_id DESC/);
    accountIds.push(params[0]);
    return [params[0] === 42 ? [ownOrder] : []];
  });

  const history = (token) => fetch(`${baseUrl}/api/customer/orders?customer_id=42`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const sign = (payload, options) => jwt.sign(payload, process.env.JWT_SECRET, options);

  assert.equal((await history()).status, 401);
  assert.equal((await history(sign({ role: "admin" }))).status, 403);
  assert.equal((await history(sign({ role: "customer", customer_id: 42 }, { expiresIn: -1 }))).status, 401);

  const own = await history(sign({ role: "customer", customer_id: 42 }));
  assert.equal(own.status, 200);
  assert.equal(own.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await own.json(), { orders: [ownOrder] });

  const other = await history(sign({ role: "customer", customer_id: 99 }));
  assert.equal(other.status, 200);
  assert.deepEqual(await other.json(), { orders: [] });
  assert.deepEqual(accountIds, [42, 99]);
});

test("birthday week uses Helsinki time across New Year and observes leap-day birthdays", () => {
  const now = new Date("2025-12-28T22:00:00Z");
  assert.equal(getBirthdayOfferYear({ date_of_birth: "1990-01-01" }, now), 2026);
  assert.equal(getBirthdayOfferYear({ date_of_birth: "1990-01-01", birthday_offer_used_year: 2026 }, now), null);
  assert.equal(getBirthdayOfferYear({ date_of_birth: "1990-01-01" }, new Date(now - 1)), null);
  assert.equal(getBirthdayOfferYear({ date_of_birth: "1992-02-29" }, new Date("2025-02-24T12:00:00Z")), 2025);
  assert.equal(isValidDateOfBirth("1990-02-29", now), false);
  assert.equal(isValidDateOfBirth("2026-01-01", now), false);
});

test("a customer can save their birth date once and retry the same request", async (t) => {
  let saved = null;
  t.mock.method(pool, "execute", async (sql, params) => {
    if (sql.startsWith("UPDATE customers")) {
      assert.match(sql, /WHERE customer_id = \? AND is_registered = TRUE AND date_of_birth IS NULL/);
      assert.equal(params[1], 42);
      if (saved) return [{ affectedRows: 0 }];
      saved = params[0];
      return [{ affectedRows: 1 }];
    }
    assert.deepEqual(params, [42]);
    return [[{ date_of_birth: saved, birthday_offer_used_year: null }]];
  });
  const token = jwt.sign({ role: "customer", customer_id: 42 }, process.env.JWT_SECRET);
  const save = (date, session) => fetch(`${baseUrl}/api/customer/date-of-birth`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(session ? { Authorization: `Bearer ${session}` } : {}) },
    body: JSON.stringify({ date_of_birth: date, customer_id: 99 }),
  });
  assert.equal((await save("1990-01-01")).status, 401);
  assert.equal((await save("1990-02-29", token)).status, 400);
  assert.equal((await save("1990-01-01", token)).status, 200);
  assert.equal((await save("1990-01-01", token)).status, 200);
  assert.equal((await save("1990-01-02", token)).status, 409);
  assert.equal(saved, "1990-01-01");
});

test("birthday and sign-up offers discount food once and reject stale checkout", async (t) => {
  let redeemed = false;
  let redemptionWrites = 0;
  let failOrderItem = false;
  let birthday = null;
  let birthdayUsedYear = null;
  const totals = [];
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params) {
      if (sql.startsWith("SELECT customer_id, signup_offer_used_at,")) {
        assert.match(sql, /FOR UPDATE/);
        return [[{
          customer_id: 42, signup_offer_used_at: redeemed ? new Date() : null,
          date_of_birth: birthday, birthday_offer_used_year: birthdayUsedYear,
        }]];
      }
      if (sql.includes("FROM menu_items")) {
        return [[{ item_id: 1, item_name: "Test dish", price_eur: "12.55" }]];
      }
      if (sql.startsWith("INSERT INTO customer_orders")) {
        // The order insert includes preferred_date before preferred_time.
        totals.push(params.slice(10, 13));
        return [{ insertId: totals.length }];
      }
      if (sql.startsWith("UPDATE customers SET signup_offer_used_at")) {
        assert.deepEqual(params, [42]);
        redeemed = true;
        redemptionWrites += 1;
      } else if (sql.startsWith("UPDATE customers SET birthday_offer_used_year")) {
        assert.equal(params[1], 42);
        birthdayUsedYear = params[0];
      } else {
        assert.match(sql, /^INSERT INTO customer_order_items/);
        if (failOrderItem) throw new Error("Simulated order item failure");
      }
      return [{}];
    },
  };
  t.mock.method(pool, "query", async () => [[]]);
  t.mock.method(pool, "getConnection", async () => connection);
  const customerToken = jwt.sign({ role: "customer", customer_id: 42 }, process.env.JWT_SECRET);
  const submit = (token, applySignupOffer, applyBirthdayOffer) => fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      customer_name: "Test Customer",
      customer_phone: "+358401234567",
      order_type: "takeaway",
      payment_method: "pay_on_delivery",
      preferred_time: "19:00",
      apply_signup_offer: applySignupOffer,
      apply_birthday_offer: applyBirthdayOffer,
      items: [{ item_id: 1, quantity: 1 }],
    }),
  });

  assert.equal((await submit(null, true)).status, 403);
  assert.equal((await submit(null, false, true)).status, 403);
  failOrderItem = true;
  assert.equal((await submit(customerToken, true)).status, 500);
  assert.equal(redeemed, false);

  failOrderItem = false;
  const first = await submit(customerToken, true);
  assert.equal(first.status, 201);
  const order = await first.json();
  assert.deepEqual([order.food_subtotal, order.discount_amount, order.total_amount], [12.55, 1.26, 11.29]);

  const stale = await submit(customerToken, true);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, "SIGNUP_OFFER_UNAVAILABLE");
  assert.equal((await submit(customerToken, false)).status, 201);
  assert.deepEqual(totals, [[10, 1.26, 11.29], [10, 1.26, 11.29], [0, 0, 12.55]]);
  assert.equal(redemptionWrites, 1);

  redeemed = false;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Helsinki" });
  birthday = `1992-${today.slice(5)}`;
  // A valid birthday on file should not block checkout when the offer is not selected.
  assert.equal((await submit(customerToken, false, false)).status, 201);
  const birthdayOrder = await submit(customerToken, true, true);
  assert.equal(birthdayOrder.status, 201);
  assert.equal((await birthdayOrder.json()).discount_amount, 1.26);
  assert.equal(birthdayUsedYear, Number(today.slice(0, 4)));
  assert.equal(redeemed, false);
  assert.equal((await submit(customerToken, false, true)).status, 409);
});

test("customer receipt endpoint rejects invalid or mismatched order tokens", async () => {
  const invalid = await fetch(`${baseUrl}/api/orders/1/receipt?token=invalid`);
  assert.equal(invalid.status, 401);

  const token = jwt.sign({ orderId: 1, purpose: "customer-receipt" }, process.env.JWT_SECRET);
  const mismatched = await fetch(`${baseUrl}/api/orders/2/receipt?token=${encodeURIComponent(token)}`);
  assert.equal(mismatched.status, 403);
});

test("customer receipt is a two-page PDF with all three Admin payment methods", async () => {
  const pdf = await buildCustomerReceiptPdf({
    total_amount: 11.49,
    delivery_charge: 3.5,
    discount_amount: 0,
    order_type: "delivery",
    customer_name: "Test Customer",
    customer_phone: "+358401234567",
    delivery_address: "Pateniementie 59, Oulu",
    preferred_time: "19:00:00",
    customer_notes: null,
    order_status: "confirmed",
    created_at: new Date("2026-10-25T15:00:00Z"),
  }, [{ item_name: "Aloo Paratha", quantity: 2, unit_price: 3.99, line_total: 7.98 }], 4);
  const pdfText = pdf.toString("latin1");

  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.equal((pdfText.match(/\/Type \/Page\b/g) || []).length, 2);
  assert.ok((pdfText.match(/\/Subtype \/Image/g) || []).length >= 2, "the PDF embeds both the restaurant logo and MobilePay QR");
  assert.ok(pdf.length > 100_000, "the PDF includes the embedded receipt images");
});

test("admin sign-in throttles repeated invalid credentials", async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "wrong-user", password: "wrong-password" }),
    });
    assert.equal(response.status, 401);
  }

  const limited = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "wrong-user", password: "wrong-password" }),
  });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
});

test("admin uploads reject SVG and spoofed images even when authenticated", async () => {
  const token = jwt.sign({ role: "admin", username: "test-admin" }, process.env.JWT_SECRET);
  const form = new FormData();
  form.append("image", new Blob(["<svg></svg>"], { type: "image/svg+xml" }), "payload.svg");
  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /JPG, PNG, or WebP/);

  const spoofedForm = new FormData();
  spoofedForm.append("image", new Blob(["not a real image"], { type: "image/png" }), "fake.png");
  const spoofedResponse = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: spoofedForm,
  });
  assert.equal(spoofedResponse.status, 400);
  assert.match((await spoofedResponse.json()).error, /not a valid/);
});

test("inventory API rejects categories that do not match the MySQL enum", async () => {
  const token = jwt.sign({ role: "admin", username: "test-admin" }, process.env.JWT_SECRET);
  const response = await fetch(`${baseUrl}/api/admin/inventory`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ item_name: "Test item", item_category: "unknown" }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /packing materials or food items/i);
});

test("inventory API rejects an unknown storage zone for a new food item", async () => {
  const token = jwt.sign({ role: "admin", username: "test-admin" }, process.env.JWT_SECRET);
  const response = await fetch(`${baseUrl}/api/admin/inventory`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ item_name: "Test item", item_category: "food_item", storage_zone: "pantry" }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /fridge or freezer/i);
});

test("inventory API rejects an unknown storage zone when editing an item", async () => {
  const token = jwt.sign({ role: "admin", username: "test-admin" }, process.env.JWT_SECRET);
  const response = await fetch(`${baseUrl}/api/admin/inventory/1`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ item_category: "food_item", storage_zone: "warm" }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /fridge or freezer/i);
});


const completedRewardOrder = {
  order_id: 501, customer_id: 42, is_registered: 1, order_status: "completed",
  payment_method: "pay_on_delivery", payment_status: "pending",
  total_amount: 35, delivery_charge: 3, discount_amount: 0,
  surprise_reward_processed_at: null,
};
function rewardConnection({ slot = "percent", existing = false } = {}) {
  const writes = [];
  return {
    writes,
    async execute(sql, params) {
      writes.push({ sql, params });
      if (sql.startsWith("SELECT reward_id FROM")) return [existing ? [{ reward_id: 9 }] : []];
      if (sql.includes("INSERT INTO customer_surprise_rewards")) return [{ insertId: 9 }];
      if (sql.includes("SELECT reward_id, sequence_position")) return [[{ reward_id: 9, reward_type: slot }]];
      return [{ affectedRows: 1 }];
    },
    async query(sql) {
      if (sql.includes("FROM surprise_reward_settings")) return [[{
        validity_days: 15, cycle_config: Array.from({ length: 15 }, () => slot === "percent" ? { type: "percent", min: 2, max: 2 } : { type: "addon" }),
      }]];
      if (sql.includes("FROM surprise_reward_state")) return [[{ qualifying_order_count: 0 }]];
      if (sql.includes("JOIN surprise_reward_addon_items")) return [[]];
      throw new Error(`Unexpected reward query: ${sql}`);
    },
  };
}
test("pending, cancelled, and unpaid Stripe orders do not earn rewards", async () => {
  for (const change of [{ order_status: "pending" }, { order_status: "cancelled" }, { payment_method: "stripe", payment_status: "pending" }, { payment_method: "stripe", payment_status: "failed" }, { payment_method: "stripe", payment_status: "expired" }]) {
    const connection = rewardConnection();
    assert.equal(await awardCompletedOrderReward(connection, { ...completedRewardOrder, ...change }), null);
    assert.equal(connection.writes.length, 0);
  }
});
test("completed qualifying orders earn a single reward, including paid Stripe orders", async () => {
  for (const payment of [{}, { payment_method: "stripe", payment_status: "paid" }]) {
    const connection = rewardConnection();
    const reward = await awardCompletedOrderReward(connection, { ...completedRewardOrder, ...payment });
    assert.equal(reward.reward_id, 9);
    assert.equal(connection.writes.filter(x => x.sql.includes("INSERT INTO customer_surprise_rewards")).length, 1);
    assert.deepEqual(connection.writes.find(x => x.sql.startsWith("UPDATE surprise_reward_state")).params, [1]);
    assert.ok(connection.writes.some(x => x.sql.includes("surprise_reward_processed_at")));
  }
});
test("repeated completion and historical rewards do not advance the cycle again", async () => {
  const processed = rewardConnection();
  await awardCompletedOrderReward(processed, { ...completedRewardOrder, surprise_reward_processed_at: "2026-12-09" });
  assert.equal(processed.writes.length, 0);
  const historical = rewardConnection({ existing: true });
  await awardCompletedOrderReward(historical, completedRewardOrder);
  assert.equal(historical.writes.filter(x => x.sql.startsWith("UPDATE surprise_reward_state")).length, 0);
});
test("guests and food subtotals of exactly EUR30 do not earn rewards", async () => {
  for (const change of [{ customer_id: null, is_registered: 0 }, { total_amount: 33 }]) {
    const connection = rewardConnection();
    assert.equal(await awardCompletedOrderReward(connection, { ...completedRewardOrder, ...change }), null);
    assert.ok(!connection.writes.some(x => x.sql.includes("INSERT INTO customer_surprise_rewards")));
  }
});
test("empty add-on slots are processed once without duplicate cycle advancement", async () => {
  const connection = rewardConnection({ slot: "addon" });
  assert.equal(await awardCompletedOrderReward(connection, completedRewardOrder), null);
  assert.ok(connection.writes.some(x => x.sql.includes("surprise_reward_processed_at")));
  assert.ok(!connection.writes.some(x => x.sql.includes("INSERT INTO customer_surprise_rewards")));
});
test("order completion refuses unpaid Stripe and preserves completion if rewards fail", async (t) => {
  for (const unpaid of [true, false]) {
    let committed = false, rolledBack = false, locked = false;
    const connection = {
      async beginTransaction() {}, async commit() { committed = true; },
      async rollback() { rolledBack = true; }, release() {},
      async execute(sql) {
        if (sql.includes("SELECT o.*")) { locked = sql.includes("FOR UPDATE"); return [[{ ...completedRewardOrder, order_status: "pending", payment_method: "stripe", payment_status: unpaid ? "pending" : "paid" }]]; }
        if (sql.startsWith("SELECT reward_id FROM")) return [[]];
        return [{ affectedRows: 1 }];
      },
      async query() { throw new Error("Simulated reward failure"); },
    };
    const mock = t.mock.method(pool, "getConnection", async () => connection);
    const response = await fetch(`${baseUrl}/api/admin/orders/501/status`, {
      method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt.sign({ role: "admin" }, process.env.JWT_SECRET)}` },
      body: JSON.stringify({ order_status: "completed" }),
    });
    assert.equal(response.status, unpaid ? 409 : 200);
    assert.equal(locked, true); assert.equal(rolledBack, true); assert.equal(committed, !unpaid);
    mock.mock.restore();
  }
});
test("legacy unearned coupons are filtered from available rewards and checked at redemption", async (t) => {
  t.mock.method(pool, "execute", async (sql) => {
    assert.match(sql, /qualifying_order.order_status = 'completed'/);
    assert.match(sql, /qualifying_order.payment_status = 'paid'/);
    return [[]];
  });
  const response = await fetch(`${baseUrl}/api/customer/surprise-rewards`, {
    headers: { Authorization: `Bearer ${jwt.sign({ role: "customer", customer_id: 42 }, process.env.JWT_SECRET)}` },
  });
  assert.equal(response.status, 200);
  const connection = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async execute(sql) {
      if (sql.startsWith("SELECT customer_id, signup_offer_used_at")) return [[{ customer_id: 42, signup_offer_used_at: null }]];
      if (sql.includes("FROM customer_surprise_rewards AS r")) {
        assert.match(sql, /qualifying.order_status = 'completed'/);
        assert.match(sql, /qualifying.payment_status = 'paid'/);
        return [[]];
      }
      throw new Error("Unearned reward must be rejected before order writes");
    },
  };
  t.mock.method(pool, "query", async () => [[]]);
  t.mock.method(pool, "getConnection", async () => connection);
  const redemption = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt.sign({ role: "customer", customer_id: 42 }, process.env.JWT_SECRET)}` },
    body: JSON.stringify({ customer_name: "Test Customer", customer_phone: "+358401234567", order_type: "takeaway", payment_method: "pay_on_delivery", preferred_time: "19:00", apply_surprise_reward_id: 9, items: [{ item_id: 1, quantity: 1 }] }),
  });
  assert.equal(redemption.status, 409);
  assert.equal((await redemption.json()).code, "SURPRISE_REWARD_UNAVAILABLE");
});


test("failed and expired checkouts restore only their own offer once", async (t) => {
  for (const offerType of ["signup", "birthday", "surprise"]) {
    let status = "pending", released = false, committed = 0;
    const writes = [];
    const connection = {
      async beginTransaction() {}, async commit() { committed++; }, async rollback() {}, release() {},
      async execute(sql, params) {
        if (sql.startsWith("SELECT customer_id FROM customer_orders")) return [[{ customer_id: 42 }]];
        if (sql.startsWith("SELECT customer_id FROM customers")) { assert.match(sql, /FOR UPDATE/); return [[{ customer_id: 42 }]]; }
        if (sql.includes("SELECT customer_id, payment_status")) return [[{ customer_id: 42, payment_status: status }]];
        if (sql.includes("SELECT * FROM stripe_offer_reservations")) return [released ? [] : [{ customer_id: 42, offer_type: offerType, birthday_offer_year: 2026, previous_birthday_offer_year: 2025, reward_id: 9, reserved_at: "2026-12-09 12:00:00" }]];
        writes.push({ sql, params });
        if (sql.startsWith("UPDATE stripe_offer_reservations")) released = true;
        if (sql.startsWith("UPDATE customer_orders")) status = params[0];
        return [{ affectedRows: 1 }];
      },
    };
    const mock = t.mock.method(pool, "getConnection", async () => connection);
    await failStripeOrderAndReleaseOffers(501, "cs_test_offer", "expired");
    await failStripeOrderAndReleaseOffers(501, "cs_test_offer", "expired");
    assert.equal(committed, 1);
    const restores = writes.filter(x => x.sql.startsWith("UPDATE customers") || x.sql.startsWith("UPDATE customer_surprise_rewards"));
    assert.equal(restores.length, 1);
    if (offerType === "signup") assert.deepEqual(restores[0].params, [42]);
    if (offerType === "birthday") assert.deepEqual(restores[0].params, [2025, 42, 2026]);
    if (offerType === "surprise") {
      assert.deepEqual(restores[0].params.slice(1), [9, 42, 501]);
      assert.match(restores[0].sql, /TIMESTAMPDIFF/, "restore coupon time spent reserved");
      assert.match(restores[0].sql, /redemption_order_id = \?/);
    }
    mock.mock.restore();
  }
});
test("late failure events cannot release an offer from a paid or unrelated checkout", async (t) => {
  for (const paymentStatus of ["paid", "refunded", "partially_refunded", null]) {
    const connection = {
      async beginTransaction() {}, async commit() { assert.fail("must not commit"); }, async rollback() {}, release() {},
      async execute(sql) {
        if (sql.startsWith("SELECT customer_id FROM customer_orders")) return [paymentStatus ? [{ customer_id: null }] : []];
        if (sql.includes("SELECT customer_id, payment_status")) return [[{ payment_status: paymentStatus }]];
        assert.fail("A settled or unrelated order must not release offers");
      },
    };
    const mock = t.mock.method(pool, "getConnection", async () => connection);
    await failStripeOrderAndReleaseOffers(501, "cs_test_offer", "failed");
    mock.mock.restore();
  }
});
test("offer restoration rolls back cancellation when a database write fails", async (t) => {
  let rolledBack = false, committed = false;
  t.mock.method(pool, "getConnection", async () => ({
    async beginTransaction() {}, async commit() { committed = true; }, async rollback() { rolledBack = true; }, release() {},
    async execute(sql) {
      if (sql.startsWith("SELECT customer_id FROM customer_orders")) return [[{ customer_id: 42 }]];
      if (sql.startsWith("SELECT customer_id FROM customers")) return [[{ customer_id: 42 }]];
      if (sql.includes("SELECT customer_id, payment_status")) return [[{ customer_id: 42, payment_status: "pending" }]];
      if (sql.includes("SELECT * FROM stripe_offer_reservations")) return [[{ offer_type: "signup", customer_id: 42 }]];
      throw new Error("Simulated restoration failure");
    },
  }));
  await assert.rejects(failStripeOrderAndReleaseOffers(501, "cs_test_offer", "failed"), /Simulated restoration failure/);
  assert.equal(rolledBack, true); assert.equal(committed, false);
});
test("Stripe checkout records ownership of signup, birthday and surprise offers", async (t) => {
  const originalKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "sk_test_offer_reservation";
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => String(url).startsWith("https://api.stripe.com/")
    ? new Response(JSON.stringify({ id: "cs_test_reservation", url: "https://checkout.stripe.com/test" }), { status: 200 })
    : originalFetch(url, options));
  t.mock.method(pool, "query", async () => [[]]);
  try {
    for (const offer of ["signup", "birthday", "surprise"]) {
      let reservation;
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Helsinki" });
      const connection = {
        async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
        async execute(sql, params) {
          if (sql.startsWith("SELECT customer_id, signup_offer_used_at")) return [[{ customer_id: 42, signup_offer_used_at: null, date_of_birth: `1992-${today.slice(5)}`, birthday_offer_used_year: null }]];
          if (sql.includes("FROM customer_surprise_rewards AS r")) return [[{ reward_id: 9, reward_type: "percent", reward_value: 5 }]];
          if (sql.includes("FROM menu_items")) return [[{ item_id: 1, item_name: "Test dish", price_eur: 40 }]];
          if (sql.startsWith("INSERT INTO customer_orders")) return [{ insertId: 501 }];
          if (sql.includes("INSERT INTO stripe_offer_reservations")) reservation = params;
          return [{ affectedRows: 1 }];
        },
      };
      const mock = t.mock.method(pool, "getConnection", async () => connection);
      const response = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID(), Authorization: `Bearer ${jwt.sign({ role: "customer", customer_id: 42 }, process.env.JWT_SECRET)}` },
        body: JSON.stringify({ customer_name: "Test Customer", customer_phone: "+358401234567", order_type: "takeaway", preferred_time: "19:00", payment_method: "stripe", stripe_payment_method: "card", apply_signup_offer: offer === "signup", apply_birthday_offer: offer === "birthday", ...(offer === "surprise" ? { apply_surprise_reward_id: 9 } : {}), items: [{ item_id: 1, quantity: 1 }] }),
      });
      assert.equal(response.status, 201, JSON.stringify(await response.json()));
      assert.deepEqual(reservation.slice(0, 3), [501, 42, offer]);
      assert.equal(reservation[5], offer === "surprise" ? 9 : null);
      mock.mock.restore();
    }
  } finally {
    if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalKey;
  }
});


test("receipts embed backend assets without accessing a frontend deployment", async (t) => {
  const readFile = fs.readFileSync, exists = fs.existsSync;
  const assertBackendOnly = value => {
    assert.doesNotMatch(String(value), /[/\\]frontend[/\\]/, "receipt assets must not depend on frontend files");
  };
  t.mock.method(fs, "readFileSync", (file, ...args) => { assertBackendOnly(file); return readFile(file, ...args); });
  t.mock.method(fs, "existsSync", file => { assertBackendOnly(file); return exists(file); });
  const order = { total_amount: 7.98, order_type: "takeaway", payment_method: "mobile_scan_pay", customer_name: "Test Customer", customer_phone: "+358401234567", preferred_time: "19:00", created_at: new Date("2026-12-09T15:00:00Z") };
  const items = [{ item_name: "Puri", quantity: 2, unit_price: 3.99, line_total: 7.98 }];
  const html = buildCustomerReceiptHtml(order, items, 1);
  for (const name of ["LOGO.jpeg", "Mobile_Pay_QR.jpeg"]) {
    const bytes = readFile(new URL(`../assets/receipts/${name}`, import.meta.url));
    assert.ok(html.includes(`data:image/jpeg;base64,${bytes.toString("base64")}`));
  }
  const pdf = await buildCustomerReceiptPdf(order, items, 1);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok((pdf.toString("latin1").match(/\/Subtype \/Image/g) || []).length >= 2);
});


test("confirmation requires an order capability or matching account without disclosing admin fields", async (t) => {
 let calls = 0;
 t.mock.method(pool, "execute", async (sql, params) => {
  calls++;
  if (sql.includes("FROM customer_orders AS o")) {
   assert.doesNotMatch(sql, /admin_remark|password_hash|login_email/);
   if (params.length === 2) { assert.match(sql, /o.customer_id = \?/); assert.match(sql, /c.is_registered = TRUE/); if(params[1] !== 42) return [[]]; }
   return [params[0] === 123 ? [{ order_id:123, customer_name:"Test Customer", customer_phone:"123", payment_method:"stripe",payment_status:"paid",order_status:"confirmed",receipt_number:7,total_amount:"12.00",discount_amount:"1.00",delivery_charge:"0.00",admin_remark:"PRIVATE",password_hash:"PRIVATE" }] : []];
  }
  assert.match(sql,/FROM customer_order_items/);
  return [[{item_name:"Test dish",quantity:1,unit_price:"13.00",line_total:"13.00"}]];
 });
 const sign=(payload,options={})=>jwt.sign(payload,process.env.JWT_SECRET,{expiresIn:"30d",...options});
 const get=(token,id=123)=>fetch(`${baseUrl}/api/orders/${id}/confirmation`,{headers:token?{Authorization:`Bearer ${token}`}:{}});
 assert.equal((await get()).status,401);
 assert.equal((await get("forged-token")).status,401);
 assert.equal((await get(sign({purpose:"order-confirmation",orderId:123},{expiresIn:-1}))).status,401);
 for(const payload of [{purpose:"order-confirmation",orderId:124},{purpose:"customer-receipt",orderId:123},{role:"admin"}]) assert.equal((await get(sign(payload))).status,403);
 assert.equal(calls,0);
 assert.equal((await get(sign({role:"customer",customer_id:99}))).status,404);
 for(const token of [sign({purpose:"order-confirmation",orderId:123}),sign({role:"customer",customer_id:42})]) {
  const response=await get(token);assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"private, no-store");
  const data=await response.json();assert.equal(data.customerName,"Test Customer");assert.equal(data.items[0].name,"Test dish");assert.equal(data.subtotal,13);assert.equal(data.accepted,true);assert.equal(jwt.verify(data.receiptToken,process.env.JWT_SECRET).orderId,123);assert.equal(JSON.stringify(data).includes("PRIVATE"),false);
 }
 assert.equal((await get(sign({purpose:"order-confirmation",orderId:999}),999)).status,404);
});


test("registration keeps matching guest profiles and orders separate", async (t) => {
  const writes = [];
  const connection = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async execute(sql, params) {
      if (sql.includes("WHERE login_email")) return [[]];
      if (sql.includes("SELECT customer_id, is_registered")) {
        assert.match(sql, /phone_normalized IN \(\?, \?\) AND is_registered = TRUE/);
        assert.deepEqual(params, ["358401234567", "account:358401234567"]);
        return [[]]; // Existing guest profile is deliberately not selected or upgraded.
      }
      assert.match(sql, /INSERT INTO customers/);
      assert.equal(params[2], "account:358401234567");
      assert.equal(params[1], "+358401234567");
      assert.notEqual(params[5], "test-password");
      writes.push(sql);
      return [{insertId: 99}];
    }
  };
  t.mock.method(pool, "getConnection", async () => connection);
  const response = await fetch(`${baseUrl}/api/customer-auth/register`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customer_name:"Test Customer",customer_phone:"+358401234567",email:"new@example.test",password:"test-password",customer_id:42})});
  assert.equal(response.status,201);
  assert.equal((await response.json()).customer.customer_id,99);
  assert.equal(writes.length,1);
  assert.ok(writes.every(sql=>!sql.includes("UPDATE")));
});

test("registration cannot replace an existing registered phone identity", async (t) => {
  let rolledBack = false;
  t.mock.method(pool,"getConnection",async()=>({
    async beginTransaction(){},async rollback(){rolledBack=true;},release(){},
    async execute(sql){
      if(sql.includes("WHERE login_email"))return [[]];
      assert.match(sql,/AND is_registered = TRUE/);
      return [[{customer_id:42,is_registered:1}]];
    }
  }));
  const response=await fetch(`${baseUrl}/api/customer-auth/register`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customer_name:"Test Customer",customer_phone:"+358401234567",email:"other@example.test",password:"test-password"})});
  assert.equal(response.status,409);assert.equal(rolledBack,true);
});


test("non-Stripe retries return the saved order without duplicate writes", async (t) => {
 for (const payment_method of ["pay_on_delivery", "mobile_scan_pay", "iban_transfer"]) {
  await t.test(payment_method, async (t) => {
   let stored = null, orderWrites = 0, guestWrites = 0;
   const connection = {
    async beginTransaction(){}, async commit(){}, async rollback(){}, release(){},
    async execute(sql, params){
     if(sql.startsWith("INSERT INTO stripe_checkout_idempotency")){
      if(stored)throw Object.assign(new Error("duplicate"),{code:"ER_DUP_ENTRY"});
      stored={request_hash:params[1],response_json:null};return [{}];
     }
     if(sql.startsWith("UPDATE stripe_checkout_idempotency")){stored.response_json=params[0];return [{}];}
     if(sql.startsWith("INSERT INTO customers")){guestWrites++;return [{}];}
     if(sql.includes("FROM menu_items"))return [[{item_id:1,item_name:"Dish",price_eur:10}]];
     if(sql.startsWith("INSERT INTO customer_orders")){orderWrites++;return [{insertId:123}];}
     if(sql.startsWith("INSERT INTO customer_order_items"))return [{}];
     if(sql.includes("receipt_number"))return [[{receipt_number:123}]];
     throw Error("Unexpected query: "+sql);
    }
   };
   t.mock.method(pool,"query",async()=>[[]]);
   t.mock.method(pool,"getConnection",async()=>connection);
   t.mock.method(pool,"execute",async(sql)=>{assert.match(sql,/SELECT request_hash, response_json/);return [[stored]];});
   const key=crypto.randomUUID();
   const body={customer_name:"Test Customer",customer_phone:"+358401234567",order_type:"takeaway",payment_method,preferred_time:"19:00",items:[{item_id:1,quantity:1}]};
   const submit=(data=body)=>fetch(`${baseUrl}/api/orders`,{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(data)});
   const first=await submit();const original=await first.json();assert.equal(first.status,201,JSON.stringify(original));
   const retry=await submit();assert.equal(retry.status,200);assert.deepEqual(await retry.json(),original);
   assert.equal(orderWrites,1);assert.equal(guestWrites,1);
   const changed=await submit({...body,customer_name:"Different Customer"});assert.equal(changed.status,409);
   assert.equal(orderWrites,1);
  });
 }
});


test("receipt edits preserve stored prices and names while new items use current prices",async(t)=>{
 for(const scenario of ["details only","quantity and new item","deleted menu item","foreign receipt line","different recipient"]){
  await t.test(scenario,async(t)=>{
   const written=[];let total=null,menuReads=0,rolledBack=false,ownerId;
   const original={order_item_id:70,item_id:scenario==="deleted menu item"?null:1,item_name:"Original dish name",unit_price:"8.00"};
   t.mock.method(pool,"getConnection",async()=>({
    async beginTransaction(){},async commit(){},async rollback(){rolledBack=true;},release(){},
    async execute(sql,params){
     if(sql.startsWith("SELECT order_id, delivery_charge"))return [[{order_id:12,delivery_charge:0,customer_id:44,customer_phone:scenario==="different recipient"?"+358409999999":"+358 40 123 4567"}]];
     if(sql.startsWith("SELECT order_item_id"))return [[original]];
     if(sql.includes("FROM menu_items")){menuReads++;assert.equal(params[0],2);return [[{item_id:2,item_name:"New dish",display_code:null,price_eur:"12.00"}]];}
     if(sql.startsWith("UPDATE customer_orders")){total=params[10];ownerId=params[11];return [{}];}
     if(sql.startsWith("INSERT INTO customer_order_items")){written.push(params);return [{}];}
     if(sql.startsWith("INSERT INTO customers")||sql.startsWith("DELETE FROM customer_order_items"))return [{}];
     throw Error("Unexpected receipt edit query");
    }
   }));
   const items=scenario==="quantity and new item"?[{order_item_id:70,quantity:2,unit_price:999},{item_id:2,quantity:1,unit_price:0}]:[{order_item_id:scenario==="foreign receipt line"?999:70,quantity:1,unit_price:999}];
   const response=await fetch(`${baseUrl}/api/admin/orders/12/edit`,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${jwt.sign({role:"admin"},process.env.JWT_SECRET)}`},body:JSON.stringify({customer_name:"Changed Customer",customer_phone:"+358401234567",order_type:"takeaway",payment_method:"pay_on_delivery",preferred_time:"19:00",items})});
   const result=await response.json();
   if(scenario==="foreign receipt line"){assert.equal(response.status,409);assert.equal(written.length,0);assert.equal(rolledBack,true);return;}
   assert.equal(response.status,200,JSON.stringify(result));assert.equal(ownerId,scenario==="different recipient"?null:44);assert.equal(written[0][2],"Original dish name");assert.equal(written[0][4],8);
   assert.equal(Number(total),scenario==="quantity and new item"?28:8);
   assert.equal(menuReads,scenario==="quantity and new item"?1:0);
   if(scenario==="quantity and new item")assert.equal(written[1][4],12);
   if(scenario==="deleted menu item")assert.equal(written[0][1],null);
  });
 }
});


test("paid online corrections preserve original orders and require financial reauthentication",async(t)=>{
 for(const scenario of ["password required","wrong password","approved increase","refund due","contact correction","reason required","pending checkout","missing audit table","reverting correction"]){
  await t.test(scenario,async(t)=>{
   let committed=false,rolledBack=false,audit;
   const original={order_id:12,customer_id:44,customer_name:"Original Customer",customer_phone:"+358401234567",order_type:"takeaway",payment_method:"stripe",payment_status:scenario==="pending checkout"?"pending":"paid",total_amount:"8.00",delivery_charge:0,discount_amount:0,refunded_amount:0};
   t.mock.method(pool,"getConnection",async()=>({
    async beginTransaction(){},async commit(){committed=true;},async rollback(){rolledBack=true;},release(){},
    async execute(sql,params){
     if(sql.startsWith("SELECT order_id, delivery_charge"))return [[original]];
     if(sql.startsWith("SELECT order_item_id"))return [[{order_item_id:70,item_id:1,item_name:"Original dish",quantity:1,unit_price:"8.00",line_total:"8.00"}]];
     if(sql.startsWith("SELECT corrected_snapshot FROM paid_receipt_corrections"))return [scenario==="reverting correction"?[{corrected_snapshot:JSON.stringify({order:{...original,total_amount:16},items:[]})}]:[]];
     if(sql.startsWith("INSERT INTO paid_receipt_corrections")){
      if(scenario==="missing audit table")throw Object.assign(new Error("missing audit"),{code:"ER_NO_SUCH_TABLE"});
      audit=params;return [{insertId:91}];
     }
     throw Error("Original paid records must not be changed: "+sql);
    }
   }));
   const financial=!["contact correction","reason required","reverting correction"].includes(scenario);
   const body={customer_name:"Corrected Customer",customer_phone:"+358401234567",order_type:"takeaway",payment_method:"stripe",preferred_time:"19:00",items:[{order_item_id:70,quantity:financial?2:1}],correction_reason:scenario==="reason required"?"":"Correcting the receipt details",admin_password:scenario==="wrong password"?"bad":scenario==="password required"?"":process.env.ADMIN_PASSWORD};
   if(scenario==="refund due"){body.items[0].quantity=1;body.discount_type="flat";body.discount_value=2;}
   if(["contact correction","reverting correction"].includes(scenario))delete body.admin_password;
   const response=await fetch(`${baseUrl}/api/admin/orders/12/edit`,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${jwt.sign({role:"admin",username:"test-admin"},process.env.JWT_SECRET)}`},body:JSON.stringify(body)});
   const result=await response.json();
   const expected={"password required":403,"wrong password":403,"reason required":400,"pending checkout":409,"missing audit table":500,"reverting correction":403}[scenario]||200;
   assert.equal(response.status,expected,JSON.stringify(result));
   if(expected!==200){assert.equal(committed,false);assert.equal(rolledBack,true);assert.equal(audit,undefined);return;}
   assert.equal(committed,true);assert.equal(result.correction.correction_id,91);
   assert.equal(result.correction.balance_due,scenario==="approved increase"?8:scenario==="refund due"?-2:0);
   const savedOriginal=JSON.parse(audit[3]),savedCorrection=JSON.parse(audit[4]);
   assert.equal(savedOriginal.order.total_amount,"8.00");assert.equal(savedOriginal.items[0].quantity,1);
   assert.equal(savedCorrection.order.customer_name,"Corrected Customer");assert.equal(audit[1],"test-admin");
   assert.equal(JSON.stringify(audit).includes(process.env.ADMIN_PASSWORD),false);
  });
 }
});

test("online orders cannot bypass correction controls through discounts or delivery fees",async(t)=>{
 t.mock.method(pool,"execute",async(sql)=>{
  assert.ok(sql.startsWith("SELECT"),"no payment records may be updated");
  return [[{order_id:12,payment_method:"stripe",order_type:"delivery",total_amount:8,delivery_charge:0,discount_amount:0}]];
 });
 for(const [path,body] of [["discount",{discount_percent:10}],["delivery-charge",{delivery_charge:2}]]){
  const response=await fetch(`${baseUrl}/api/admin/orders/12/${path}`,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${jwt.sign({role:"admin"},process.env.JWT_SECRET)}`},body:JSON.stringify(body)});
  assert.equal(response.status,409);assert.match((await response.json()).error,/correction/);
 }
});

test("correction history and PDF require admin access and stay separate from original receipt",async(t)=>{
 const row={correction_id:91,order_id:12,created_at:"2026-12-12T12:00:00Z",reason:"Correct quantity",original_amount:8,net_paid_amount:8,corrected_amount:16,balance_due:8,
 corrected_snapshot:JSON.stringify({order:{customer_name:"Test Customer",customer_phone:"+358401234567",order_type:"takeaway",preferred_time:"19:00",discount_amount:0,delivery_charge:0},items:[{item_name:"Test dish",quantity:2,unit_price:8,line_total:16}]})};
 t.mock.method(pool,"execute",async(sql,params)=>{assert.match(sql,/paid_receipt_corrections/);assert.equal(params[0],12);return [[row]];});
 const url=`${baseUrl}/api/admin/orders/12/corrections`;
 assert.equal((await fetch(url)).status,401);
 const headers={Authorization:`Bearer ${jwt.sign({role:"admin"},process.env.JWT_SECRET)}`};
 assert.equal((await fetch(url,{headers})).status,200);
 const pdf=await fetch(`${url}/91/pdf`,{headers});assert.equal(pdf.status,200);assert.match(pdf.headers.get("content-type"),/pdf/);assert.ok((await pdf.arrayBuffer()).byteLength>1000);
});


test("correction password verification uses bcrypt in production",async(t)=>{
 const bcrypt=(await import("bcryptjs")).default;
 const {authorizeCorrection}=await import("./paidReceiptCorrections.js");
 const oldMode=process.env.NODE_ENV,oldPassword=process.env.ADMIN_PASSWORD;
 try {
  process.env.NODE_ENV="production";process.env.ADMIN_PASSWORD=await bcrypt.hash("correction-test-password",4);
  assert.equal(await authorizeCorrection({ip:"production-test",body:{correction_reason:"Correct amount",admin_password:"correction-test-password"}},true),"Correct amount");
  await assert.rejects(authorizeCorrection({ip:"production-test",body:{correction_reason:"Correct amount",admin_password:process.env.ADMIN_PASSWORD}},true),error=>error.statusCode===403);
  for(let i=0;i<4;i++)await assert.rejects(authorizeCorrection({ip:"production-test",body:{correction_reason:"Correct amount",admin_password:"incorrect"}},true),error=>error.statusCode===403);
  await assert.rejects(authorizeCorrection({ip:"production-test",body:{correction_reason:"Correct amount",admin_password:"correction-test-password"}},true),error=>error.statusCode===429);
 } finally {process.env.NODE_ENV=oldMode;process.env.ADMIN_PASSWORD=oldPassword;}
});


test("unresolved delivery fees only allow pay on delivery and never start Stripe",async(t)=>{
 const oldKey=process.env.STRIPE_SECRET_KEY,oldGoogle=process.env.GOOGLE_MAPS_API_KEY,oldOrs=process.env.OPENROUTESERVICE_API_KEY;
 process.env.STRIPE_SECRET_KEY="sk_test_delivery_guard";delete process.env.GOOGLE_MAPS_API_KEY;delete process.env.OPENROUTESERVICE_API_KEY;
 try {
  for(const manual of [true,false])for(const method of ["stripe","pay_on_delivery","mobile_scan_pay","iban_transfer"]){
   await t.test(`${method} manual=${manual}`,async(t)=>{
    let writes=0,rolledBack=false,committed=false,externalCalls=0;
    const originalFetch=globalThis.fetch;
    t.mock.method(globalThis,"fetch",(url,options)=>{if(!String(url).startsWith(baseUrl)){externalCalls++;throw Error("Must not contact Stripe");}return originalFetch(url,options);});
    t.mock.method(pool,"query",async()=>[[]]);
    t.mock.method(pool,"getConnection",async()=>({async beginTransaction(){},async rollback(){rolledBack=true;},async commit(){committed=true;},release(){},
     async execute(sql,params){
      if(sql.startsWith("INSERT INTO stripe_checkout_idempotency"))return [{}];
      if(sql.startsWith("UPDATE stripe_checkout_idempotency"))return [{}];
      if(sql.startsWith("INSERT INTO customers"))return [{}];
      if(sql.includes("FROM menu_items"))return [[{item_id:1,item_name:"Dish",price_eur:10}]];
      if(sql.startsWith("INSERT INTO customer_orders")){writes++;assert.match(params[8],/DELIVERY CHARGE PENDING MANUAL REVIEW/);return [{insertId:123}];}
      if(sql.startsWith("INSERT INTO customer_order_items"))return [{}];
      throw Error("Unexpected delivery query: "+sql);
     }
    }));
    const response=await fetch(`${baseUrl}/api/orders`,{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify({customer_name:"Test Customer",customer_phone:"+358401234567",order_type:"delivery",delivery_address:"Unverified address Oulu",payment_method:method,preferred_time:"19:00",delivery_charge_manual_review:manual,items:[{item_id:1,quantity:1}]})});
    const result=await response.json();
    assert.equal(response.status,method==="pay_on_delivery"?201:409,JSON.stringify(result));assert.equal(externalCalls,0);
    if(method==="pay_on_delivery"){assert.equal(result.delivery_charge_pending_manual_review,true);assert.equal(writes,1);assert.equal(committed,true);}
    else{assert.equal(result.code,"DELIVERY_FEE_UNRESOLVED");assert.equal(writes,0);assert.equal(rolledBack,true);}
   });
  }
 }finally{
  if(oldKey===undefined)delete process.env.STRIPE_SECRET_KEY;else process.env.STRIPE_SECRET_KEY=oldKey;
  if(oldGoogle===undefined)delete process.env.GOOGLE_MAPS_API_KEY;else process.env.GOOGLE_MAPS_API_KEY=oldGoogle;
  if(oldOrs===undefined)delete process.env.OPENROUTESERVICE_API_KEY;else process.env.OPENROUTESERVICE_API_KEY=oldOrs;
 }
});


test("cancellation retains order items and legacy deletion is rejected",async(t)=>{
 let status="pending",committed=false,updates=0;
 t.mock.method(pool,"getConnection",async()=>({async beginTransaction(){},async rollback(){},async commit(){committed=true;},release(){},
  async execute(sql,params){
   if(sql.includes("SELECT o.*"))return [[{order_id:103,order_status:status,payment_method:"pay_on_delivery",customer_phone:"+358401234567"}]];
   assert.match(sql,/^UPDATE customer_orders SET order_status/);
   assert.deepEqual(params,["cancelled",103]);status=params[0];updates++;return [{}];
  }
 }));
 const headers={"Content-Type":"application/json",Authorization:`Bearer ${jwt.sign({role:"admin"},process.env.JWT_SECRET)}`};
 const result=await fetch(`${baseUrl}/api/admin/orders/103/status`,{method:"PUT",headers,body:JSON.stringify({order_status:"cancelled"})});
 assert.equal(result.status,200);assert.equal(committed,true);assert.equal(status,"cancelled");assert.equal(updates,1);
 const removed=await fetch(`${baseUrl}/api/admin/orders/103`,{method:"DELETE",headers});
 assert.equal(removed.status,409);assert.equal((await removed.json()).code,"ORDER_DELETION_DISABLED");assert.equal(updates,1);
});

test("receipt numbering uses permanent IDs rather than positions in history",()=>{
 const serverSource=fs.readFileSync(new URL("./server.js",import.meta.url),"utf8");
 const dashboardSource=fs.readFileSync(new URL("./orderDashboard.js",import.meta.url),"utf8");
 assert.doesNotMatch(serverSource,/COUNT\(\*\) AS receipt_number|orders\.length - index|earlier\.order_id <=/);
 assert.doesNotMatch(dashboardSource,/ROW_NUMBER/);
 assert.match(serverSource,/qualifying_order\.order_id AS qualifying_order_receipt_number/);
 assert.match(serverSource,/redemption_order\.order_id AS redemption_receipt_number/);
 assert.match(dashboardSource,/source\.order_id AS receipt_number/);
 assert.match(dashboardSource,/o\.order_id AS receipt_number/);
});
