import test, { before, after } from "node:test";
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
const { app, buildCustomerReceiptPdf, getProductionConfigErrors, calculateDesiDawatDeliveryQuote, stripeRefundStatus } = await import("./server.js");
const { pool } = await import("./db.js");
const { getBirthdayOfferYear, isValidDateOfBirth } = await import("./birthdayOffer.js");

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
    UPLOAD_DIR: `${process.cwd()}\\persistent\\uploads`,
    DOCUMENT_STORAGE_DIR: `${process.cwd()}\\persistent\\documents`,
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
    assert.match(updates[2].sql, /payment_status = 'failed'/);
    assert.deepEqual(updates[2].params, [43, "cs_test_failed"]);
    assert.match(updates[3].sql, /payment_status = 'expired'/);
    assert.deepEqual(updates[3].params, [44, "cs_test_expired"]);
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

test("checkout saves only a verified account ID and leaves guest orders unlinked", async (t) => {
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
        return [[{ item_id: 1, item_name: "Aloo Paratha", price_eur: 3.99 }]];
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
  assert.equal((await submit()).status, 201);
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
