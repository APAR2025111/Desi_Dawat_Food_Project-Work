import { isOnlineOrder, isSettledOnlineOrder, savePaidCorrection, buildCorrectionPdf } from "./paidReceiptCorrections.js";
import { createPasswordRecoveryRouter } from "./reminders/passwordRecovery.js";
import { createExpiryReminderRouter } from "./reminders/expiryReminders.js";
import { passwordTag, isCustomerSessionCurrent } from "./reminders/sessionSecurity.js";
import {normalizeOrderTimestamp} from "./reportingTime.js";
import { orderDashboard, pollLiveOrders } from "./orderDashboard.js";
import { normalizeInventoryBatches } from "./inventoryBatches.js";
import { parseInventoryStorageZone, storageZoneForCategory, presentStorageZone } from "./inventoryStorage.js";

import express from "express";
import compression from "compression";
import { createScreenImageRouter } from "./screenImages.js";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "./db.js";
import { requireAdmin, requireCustomer } from "./auth.js";
import { registerHolidayRoutes } from "./holidaySettings.js";
import { registerTodaysSpecialRoutes } from "./todaysSpecial.js";
import { registerGoogleReviewsRoutes } from "./googleReviews.js";
import { getPreferredOrderDecision } from "./openingHours.js";
import { BIRTHDAY_DISCOUNT_PERCENT, getBirthdayOfferYear, isValidDateOfBirth } from "./birthdayOffer.js";
import multer from "multer";
import PDFDocument from "pdfkit";
import { LETTERHEAD, renderLetterheadHtml, letterheadStyles } from "./letterhead.js";
import { createDocumentRouter } from "./documentManagement.js";
import { initializeStorage, storageConfigErrors } from "./storage.js";
dotenv.config();
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

// Resolve development paths relative to the backend, independent of shell cwd.
// Production requires separate persistent locations outside the release; see storage-cli.js.
const { uploads: uploadDir, documents: documentDir } = initializeStorage();

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const allowedTypes = new Map([
      [".jpg", "image/jpeg"],
      [".jpeg", "image/jpeg"],
      [".png", "image/png"],
      [".webp", "image/webp"],
    ]);
    if (allowedTypes.get(extension) === file.mimetype) {
      cb(null, true);
    } else {
      const error = new Error("Upload a JPG, PNG, or WebP image.");
      error.statusCode = 400;
      cb(error);
    }
  },
});
const aboutMediaUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `about-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const allowedTypes = new Map([
      [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".png", "image/png"], [".webp", "image/webp"],
      [".mp4", "video/mp4"], [".webm", "video/webm"],
    ]);
    if (allowedTypes.get(extension) === file.mimetype) return cb(null, true);
    const error = new Error("Upload a JPG, PNG, WebP, MP4, or WebM file.");
    error.statusCode = 400;
    return cb(error);
  },
});
export const app = express();
const port = Number(process.env.PORT || 3001);
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
const STRIPE_API_VERSION = "2026-09-30.endive";
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
}

export function getProductionConfigErrors(env = process.env) {
  if (env.NODE_ENV !== "production") return [];
  const errors = [];
  const required = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME", "ADMIN_USERNAME", "ADMIN_PASSWORD", "JWT_SECRET", "FRONTEND_ORIGIN", "UPLOAD_DIR", "DOCUMENT_STORAGE_DIR", "GOOGLE_MAPS_API_KEY", "OPENROUTESERVICE_API_KEY"];
  for (const key of required) {
    if (!String(env[key] || "").trim()) errors.push(`${key} must be set`);
  }
  for (const key of ["GOOGLE_MAPS_API_KEY", "OPENROUTESERVICE_API_KEY"]) {
    if (/replace|your[-_ ]?key|example/i.test(String(env[key] || ""))) errors.push(`${key} must be replaced with a real provider key`);
  }
  if (String(env.JWT_SECRET || "").length < 32) errors.push("JWT_SECRET must contain at least 32 characters");
  if (env.ADMIN_PASSWORD && !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(env.ADMIN_PASSWORD)) {
    errors.push("ADMIN_PASSWORD must be a bcrypt hash in production");
  }
  const origins = String(env.FRONTEND_ORIGIN || "").split(",").map((value) => value.trim()).filter(Boolean);
  for (const origin of origins) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== "https:" || parsed.origin !== origin) errors.push("FRONTEND_ORIGIN entries must be exact HTTPS origins without a trailing slash or path");
    } catch {
      errors.push("FRONTEND_ORIGIN must contain valid HTTPS origins");
    }
  }
  for (const key of ["UPLOAD_DIR", "DOCUMENT_STORAGE_DIR"]) {
    if (env[key] && !path.isAbsolute(env[key])) errors.push(`${key} must be an absolute persistent path`);
  }
  if (env.PORT && (!Number.isInteger(Number(env.PORT)) || Number(env.PORT) < 1 || Number(env.PORT) > 65535)) {
    errors.push("PORT must be an integer between 1 and 65535");
  }
  if (Boolean(env.STRIPE_SECRET_KEY) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) {
    errors.push("STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must be configured together");
  }
  errors.push(...storageConfigErrors(env));
  return [...new Set(errors)];
}

app.set("trust proxy", trustProxyHops);
const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
);
allowedOrigins.add("https://whatspp-webform-desi-dawat.netlify.app");
if (process.env.NODE_ENV !== "production") {
  allowedOrigins.add("http://localhost:5173");
  allowedOrigins.add("http://127.0.0.1:5173");
  allowedOrigins.add("http://localhost:4173");
  allowedOrigins.add("http://127.0.0.1:4173");
  allowedOrigins.add("http://localhost:5174");
  allowedOrigins.add("http://127.0.0.1:5174");
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      const error = new Error("Origin is not allowed.");
      error.statusCode = 403;
      return callback(error);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
    maxAge: 86400,
  })
);
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});
// Compress API/JSON and text responses (gzip) so menu data travels smaller. Only responses are compressed;
// incoming request bodies (including the raw Stripe webhook body) are never touched.
app.use(compression());

function verifyStripeSignature(rawBody, signatureHeader, secret) {
  const parts = String(signatureHeader || "").split(",");
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestamp || !signatures.length || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody.toString("utf8")}`)
    .digest();
  return signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const received = Buffer.from(signature, "hex");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

async function createStripeCheckoutSession({ language, confirmationToken, orderId, totalAmount, orderType, accepted, origin, paymentMethod, customerEmail, customerName, customerPhone }) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    const error = new Error("Online payments are not configured yet. Please choose another payment method.");
    error.statusCode = 503;
    error.code = "STRIPE_NOT_CONFIGURED";
    throw error;
  }
  if (process.env.NODE_ENV !== "production" && !secretKey.startsWith("sk_test_")) {
    const error = new Error("Local checkout only accepts a Stripe test key.");
    error.statusCode = 503;
    error.code = "STRIPE_TEST_KEY_REQUIRED";
    throw error;
  }

  const frontendOrigin = origin && allowedOrigins.has(origin)
    ? origin
    : (allowedOrigins.values().next().value || "http://localhost:5173");
  const successUrl = `${frontendOrigin}/order-confirmation?order=${orderId}&session_id={CHECKOUT_SESSION_ID}#confirmation=${encodeURIComponent(confirmationToken)}`;
  const cancelUrl = `${frontendOrigin}/?payment=cancelled`;
  const stripeMethodTypes = {
    card: "card",
    mobilepay: "mobilepay",
    klarna: "klarna",
    sepa_bank_transfer: "customer_balance",
  };
  const stripeMethodType = stripeMethodTypes[paymentMethod];
  if (!stripeMethodType) {
    const error = new Error("Choose one of the available online payment methods.");
    error.statusCode = 400;
    error.code = "STRIPE_PAYMENT_METHOD_INVALID";
    throw error;
  }

  let stripeCustomerId = null;
  if (paymentMethod === "sepa_bank_transfer") {
    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      const error = new Error("Enter an email address to receive your bank transfer instructions.");
      error.statusCode = 400;
      error.code = "STRIPE_EMAIL_REQUIRED";
      throw error;
    }
    const customerForm = new URLSearchParams({
      email: customerEmail,
      name: customerName,
      phone: customerPhone,
      "metadata[order_id]": String(orderId),
    });
    const customerResponse = await fetch("https://api.stripe.com/v1/customers", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Stripe-Version": STRIPE_API_VERSION,
        "Idempotency-Key": `desi-dawat-customer-${orderId}`,
      },
      body: customerForm,
      signal: AbortSignal.timeout(15000),
    });
    const stripeCustomer = await customerResponse.json().catch(() => ({}));
    if (!customerResponse.ok || !stripeCustomer.id) {
      console.error("Stripe Customer creation failed:", customerResponse.status, stripeCustomer.error?.code || "UNKNOWN");
      const error = new Error("Stripe could not prepare bank transfer checkout. Please try another payment method.");
      error.statusCode = 502;
      error.code = "STRIPE_CHECKOUT_FAILED";
      throw error;
    }
    stripeCustomerId = stripeCustomer.id;
  }
  const form = new URLSearchParams({
    locale: language === "en" ? "en" : "fi",
    mode: "payment",
    ui_mode: "hosted_page",
    success_url: successUrl,
    cancel_url: cancelUrl,
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][product_data][name]": `Desi Dawat ${language === "en" ? "order" : "tilaus"} #${orderId}`,
    "line_items[0][price_data][product_data][description]": language === "en" ? (orderType === "delivery" ? "Home delivery order" : "Pickup order") : (orderType === "delivery" ? "Kotiinkuljetustilaus" : "Noutotilaus"),
    "line_items[0][price_data][unit_amount]": String(Math.round(Number(totalAmount) * 100)),
    "line_items[0][quantity]": "1",
    ...(customerEmail && !stripeCustomerId ? { customer_email: customerEmail } : {}),
    ...(stripeCustomerId ? { customer: stripeCustomerId } : {}),
    "metadata[order_id]": String(orderId),
    "metadata[accepted]": accepted ? "true" : "false",
    "metadata[selected_payment_method]": paymentMethod,
    "payment_intent_data[metadata][order_id]": String(orderId),
    "payment_intent_data[metadata][selected_payment_method]": paymentMethod,
  });
  form.set("allowed_payment_method_types[0]", stripeMethodType);
  if (paymentMethod === "sepa_bank_transfer") {
    form.set("payment_method_options[customer_balance][funding_type]", "bank_transfer");
    form.set("payment_method_options[customer_balance][bank_transfer][type]", "eu_bank_transfer");
    // Stripe localizes EU transfer instructions to a supported IBAN country; Finnish customers can send SEPA transfers to it.
    form.set("payment_method_options[customer_balance][bank_transfer][eu_bank_transfer][country]", "DE");
  }

  let response;
  try {
    response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Stripe-Version": STRIPE_API_VERSION,
        "Idempotency-Key": `desi-dawat-checkout-${orderId}`,
      },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    const error = new Error("Stripe could not be reached. Please try again.");
    error.statusCode = 502;
    error.code = "STRIPE_CHECKOUT_FAILED";
    throw error;
  }

  const session = await response.json().catch(() => ({}));
  if (!response.ok || !session.id || !session.url) {
    console.error("Stripe Checkout Session failed:", response.status, session.error?.code || "UNKNOWN", session.error?.param || "");
    const methodUnavailable = session.error?.type === "invalid_request_error" || session.error?.code === "payment_method_type_unactivated";
    const error = new Error(methodUnavailable
      ? "Stripe could not start this payment method. Check that it is enabled for your Stripe test account, then try again."
      : "Stripe could not start checkout. Please try again.");
    error.statusCode = 502;
    error.code = methodUnavailable ? "STRIPE_PAYMENT_METHOD_UNAVAILABLE" : "STRIPE_CHECKOUT_FAILED";
    throw error;
  }
  return session;
}

async function retrieveStripeCheckoutSession(sessionId) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) throw new Error("Stripe is not configured.");
  const query = new URLSearchParams({ "expand[]": "payment_intent.payment_method" });
  const response = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}?${query}`,
    { headers: { Authorization: `Bearer ${secretKey}`, "Stripe-Version": STRIPE_API_VERSION }, signal: AbortSignal.timeout(15000) }
  );
  const session = await response.json().catch(() => ({}));
  if (!response.ok || session.id !== sessionId) {
    const error = new Error("Could not verify the Stripe checkout session.");
    error.code = session.error?.code || "STRIPE_SESSION_LOOKUP_FAILED";
    throw error;
  }
  return session;
}

function stripeCardDetails(session) {
  const paymentIntent = session?.payment_intent && typeof session.payment_intent === "object"
    ? session.payment_intent
    : null;
  const paymentMethod = paymentIntent?.payment_method && typeof paymentIntent.payment_method === "object"
    ? paymentIntent.payment_method
    : null;
  const card = paymentMethod?.card;
  const typeLabels = {
    mobilepay: "MobilePay",
    klarna: "Klarna",
    customer_balance: "SEPA transfer",
    sepa_bank_transfer: "SEPA transfer",
  };
  const brand = typeof card?.brand === "string"
    ? card.brand.slice(0, 32)
    : typeLabels[paymentMethod?.type] || typeLabels[session?.metadata?.selected_payment_method] || null;
  const last4 = typeof card?.last4 === "string" && /^\d{4}$/.test(card.last4) ? card.last4 : null;
  return { brand, last4 };
}

function stripePaymentIntentId(session) {
  const paymentIntent = session?.payment_intent;
  const id = typeof paymentIntent === "string" ? paymentIntent : paymentIntent?.id;
  return typeof id === "string" && /^pi_[A-Za-z0-9]+$/.test(id) ? id : null;
}

export function stripeRefundStatus(refundedAmount, chargeAmount) {
  const refunded = Number(refundedAmount);
  const charged = Number(chargeAmount);
  if (!Number.isFinite(refunded) || refunded <= 0 || !Number.isFinite(charged) || charged <= 0) return null;
  return refunded >= charged ? "refunded" : "partially_refunded";
}

async function markStripeOrderPaid(orderId, session, details = stripeCardDetails(session)) {
  const paymentIntentId = stripePaymentIntentId(session);
  await pool.execute(
    `UPDATE customer_orders
     SET payment_status = IF(payment_status IN ('refunded', 'partially_refunded'), payment_status, 'paid'),
         order_status = IF(order_status = 'pending', 'confirmed', order_status),
         stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id),
         stripe_card_brand = COALESCE(?, stripe_card_brand),
         stripe_card_last4 = COALESCE(?, stripe_card_last4)
     WHERE order_id = ? AND stripe_checkout_session_id = ?
       AND payment_method = 'stripe' AND payment_status IN ('pending', 'paid')`,
    [paymentIntentId, details.brand, details.last4, orderId, session.id]
  );
  if (paymentIntentId) {
    const [refundRows] = await pool.execute(
      "SELECT refunded_amount FROM stripe_charge_refunds WHERE stripe_payment_intent_id = ? LIMIT 1",
      [paymentIntentId]
    );
    if (refundRows.length) {
      await pool.execute(
        `UPDATE customer_orders
         SET refunded_amount = GREATEST(refunded_amount, ?),
             payment_status = CASE WHEN GREATEST(refunded_amount, ?) >= total_amount THEN 'refunded' ELSE 'partially_refunded' END
         WHERE order_id = ? AND stripe_payment_intent_id = ? AND payment_method = 'stripe'
           AND payment_status IN ('paid', 'partially_refunded', 'refunded')`,
        [Number(refundRows[0].refunded_amount), Number(refundRows[0].refunded_amount), orderId, paymentIntentId]
      );
    }
  }
}

// Release only offers owned by the matching unpaid checkout, atomically with
// cancellation. Checkout also locks the customer before touching offer state.
export async function failStripeOrderAndReleaseOffers(orderId, sessionId, status) {
  if (!["failed", "expired"].includes(status)) throw new Error("Invalid terminal Stripe status.");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [owners] = await connection.execute(
      "SELECT customer_id FROM customer_orders WHERE order_id = ? AND stripe_checkout_session_id = ? AND payment_method = 'stripe'",
      [orderId, sessionId]
    );
    if (!owners.length) { await connection.rollback(); return; }
    if (owners[0].customer_id) {
      await connection.execute("SELECT customer_id FROM customers WHERE customer_id = ? FOR UPDATE", [owners[0].customer_id]);
    }
    const [orders] = await connection.execute(
      `SELECT customer_id, payment_status FROM customer_orders
       WHERE order_id = ? AND stripe_checkout_session_id = ? AND payment_method = 'stripe' FOR UPDATE`,
      [orderId, sessionId]
    );
    if (!orders.length || orders[0].payment_status !== "pending") { await connection.rollback(); return; }
    const [reservations] = await connection.execute(
      "SELECT * FROM stripe_offer_reservations WHERE order_id = ? AND released_at IS NULL FOR UPDATE", [orderId]
    );
    for (const offer of reservations) {
      if (offer.offer_type === "signup") {
        await connection.execute("UPDATE customers SET signup_offer_used_at = NULL WHERE customer_id = ?", [offer.customer_id]);
      } else if (offer.offer_type === "birthday") {
        await connection.execute(
          "UPDATE customers SET birthday_offer_used_year = ? WHERE customer_id = ? AND birthday_offer_used_year = ?",
          [offer.previous_birthday_offer_year, offer.customer_id, offer.birthday_offer_year]
        );
      } else if (offer.offer_type === "surprise") {
        await connection.execute(
          `UPDATE customer_surprise_rewards SET redeemed_at = NULL, redemption_order_id = NULL,
             expires_at = DATE_ADD(expires_at, INTERVAL GREATEST(0, TIMESTAMPDIFF(SECOND, ?, CURRENT_TIMESTAMP)) SECOND)
           WHERE reward_id = ? AND customer_id = ? AND redemption_order_id = ?`,
          [offer.reserved_at, offer.reward_id, offer.customer_id, orderId]
        );
      }
    }
    await connection.execute(
      "UPDATE stripe_offer_reservations SET released_at = CURRENT_TIMESTAMP WHERE order_id = ? AND released_at IS NULL", [orderId]
    );
    await connection.execute(
      "UPDATE customer_orders SET payment_status = ?, order_status = 'cancelled' WHERE order_id = ? AND stripe_checkout_session_id = ? AND payment_status = 'pending'",
      [status, orderId, sessionId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

app.post("/api/stripe/webhook", express.raw({ type: "application/json", limit: "100kb" }), async (req, res) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) return res.status(503).json({ error: "Stripe webhook is not configured." });
  if (!Buffer.isBuffer(req.body) || !verifyStripeSignature(req.body, req.get("stripe-signature"), webhookSecret)) {
    return res.status(400).json({ error: "Invalid Stripe signature." });
  }

  let event;
  try {
    event = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.status(400).json({ error: "Invalid Stripe event." });
  }

  const session = event.data?.object;
  const orderId = Number(session?.metadata?.order_id);
  if (event.type !== "charge.refunded" && (!Number.isInteger(orderId) || orderId < 1 || !session?.id)) {
    return res.json({ received: true });
  }

  try {
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type) && session.payment_status === "paid") {
      let cardSession = session;
      try {
        cardSession = await retrieveStripeCheckoutSession(session.id);
      } catch (lookupError) {
        console.error("Stripe card details unavailable:", lookupError.code || "UNKNOWN");
      }
      await markStripeOrderPaid(orderId, session, stripeCardDetails(cardSession));
    } else if (event.type === "checkout.session.expired") {
      await failStripeOrderAndReleaseOffers(orderId, session.id, "expired");
    } else if (event.type === "checkout.session.async_payment_failed") {
      await failStripeOrderAndReleaseOffers(orderId, session.id, "failed");
    } else if (event.type === "charge.refunded") {
      const paymentIntentId = typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id;
      const refundState = stripeRefundStatus(Number(session.amount_refunded) / 100, Number(session.amount) / 100);
      if (paymentIntentId && refundState) {
        const refundedAmount = Number((Number(session.amount_refunded) / 100).toFixed(2));
        await pool.execute(
          `INSERT INTO stripe_charge_refunds (stripe_payment_intent_id, refunded_amount, charge_amount)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE
             refunded_amount = GREATEST(refunded_amount, VALUES(refunded_amount)),
             charge_amount = VALUES(charge_amount)`,
          [paymentIntentId, refundedAmount, Number((Number(session.amount) / 100).toFixed(2))]
        );
        await pool.execute(
          `UPDATE customer_orders
           SET refunded_amount = GREATEST(refunded_amount, ?),
               payment_status = CASE
                 WHEN GREATEST(refunded_amount, ?) >= total_amount THEN 'refunded'
                 ELSE 'partially_refunded'
               END
           WHERE stripe_payment_intent_id = ? AND payment_method = 'stripe'
             AND payment_status IN ('paid', 'partially_refunded', 'refunded')`,
          [refundedAmount, refundedAmount, paymentIntentId]
        );
      }
    }
    return res.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook update failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not update the payment status." });
  }
});

app.use(express.json({ limit: "100kb" }));
app.use("/api/customer-auth", createPasswordRecoveryRouter({ pool }));
app.use("/api/reminders", createExpiryReminderRouter({ pool }));

// Verify a Checkout return with Stripe itself; never trust the browser's success URL alone.
app.post("/api/stripe/checkout/verify", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const sessionId = String(req.body?.session_id || "").trim();
  const orderId = Number(req.body?.order_id);
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId) || !Number.isInteger(orderId) || orderId < 1) {
    return res.status(400).json({ error: "Invalid Stripe checkout details." });
  }
  try {
    const session = await retrieveStripeCheckoutSession(sessionId);
    if (Number(session.metadata?.order_id) !== orderId || session.mode !== "payment") {
      return res.status(404).json({ error: "The Stripe checkout session does not match this order." });
    }
    const [orders] = await pool.execute(
      `SELECT order_id, payment_status, order_status
       FROM customer_orders
       WHERE order_id = ? AND stripe_checkout_session_id = ? AND payment_method = 'stripe'
       LIMIT 1`,
      [orderId, sessionId]
    );
    if (!orders.length) return res.status(404).json({ error: "The Stripe checkout session does not match this order." });
    if (session.payment_status === "paid") await markStripeOrderPaid(orderId, session);
    else if (session.status === "expired") await failStripeOrderAndReleaseOffers(orderId, sessionId, "expired");
    const card = stripeCardDetails(session);
    return res.json({
      payment_status: session.payment_status === "paid" ? "paid" : session.status === "expired" ? "expired" : orders[0].payment_status,
      card_brand: card.brand,
      card_last4: card.last4,
      order_status: session.payment_status === "paid" && orders[0].order_status === "pending" ? "confirmed" : orders[0].order_status,
    });
  } catch (error) {
    console.error("Stripe Checkout return verification failed:", error.code || "UNKNOWN");
    return res.status(502).json({ error: "Could not verify the Stripe payment yet." });
  }
});

let lastAbandonedStripeSweepAt = 0;
async function expireAbandonedStripeOrders(force = false) {
  const now = Date.now();
  if (!force && now - lastAbandonedStripeSweepAt < 30_000) return 0;
  lastAbandonedStripeSweepAt = now;
  try {
    const [staleOrders] = await pool.query(
      `SELECT order_id, stripe_checkout_session_id
       FROM customer_orders
       WHERE payment_method = 'stripe'
         AND payment_status = 'pending'
         AND order_status NOT IN ('completed', 'cancelled')
         AND stripe_checkout_session_id IS NOT NULL
         AND created_at <= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
       ORDER BY created_at ASC, order_id ASC
       LIMIT 25`
    );
    let cancelled = 0;
    for (const order of staleOrders) {
      try {
        const session = await retrieveStripeCheckoutSession(order.stripe_checkout_session_id);
        if (Number(session.metadata?.order_id) !== Number(order.order_id)) continue;
        if (session.payment_status === "paid") {
          await markStripeOrderPaid(order.order_id, session);
          continue;
        }
        const types = Array.isArray(session.payment_method_types) ? session.payment_method_types : [];
        const isAsyncBankTransfer = types.length === 1 && (types[0] === "customer_balance" || types[0] === "sepa_debit");
        if (!isAsyncBankTransfer && (session.payment_status === "unpaid" || session.status === "expired")) {
          await failStripeOrderAndReleaseOffers(order.order_id, order.stripe_checkout_session_id, "expired");
          cancelled += 1;
        }
      } catch (sweepError) {
        console.error("Abandoned Stripe order sweep failed:", sweepError.code || "UNKNOWN");
      }
    }
    return cancelled;
  } catch (error) {
    console.error("expireAbandonedStripeOrders query failed:", error.code || "UNKNOWN");
    return 0;
  }
}

// Reconcile pending Stripe sessions when an admin opens or refreshes the order report.
app.post("/api/admin/orders/refresh-stripe-payments", requireAdmin, async (_req, res) => {
  try {
    await expireAbandonedStripeOrders(true);
    const [pendingOrders] = await pool.query(
      `SELECT order_id, stripe_checkout_session_id
       FROM customer_orders
       WHERE payment_method = 'stripe'
         AND (payment_status = 'pending'
           OR (payment_status = 'paid' AND (stripe_card_brand IS NULL OR stripe_card_last4 IS NULL)))
         AND stripe_checkout_session_id IS NOT NULL
       ORDER BY created_at DESC, order_id DESC
       LIMIT 50`
    );
    let updated = 0;
    for (const order of pendingOrders) {
      try {
        const session = await retrieveStripeCheckoutSession(order.stripe_checkout_session_id);
        if (Number(session.metadata?.order_id) === Number(order.order_id) && session.payment_status === "paid") {
          await markStripeOrderPaid(order.order_id, session);
          updated += 1;
        } else if (Number(session.metadata?.order_id) === Number(order.order_id) && session.status === "expired") {
          await failStripeOrderAndReleaseOffers(order.order_id, session.id, "expired");
        }
      } catch (lookupError) {
        console.error("Pending Stripe session reconciliation failed:", lookupError.code || "UNKNOWN");
      }
    }
    return res.json({ reconciled: updated });
  } catch (error) {
    console.error("Admin Stripe payment refresh failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not refresh Stripe payment statuses." });
  }
});

app.use("/api/screen-images", createScreenImageRouter(uploadDir));
app.use("/uploads", express.static(uploadDir, { maxAge: "365d", immutable: true, etag: true, lastModified: true }));
app.use("/api/admin/documents", createDocumentRouter({
  pool,
  requireAdmin,
  storageDir: documentDir,
}));

/* Public About Us page content and media */
app.get("/api/about", async (_req, res) => {
  try {
    const [[contentRows], [mediaRows]] = await Promise.all([
      pool.query("SELECT title, description FROM about_page_content WHERE content_id = 1 LIMIT 1"),
      pool.query("SELECT media_id, media_url, media_type, alt_text FROM about_page_media ORDER BY sort_order, media_id"),
    ]);
    const content = contentRows[0] || {};
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    return res.json({
      title: content.title || "About Desi Dawat",
      description: content.description || "",
      media: mediaRows,
    });
  } catch (error) {
    console.error("GET /api/about failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not load About Us content." });
  }
});

app.put("/api/admin/about", requireAdmin, async (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  if (!title || title.length > 200 || description.length > 10000) {
    return res.status(400).json({ error: "Enter a heading up to 200 characters and description up to 10,000 characters." });
  }
  try {
    await pool.execute(
      `INSERT INTO about_page_content (content_id, title, description)
       VALUES (1, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description)`,
      [title, description || null]
    );
    return res.json({ message: "About Us content saved.", title, description });
  } catch (error) {
    console.error("PUT /api/admin/about failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not save About Us content." });
  }
});

/* Opening hours: public read and admin update */

const holidayStore = registerHolidayRoutes(app, { requireAdmin });
const todaysSpecialStore = registerTodaysSpecialRoutes(app, { requireAdmin, pool });
registerGoogleReviewsRoutes(app, { requireAdmin, pool });

app.get("/api/opening-hours", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
  day_key,
  day_order,
  day_fi,
  day_en,
  open_time,
  close_time,
  is_closed,
  morning_open,
  morning_close,
  morning_closed,
  evening_open,
  evening_close,
  evening_closed
FROM opening_hours
ORDER BY day_order`
    );

    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.json(rows);
  } catch (error) {
    console.error("GET /api/opening-hours:", error);
    res.status(500).json({ error: "Could not load opening hours." });
  }
});

app.put("/api/admin/opening-hours", requireAdmin, async (req, res) => {
  const { hours } = req.body || {};
  if (!Array.isArray(hours) || hours.length !== 4) {
    return res.status(400).json({ error: "Please provide all four opening-hour entries." });
  }

  const allowedKeys = ["mon_thu", "fri", "sat", "sun"];

  for (const item of hours) {
        if (
      !allowedKeys.includes(item.day_key) ||
      (!item.morning_closed &&
        (typeof item.morning_open !== "string" ||
          !/^\d{2}:\d{2}$/.test(item.morning_open) ||
          typeof item.morning_close !== "string" ||
          !/^\d{2}:\d{2}$/.test(item.morning_close))) ||
      (!item.evening_closed &&
        (typeof item.evening_open !== "string" ||
          !/^\d{2}:\d{2}$/.test(item.evening_open) ||
          typeof item.evening_close !== "string" ||
          !/^\d{2}:\d{2}$/.test(item.evening_close))) ||
      (typeof item.morning_closed !== "boolean" &&
        item.morning_closed !== 0 &&
        item.morning_closed !== 1) ||
      (typeof item.evening_closed !== "boolean" &&
        item.evening_closed !== 0 &&
        item.evening_closed !== 1)
    ) {
      return res.status(400).json({
        error: "Invalid opening-hour values.",
      });
    }
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    for (const item of hours) {
        await connection.execute(
  `UPDATE opening_hours
   SET open_time = ?, close_time = ?, is_closed = ?,
       morning_open = ?, morning_close = ?, morning_closed = ?,
       evening_open = ?, evening_close = ?, evening_closed = ?
   WHERE day_key = ?`,
  [
    !item.morning_closed && item.morning_open ? item.morning_open : item.evening_open || null,
    !item.evening_closed && item.evening_close ? item.evening_close : item.morning_close || null,
    item.morning_closed && item.evening_closed ? 1 : 0,
    item.morning_open || null,
    item.morning_close || null,
    item.morning_closed ? 1 : 0,
    item.evening_open || null,
    item.evening_close || null,
    item.evening_closed ? 1 : 0,
           item.day_key,
    ]
        );
    } // closes the for loop

    await connection.commit();
    res.json({ message: "Opening hours saved successfully." });
  } catch (error) {
    await connection.rollback();
    console.error("PUT /api/admin/opening-hours:", error);
    res.status(500).json({ error: "Could not save opening hours." });
  } finally {
    connection.release();
  }
});



const publicColumns = `
  item_id,
  display_code,
  main_category,
  subcategory,
  item_name,
  quantity_serving,
  price_eur,
  short_information,
  image_url,
  allergen_codes,
  is_available
`;

const allowedAllergenCodes = new Set(["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10"]);

function cleanItem(body) {
  const allergenCodes = Array.isArray(body.allergen_codes)
    ? [...new Set(body.allergen_codes.map((code) => String(code).trim().toUpperCase()).filter((code) => allowedAllergenCodes.has(code)))]
    : String(body.allergen_codes || "").split(",").map((code) => code.trim().toUpperCase()).filter((code) => allowedAllergenCodes.has(code));
  const item = {
    display_code: String(body.display_code ?? "").trim().toUpperCase(),
    main_category: String(body.main_category ?? "").trim(),
    subcategory: String(body.subcategory ?? "").trim(),
    item_name: String(body.item_name ?? "").trim(),
    quantity_serving: String(body.quantity_serving ?? "").trim(),
    price_eur: Number(body.price_eur),
    short_information: String(body.short_information ?? "").trim(),
    image_url: String(body.image_url ?? "").trim(),
    allergen_codes: allergenCodes,
    is_available:
      body.is_available === true ||
      body.is_available === 1 ||
      body.is_available === "1",
  };

  if (item.display_code && !/^\d{1,9}$/.test(item.display_code)) {
    return { error: "Menu item code must contain numbers only." };
  }

  if (!item.main_category || !item.item_name) {
    return {
      error: "Main category and item name are required.",
    };
  }

  if (!Number.isFinite(item.price_eur) || item.price_eur < 0) {
    return {
      error: "Price must be a valid non-negative number.",
    };
  }

  if (
    item.item_name.length > 200 ||
    item.main_category.length > 100 ||
    item.subcategory.length > 100 ||
    item.quantity_serving.length > 100
  ) {
    return { error: "One or more text fields are too long." };
  }

  return { item };
}

async function resolveMenuCode(requestedCode, excludeId = null) {
  if (requestedCode) return requestedCode;
  const [rows] = excludeId === null
    ? await pool.execute("SELECT display_code FROM menu_items")
    : await pool.execute("SELECT display_code FROM menu_items WHERE item_id <> ?", [excludeId]);
  const highestUsedNumber = rows
    .map((row) => String(row.display_code || ""))
    .filter((code) => /^\d+$/.test(code))
    .reduce((highest, code) => Math.max(highest, Number(code)), 23);
  return String(highestUsedNumber + 1);
}

// Health check: test the MySQL connection.
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "ok",
      database: "connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error.code || "UNKNOWN");

    res.status(503).json({
      status: "error",
      message: "Database is temporarily unavailable.",
      code: "DATABASE_UNAVAILABLE",
    });
  }
});

// Public menu: show only available items.
app.get("/api/menu", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ${publicColumns}
       FROM menu_items
       WHERE is_available = 1
       ORDER BY main_category, item_name`
    );

    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.json(rows);
  } catch (error) {
    console.error("GET /api/menu failed:", error.code || "UNKNOWN");

    res.status(500).json({
      error: "Could not load the menu.",
      code: "DATABASE_QUERY_FAILED",
    });
  }
});

// Public allergen catalog: localized names and symbol assets for menu disclosures.
app.get("/api/allergens", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT code, name_fi, name_en, symbol_path
       FROM menu_allergens
       ORDER BY display_order, code`
    );
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.json(rows);
  } catch (error) {
    console.error("GET /api/allergens failed:", error.code || "UNKNOWN");
    res.status(500).json({
      error: "Could not load allergen information.",
      code: "DATABASE_QUERY_FAILED",
    });
  }
});

// Admin login: throttle repeated attempts by source address for this API instance.
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
app.post("/api/admin/login", async (req, res) => {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  if (loginAttempts.size > 1000) {
    for (const [address, attempt] of loginAttempts) {
      if (now >= attempt.resetAt) loginAttempts.delete(address);
    }
  }
  const previous = loginAttempts.get(key);
  if (previous && now < previous.resetAt && previous.count >= LOGIN_MAX_ATTEMPTS) {
    res.setHeader("Retry-After", String(Math.ceil((previous.resetAt - now) / 1000)));
    return res.status(429).json({ error: "Too many sign-in attempts. Please try again later." });
  }
  const { username, password } = req.body || {};

  if (
    !process.env.JWT_SECRET ||
    !process.env.ADMIN_USERNAME ||
    !process.env.ADMIN_PASSWORD
  ) {
    return res.status(500).json({
      error: "Admin sign-in is not configured.",
    });
  }

  const usernameOk =
    typeof username === "string" &&
    username === process.env.ADMIN_USERNAME;

  let passwordOk = false;
  if (typeof password === "string") {
    passwordOk = await bcrypt.compare(password, process.env.ADMIN_PASSWORD).catch(() => false);
    if (!passwordOk && process.env.NODE_ENV !== "production") {
      passwordOk = password === process.env.ADMIN_PASSWORD;
    }
  }

  if (!usernameOk || !passwordOk) {
    const attempt = previous && now < previous.resetAt
      ? previous
      : { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    loginAttempts.set(key, { ...attempt, count: attempt.count + 1 });
    return res.status(401).json({
      error: "Incorrect username or password.",
    });
  }
  loginAttempts.delete(key);

  const token = jwt.sign(
    { role: "admin", username },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );

  res.json({ token, username });
});

// Admin session validation: called by the frontend before rendering protected admin pages.
app.get("/api/admin/session", requireAdmin, (req, res) => {
  res.json({ role: req.admin.role, username: req.admin.username });
});

// Customer login: rate-limit repeated attempts and return a short-lived customer-only session.
const customerLoginAttempts = new Map();
app.post("/api/customer-auth/login", async (req, res) => {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  if (customerLoginAttempts.size > 1000) {
    for (const [address, attempt] of customerLoginAttempts) {
      if (now >= attempt.resetAt) customerLoginAttempts.delete(address);
    }
  }
  const previous = customerLoginAttempts.get(key);
  if (previous && now < previous.resetAt && previous.count >= LOGIN_MAX_ATTEMPTS) {
    res.setHeader("Retry-After", String(Math.ceil((previous.resetAt - now) / 1000)));
    return res.status(429).json({ error: "Too many sign-in attempts. Please try again later." });
  }

  // Admin sign-in from the customer login form: the identifier may be the admin username instead of an email.
  const identifier = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  const email = identifier.toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!identifier || identifier.length > 254 || (!looksLikeEmail && identifier.length > 120) || !password || password.length > 128) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const turnstileToken = typeof req.body?.turnstileToken === "string" ? req.body.turnstileToken.trim() : "";
  if (!turnstileSecret) {
    return res.status(503).json({ error: "Login security check is not configured. Please contact the site administrator." });
  }
  if (!turnstileToken || turnstileToken.length > 2048) {
    return res.status(400).json({ error: "Please complete the security check and try again." });
  }
  try {
    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: turnstileSecret,
        response: turnstileToken,
        remoteip: req.ip,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const result = await verification.json();
    if (!verification.ok || result.success !== true || result.action !== "customer_login") {
      return res.status(400).json({ error: "Security check failed. Please complete it again." });
    }
  } catch {
    return res.status(503).json({ error: "Could not verify the security check. Please try again." });
  }
  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: "Customer sign-in is not configured." });
  }

  try {
    let account;
    if (looksLikeEmail) {
      const [rows] = await pool.execute(
        `SELECT customer_id, customer_name, login_email, password_hash, is_registered
         FROM customers WHERE login_email = ? AND is_registered = TRUE LIMIT 1`,
        [email]
      );
      account = rows[0];
    }
    const passwordOk = account?.password_hash
      ? await bcrypt.compare(password, account.password_hash).catch(() => false)
      : false;

    if (!account || !passwordOk) {
      // Not a customer: accept the admin credentials with exactly the same checks as POST /api/admin/login.
      // Failures share this endpoint's rate limit and return the same generic message, so nothing reveals the admin username.
      if (process.env.JWT_SECRET && process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD && identifier === process.env.ADMIN_USERNAME) {
        let adminPasswordOk = await bcrypt.compare(password, process.env.ADMIN_PASSWORD).catch(() => false);
        if (!adminPasswordOk && process.env.NODE_ENV !== "production") {
          adminPasswordOk = password === process.env.ADMIN_PASSWORD;
        }
        if (adminPasswordOk) {
          customerLoginAttempts.delete(key);
          const adminToken = jwt.sign(
            { role: "admin", username: identifier },
            process.env.JWT_SECRET,
            { expiresIn: "8h" }
          );
          return res.json({ token: adminToken, username: identifier, role: "admin" });
        }
      }
      const attempt = previous && now < previous.resetAt
        ? previous
        : { count: 0, resetAt: now + LOGIN_WINDOW_MS };
      customerLoginAttempts.set(key, { ...attempt, count: attempt.count + 1 });
      return res.status(401).json({ error: "Email or password is incorrect." });
    }

    customerLoginAttempts.delete(key);
    const token = jwt.sign(
      { role: "customer", customer_id: Number(account.customer_id), password_tag: passwordTag(account.password_hash) },
      process.env.JWT_SECRET,
      { expiresIn: "8h" }
    );
    return res.json({
      token,
      customer: {
        customer_id: Number(account.customer_id),
        customer_name: account.customer_name,
        email: account.login_email,
      },
    });
  } catch (error) {
    if (error.code === "ER_BAD_FIELD_ERROR" || error.code === "ER_NO_SUCH_TABLE") {
      return res.status(503).json({ error: "Customer account setup is not complete yet. Please try again later." });
    }
    console.error("POST /api/customer-auth/login failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not sign in. Please try again." });
  }
});

const SIGNUP_DISCOUNT_PERCENT = 10;

app.get("/api/customer-auth/session", requireCustomer, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const [rows] = await pool.execute(
      `SELECT customer_id, customer_name, customer_phone, delivery_address, login_email, signup_offer_used_at,
              DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth, birthday_offer_used_year
       FROM customers WHERE customer_id = ? AND is_registered = TRUE LIMIT 1`,
      [Number(req.customer.customer_id)]
    );
    if (!rows.length) return res.status(401).json({ error: "Customer account is no longer available." });
    return res.json({
      customer: {
        customer_id: Number(rows[0].customer_id),
        customer_name: rows[0].customer_name,
        customer_phone: rows[0].customer_phone,
        delivery_address: rows[0].delivery_address,
        email: rows[0].login_email,
        signup_discount_percent: rows[0].signup_offer_used_at === null ? SIGNUP_DISCOUNT_PERCENT : 0,
        signup_offer_used_at: rows[0].signup_offer_used_at,
        date_of_birth: rows[0].date_of_birth,
        birthday_discount_percent: getBirthdayOfferYear(rows[0]) ? BIRTHDAY_DISCOUNT_PERCENT : 0,
      },
    });
  } catch (error) {
    if (error.code === "ER_BAD_FIELD_ERROR" || error.code === "ER_NO_SUCH_TABLE") {
      return res.status(503).json({ error: "Customer account setup is not complete yet. Please try again later." });
    }
    console.error("GET /api/customer-auth/session failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not check your customer session." });
  }
});

app.put("/api/customer/date-of-birth", requireCustomer, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const dateOfBirth = req.body?.date_of_birth;
  if (!isValidDateOfBirth(dateOfBirth)) {
    return res.status(400).json({ error: "Enter a valid date of birth that is today or earlier." });
  }

  const customerId = Number(req.customer.customer_id);
  try {
    let account = { date_of_birth: dateOfBirth };
    const [result] = await pool.execute(
      `UPDATE customers SET date_of_birth = ?
       WHERE customer_id = ? AND is_registered = TRUE AND date_of_birth IS NULL`,
      [dateOfBirth, customerId]
    );
    if (result.affectedRows === 0) {
      const [accounts] = await pool.execute(
        `SELECT DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth, birthday_offer_used_year
         FROM customers WHERE customer_id = ? AND is_registered = TRUE`,
        [customerId]
      );
      if (!accounts.length) return res.status(401).json({ error: "Customer account is no longer available." });
      [account] = accounts;
      if (account.date_of_birth !== dateOfBirth) {
        return res.status(409).json({ error: "Your date of birth is already saved and cannot be changed. Reload to see the saved date." });
      }
    }
    return res.json({
      date_of_birth: dateOfBirth,
      birthday_discount_percent: getBirthdayOfferYear(account) ? BIRTHDAY_DISCOUNT_PERCENT : 0,
    });
  } catch (error) {
    console.error("PUT /api/customer/date-of-birth failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not save your date of birth. Please try again." });
  }
});

app.get("/api/customer/orders", requireCustomer, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const [orders] = await pool.execute(
      `SELECT o.order_id,
              o.order_id AS receipt_number,
              o.created_at, o.order_type, o.order_status, o.total_amount,
              DATE_FORMAT(o.preferred_date, '%Y-%m-%d') AS preferred_date, o.preferred_time
       FROM customer_orders AS o
       JOIN customers AS c ON c.customer_id = o.customer_id AND c.is_registered = TRUE
       WHERE o.customer_id = ?
       ORDER BY o.created_at DESC, o.order_id DESC`,
      [Number(req.customer.customer_id)]
    );
    return res.json({ orders });
  } catch (error) {
    console.error("GET /api/customer/orders failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not load your orders. Please try again." });
  }
});

app.get("/api/customer/orders/:id/receipt.pdf", requireCustomer, async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).send("Invalid order number.");
  try {
    const [orderRows] = await pool.execute(
      `SELECT orders.order_id, orders.customer_name, orders.customer_phone, orders.payment_method,
              orders.payment_status, orders.stripe_card_brand, orders.stripe_card_last4, orders.order_type,
              orders.delivery_address, DATE_FORMAT(orders.preferred_date, '%Y-%m-%d') AS preferred_date,
              orders.preferred_time, orders.customer_notes,
              orders.delivery_charge, orders.discount_amount, orders.total_amount,
              orders.admin_remark, orders.order_status, orders.created_at
       FROM customer_orders AS orders
       JOIN customers AS account ON account.customer_id = orders.customer_id AND account.is_registered = TRUE
       WHERE orders.order_id = ? AND orders.customer_id = ? LIMIT 1`,
      [orderId, Number(req.customer.customer_id)]
    );
    if (!orderRows.length) return res.status(404).send("Receipt not found.");
    const [itemRows] = await pool.execute(
      `SELECT customer_order_items.item_name,
              customer_order_items.quantity,
              customer_order_items.unit_price,
              customer_order_items.line_total
       FROM customer_order_items
       WHERE customer_order_items.order_id = ?
       ORDER BY customer_order_items.order_item_id`,
      [orderId]
    );
    const [receiptNumberRows] = await pool.execute(
      `SELECT order_id AS receipt_number FROM customer_orders WHERE order_id = ?`,
      [orderId]
    );
    const receiptNumber = Number(receiptNumberRows[0]?.receipt_number) || orderId;
    const receiptPdf = await buildCustomerReceiptPdf(orderRows[0], itemRows, receiptNumber, {
      includePaymentPage: false,
      onePage: true,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=desi-dawat-receipt-${receiptNumber}.pdf`);
    res.setHeader("Content-Length", receiptPdf.length);
    res.setHeader("Cache-Control", "private, no-store");
    return res.send(receiptPdf);
  } catch (error) {
    console.error("GET customer order receipt failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this receipt. Please try again.");
  }
});

app.get("/api/customer/surprise-rewards", requireCustomer, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const [rows] = await pool.execute(
      `SELECT customer_surprise_rewards.reward_id,
              customer_surprise_rewards.sequence_position,
              customer_surprise_rewards.reward_type,
              customer_surprise_rewards.reward_value,
              customer_surprise_rewards.qualifying_order_id,
              qualifying_order.created_at AS qualifying_order_date,
              qualifying_order.order_id AS qualifying_order_receipt_number,
              customer_surprise_rewards.addon_item_id,
              menu_items.item_name AS addon_item_name,
              customer_surprise_rewards.expires_at,
              customer_surprise_rewards.created_at,
              customer_surprise_rewards.redeemed_at,
              customer_surprise_rewards.redemption_order_id,
              redemption_order.created_at AS redemption_order_date,
              redemption_order.order_id AS redemption_receipt_number
       FROM customer_surprise_rewards
       LEFT JOIN menu_items ON menu_items.item_id = customer_surprise_rewards.addon_item_id
       LEFT JOIN customer_orders AS qualifying_order
         ON qualifying_order.order_id = customer_surprise_rewards.qualifying_order_id
       LEFT JOIN customer_orders AS redemption_order
         ON redemption_order.order_id = customer_surprise_rewards.redemption_order_id
       WHERE customer_surprise_rewards.customer_id = ?
         AND (customer_surprise_rewards.redeemed_at IS NOT NULL
              OR (qualifying_order.order_status = 'completed'
                  AND (qualifying_order.payment_method <> 'stripe' OR qualifying_order.payment_status = 'paid')))
         AND (customer_surprise_rewards.redeemed_at IS NOT NULL
              OR customer_surprise_rewards.expires_at > NOW())
       ORDER BY (customer_surprise_rewards.redeemed_at IS NOT NULL) ASC,
                CASE
                  WHEN customer_surprise_rewards.redeemed_at IS NOT NULL
                    THEN COALESCE(redemption_order.created_at, customer_surprise_rewards.redeemed_at)
                  ELSE customer_surprise_rewards.created_at
                END ASC,
                customer_surprise_rewards.reward_id ASC`,
      [Number(req.customer.customer_id)]
    );
    return res.json({ rewards: rows });
  } catch (error) {
    console.error("GET /api/customer/surprise-rewards failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Surprise rewards are temporarily unavailable. Please try again later." });
  }
});

app.get("/api/admin/surprise-reward-dishes", requireAdmin, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT menu_items.item_id, menu_items.item_name, menu_items.price_eur, menu_items.main_category,
              menu_items.is_available, (surprise_reward_addon_items.item_id IS NOT NULL) AS is_reward_choice
       FROM menu_items
       LEFT JOIN surprise_reward_addon_items ON surprise_reward_addon_items.item_id = menu_items.item_id
       ORDER BY menu_items.main_category, menu_items.item_name`
    );
    return res.json({ items: rows });
  } catch (error) {
    console.error("GET /api/admin/surprise-reward-dishes failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not load surprise reward dish choices. Apply database migration 018 first." });
  }
});

function normalizeRewardCycle(value) {
  if (!Array.isArray(value) || value.length !== 15) return null;
  const cycle = [];
  for (const slot of value) {
    if (slot?.type === "addon") {
      cycle.push({ type: "addon" });
      continue;
    }
    const min = Number(slot?.min);
    const max = Number(slot?.max);
    if (slot?.type !== "percent" || !Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 10 || min > max) return null;
    cycle.push({ type: "percent", min, max });
  }
  return cycle;
}

app.get("/api/admin/surprise-reward-settings", requireAdmin, async (_req, res) => {
  try {
    const [[settings]] = await pool.query("SELECT validity_days, cycle_config FROM surprise_reward_settings WHERE settings_id = 1");
    if (!settings) return res.status(503).json({ error: "Reward settings are missing. Apply database migration 018." });
    let cycle = settings.cycle_config;
    if (typeof cycle === "string") cycle = JSON.parse(cycle);
    return res.json({ validity_days: Number(settings.validity_days), cycle_config: cycle });
  } catch (error) {
    console.error("GET /api/admin/surprise-reward-settings failed:", error.code || "UNKNOWN");
    return res.status(503).json({ error: "Reward setup is incomplete. Apply database migration 018 and reload this page." });
  }
});

app.put("/api/admin/surprise-reward-settings", requireAdmin, async (req, res) => {
  const cycle = normalizeRewardCycle(req.body?.cycle_config);
  const validityDays = Number(req.body?.validity_days);
  if (!cycle || !Number.isInteger(validityDays) || validityDays < 1 || validityDays > 90) {
    return res.status(400).json({ error: "Set exactly 15 reward positions, percentages from 1% to 10%, and coupon validity from 1 to 90 days." });
  }
  try {
    const [addonRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM surprise_reward_addon_items
       JOIN menu_items ON menu_items.item_id = surprise_reward_addon_items.item_id`
    );
    if (cycle.some((slot) => slot.type === "addon") && Number(addonRows[0]?.total) === 0) {
      return res.status(400).json({ error: "Select at least one add-on dish before saving a cycle that includes free dishes." });
    }
    await pool.execute(
      "UPDATE surprise_reward_settings SET validity_days = ?, cycle_config = ? WHERE settings_id = 1",
      [validityDays, JSON.stringify(cycle)]
    );
    return res.json({ validity_days: validityDays, cycle_config: cycle });
  } catch (error) {
    console.error("PUT /api/admin/surprise-reward-settings failed:", error.code || "UNKNOWN");
    return res.status(503).json({ error: "Could not save reward settings. Apply database migration 018 and try again." });
  }
});

app.put("/api/admin/surprise-reward-dishes", requireAdmin, async (req, res) => {
  const itemIds = req.body?.item_ids;
  if (!Array.isArray(itemIds) || itemIds.length > 200 || itemIds.some((id) => !Number.isInteger(Number(id)) || Number(id) < 1)) {
    return res.status(400).json({ error: "Choose at least one valid menu dish for add-on rewards." });
  }
  const ids = [...new Set(itemIds.map(Number))];
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const [available] = await connection.execute(
        `SELECT item_id FROM menu_items WHERE item_id IN (${placeholders})`, ids
      );
      if (available.length !== ids.length) {
        await connection.rollback();
        return res.status(400).json({ error: "Choose existing menu dishes for the reward pool." });
      }
    }
    await connection.query("DELETE FROM surprise_reward_addon_items");
    for (const id of ids) await connection.execute("INSERT INTO surprise_reward_addon_items (item_id) VALUES (?)", [id]);
    await connection.commit();
    return res.json({ item_ids: ids });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("PUT /api/admin/surprise-reward-dishes failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not save surprise reward dish choices." });
  } finally {
    connection?.release();
  }
});

// Admin: list all items, including hidden items.
app.get("/api/admin/menu", requireAdmin, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ${publicColumns}
       FROM menu_items
       ORDER BY item_id`
    );

    res.json(rows);
  } catch (error) {
    console.error("GET /api/admin/menu failed:", error.code || "UNKNOWN");

    res.status(500).json({
      error: "Could not load admin menu.",
    });
  }
});

// Admin: add a menu item.
app.post("/api/admin/menu", requireAdmin, async (req, res) => {
  const { item, error } = cleanItem(req.body || {});

  if (error) {
    return res.status(400).json({ error });
  }

  try {
    item.display_code = await resolveMenuCode(item.display_code);
    const [result] = await pool.execute(
      `INSERT INTO menu_items
       (display_code, main_category, subcategory, item_name, quantity_serving,
 price_eur, short_information, image_url, allergen_codes, is_available)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.display_code,
        item.main_category,
        item.subcategory || null,
        item.item_name,
        item.quantity_serving || null,
        item.price_eur,
        item.short_information || null,
item.image_url || null,
item.allergen_codes.join(",") || null,
item.is_available ? 1 : 0,
      ]
    );

    const [rows] = await pool.execute(
      `SELECT ${publicColumns}
       FROM menu_items
       WHERE item_id = ?`,
      [result.insertId]
    );

    res.status(201).json(rows[0]);
  } catch (error) {
    console.error("POST /api/admin/menu failed:", error.code || "UNKNOWN");

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "That menu item code is already in use. Choose a unique code." });
    }

    res.status(500).json({
      error: "Could not add item.",
    });
  }
});

// Admin: edit a menu item or change its visibility.
app.put("/api/admin/menu/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "Invalid item ID." });
  }

  const { item, error } = cleanItem(req.body || {});

  if (error) {
    return res.status(400).json({ error });
  }

  try {
    if (!item.display_code) {
      const [existingRows] = await pool.execute(
        "SELECT display_code FROM menu_items WHERE item_id = ?",
        [id]
      );
      item.display_code = existingRows[0]?.display_code || "";
    }
    item.display_code = await resolveMenuCode(item.display_code, id);
    const [result] = await pool.execute(
      `UPDATE menu_items
       SET display_code = ?,
           main_category = ?,
           subcategory = ?,
           item_name = ?,
           quantity_serving = ?,
           price_eur = ?,
           short_information = ?,
image_url = ?,
allergen_codes = ?,
is_available = ?
WHERE item_id = ?`,
      [
        item.display_code,
        item.main_category,
        item.subcategory || null,
        item.item_name,
        item.quantity_serving || null,
        item.price_eur,
        item.short_information || null,
item.image_url || null,
item.allergen_codes.join(",") || null,
item.is_available ? 1 : 0,
id,
      ]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        error: "Menu item not found.",
      });
    }

    const [rows] = await pool.execute(
      `SELECT ${publicColumns}
       FROM menu_items
       WHERE item_id = ?`,
      [id]
    );

    res.json(rows[0]);
  } catch (error) {
    console.error("PUT /api/admin/menu/:id failed:", error.code || "UNKNOWN");

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "That menu item code is already in use. Choose a unique code." });
    }

    res.status(500).json({
      error: "Could not update item.",
    });
  }
});

// Admin: delete a menu item.
app.delete("/api/admin/menu/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "Invalid item ID." });
  }

  try {
    const [result] = await pool.execute(
      "DELETE FROM menu_items WHERE item_id = ?",
      [id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        error: "Menu item not found.",
      });
    }

    res.json({ message: "Menu item deleted." });
  } catch (error) {
    console.error("DELETE /api/admin/menu/:id failed:", error.code || "UNKNOWN");

    res.status(500).json({
      error: "Could not delete item.",
    });
  }
});

function escapeReceiptHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function formatReceiptPreferredDate(value) {
  const date = String(value ?? "").slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : date;
}

function normalizeCustomerPhone(value) {
  return String(value ?? "").replace(/\D/g, "");
}

/* Public customer registration. Guest contact profiles are never claimed by phone alone. */
app.post("/api/customer-auth/register", async (req, res) => {
  const name = typeof req.body?.customer_name === "string" ? req.body.customer_name.trim() : "";
  const phone = typeof req.body?.customer_phone === "string" ? req.body.customer_phone.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const address = typeof req.body?.delivery_address === "string" ? req.body.delivery_address.trim() : "";
  const normalizedPhone = normalizeCustomerPhone(phone);
  const validName = name.length >= 2 && name.length <= 120 && /^[\p{L}\p{M}\s'-]+$/u.test(name);
  const validPhone = /^[+]?[0-9\s().-]{7,30}$/.test(phone) && normalizedPhone.length >= 7 && normalizedPhone.length <= 32;
  const validEmail = email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  if (!validName || !validPhone || !validEmail || password.length < 8 || password.length > 128 || address.length > 500) {
    return res.status(400).json({
      error: "Enter a valid name, phone number, and email. Passwords must be 8–128 characters.",
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [emailRows] = await connection.execute(
      "SELECT customer_id FROM customers WHERE login_email = ? LIMIT 1 FOR UPDATE",
      [email]
    );
    if (emailRows.length) {
      await connection.rollback();
      return res.status(409).json({ error: "An account already uses this email. Please log in instead." });
    }

    const [phoneRows] = await connection.execute(
      "SELECT customer_id, is_registered FROM customers WHERE phone_normalized IN (?, ?) AND is_registered = TRUE LIMIT 1 FOR UPDATE",
      [normalizedPhone, `account:${normalizedPhone}`]
    );
    if (phoneRows.length) {
      await connection.rollback();
      return res.status(409).json({
        error: "This phone number is already linked to an account. Please use another number or log in.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await connection.execute(
      `INSERT INTO customers
       (customer_name, customer_phone, phone_normalized, email, login_email, password_hash, is_registered, delivery_address)
       VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)` ,
      // Account keys are separate from guest phone keys. Matching contact details never claim guest profiles or orders.
      [name, phone, `account:${normalizedPhone}`, email, email, passwordHash, address || null]
    );

    await connection.commit();
    return res.status(201).json({
      message: "Your account has been created. You can now log in.",
      customer: { customer_id: result.insertId, customer_name: name, email },
    });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "An account or customer profile already uses one of these details." });
    }
    if (error.code === "ER_BAD_FIELD_ERROR" || error.code === "ER_NO_SUCH_TABLE") {
      return res.status(503).json({ error: "Customer account setup is not complete yet. Please try again later." });
    }
    console.error("POST /api/customer-auth/register failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not create your account." });
  } finally {
    connection?.release();
  }
});

export function buildCustomerReceiptHtml(order, items, receiptNumber) {
  const money = (amount) => Number(amount || 0).toFixed(2);
  const subtotal = Number(order.total_amount || 0) - Number(order.delivery_charge || 0) + Number(order.discount_amount || 0);
  const total = money(order.total_amount);
  const deliveryChargePending = order.order_type === "delivery" && String(order.customer_notes || "").includes("DELIVERY CHARGE PENDING MANUAL REVIEW");
  let logoImage = "";
  let mobilePayQr = "";
  try {
    const logoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/receipts/LOGO.jpeg");
    logoImage = `data:image/jpeg;base64,${fs.readFileSync(logoPath).toString("base64")}`;
  } catch (error) {
    console.error("Restaurant logo is unavailable for receipt:", error.code || "UNKNOWN");
  }
  try {
    const qrPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/receipts/Mobile_Pay_QR.jpeg");
    mobilePayQr = `data:image/jpeg;base64,${fs.readFileSync(qrPath).toString("base64")}`;
  } catch (error) {
    console.error("MobilePay QR is unavailable for receipt:", error.code || "UNKNOWN");
  }
  const itemRows = items.map((item) => `<tr><td>${escapeReceiptHtml(item.item_name)}</td><td>${escapeReceiptHtml(item.quantity)}</td><td>€${money(item.unit_price)}</td><td>€${money(item.line_total)}</td></tr>`).join("");
  const address = order.delivery_address
    ? `<p><strong>Toimitusosoite / Delivery address:</strong><br>${escapeReceiptHtml(order.delivery_address)}</p>`
    : "";
  const preferredSchedule = `${order.preferred_date ? `${formatReceiptPreferredDate(order.preferred_date)} · ` : ""}${String(order.preferred_time || "-").slice(0, 5)}`;
  const preferredTime = `<p><strong>Toivottu ${order.order_type === "delivery" ? "toimitusaika" : "noutoaika"} / Preferred ${order.order_type === "delivery" ? "delivery" : "pickup"} time:</strong><br>${escapeReceiptHtml(preferredSchedule)}</p>`;
  const customerNotes = String(order.customer_notes || "")
    .split(/\r?\n/)
    .filter((line) => !/^(DELIVERY CHARGE PENDING MANUAL REVIEW|ORDER REVIEW REQUIRED:)/.test(line.trim()))
    .join("\n")
    .trim();
  const notes = customerNotes
    ? `<p><strong>Lisätiedot / Instructions:</strong><br>${escapeReceiptHtml(customerNotes)}</p>`
    : "";
  const charge = order.order_type !== "delivery"
    ? { label: "Kuljetusmaksu / Delivery fee", value: "Ei sovellu / Not applicable" }
    : deliveryChargePending
      ? { label: "Kuljetusmaksu / Delivery fee", value: "Soveltuvan mukaan / As applicable" }
      : { label: "Kuljetusmaksu / Delivery fee (sisältyy / included)", value: `€${money(order.delivery_charge)}` };
  const date = order.created_at ? new Date(order.created_at).toLocaleString("fi-FI", { timeZone: "Europe/Helsinki" }) : "—";
  const status = order.order_status === "confirmed" ? "Vahvistettu / Confirmed" : escapeReceiptHtml(order.order_status);
  const paymentStatus = order.payment_method === "stripe"
    ? order.payment_status === "refunded"
      ? `Hyvitetty / Refunded €${money(order.refunded_amount)}`
      : order.payment_status === "partially_refunded"
        ? `Osittain hyvitetty / Partially refunded €${money(order.refunded_amount)}`
        : order.payment_status === "paid"
      ? `Maksettu kortilla / Paid by ${escapeReceiptHtml(order.stripe_card_brand || "card")}${order.stripe_card_last4 ? ` ****${escapeReceiptHtml(order.stripe_card_last4)}` : ""}`
      : order.payment_status === "failed" ? "Verkkomaksu epäonnistui / Online payment failed"
        : order.payment_status === "expired" ? "Maksuistunto vanhentunut / Online checkout expired" : "Odottaa verkkomaksua / Awaiting online payment"
    : order.payment_method === "iban_transfer" ? "Tilisiirto / Bank transfer"
      : order.payment_method === "mobile_scan_pay" ? "MobilePay QR" : "Maksu noudon tai toimituksen yhteydessä / Pay on delivery or pickup";

  return `<!doctype html><html lang="fi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Desi Dawat Tilauskuitti / Receipt #${escapeReceiptHtml(receiptNumber)}</title><style>
*{box-sizing:border-box}body{font:11.5px/1.4 Arial,sans-serif;color:#202124;max-width:760px;margin:18px auto;padding:24px 30px;background:#fff;border:1px solid #c79b35;border-top:6px solid #c79b35}h1,h2{color:#202124}.title{padding:9px 11px;background:#fff7e9;border-left:4px solid #c79b35;color:#791d2a;font-weight:800}.details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 9px}.details p{margin:4px 0;padding:6px 8px;background:#fcf8f2;border:1px solid #eee4d7;border-radius:4px;overflow-wrap:anywhere}.customer-note-box{height:48px;margin:8px 0;border:1px solid #9aa0a6;border-radius:3px;padding:5px 7px;color:#5f6368;font-size:10px}.customer-note-box span{background:#fff;padding-right:5px}table{width:100%;border-collapse:collapse;margin:12px 0;border:1px solid #ead8b8}th,td{text-align:left;padding:6px 7px;border-bottom:1px solid #eee4d7}thead{background:#791d2a;color:#fff}td:nth-child(n+2),th:nth-child(n+2){text-align:right}.total{margin:10px 0;padding:10px 12px;text-align:right;font-size:19px;background:#fff3d9;border-left:5px solid #c79b35;color:#791d2a}.pending{padding:10px;background:#fff5df;border-left:4px solid #c79b35}.page-one{break-after:page;page-break-after:always}.payment-page{min-height:265mm;margin:16px 0 0;padding:22px 26px;background:#faf6ef;border:1.5px solid #d5be95;border-top:6px solid #791d2a;border-radius:10px;break-before:page;page-break-before:always;font-family:'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;color:#1a1a1a}.payment-brand{text-align:center;padding-bottom:12px;margin-bottom:16px;border-bottom:1.5px solid #e2cfa8}.payment-brand p{margin:3px 0;color:#333333;font-size:13px;font-weight:500}.payment-brand p.payment-subtitle{font-size:15px;font-weight:700;color:#791d2a}.payment-amount-banner{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;margin:0 0 16px;background:#fff4d6;border:1.5px solid #d9b563;border-left:5px solid #c79b35;border-radius:10px}.payment-amount-banner span{font-size:12.5px;font-weight:700;letter-spacing:.4px;color:#4a3412}.payment-amount-banner strong{font-size:21px;font-weight:800;color:#791d2a}.payment-option{margin:16px 0;padding:16px 18px;background:#ffffff;border:1.5px solid #d5be95;border-left:5px solid #791d2a;border-radius:10px;box-shadow:0 2px 8px rgba(48,21,14,.07);break-inside:avoid;text-align:left}.payment-option:last-child{margin-bottom:0}.payment-option h2{margin:0 0 10px;font-size:16px;font-weight:700;color:#791d2a;text-align:left}.payment-option p{margin:5px 0;font-size:13px;font-weight:500;line-height:1.5;color:#1a1a1a;text-align:left}.payment-option p.payment-en{color:#333333;font-size:13px;font-weight:400;line-height:1.5}.qr-col{display:flex;flex-direction:column;align-items:stretch;text-align:left;gap:8px}.qr-col img{display:block;width:100%;max-width:260px;height:auto;margin:4px auto;border-radius:12px;object-fit:contain}.payment-info-box{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;max-width:none;margin:6px 0 8px;padding:10px 14px;background:#fcfaf5;border:1px solid #d9c6a3;border-radius:8px;text-align:left}.payment-info-label{display:block;font-size:12px;font-weight:600;color:#4a3b32;margin-bottom:2px}.payment-info-value{display:block;font-size:15.5px;font-weight:700;letter-spacing:.3px;color:#111111}.copy-btn{background:#791d2a;color:#fff;border:0;border-radius:6px;padding:8px 14px;font:700 12.5px/1 'Segoe UI',system-ui,-apple-system,Arial,sans-serif;cursor:pointer;white-space:nowrap;flex-shrink:0}.copy-btn:hover{background:#5e141f}.receipt-note{margin-top:16px;color:#791d2a;font-weight:600}.totals-summary{margin:10px 0 8px}.totals-summary p{display:flex;justify-content:flex-end;align-items:baseline;gap:14px;margin:3px 0;padding:0 12px;text-align:right}.totals-summary .totals-label{color:#35231d;white-space:nowrap}.totals-summary .totals-value{min-width:150px;text-align:right;font-weight:700;white-space:nowrap}.total{margin:8px 0 10px;padding:10px 0}.receipt-meta{margin:6px 0}.receipt-meta p{margin:3px 0;padding:0}.receipt-thanks{margin:18px 0 4px;text-align:center;color:#791d2a;font-weight:700}@page{size:A4;margin:8mm}@media print{body{max-width:none;margin:0;padding:0;border:0;border-top:4px solid #c79b35}.page-one{min-height:270mm;break-after:page;page-break-after:always}.payment-page{min-height:268mm;margin:0;padding:10mm 12mm;break-before:page;page-break-before:always}.title,thead,.total,.payment-amount-banner,.payment-option,.payment-info-box{-webkit-print-color-adjust:exact;print-color-adjust:exact}.qr-col img{max-width:235px}.copy-btn{display:none!important}table,.details,.total,header{break-inside:avoid}}
${letterheadStyles()}</style></head><body><section class="page-one">${renderLetterheadHtml({ logoSrc: logoImage || LETTERHEAD.logo })}<div class="title">TILAUSKUITTI / ORDER RECEIPT · #${escapeReceiptHtml(receiptNumber)}</div><section class="details"><p><strong>Päivämäärä / Date:</strong><br>${escapeReceiptHtml(date)}</p><p><strong>Asiakas / Customer:</strong><br>${escapeReceiptHtml(order.customer_name)}</p><p><strong>Puhelin / Phone:</strong><br>${escapeReceiptHtml(order.customer_phone)}</p><p><strong>Tilaustapa / Order type:</strong><br>${order.order_type === "delivery" ? "Kotiinkuljetus / Home delivery" : "Nouto / Takeaway"}</p>${address}${preferredTime}${notes}</section><div class="customer-note-box"><span>Asiakkaan huomio / Customer note:</span></div><h2>Tuotteet / Items</h2><table><thead><tr><th>Tuote / Item</th><th>Määrä / Qty</th><th>Hinta / Price</th><th>Yhteensä / Total</th></tr></thead><tbody>${itemRows}</tbody></table><div class="totals-summary"><p><span class="totals-label">Ruokien välisumma / Food subtotal:</span> <strong class="totals-value">€${money(subtotal)}</strong></p>${Number(order.discount_amount || 0) > 0 ? `<p><span class="totals-label">Alennus / Discount:</span> <strong class="totals-value">−€${money(order.discount_amount)}</strong></p>` : ""}<p><span class="totals-label">${charge.label}:</span> <strong class="totals-value">${charge.value}</strong></p></div><h2 class="total">YHTEENSÄ / TOTAL: €${total}</h2><div class="receipt-meta"><p><strong>Maksutapa / Payment:</strong> ${paymentStatus}</p><p><strong>Tilauksen tila / Order status:</strong> ${status}</p></div><p class="receipt-thanks">Kiitos, kun tilasit Desi Dawatista! / Thank you for ordering from Desi Dawat!</p></section>${order.payment_method === "stripe" ? "" : `<section class="payment-page"><header class="payment-brand"><p class="payment-subtitle">Maksutavat / Payment Options</p><p>Kuitti / Receipt #${escapeReceiptHtml(receiptNumber)} · Maksettava / Amount due: €${total}</p></header><div class="payment-amount-banner"><span>MAKSETTAVA / AMOUNT DUE</span><strong>€${total}</strong></div><div class="payment-option payment-option-mobilepay"><h2>1. Maksa MobilePaylla / MobilePay</h2><div class="qr-col">${mobilePayQr ? `<img src="${mobilePayQr}" alt="MobilePay QR-koodi / MobilePay QR code" width="737" height="905">` : ""}<div class="payment-info-box"><div><span class="payment-info-label">MobilePay-numero / MobilePay number (Ruchi Srivastava)</span><strong class="payment-info-value">+358 44 9803211</strong></div><button type="button" class="copy-btn" data-copy="+358449803211">Kopioi / Copy</button></div><p>Skannaa QR-koodi tai kopioi numero maksaaksesi MobilePaylla.</p><p class="payment-en">Please scan the QR code or copy the number to pay via MobilePay.</p></div></div><div class="payment-option"><h2>2. Tilisiirto / Bank Transfer (OP Bank)</h2><p><strong>Tilinomistaja / Account holder:</strong> Ruchi Srivastava · OP Bank, Finland</p><div class="payment-info-box"><div><span class="payment-info-label">IBAN · BIC/SWIFT: OKOYFIHH</span><strong class="payment-info-value">FI61 5744 5020 0942 71</strong></div><button type="button" class="copy-btn" data-copy="FI6157445020094271">Kopioi / Copy</button></div><p>Kopioi yllä oleva tilinumero tilisiirtoa varten (€${total}).</p><p class="payment-en">Please copy the above bank account number for bank transfer (€${total}).</p></div><div class="payment-option"><h2>3. Käteinen / Cash</h2><p>Maksa €${total} käteisellä noudon tai toimituksen yhteydessä.</p><p class="payment-en">Please pay €${total} in cash on pickup or delivery.</p></div></section>`}<script>(function(){function fb(v,cb){var t=document.createElement("textarea");t.value=v;t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();try{document.execCommand("copy");cb();}catch(e){}document.body.removeChild(t);}document.querySelectorAll(".copy-btn").forEach(function(b){b.addEventListener("click",function(){var v=b.getAttribute("data-copy")||"";var orig=b.getAttribute("data-label")||b.textContent;b.setAttribute("data-label",orig);var ok=function(){b.textContent="Kopioitu! / Copied!";setTimeout(function(){b.textContent=orig;},2000);};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(v).then(ok,function(){fb(v,ok);});}else{fb(v,ok);}});});})();<\/script></body></html>`;
}

/* Public customer web receipt for the short link /r/<orderId>-<8-char code>: the same 2-page interactive HTML receipt
   as the admin preview, plus OpenGraph preview tags, a sticky top bar with Download PDF, and phone-friendly spacing.
   The admin preview (/api/admin/orders/:id/receipt.html) keeps using buildCustomerReceiptHtml unchanged. */
function buildPublicCustomerReceiptHtml(order, items, receiptNumber, slug) {
  const baseHtml = buildCustomerReceiptHtml(order, items, receiptNumber);
  const numberText = escapeReceiptHtml(receiptNumber);
  const title = "Desi Dawat \u2014 Your Order Estimate #" + numberText;
  const pdfHref = "/r/" + encodeURIComponent(String(slug)) + "/pdf";
  const headExtras =
    '<meta property="og:title" content="' + title + '" />' +
    '<meta property="og:description" content="Order estimate and payment details from Desi Dawat, Oulu." />' +
    '<meta property="og:type" content="website" />' +
    "<style>" +
    ".customer-topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:10px;margin:-24px -30px 16px;padding:10px 14px;background:#791d2a;color:#fff;font:700 13.5px/1.3 'Segoe UI',system-ui,-apple-system,Arial,sans-serif;box-shadow:0 2px 6px rgba(48,21,14,.18)}" +
    ".customer-topbar-title{min-width:0;overflow-wrap:anywhere}" +
    ".customer-download-btn{display:inline-block;flex-shrink:0;padding:8px 14px;background:#fff;color:#791d2a;border-radius:6px;font-weight:700;text-decoration:none;white-space:nowrap}" +
    "@media print{.no-print{display:none!important}}" +
    "@media (max-width:600px){" +
    "body{margin:0 auto;padding:14px 12px 24px;border-left:0;border-right:0}" +
    ".customer-topbar{margin:-14px -12px 12px;padding:9px 12px;font-size:13px}" +
    ".customer-download-btn{padding:8px 11px}" +
    ".details{grid-template-columns:minmax(0,1fr)}" +
    "th,td{padding:6px 5px;overflow-wrap:anywhere}" +
    ".total{padding:10px 12px;font-size:17px}" +
    ".totals-summary p{padding:0 12px;gap:10px}.totals-summary .totals-value{min-width:0}" +
    ".payment-page{padding:16px 12px;min-height:auto}" +
    ".payment-option{padding:14px 12px}" +
    ".payment-info-box{flex-wrap:wrap;padding:10px 12px}" +
    ".payment-info-value{overflow-wrap:anywhere}" +
    ".copy-btn{padding:10px 14px;min-height:38px}" +
    ".payment-amount-banner{flex-wrap:wrap;gap:6px;padding:10px 12px}" +
    "}" +
    "</style>";
  const topBar =
    '<div class="customer-topbar no-print"><span class="customer-topbar-title">Desi Dawat \u00b7 Order Estimate #' + numberText + "</span>" +
    '<a class="customer-download-btn" href="' + pdfHref + '" download="Desi-Dawat-Order-Estimate-' + numberText + '.pdf">\u2b07 Download PDF</a></div>';
  let html = baseHtml;
  if (!/<meta name="viewport"/.test(html)) html = html.replace("<head>", '<head><meta name="viewport" content="width=device-width, initial-scale=1">');
  html = html.replace("</head>", headExtras + "</head>");
  html = html.replace("<body>", "<body>" + topBar);
  return html;
}

export function buildCustomerReceiptPdf(order, items, receiptNumber, { includePaymentPage = true, language = null, onePage = false } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, compress: false, info: { Title: `Desi Dawat Receipt #${receiptNumber}`, Author: "Desi Dawat" } });
    const chunks = [];
    const maroon = "#791D2A";
    const gold = "#C79B35";
    const ink = "#35231D";
    const muted = "#66584D";
    const cream = "#FFF7E9";
    const finnish = language === "fi";
    const labels = finnish ? {
      title: "TILAUSKUITTI",
      receiptNumber: "Kuitti nro",
      date: "Päivämäärä",
      customer: "Asiakas",
      phone: "Puhelin",
      type: "Tilaustyyppi",
      delivery: "Kotiinkuljetus",
      takeaway: "Nouto",
      preferredDelivery: "Toivottu toimitusaika",
      preferredTakeaway: "Toivottu noutoaika",
      address: "Toimitusosoite",
      instructions: "Lisätiedot",
      customerNote: "Asiakkaan huomio",
      items: "TUOTTEET",
      item: "Tuote",
      quantity: "Määrä",
      price: "Hinta",
      lineTotal: "Yhteensä",
      subtotal: "Ruokien välisumma",
      discount: "Alennus",
      deliveryCharge: "Kuljetusmaksu",
      pending: "Vahvistetaan",
      total: "YHTEENSÄ",
      status: "Tilauksen tila",
      payment: "Maksukuitti",
      confirmed: "Vahvistettu",
      thankYou: "Kiitos, kun tilasit Desi Dawatista!",
      brandTagline: LETTERHEAD.finnish,
    } : language === "en" ? {
      title: "ORDER RECEIPT",
      receiptNumber: "Receipt No.",
      date: "Date",
      customer: "Customer",
      phone: "Phone",
      type: "Order type",
      delivery: "Home delivery",
      takeaway: "Takeaway",
      preferredDelivery: "Preferred delivery time",
      preferredTakeaway: "Preferred pickup time",
      address: "Delivery address",
      instructions: "Instructions",
      customerNote: "Customer note",
      items: "ITEMS",
      item: "Item",
      quantity: "Qty",
      price: "Price",
      lineTotal: "Total",
      subtotal: "Food subtotal",
      discount: "Discount",
      deliveryCharge: "Delivery charge",
      pending: "Pending confirmation",
      total: "TOTAL",
      status: "Order status",
      payment: "Payment Receipt",
      confirmed: "Confirmed",
      thankYou: "Thank you for ordering from Desi Dawat!",
      brandTagline: LETTERHEAD.english,
    } : null;
    const pageWidth = doc.page.width;
    const left = 42;
    const right = pageWidth - left;
    const contentWidth = right - left;
    const money = (amount) => Number(amount || 0).toFixed(2);
    const total = money(order.total_amount);
    const subtotal = Number(order.total_amount || 0) - Number(order.delivery_charge || 0) + Number(order.discount_amount || 0);
    const receiptTitle = labels?.title || (order.payment_method === "stripe" && order.payment_status === "paid"
      ? "MAKSUKUITTI / PAYMENT RECEIPT"
      : "TILAUSKUITTI / ORDER RECEIPT");
    const deliveryChargePending = order.order_type === "delivery" && String(order.customer_notes || "").includes("DELIVERY CHARGE PENDING MANUAL REVIEW");
    const customerNotes = String(order.customer_notes || "").split(/\r?\n/)
      .filter((line) => !/^(DELIVERY CHARGE PENDING MANUAL REVIEW|ORDER REVIEW REQUIRED:)/.test(line.trim()))
      .join(" ").trim();
    const logoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/receipts/LOGO.jpeg");
    const qrPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/receipts/Mobile_Pay_QR.jpeg");
    const printText = (text, x, y, width, options = {}) => {
      doc.text(String(text ?? "—"), x, y, { width, height: options.height || 12, lineBreak: false, ellipsis: true, ...options });
    };
    const drawField = (label, value, x, y, width) => {
      const fieldHeight = onePage ? 28 : 34;
      doc.roundedRect(x, y, width, fieldHeight, 4).fillAndStroke(cream, "#EAD8B8");
      doc.font("Helvetica-Bold").fontSize(onePage ? 6.5 : 7.5).fillColor(maroon);
      printText(label, x + 8, y + 4, width - 16, { height: 8 });
      doc.font("Helvetica").fontSize(onePage ? 8 : 9).fillColor(ink);
      printText(value, x + 8, y + 15, width - 16, { height: 10 });
    };
    const fieldGap = onePage ? 32 : 40;
    const drawPaymentOption = (title, lines, x, y, width, height) => {
      doc.roundedRect(x, y, width, height, 6).fillAndStroke("#FFFFFF", "#DADCE0");
      doc.font("Helvetica-Bold").fontSize(12).fillColor(maroon);
      printText(title, x + 14, y + 12, width - 28, { height: 16 });
      doc.font("Helvetica").fontSize(10).fillColor(ink);
      lines.forEach((line, index) => printText(line, x + 14, y + 35 + (index * 17), width - 28, { height: 13 }));
    };

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Match the shared menu/document letterhead: hours on the left, restaurant identity on the right.
    doc.roundedRect(left, 20, contentWidth, 136, 6).lineWidth(1.5).strokeColor(gold).stroke();
    doc.roundedRect(left + 8, 34, 220, 108, 6).fillAndStroke(cream, gold);
    doc.font("Helvetica-Bold").fontSize(12).fillColor(maroon)
      .text("Aukioloajat / Opening hours", left + 18, 48, { width: 200 });
    LETTERHEAD.openingHours.forEach(({ days, hours }, index) => {
      doc.font("Helvetica-Bold").fontSize(9).fillColor(ink)
        .text(`${days}: ${hours}`, left + 18, 73 + index * 24, { width: 200 });
    });

    const brandLogoSize = 48;
    const logoX = left + 244;
    const brandTextX = logoX + brandLogoSize + 12;
    if (fs.existsSync(logoPath)) doc.image(logoPath, logoX, 55, { width: brandLogoSize, height: brandLogoSize });
    doc.font("Helvetica-Bold").fontSize(17).fillColor(maroon)
      .text(LETTERHEAD.name, brandTextX, 39, { width: right - brandTextX });
    if (labels) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor(ink)
        .text(labels.brandTagline, brandTextX, 63, { width: right - brandTextX });
    } else {
      doc.font("Helvetica-Bold").fontSize(8).fillColor(ink)
        .text(LETTERHEAD.finnish, brandTextX, 61, { width: right - brandTextX });
      doc.font("Helvetica-Bold").fontSize(8).fillColor(ink)
        .text(LETTERHEAD.english, brandTextX, 73, { width: right - brandTextX });
    }
    doc.font("Helvetica").fontSize(7.5).fillColor(muted)
      .text(LETTERHEAD.address, brandTextX, labels ? 77 : 85, { width: right - brandTextX });
    doc.font("Helvetica").fontSize(7.5).fillColor(muted)
      .text(`${finnish ? "Puh." : language === "en" ? "Tel." : "Puh. / Tel."} ${LETTERHEAD.phone}`, brandTextX, labels ? 89 : 97, { width: right - brandTextX });
    doc.font("Helvetica").fontSize(7.5).fillColor(muted)
      .text(`Email: ${LETTERHEAD.email}`, brandTextX, labels ? 101 : 109, { width: right - brandTextX });
    doc.moveTo(left, 168).lineTo(right, 168).lineWidth(1.5).strokeColor(gold).stroke();
    doc.roundedRect(left, 176, contentWidth, 28, 4).fill(maroon);
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#FFFFFF").text(`${receiptTitle} · #${receiptNumber}`, left + 10, 184, { width: contentWidth - 20, align: "center" });

    const date = order.created_at ? new Date(order.created_at).toLocaleString(finnish ? "fi-FI" : "en-FI", { timeZone: "Europe/Helsinki" }) : "—";
    const columnGap = 10;
    const columnWidth = (contentWidth - columnGap) / 2;
    let y = 212;
    drawField(labels?.receiptNumber || "Kuitti nro / Receipt No.", `#${receiptNumber}`, left, y, columnWidth);
    drawField(labels?.date || "Päivämäärä / Date", date, left + columnWidth + columnGap, y, columnWidth);
    y += fieldGap;
    drawField(labels?.customer || "Asiakas / Customer", order.customer_name, left, y, columnWidth);
    drawField(labels?.phone || "Puhelin / Phone", order.customer_phone, left + columnWidth + columnGap, y, columnWidth);
    y += fieldGap;
    drawField(labels?.type || "Tilaustyyppi / Order type", order.order_type === "delivery" ? (labels?.delivery || "Kotiinkuljetus / Home delivery") : (labels?.takeaway || "Nouto / Takeaway"), left, y, columnWidth);
    const preferredSchedule = `${order.preferred_date ? `${formatReceiptPreferredDate(order.preferred_date)} · ` : ""}${String(order.preferred_time || "-").slice(0, 5)}`;
    drawField(labels ? (order.order_type === "delivery" ? labels.preferredDelivery : labels.preferredTakeaway) : `Toivottu ${order.order_type === "delivery" ? "toimitusaika" : "noutoaika"} / Preferred time`, preferredSchedule, left + columnWidth + columnGap, y, columnWidth);
    y += fieldGap;
    if (order.payment_method === "stripe") {
      const paymentText = order.payment_status === "paid"
        ? `Maksettu kortilla / Paid by ${order.stripe_card_brand || "card"}${order.stripe_card_last4 ? ` ****${order.stripe_card_last4}` : ""}`
        : order.payment_status === "expired" ? "Maksuistunto vanhentunut / Online checkout expired"
          : order.payment_status === "failed" ? "Verkkomaksu epäonnistui / Online payment failed" : "Odottaa verkkomaksua / Awaiting online payment";
      drawField(labels?.payment || "Maksukuitti / Payment Receipt", paymentText, left, y, contentWidth);
      y += fieldGap;
    }
    if (order.delivery_address) {
      drawField(labels?.address || "Toimitusosoite / Delivery address", order.delivery_address, left, y, contentWidth);
      y += fieldGap;
    }
    if (customerNotes) {
      drawField(labels?.instructions || "Lisätiedot / Instructions", customerNotes, left, y, contentWidth);
      y += fieldGap;
    }

    const adminRemark = String(order.admin_remark || "").trim();
    if (adminRemark && !onePage) {
      drawField(labels?.customerNote || "Asiakkaan huomio / Customer note", adminRemark, left, y, contentWidth);
      y += fieldGap;
    }
    doc.font("Helvetica-Bold").fontSize(12).fillColor(maroon).text(labels?.items || "TUOTTEET / ITEMS", left, y + 2);
    y += 22;
    const tableHeaderHeight = onePage ? 18 : 22;
    doc.rect(left, y, contentWidth, tableHeaderHeight).fill(maroon);
    doc.font("Helvetica-Bold").fontSize(onePage ? 7 : 8.5).fillColor("#FFFFFF");
    printText(labels?.item || "Tuote / Item", left + 7, y + (onePage ? 5 : 7), 260, { height: 10 });
    printText(labels?.quantity || "Määrä / Qty", left + 278, y + (onePage ? 5 : 7), 48, { height: 10, align: "right" });
    printText(labels?.price || "Hinta / Price", left + 337, y + (onePage ? 5 : 7), 70, { height: 10, align: "right" });
    printText(labels?.lineTotal || "Yhteensä / Total", left + 414, y + (onePage ? 5 : 7), 92, { height: 10, align: "right" });
    y += tableHeaderHeight;
    const compactRows = onePage && items.length > 20;
    const reservedFooterHeight = onePage ? 105 + (Number(order.discount_amount || 0) > 0 ? 14 : 0) : 0;
    const availableRowsHeight = onePage ? Math.max(items.length * 5, doc.page.height - 55 - y - reservedFooterHeight) : Infinity;
    const itemNameWidth = 260;
    const preferredItemFontSize = onePage ? (compactRows ? 6.5 : 8) : items.length > 20 ? 7 : 8.5;
    let itemFontSize = preferredItemFontSize;
    const getItemRowHeights = (fontSize) => items.map((item) => {
      doc.font("Helvetica").fontSize(fontSize);
      const nameHeight = doc.heightOfString(String(item.item_name || "—"), { width: itemNameWidth, lineGap: 0 });
      return Math.max(fontSize + 4, nameHeight + 4);
    });
    let itemRowHeights = getItemRowHeights(itemFontSize);
    if (onePage) {
      // Keep every character of long combo names visible. Reduce the item font only as
      // much as needed to fit wrapped names and totals on the single-page receipt.
      while (itemFontSize > 5 && itemRowHeights.reduce((sum, height) => sum + height, 0) > availableRowsHeight) {
        itemFontSize = Math.max(5, itemFontSize - 0.5);
        itemRowHeights = getItemRowHeights(itemFontSize);
      }
    }
    for (const [index, item] of items.entries()) {
      const rowHeight = itemRowHeights[index];
      if (index % 2 === 1) doc.rect(left, y, contentWidth, rowHeight).fill("#FCF8F2");
      doc.font("Helvetica").fontSize(itemFontSize).fillColor(ink);
      const textY = y + Math.max(2, (rowHeight - itemFontSize) / 2);
      printText(item.item_name, left + 7, y + 2, itemNameWidth, {
        height: Math.max(itemFontSize + 2, rowHeight - 2),
        lineBreak: true,
        ellipsis: false,
      });
      printText(item.quantity, left + 278, textY, 48, { height: itemFontSize + 2, align: "right" });
      printText(`€${money(item.unit_price)}`, left + 337, textY, 70, { height: itemFontSize + 2, align: "right" });
      printText(`€${money(item.line_total)}`, left + 414, textY, 92, { height: itemFontSize + 2, align: "right" });
      doc.moveTo(left, y + rowHeight).lineTo(right, y + rowHeight).lineWidth(0.4).strokeColor("#E9DFD1").stroke();
      y += rowHeight;
    }
    y += onePage ? 5 : 10;
    doc.font("Helvetica").fontSize(onePage ? 8 : 9).fillColor(ink);
    printText(`${labels?.subtotal || "Ruokien välisumma / Food subtotal"}: €${money(subtotal)}`, left, y, contentWidth, { height: 12, align: "right" });
    y += onePage ? 13 : 17;
    if (Number(order.discount_amount || 0) > 0) {
      // PDFKit's built-in Helvetica font does not render the Unicode minus consistently; use an ASCII hyphen.
      printText(`${labels?.discount || "Alennus / Discount"}: - €${money(order.discount_amount)}`, left, y, contentWidth, { height: 12, align: "right" });
      y += onePage ? 14 : 17;
    }
    // Delivery fee sits with the other totals, above the total box, in the same right-aligned style as the subtotal.
    const deliveryFeeLabel = labels?.deliveryCharge || "Kuljetusmaksu / Delivery fee";
    const deliveryFeeLine = order.order_type === "delivery"
      ? deliveryChargePending
        ? `${deliveryFeeLabel}: Soveltuvan mukaan / As applicable`
        : `${deliveryFeeLabel} (sisältyy / included): €${money(order.delivery_charge)}`
      : `${deliveryFeeLabel}: Ei sovellu / Not applicable`;
    doc.font("Helvetica").fontSize(onePage ? 8 : 9).fillColor(ink);
    printText(deliveryFeeLine, left, y, contentWidth, { height: 12, align: "right" });
    y += onePage ? 13 : 17;
    const totalBoxHeight = onePage ? 25 : 30;
    doc.roundedRect(left, y, contentWidth, totalBoxHeight, 4).fill("#FFF0CC");
    doc.font("Helvetica-Bold").fontSize(onePage ? 12 : 14).fillColor(maroon).text(`${labels?.total || "YHTEENSÄ / TOTAL"}: €${total}`, left, y + (onePage ? 6 : 7), { width: contentWidth, align: "right" });
    y += onePage ? 31 : 40;
    const statusText = labels
      ? (order.order_status === "pending" ? labels.pending : labels.confirmed)
      : "Vahvistettu / Confirmed";
    doc.font("Helvetica-Bold").fontSize(onePage ? 8 : 9).fillColor(maroon).text(`${labels?.status || "Tilauksen tila / Order status"}: ${statusText}`, left, y, { width: contentWidth - 24 });
    y += onePage ? 16 : 24;
    doc.font("Helvetica-Bold").fontSize(onePage ? 8 : 9).fillColor(maroon).text(labels?.thankYou || "Kiitos, kun tilasit Desi Dawatista! / Thank you for ordering from Desi Dawat!", left, Math.min(y, doc.page.height - 55), { width: contentWidth, align: "center" });

    if (includePaymentPage && order.payment_method !== "stripe") {
    // Page 2 uses a slim header (full letterhead already appears on Page 1).
    doc.addPage({ size: "A4", margin: 40 });
    doc.font("Helvetica-Bold").fontSize(15).fillColor(maroon).text("MAKSUTAVAT / PAYMENT OPTIONS", left, 36, { width: contentWidth, align: "center" });
    doc.font("Helvetica").fontSize(10).fillColor("#333333").text(`Kuitti / Receipt ${receiptNumber ? "#" + receiptNumber : ""} · Maksettava / Amount due: €${total}`, left, 58, { width: contentWidth, align: "center" });
    doc.moveTo(left, 80).lineTo(right, 80).lineWidth(1.5).strokeColor(gold).stroke();

    doc.roundedRect(left, 98, contentWidth, 330, 6).fillAndStroke("#FFFFFF", "#D5BE95");
    doc.rect(left, 98, 4, 330).fill(maroon);
    doc.font("Helvetica-Bold").fontSize(12).fillColor(maroon).text("1. Maksa MobilePaylla / MobilePay", left + 16, 112, { width: contentWidth - 32, align: "left" });
    if (fs.existsSync(qrPath)) doc.image(qrPath, left + (contentWidth - 190) / 2, 134, { fit: [190, 234], align: "center" });
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#1A1A1A").text("MobilePay: +358 44 9803211 (Ruchi Srivastava)", left + 16, 376, { width: contentWidth - 32, align: "left" });
    doc.font("Helvetica").fontSize(8.5).fillColor("#222222").text("Skannaa QR-koodi maksaaksesi MobilePaylla.\nPlease scan the QR code to pay via MobilePay.", left + 16, 392, { width: contentWidth - 32, align: "left" });

    drawPaymentOption("2. Tilisiirto / Bank Transfer (OP Bank)", [
      "Tilinomistaja / Account holder: Ruchi Srivastava · OP Bank, Finland",
      "IBAN: FI61 5744 5020 0942 71 · BIC/SWIFT: OKOYFIHH",
      `Kopioi yllä oleva tilinumero tilisiirtoa varten (€${total}).`,
      `Please copy the above bank account number for bank transfer (€${total}).`,
    ], left, 446, contentWidth, 134);

    drawPaymentOption("3. Käteinen / Cash", [
      `Maksa €${total} käteisellä noudon tai toimituksen yhteydessä.`,
      `Please pay €${total} in cash on pickup or delivery.`,
    ], left, 598, contentWidth, 88);
    // Keep the footer above PDFKit's bottom margin; writing at 812 creates a blank overflow page.
    doc.font("Helvetica").fontSize(9).fillColor(muted).text(`${LETTERHEAD.name} · ${LETTERHEAD.address} · ${LETTERHEAD.phone}`, left, 790, { width: contentWidth, align: "center" });
    }

    doc.end();
  });
}

app.post("/api/orders", (req, res, next) => {
  if (req.headers.authorization === undefined) return next();
  return requireCustomer(req, res, next);
}, async (req, res) => {
  const {
  customer_name,
  customer_phone,
  order_type,
  payment_method,
  stripe_payment_method,
  customer_email,
  delivery_address,
  save_delivery_address,
  preferred_date,
  preferred_time,
  delivery_charge_manual_review,
  customer_notes,
  apply_signup_offer,
  apply_birthday_offer,
  apply_surprise_reward_id,
  items,
} = req.body || {};
  // Keep already-open card-only checkout tabs compatible while the new method selector rolls out.
  const selectedStripePaymentMethod = payment_method === "stripe" && !stripe_payment_method
    ? "card"
    : stripe_payment_method;
  const helsinkiDateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const datePart = (type) => helsinkiDateParts.find((part) => part.type === type)?.value;
  const effectivePreferredDate = preferred_date ?? `${datePart("year")}-${datePart("month")}-${datePart("day")}`;
  const parsedPreferredDate = new Date(`${effectivePreferredDate}T00:00:00Z`);
  const isValidPreferredDate = /^\d{4}-\d{2}-\d{2}$/.test(effectivePreferredDate)
    && !Number.isNaN(parsedPreferredDate.getTime())
    && parsedPreferredDate.toISOString().slice(0, 10) === effectivePreferredDate;
  const todayInHelsinki = `${datePart("year")}-${datePart("month")}-${datePart("day")}`;

  if (apply_signup_offer === true && !req.customer) {
    return res.status(403).json({ error: "Sign in to use the sign-up offer." });
  }
  if (apply_birthday_offer === true && !req.customer) {
    return res.status(403).json({ error: "Sign in to use the birthday offer." });
  }
  if (apply_surprise_reward_id != null && !req.customer) {
    return res.status(403).json({ error: "Sign in to use a surprise reward." });
  }
  if (apply_surprise_reward_id != null && (apply_signup_offer === true || apply_birthday_offer === true)) {
    return res.status(400).json({ error: "Use one customer offer per order." });
  }
  if (save_delivery_address === true && (!req.customer || order_type !== "delivery")) {
    return res.status(400).json({ error: "Sign in and choose delivery to save a delivery address." });
  }

  const validName = typeof customer_name === "string" &&
    customer_name.trim().length >= 2 && customer_name.trim().length <= 120 &&
    /^[\p{L}\p{M}\s'-]+$/u.test(customer_name.trim());
  const validPhone = typeof customer_phone === "string" &&
    /^[+]?[0-9\s()-]{7,30}$/.test(customer_phone.trim()) &&
    customer_phone.replace(/\D/g, "").length >= 7;
  if (
    !validName || !validPhone ||
    (delivery_address != null && (typeof delivery_address !== "string" || delivery_address.length > 500)) ||
    typeof effectivePreferredDate !== "string" || !isValidPreferredDate || effectivePreferredDate < todayInHelsinki ||
    typeof preferred_time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(preferred_time) ||
    (customer_notes != null && (typeof customer_notes !== "string" || customer_notes.length > 1000)) ||
    !Array.isArray(items) || items.length === 0 || items.length > 50
  ) {
    return res.status(400).json({ message: "Please provide valid customer and order details." });
  }
  const holidayBlockError = await holidayStore.validateOrderDateNotInHoliday(effectivePreferredDate);
  if (holidayBlockError) {
    return res.status(400).json({ message: holidayBlockError, error: holidayBlockError, code: "HOLIDAY_CLOSED" });
  }

  if (
    !["delivery", "takeaway"].includes(order_type) ||
    // Keep pay on delivery separate; online methods are Card, MobilePay and Klarna (SEPA hidden until EUR bank transfers are enabled in Stripe).
    !["mobile_scan_pay", "iban_transfer", "pay_on_delivery", "stripe"].includes(payment_method) ||
    (payment_method === "stripe" && !["card", "mobilepay", "klarna"].includes(selectedStripePaymentMethod)) ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return res.status(400).json({
      message: "Please provide valid customer and order details.",
    });
  }

  if (order_type === "delivery" && (!delivery_address?.trim() || delivery_address.trim().length < 6)) {
    return res.status(400).json({
      message: "Delivery address is required.",
    });
  }

  if (payment_method === "stripe" && !process.env.STRIPE_SECRET_KEY) {
    return res.status(503).json({
      code: "STRIPE_NOT_CONFIGURED",
      message: "Online payments are not configured yet. Please choose another payment method.",
    });
  }
  if (payment_method === "stripe" && process.env.NODE_ENV !== "production" && !process.env.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    return res.status(503).json({
      code: "STRIPE_TEST_KEY_REQUIRED",
      message: "Local checkout only accepts a Stripe test key.",
    });
  }
  if (payment_method === "stripe" && selectedStripePaymentMethod === "sepa_bank_transfer" &&
      (typeof customer_email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer_email.trim()) || customer_email.length > 254)) {
    return res.status(400).json({
      code: "STRIPE_EMAIL_REQUIRED",
      message: "Enter a valid email address to receive your bank transfer instructions.",
    });
  }

  // Shared retry ledger also protects cash, MobilePay and bank-transfer orders.
  // Legacy non-Stripe callers without a key remain compatible; current clients always send one.
  const idempotencyKey = String(req.get("Idempotency-Key") || "").trim();
  if ((payment_method === "stripe" || idempotencyKey) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return res.status(400).json({ code: "IDEMPOTENCY_KEY_REQUIRED", message: "Refresh checkout and try your order again." });
  }
  const requestHash = idempotencyKey
    ? createHash("sha256").update(JSON.stringify({ customer_id: req.customer?.customer_id || null, order: req.body })).digest("hex")
    : null;

  let openingRows = [];
  try {
    [openingRows] = await pool.query(
      `SELECT day_key, morning_open, morning_close, morning_closed,
              evening_open, evening_close, evening_closed
       FROM opening_hours`
    );
  } catch (error) {
    console.error("Opening hours unavailable; saving the order for restaurant review:", error.code || "UNKNOWN");
  }
  const acceptanceDecision = getPreferredOrderDecision(openingRows, preferred_time, new Date(), order_type, effectivePreferredDate);
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    if (idempotencyKey) {
      await connection.execute(
        "INSERT INTO stripe_checkout_idempotency (idempotency_key, request_hash, response_json) VALUES (?, ?, NULL)",
        [idempotencyKey, requestHash]
      );
    }

    let customerId = null;
    let signupOfferAvailable = false;
    let birthdayOfferYear = null;
    let previousBirthdayOfferYear = null;
    let surpriseReward = null;
    if (req.customer) {
      const [accounts] = await connection.execute(
        `SELECT customer_id, signup_offer_used_at, DATE_FORMAT(date_of_birth, '%Y-%m-%d') AS date_of_birth,
                birthday_offer_used_year FROM customers WHERE customer_id = ? AND is_registered = TRUE FOR UPDATE`,
        [Number(req.customer.customer_id)]
      );
      if (!accounts.length) {
        await connection.rollback();
        return res.status(401).json({ error: "Your customer account is no longer available. Please sign in again." });
      }
      customerId = accounts[0].customer_id;
      signupOfferAvailable = accounts[0].signup_offer_used_at === null;
      birthdayOfferYear = getBirthdayOfferYear(accounts[0]);
      previousBirthdayOfferYear = accounts[0].birthday_offer_used_year ?? null;
      if (apply_surprise_reward_id == null && apply_birthday_offer === true && !birthdayOfferYear) {
        await connection.rollback();
        return res.status(409).json({
          code: "BIRTHDAY_OFFER_CHANGED",
          error: "Your birthday offer availability has changed. Review the updated total before placing your order.",
        });
      }
      if (!birthdayOfferYear && apply_signup_offer === true && !signupOfferAvailable) {
        await connection.rollback();
        return res.status(409).json({
          code: "SIGNUP_OFFER_UNAVAILABLE",
          error: "Your sign-up offer has already been used. Review the updated total before placing your order.",
        });
      }
      if (apply_surprise_reward_id != null) {
        const rewardId = Number(apply_surprise_reward_id);
        if (!Number.isInteger(rewardId) || rewardId < 1) {
          await connection.rollback();
          return res.status(400).json({ error: "Choose a valid surprise reward." });
        }
        const [rewardRows] = await connection.execute(
          `SELECT r.reward_id, r.reward_type, r.reward_value, r.addon_item_id
           FROM customer_surprise_rewards AS r
           JOIN customer_orders AS qualifying ON qualifying.order_id = r.qualifying_order_id
           WHERE r.reward_id = ? AND r.customer_id = ? AND r.redeemed_at IS NULL AND r.expires_at > NOW()
             AND qualifying.order_status = 'completed'
             AND (qualifying.payment_method <> 'stripe' OR qualifying.payment_status = 'paid')
           FOR UPDATE`,
          [rewardId, customerId]
        );
        if (!rewardRows.length) {
          await connection.rollback();
          return res.status(409).json({ code: "SURPRISE_REWARD_UNAVAILABLE", error: "That surprise reward has expired or was already used. Review your available offers." });
        }
        surpriseReward = rewardRows[0];
      }
    } else {
      await connection.execute(
        `INSERT INTO customers
         (customer_name, customer_phone, phone_normalized, delivery_address)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           customer_name = IF(is_registered = FALSE, VALUES(customer_name), customer_name),
           customer_phone = IF(is_registered = FALSE, VALUES(customer_phone), customer_phone),
           delivery_address = IF(is_registered = FALSE, COALESCE(VALUES(delivery_address), delivery_address), delivery_address),
           is_archived = IF(is_registered = FALSE, FALSE, is_archived)`,
        [
          customer_name.trim(),
          customer_phone.trim(),
          normalizeCustomerPhone(customer_phone),
          order_type === "delivery" ? delivery_address.trim() : null,
        ]
      );
    }

    let totalAmount = 0;
    const orderItems = [];

    for (const cartItem of items) {
      const itemId = Number(cartItem.item_id);
      const quantity = Number(cartItem.quantity);

      if (
        !Number.isInteger(itemId) ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 100
      ) {
        const invalidItemError = new Error("Invalid dish or quantity.");
        invalidItemError.statusCode = 400;
        throw invalidItemError;
      }

      const [rows] = await connection.execute(
        `SELECT item_id, item_name, display_code, price_eur
         FROM menu_items
         WHERE item_id = ? AND is_available = 1`,
        [itemId]
      );

      if (rows.length === 0) {
        const unavailableItemError = new Error("A selected dish is unavailable.");
        unavailableItemError.statusCode = 409;
        throw unavailableItemError;
      }

      const dish = rows[0];
      const unitPrice = Number(dish.price_eur);
      const lineTotal = Number((unitPrice * quantity).toFixed(2));

      totalAmount += lineTotal;

      orderItems.push({
        item_id: dish.item_id,
        item_name: dish.display_code ? `${dish.item_name} (${dish.display_code})` : dish.item_name,
        quantity,
        unit_price: unitPrice,
        line_total: lineTotal,
      });
    }

    totalAmount = Number(totalAmount.toFixed(2));
    let deliveryCharge = 0;
    let deliveryChargePendingManualReview =
      order_type === "delivery" && delivery_charge_manual_review === true;
    if (order_type === "delivery" && !deliveryChargePendingManualReview) {
      try {
        const quote = await calculateDesiDawatDeliveryQuote(delivery_address, totalAmount);
        deliveryCharge = quote.delivery_charge;
      } catch (quoteError) {
        if (!["DELIVERY_ROUTE_UNAVAILABLE", "DELIVERY_OUT_OF_AREA"].includes(quoteError.code)) throw quoteError;
        // Save the order for staff to verify the address and set its delivery fee before accepting it.
        deliveryChargePendingManualReview = true;
        console.warn("Delivery route unavailable; order saved for manual fee review:", quoteError.message);
      }
    }
    if (deliveryChargePendingManualReview && payment_method !== "pay_on_delivery") {
      await connection.rollback();
      return res.status(409).json({code:"DELIVERY_FEE_UNRESOLVED", error:"Delivery could not be calculated. Edit your address or continue with Pay on delivery. The delivery fee will be added to your food total and paid on delivery."});
    }
    const foodSubtotal = totalAmount;
    let rewardAddonItem = null;
    if (surpriseReward?.reward_type === "addon") {
      if (!surpriseReward.addon_item_id) {
        await connection.rollback();
        return res.status(409).json({ code: "SURPRISE_REWARD_UNAVAILABLE", error: "This add-on reward is no longer available. Please contact the restaurant." });
      }
      const [addonRows] = await connection.execute(
        `SELECT menu_items.item_id, menu_items.item_name
         FROM menu_items
         JOIN surprise_reward_addon_items ON surprise_reward_addon_items.item_id = menu_items.item_id
         WHERE menu_items.item_id = ?`,
        [surpriseReward.addon_item_id]
      );
      if (!addonRows.length) {
        await connection.rollback();
        return res.status(409).json({ code: "SURPRISE_REWARD_UNAVAILABLE", error: "The add-on dish is no longer available. Review your offers or contact the restaurant." });
      }
      rewardAddonItem = addonRows[0];
      orderItems.push({ item_id: rewardAddonItem.item_id, item_name: rewardAddonItem.item_name, quantity: 1, unit_price: 0, line_total: 0 });
    }
    const offerPercent = surpriseReward?.reward_type === "percent" ? Number(surpriseReward.reward_value)
      : surpriseReward ? 0
        : apply_birthday_offer === true && birthdayOfferYear ? BIRTHDAY_DISCOUNT_PERCENT
          : apply_signup_offer === true && signupOfferAvailable ? SIGNUP_DISCOUNT_PERCENT : 0;
    const discountAmount = Math.round(Math.round(foodSubtotal * 100) * offerPercent / 100) / 100;
    const discountPercent = discountAmount > 0 ? offerPercent : 0;
    totalAmount = Number((foodSubtotal - discountAmount + deliveryCharge).toFixed(2));

    // Keep restaurant review details visible to staff in the Admin order notes.
    const persistedCustomerNotes = [
      customer_notes?.trim(),
      deliveryChargePendingManualReview ? "DELIVERY CHARGE PENDING MANUAL REVIEW — verify the address and confirm the fee with the customer." : null,
      !acceptanceDecision.confirmed ? `ORDER REVIEW REQUIRED: ${acceptanceDecision.code} — ${acceptanceDecision.reason}` : null,
    ].filter(Boolean).join("\n") || null;
    const [orderResult] = await connection.execute(
      `INSERT INTO customer_orders
       (customer_id, customer_name, customer_phone, order_type, payment_method,
        delivery_address, preferred_date, preferred_time, customer_notes, delivery_charge,
        discount_percent, discount_amount, total_amount, order_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerId,
        customer_name.trim(),
        customer_phone.trim(),
        order_type,
        payment_method,
        order_type === "delivery" ? delivery_address.trim() : null,
        effectivePreferredDate,
        preferred_time,
        persistedCustomerNotes,
        deliveryCharge,
        discountPercent,
        discountAmount,
        totalAmount,
        "pending",
      ]
    );

    const orderId = orderResult.insertId;

    for (const item of orderItems) {
      await connection.execute(
        `INSERT INTO customer_order_items
         (order_id, item_id, item_name, quantity,
          unit_price, line_total)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          item.item_id,
          item.item_name,
          item.quantity,
          item.unit_price,
          item.line_total,
        ]
      );
    }

    if (save_delivery_address === true) {
      await connection.execute(
        `UPDATE customers SET delivery_address = ?
         WHERE customer_id = ? AND is_registered = TRUE`,
        [delivery_address.trim(), customerId]
      );
    }

    const confirmationToken = jwt.sign(
      { purpose: "order-confirmation", orderId: Number(orderId), initiallyAccepted: Boolean(acceptanceDecision.confirmed) },
      process.env.JWT_SECRET, { expiresIn: "30d" }
    );
    let stripeSession = null;
    if (payment_method === "stripe") {
      stripeSession = await createStripeCheckoutSession({
        confirmationToken,
        language: req.body?.language === "en" ? "en" : "fi",
        orderId,
        totalAmount,
        orderType: order_type,
        accepted: acceptanceDecision.confirmed,
        origin: req.get("origin"),
        paymentMethod: selectedStripePaymentMethod,
        customerEmail: typeof customer_email === "string" ? customer_email.trim().toLowerCase() : "",
        customerName: customer_name.trim(),
        customerPhone: customer_phone.trim(),
      });
      await connection.execute(
        "UPDATE customer_orders SET stripe_checkout_session_id = ? WHERE order_id = ?",
        [stripeSession.id, orderId]
      );
    }

    if (!surpriseReward && discountAmount > 0 && apply_birthday_offer === true && birthdayOfferYear) {
      await connection.execute(
        "UPDATE customers SET birthday_offer_used_year = ? WHERE customer_id = ?",
        [birthdayOfferYear, customerId]
      );
    } else if (!surpriseReward && discountAmount > 0) {
      await connection.execute(
        "UPDATE customers SET signup_offer_used_at = CURRENT_TIMESTAMP WHERE customer_id = ?",
        [customerId]
      );
    }

    if (surpriseReward) {
      await connection.execute(
        `UPDATE customer_surprise_rewards
         SET redeemed_at = CURRENT_TIMESTAMP, redemption_order_id = ?
         WHERE reward_id = ? AND redeemed_at IS NULL`,
        [orderId, surpriseReward.reward_id]
      );
    }

    if (payment_method === "stripe" && customerId && (surpriseReward || discountAmount > 0)) {
      const offerType = surpriseReward ? "surprise" : apply_birthday_offer === true && birthdayOfferYear ? "birthday" : "signup";
      await connection.execute(
        `INSERT INTO stripe_offer_reservations
         (order_id, customer_id, offer_type, birthday_offer_year, previous_birthday_offer_year, reward_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, customerId, offerType, offerType === "birthday" ? birthdayOfferYear : null,
         offerType === "birthday" ? previousBirthdayOfferYear : null, surpriseReward?.reward_id || null]
      );
    }

    const earnedSurpriseReward = null; // Rewards are issued only when the order is completed.

    const receiptToken = acceptanceDecision.confirmed
      ? jwt.sign(
          { orderId: Number(orderId), purpose: "customer-receipt" },
          process.env.JWT_SECRET,
          { expiresIn: "30d" }
        )
      : null;
    let receiptNumber = null;
    if (acceptanceDecision.confirmed) {
      // Receipt numbers use the immutable order ID; gaps are retained.
      try {
        const [receiptNumberRows] = await connection.execute(
          `SELECT order_id AS receipt_number FROM customer_orders WHERE order_id = ?`,
          [orderId]
        );
        receiptNumber = Number(receiptNumberRows[0]?.receipt_number) || Number(orderId);
      } catch (receiptNumberError) {
        console.error("Order accepted but receipt sequence lookup failed:", receiptNumberError.code || "UNKNOWN");
        receiptNumber = Number(orderId);
      }
    }

    const responsePayload = {
      message: payment_method === "stripe"
        ? "Continue to Stripe to complete your payment."
        : acceptanceDecision.confirmed
          ? "Your order has been placed and accepted. / Tilauksesi on tehty ja hyväksytty."
          : "Your order request was received and is waiting for restaurant confirmation. / Tilauspyyntösi vastaanotettiin ja odottaa ravintolan vahvistusta.",
      order_id: orderId,
      confirmation_token: confirmationToken,
      accepted: Boolean(acceptanceDecision.confirmed),
      ...(acceptanceDecision.confirmed ? { receipt_number: receiptNumber, receipt_token: receiptToken } : {}),
      order_status: "pending",
      confirmation_reason: acceptanceDecision.confirmed ? null : acceptanceDecision.reason,
      food_subtotal: foodSubtotal,
      delivery_charge: deliveryCharge,
      discount_amount: discountAmount,
      earned_surprise_reward: earnedSurpriseReward,
      total_amount: totalAmount,
      delivery_charge_pending_manual_review: deliveryChargePendingManualReview,
      ...(stripeSession ? { checkout_url: stripeSession.url, payment_status: "pending" } : {}),
    };
    if (idempotencyKey) {
      await connection.execute(
        "UPDATE stripe_checkout_idempotency SET response_json = ? WHERE idempotency_key = ?",
        [JSON.stringify(responsePayload), idempotencyKey]
      );
    }
    await connection.commit();
    return res.status(201).json(responsePayload);
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    if (idempotencyKey && error.code === "ER_DUP_ENTRY") {
      try {
        const [storedRows] = await pool.execute(
          "SELECT request_hash, response_json FROM stripe_checkout_idempotency WHERE idempotency_key = ? LIMIT 1",
          [idempotencyKey]
        );
        if (storedRows.length) {
          if (storedRows[0].request_hash !== requestHash) {
            return res.status(409).json({ code: "IDEMPOTENCY_KEY_REUSED", message: "This checkout request was already used. Refresh checkout and try again." });
          }
          const storedResponse = typeof storedRows[0].response_json === "string"
            ? JSON.parse(storedRows[0].response_json)
            : storedRows[0].response_json;
          if (storedResponse) return res.status(200).json(storedResponse);
        }
      } catch (replayError) {
        console.error("Order retry lookup failed:", replayError.code || "UNKNOWN");
      }
    }
    console.error("Order creation failed:", error.code || "ORDER_SAVE_FAILED");

    const stripeSetupError = ["STRIPE_NOT_CONFIGURED", "STRIPE_TEST_KEY_REQUIRED", "STRIPE_CHECKOUT_FAILED", "STRIPE_PAYMENT_METHOD_UNAVAILABLE"].includes(error.code);
    return res.status(error.statusCode || 500).json({
      message: (error.statusCode && error.statusCode < 500) || stripeSetupError
        ? error.message
        : "Could not save the order. Please try again.",
      code: (error.statusCode && error.statusCode < 500) || stripeSetupError
        ? (error.code || "INVALID_ORDER")
        : "ORDER_SAVE_FAILED",
    });
  } finally {
    connection?.release();
  }
});

// Confirmation links are bearer capabilities: order-scoped, signed and expiring.
// Tokens travel in Authorization, not query strings or server access logs.
app.get("/api/orders/:id/confirmation", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  const orderId = Number(req.params.id);
  if (!Number.isSafeInteger(orderId) || orderId < 1) return res.status(400).json({ error: "Invalid order number." });
  let access;
  try {
    const header = req.headers.authorization || "";
    access = jwt.verify(header.startsWith("Bearer ") ? header.slice(7) : "", process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ error: "Sign in or use the private confirmation link supplied with your order." });
  }
  const guest = access.purpose === "order-confirmation" && Number(access.orderId) === orderId;
  const customer = access.role === "customer" && Number.isSafeInteger(Number(access.customer_id)) && Number(access.customer_id) > 0;
  if (!guest && !customer) return res.status(403).json({ error: "This link does not grant access to this order." });
  try {
    if (customer && !guest && !(await isCustomerSessionCurrent(pool, access))) return res.status(401).json({ error: "Your password was changed. Please log in again." });
    const [orders] = await pool.execute(
      `SELECT o.order_id, o.customer_name, o.customer_phone, o.order_type, o.payment_method,
              o.payment_status, o.stripe_card_brand, o.stripe_card_last4,
              o.delivery_address, DATE_FORMAT(o.preferred_date, '%Y-%m-%d') AS preferred_date,
              o.preferred_time, o.customer_notes, o.delivery_charge, o.discount_amount,
              o.total_amount, o.order_status, o.created_at,
              o.order_id AS receipt_number
       FROM customer_orders AS o WHERE o.order_id = ?${customer && !guest ? " AND o.customer_id = ? AND EXISTS (SELECT 1 FROM customers AS c WHERE c.customer_id = o.customer_id AND c.is_registered = TRUE)" : ""} LIMIT 1`,
      customer && !guest ? [orderId, Number(access.customer_id)] : [orderId]
    );
    if (!orders.length) return res.status(404).json({ error: "Order not found or access unavailable." });
    const order = orders[0];
    const [items] = await pool.execute(
      "SELECT item_name, quantity, unit_price, line_total FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id", [orderId]
    );
    const subtotal = items.reduce((sum, item) => sum + Number(item.line_total), 0);
    const accepted = ["confirmed", "preparing", "ready", "out_for_delivery", "completed"].includes(String(order.order_status).toLowerCase())
      || (guest && access.initiallyAccepted === true && order.order_status === "pending" && (order.payment_method !== "stripe" || order.payment_status === "paid"));
    return res.json({
      orderId, accepted, orderStatus: order.order_status, receiptNumber: order.receipt_number,
      receiptToken: order.payment_method === "stripe" && order.payment_status === "paid"
        ? jwt.sign({ orderId, purpose: "customer-receipt" }, process.env.JWT_SECRET, { expiresIn: "30d" }) : null,
      customerName: order.customer_name, customerPhone: order.customer_phone,
      orderType: order.order_type, paymentMethod: order.payment_method, paymentStatus: order.payment_status,
      cardBrand: order.stripe_card_brand, cardLast4: order.stripe_card_last4,
      deliveryAddress: order.delivery_address, preferredDate: order.preferred_date,
      preferredTime: order.preferred_time, customerNotes: order.customer_notes, createdAt: order.created_at,
      subtotal, discountAmount: Number(order.discount_amount), totalAmount: Number(order.total_amount),
      deliveryCharge: order.delivery_charge == null ? null : Number(order.delivery_charge),
      deliveryChargePendingManualReview: order.order_type === "delivery" && (order.delivery_charge == null || String(order.customer_notes || "").includes("DELIVERY CHARGE PENDING MANUAL REVIEW")),
      items: items.map(item => ({ name: item.item_name, quantity: Number(item.quantity), unitPrice: Number(item.unit_price), lineTotal: Number(item.line_total) })),
    });
  } catch (error) {
    console.error("GET order confirmation failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not load your order. Please try again." });
  }
});

/* Signed, order-specific customer receipt download; the signed token grants access only to this order. */
app.get("/api/orders/:id/receipt", async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).send("Invalid order number.");

  let tokenPayload;
  try {
    tokenPayload = jwt.verify(String(req.query.token || ""), process.env.JWT_SECRET);
  } catch {
    return res.status(401).send("This receipt link is invalid or has expired. Please contact Desi Dawat for a new copy.");
  }
  if (tokenPayload.purpose !== "customer-receipt" || Number(tokenPayload.orderId) !== orderId) {
    return res.status(403).send("This receipt link does not match the order.");
  }

  try {
    const [orderRows] = await pool.execute(
      `SELECT order_id, customer_name, customer_phone, payment_method, payment_status,
              stripe_card_brand, stripe_card_last4, refunded_amount, order_type, delivery_address,
              DATE_FORMAT(preferred_date, '%Y-%m-%d') AS preferred_date, preferred_time,
              customer_notes, delivery_charge, discount_amount, total_amount,
              admin_remark,
              order_status, created_at
       FROM customer_orders WHERE order_id = ? LIMIT 1`,
      [orderId]
    );
    if (!orderRows.length) return res.status(404).send("Order not found.");
    const [itemRows] = await pool.execute(
      `SELECT item_name, quantity, unit_price, line_total
       FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id`,
      [orderId]
    );
    const [receiptNumberRows] = await pool.execute(
      `SELECT order_id AS receipt_number FROM customer_orders WHERE order_id = ?`,
      [orderId]
    );
    const receiptNumber = Number(receiptNumberRows[0]?.receipt_number) || orderId;
    const receiptPdf = await buildCustomerReceiptPdf(orderRows[0], itemRows, receiptNumber, {
      includePaymentPage: false,
      onePage: true,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=desi-dawat-receipt-${receiptNumber}.pdf`);
    res.setHeader("Content-Length", receiptPdf.length);
    res.setHeader("Cache-Control", "private, no-store");
    return res.send(receiptPdf);
  } catch (error) {
    console.error("GET customer receipt failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this receipt. Please contact Desi Dawat.");
  }
});

/* Admin PDF receipt: use the same branded PDF renderer available to customer receipt links. */
app.get("/api/admin/orders/:id/receipt.pdf", requireAdmin, async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).send("Invalid order number.");
  try {
    const [orderRows] = await pool.execute(
      `SELECT order_id, customer_name, customer_phone, payment_method, order_type, delivery_address,
              payment_status, stripe_card_brand, stripe_card_last4, refunded_amount,
              DATE_FORMAT(preferred_date, '%Y-%m-%d') AS preferred_date, preferred_time, customer_notes, delivery_charge, discount_percent, discount_amount,
              total_amount, admin_remark, order_status, created_at
       FROM customer_orders WHERE order_id = ? LIMIT 1`,
      [orderId]
    );
    if (!orderRows.length) return res.status(404).send("Order not found.");
    const [itemRows] = await pool.execute(
      `SELECT item_name, quantity, unit_price, line_total
       FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id`,
      [orderId]
    );
    const [receiptNumberRows] = await pool.execute(
      `SELECT order_id AS receipt_number FROM customer_orders WHERE order_id = ?`,
      [orderId]
    );
    const receiptNumber = Number(receiptNumberRows[0]?.receipt_number) || orderId;
    const receiptPdf = await buildCustomerReceiptPdf(orderRows[0], itemRows, receiptNumber);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=desi-dawat-receipt-${receiptNumber}.pdf`);
    res.setHeader("Content-Length", receiptPdf.length);
    res.setHeader("Cache-Control", "private, no-store");
    return res.send(receiptPdf);
  } catch (error) {
    console.error("GET admin PDF receipt failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this receipt. Please contact Desi Dawat.");
  }
});


/* Admin: signed customer link to the same 2-page order estimate PDF shown in the admin receipt preview.
   The link points at the public live API when the admin works from localhost, so customers can open it. */
const LIVE_PUBLIC_API_ORIGIN = "https://outgoing-darkseagreen-badger-23.hostingersite.com";
function customerEstimateLinkOrigin(req) {
  const configured = String(process.env.PUBLIC_API_ORIGIN || "").trim().replace(/\/+$/, "").replace(/\/api$/, "");
  if (/^https?:\/\//i.test(configured)) return configured;
  const host = String(req.get("host") || "").trim();
  if (!host || /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) return LIVE_PUBLIC_API_ORIGIN;
  const proto = String(req.get("x-forwarded-proto") || req.protocol || "https").split(",")[0].trim();
  return proto + "://" + host;
}

/* Short, unguessable customer estimate code: 8 base64url characters of an HMAC tied to the order number. No database change needed. */
function createOrderEstimateShortCode(orderId) {
  return createHmac("sha256", process.env.JWT_SECRET)
    .update("desi-dawat-estimate-v1:" + String(orderId))
    .digest("base64url")
    .slice(0, 8);
}
function verifyOrderEstimateShortCode(orderId, code) {
  const expected = Buffer.from(createOrderEstimateShortCode(orderId), "utf8");
  const received = Buffer.from(String(code || ""), "utf8");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
const ORDER_ESTIMATE_PREVIEW_BOTS = /WhatsApp|facebookexternalhit|Facebot|Twitterbot|Slackbot|TelegramBot|LinkedInBot|Discordbot/i;

app.get("/api/admin/orders/:id/customer-estimate-link", requireAdmin, async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).json({ error: "Invalid order number." });
  try {
    const [rows] = await pool.execute("SELECT order_id FROM customer_orders WHERE order_id = ? LIMIT 1", [orderId]);
    if (!rows.length) return res.status(404).json({ error: "Order not found." });
    const url = customerEstimateLinkOrigin(req) + "/r/" + orderId + "-" + createOrderEstimateShortCode(orderId);
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ url });
  } catch (error) {
    console.error("GET customer estimate link failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not create the customer link. Please try again." });
  }
});

/* Public, token-signed 2-page order estimate PDF (order estimate + payment details page). No admin login needed. */
app.get("/api/orders/:id/estimate.pdf", async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).send("Invalid order number.");
  let tokenPayload;
  try {
    tokenPayload = jwt.verify(String(req.query.token || ""), process.env.JWT_SECRET);
  } catch {
    return res.status(401).send("This link is invalid or has expired. Please contact Desi Dawat for a new copy.");
  }
  if (tokenPayload.purpose !== "customer-order-estimate" || Number(tokenPayload.orderId) !== orderId) {
    return res.status(403).send("This link does not match the order.");
  }
  try {
    const [orderRows] = await pool.execute(
      "SELECT order_id, customer_name, customer_phone, payment_method, order_type, delivery_address,\n" +
      "              payment_status, stripe_card_brand, stripe_card_last4, refunded_amount,\n" +
      "              DATE_FORMAT(preferred_date, '%Y-%m-%d') AS preferred_date, preferred_time, customer_notes, delivery_charge, discount_percent, discount_amount,\n" +
      "              total_amount, admin_remark, order_status, created_at\n" +
      "       FROM customer_orders WHERE order_id = ? LIMIT 1",
      [orderId]
    );
    if (!orderRows.length) return res.status(404).send("Order not found.");
    const [itemRows] = await pool.execute(
      "SELECT item_name, quantity, unit_price, line_total\n" +
      "       FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id",
      [orderId]
    );
    const receiptNumber = Number(orderRows[0].order_id) || orderId;
    // Same renderer call as the admin PDF receipt: Page 1 order estimate + Page 2 payment details (non-Stripe orders).
    const receiptPdf = await buildCustomerReceiptPdf(orderRows[0], itemRows, receiptNumber);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'inline; filename="desi-dawat-order-estimate-' + receiptNumber + '.pdf"');
    res.setHeader("Content-Length", receiptPdf.length);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.send(receiptPdf);
  } catch (error) {
    console.error("GET customer order estimate failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this order estimate. Please contact Desi Dawat.");
  }
});
/* Public short customer link: /r/<orderId>-<8-char code>. WhatsApp and other link-preview crawlers get a small
   preview page titled "Desi Dawat — Your Order Estimate #<id>"; browsers get the mobile-friendly 2-page web receipt (PDF download at /r/:slug/pdf). No admin login needed. */
app.get("/r/:slug", async (req, res) => {
  const match = /^(\d+)-([A-Za-z0-9_-]{8})$/.exec(String(req.params.slug || ""));
  const orderId = match ? Number(match[1]) : NaN;
  if (!match || !Number.isSafeInteger(orderId) || orderId < 1 || !verifyOrderEstimateShortCode(orderId, match[2])) {
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(401).json({ error: "Invalid or unauthorized estimate link" });
  }
  try {
    if (ORDER_ESTIMATE_PREVIEW_BOTS.test(String(req.headers["user-agent"] || ""))) {
      const [exists] = await pool.execute("SELECT order_id FROM customer_orders WHERE order_id = ? LIMIT 1", [orderId]);
      if (!exists.length) return res.status(404).send("Order not found.");
      const title = "Desi Dawat — Your Order Estimate #" + orderId;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).send(
        '<!doctype html>\n<html lang="en"><head><meta charset="utf-8" />\n' +
        "<title>" + title + "</title>\n" +
        '<meta property="og:title" content="' + title + '" />\n' +
        '<meta property="og:description" content="Order estimate and payment details from Desi Dawat, Oulu." />\n' +
        '<meta property="og:type" content="website" />\n' +
        "</head><body><p>" + title + "</p></body></html>\n"
      );
    }
    const [orderRows] = await pool.execute(
      "SELECT order_id, customer_name, customer_phone, payment_method, order_type, delivery_address,\n" +
      "              payment_status, stripe_card_brand, stripe_card_last4, refunded_amount,\n" +
      "              DATE_FORMAT(preferred_date, '%Y-%m-%d') AS preferred_date, preferred_time, customer_notes, delivery_charge, discount_percent, discount_amount,\n" +
      "              total_amount, admin_remark, order_status, created_at\n" +
      "       FROM customer_orders WHERE order_id = ? LIMIT 1",
      [orderId]
    );
    if (!orderRows.length) return res.status(404).send("Order not found.");
    const [itemRows] = await pool.execute(
      "SELECT item_name, quantity, unit_price, line_total\n" +
      "       FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id",
      [orderId]
    );
    const receiptNumber = Number(orderRows[0].order_id) || orderId;
    // Mobile-friendly 2-page web receipt (order estimate + payment details with Copy buttons); PDF stays at /r/:slug/pdf.
    const receiptHtml = buildPublicCustomerReceiptHtml(orderRows[0], itemRows, receiptNumber, String(req.params.slug));
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.send(receiptHtml);
  } catch (error) {
    console.error("GET short customer order estimate failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this order estimate. Please contact Desi Dawat.");
  }
});
/* Public short customer link, PDF download: /r/<orderId>-<8-char code>/pdf. Same validation as /r/:slug. No admin login needed. */
app.get("/r/:slug/pdf", async (req, res) => {
  const match = /^(\d+)-([A-Za-z0-9_-]{8})$/.exec(String(req.params.slug || ""));
  const orderId = match ? Number(match[1]) : NaN;
  if (!match || !Number.isSafeInteger(orderId) || orderId < 1 || !verifyOrderEstimateShortCode(orderId, match[2])) {
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(401).json({ error: "Invalid or unauthorized estimate link" });
  }
  try {
    const [orderRows] = await pool.execute(
      "SELECT order_id, customer_name, customer_phone, payment_method, order_type, delivery_address,\n" +
      "              payment_status, stripe_card_brand, stripe_card_last4, refunded_amount,\n" +
      "              DATE_FORMAT(preferred_date, '%Y-%m-%d') AS preferred_date, preferred_time, customer_notes, delivery_charge, discount_percent, discount_amount,\n" +
      "              total_amount, admin_remark, order_status, created_at\n" +
      "       FROM customer_orders WHERE order_id = ? LIMIT 1",
      [orderId]
    );
    if (!orderRows.length) return res.status(404).send("Order not found.");
    const [itemRows] = await pool.execute(
      "SELECT item_name, quantity, unit_price, line_total\n" +
      "       FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id",
      [orderId]
    );
    const receiptNumber = Number(orderRows[0].order_id) || orderId;
    // Same renderer call as the admin PDF receipt: Page 1 order estimate + Page 2 payment details (non-Stripe orders).
    const receiptPdf = await buildCustomerReceiptPdf(orderRows[0], itemRows, receiptNumber);
    const disposition = String(req.query.inline || "") === "1" ? "inline" : "attachment";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", disposition + '; filename="Desi-Dawat-Order-Estimate-' + receiptNumber + '.pdf"');
    res.setHeader("Content-Length", receiptPdf.length);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.send(receiptPdf);
  } catch (error) {
    console.error("GET short customer order estimate PDF failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this order estimate. Please contact Desi Dawat.");
  }
});
/* Admin HTML receipt preview: interactive 2-page web receipt with working Copy buttons. */
app.get("/api/admin/orders/:id/receipt.html", requireAdmin, async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).send("Invalid order number.");
  try {
    const [orderRows] = await pool.execute(
      `SELECT order_id, customer_name, customer_phone, payment_method, order_type, delivery_address,
              payment_status, stripe_card_brand, stripe_card_last4, refunded_amount,
              DATE_FORMAT(preferred_date, '%Y-%m-%d') AS preferred_date, preferred_time, customer_notes, delivery_charge, discount_percent, discount_amount,
              total_amount, admin_remark, order_status, created_at
       FROM customer_orders WHERE order_id = ? LIMIT 1`,
      [orderId]
    );
    if (!orderRows.length) return res.status(404).send("Order not found.");
    const [itemRows] = await pool.execute(
      `SELECT item_name, quantity, unit_price, line_total
       FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id`,
      [orderId]
    );
    const [receiptNumberRows] = await pool.execute(
      `SELECT order_id AS receipt_number FROM customer_orders WHERE order_id = ?`,
      [orderId]
    );
    const receiptNumber = Number(receiptNumberRows[0]?.receipt_number) || orderId;
    const receiptHtml = buildCustomerReceiptHtml(orderRows[0], itemRows, receiptNumber);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    return res.send(receiptHtml);
  } catch (error) {
    console.error("GET admin HTML receipt failed:", error.code || "UNKNOWN");
    return res.status(500).send("Could not generate this receipt. Please contact Desi Dawat.");
  }
});


/* Admin: list customer orders with their ordered dishes. */
app.get("/api/admin/orders", requireAdmin, async (req, res) => {
  try {
    await expireAbandonedStripeOrders();
    if (req.query.dashboard === "live") return res.json(await pollLiveOrders(pool));
    if (req.query.dashboard === "1") {
      try { return res.json(await orderDashboard(pool, req.query)); }
      catch (error) { if (error.message === "Invalid date filter.") return res.status(400).json({error:error.message}); throw error; }
    }
    const hasLimit = !req.query.orderId && req.query.limit !== undefined && String(req.query.limit).trim() !== "";
    const parsedLimit = hasLimit ? Math.max(1, Math.min(200, Number.parseInt(req.query.limit, 10) || 50)) : null;
    const parsedOffset = hasLimit ? Math.max(0, Number.parseInt(req.query.offset, 10) || 0) : 0;
    const orderQueryParams = [];
    let orderWhereClause = "";
    if (req.query.orderId) {
      orderWhereClause = "WHERE o.order_id = ?";
      orderQueryParams.push(Number(req.query.orderId));
    }
    let orderLimitClause = "";
    if (hasLimit) {
      orderLimitClause = "LIMIT ? OFFSET ?";
      orderQueryParams.push(parsedLimit, parsedOffset);
    }
    const [orders] = await pool.query(`
      SELECT
        o.order_id,
        o.customer_id,
        c.is_registered,
        c.login_email,
        o.customer_name,
        o.customer_phone,
        o.payment_method,
        o.order_type,
        o.delivery_address,
        DATE_FORMAT(o.preferred_date, '%Y-%m-%d') AS preferred_date,
        o.preferred_time,
        o.customer_notes,
        o.admin_remark,
        o.delivery_charge,
        o.discount_percent,
        o.discount_amount,
        o.total_amount,
        o.payment_status,
        o.stripe_card_brand,
        o.stripe_card_last4,
        o.refunded_amount,
        o.order_status,
        o.created_at, UNIX_TIMESTAMP(o.created_at) AS created_at_epoch
      FROM customer_orders AS o
      LEFT JOIN customers AS c ON c.customer_id = o.customer_id
      ${orderWhereClause}
      ORDER BY o.created_at DESC, o.order_id DESC
      ${orderLimitClause}
    `, orderQueryParams);
    orders.forEach((order) => {
      order.receipt_number = order.order_id;
    });

    const selected = orders;
    if (selected.length) {
      const [items] = await pool.query(`SELECT order_items.order_item_id, order_items.order_id, order_items.item_id, menu_items.display_code, order_items.item_name,
        order_items.quantity, order_items.unit_price, order_items.line_total
        FROM customer_order_items AS order_items LEFT JOIN menu_items ON menu_items.item_id=order_items.item_id
        WHERE order_items.order_id IN (${selected.map(()=>"?").join(",")}) ORDER BY order_items.order_item_id`, selected.map(order=>order.order_id));
      const grouped = new Map();
      for (const item of items) { if (!grouped.has(item.order_id)) grouped.set(item.order_id,[]); grouped.get(item.order_id).push(item); }
      for (const order of selected) order.items=grouped.get(order.order_id)||[];
    }
    res.json(selected.map(normalizeOrderTimestamp));
  } catch (error) {
    console.error("GET /api/admin/orders:", error);
    res.status(500).json({
      error: "Could not load customer orders.",
    });
  }
});

app.put("/api/admin/orders/:id/remark", requireAdmin, async (req, res) => {
  const orderId = Number(req.params.id);
  const remark = String(req.body?.admin_remark || "").trim().slice(0, 1000);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).json({ error: "Invalid order number." });
  try {
    const [result] = await pool.execute("UPDATE customer_orders SET admin_remark = ? WHERE order_id = ?", [remark || null, orderId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Order not found." });
    return res.json({ order_id: orderId, admin_remark: remark });
  } catch (error) {
    console.error("Save order remark failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not save the order remark." });
  }
});

/* Admin: list saved customer profiles with lifetime order statistics. */
app.get("/api/admin/customers", requireAdmin, async (req, res) => {
  try {
    const [customers] = await pool.query(`
      SELECT
        c.customer_id,
        c.customer_name,
        c.customer_phone,
        c.email,
        c.login_email,
        c.is_registered,
        c.delivery_address,
        c.is_archived,
        c.created_at,
        COALESCE(registered_stats.first_order_at, guest_stats.first_order_at) AS first_order_at,
        COALESCE(registered_stats.order_count, 0) + COALESCE(guest_stats.order_count, 0) AS order_count,
        COALESCE(registered_stats.total_spent, 0) + COALESCE(guest_stats.total_spent, 0) AS total_spent,
        CASE
          WHEN registered_stats.last_order_at IS NULL THEN guest_stats.last_order_at
          WHEN guest_stats.last_order_at IS NULL THEN registered_stats.last_order_at
          WHEN registered_stats.last_order_at >= guest_stats.last_order_at THEN registered_stats.last_order_at
          ELSE guest_stats.last_order_at
        END AS last_order_at
      FROM customers AS c
      LEFT JOIN (
        SELECT customer_id, MIN(CASE WHEN order_status <> 'cancelled' THEN created_at ELSE NULL END) AS first_order_at,
               SUM(order_status <> 'cancelled') AS order_count,
               SUM(CASE WHEN order_status <> 'cancelled' THEN total_amount ELSE 0 END) AS total_spent,
               MAX(CASE WHEN order_status <> 'cancelled' THEN created_at ELSE NULL END) AS last_order_at
        FROM customer_orders
        WHERE customer_id IS NOT NULL
        GROUP BY customer_id
      ) AS registered_stats ON registered_stats.customer_id = c.customer_id
      LEFT JOIN (
        SELECT normalized_phone, MIN(CASE WHEN order_status <> 'cancelled' THEN created_at ELSE NULL END) AS first_order_at,
               SUM(order_status <> 'cancelled') AS order_count,
               SUM(CASE WHEN order_status <> 'cancelled' THEN total_amount ELSE 0 END) AS total_spent,
               MAX(CASE WHEN order_status <> 'cancelled' THEN created_at ELSE NULL END) AS last_order_at
        FROM (
          SELECT order_status, total_amount, created_at,
                 REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(customer_phone), ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', '') AS normalized_phone
          FROM customer_orders
          WHERE customer_id IS NULL AND customer_phone IS NOT NULL AND TRIM(customer_phone) <> ''
        ) AS order_phone
        GROUP BY normalized_phone
      ) AS guest_stats ON guest_stats.normalized_phone = c.phone_normalized
      ORDER BY c.is_archived ASC, c.customer_name ASC, c.customer_id ASC
    `);
    const chronologicalCustomers = [...customers].sort((first, second) => {
      const firstDate = Date.parse(first.first_order_at || first.created_at || "") || Number.MAX_SAFE_INTEGER;
      const secondDate = Date.parse(second.first_order_at || second.created_at || "") || Number.MAX_SAFE_INTEGER;
      return firstDate - secondDate || Number(first.customer_id) - Number(second.customer_id);
    });
    const customerNumbers = new Map(chronologicalCustomers.map((customer, index) => [Number(customer.customer_id), index + 1]));
    customers.forEach((customer) => { customer.customer_number = customerNumbers.get(Number(customer.customer_id)); });
    const hasLimit = req.query.limit !== undefined && String(req.query.limit).trim() !== "";
    if (hasLimit) {
      const parsedLimit = Math.max(1, Math.min(200, Number.parseInt(req.query.limit, 10) || 50));
      const parsedOffset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
      return res.json(customers.slice(parsedOffset, parsedOffset + parsedLimit));
    }
    return res.json(customers);
  } catch (error) {
    console.error("GET /api/admin/customers failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not load customer profiles. Apply the customer management database migration and try again." });
  }
});

/* Admin: manually add a customer profile, including customers with no orders. */
app.post("/api/admin/customers", requireAdmin, async (req, res) => {
  const name = typeof req.body?.customer_name === "string" ? req.body.customer_name.trim() : "";
  const phone = typeof req.body?.customer_phone === "string" ? req.body.customer_phone.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  const address = typeof req.body?.delivery_address === "string" ? req.body.delivery_address.trim() : "";
  const normalizedPhone = normalizeCustomerPhone(phone);
  const validPhone = /^[+]?[0-9\s().-]{7,30}$/.test(phone) && normalizedPhone.length >= 7 && normalizedPhone.length <= 32;
  const validEmail = !email || (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (name.length < 2 || name.length > 120 || !validPhone || !validEmail || address.length > 500) {
    return res.status(400).json({ error: "Enter a name, valid phone number, and optional valid email and address." });
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO customers (customer_name, customer_phone, phone_normalized, email, delivery_address)
       VALUES (?, ?, ?, ?, ?)`,
      [name, phone, normalizedPhone, email || null, address || null]
    );
    return res.status(201).json({
      message: "Customer added.",
      customer_id: result.insertId,
      customer_name: name,
      customer_phone: phone,
      email: email || null,
      delivery_address: address || null,
      is_archived: 0,
      order_count: 0,
      total_spent: 0,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "A customer with this phone number already exists." });
    }
    console.error("POST /api/admin/customers failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not add the customer." });
  }
});

/* Customer removal is reversible: archive the profile and keep all order history. */
app.put("/api/admin/customers/:id/archive", requireAdmin, async (req, res) => {
  const customerId = Number(req.params.id);
  if (!Number.isInteger(customerId) || customerId < 1) return res.status(400).json({ error: "Invalid customer ID." });
  try {
    const [result] = await pool.execute("UPDATE customers SET is_archived = TRUE WHERE customer_id = ?", [customerId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Customer not found." });
    return res.json({ message: "Customer archived. Order history is preserved.", customer_id: customerId });
  } catch (error) {
    console.error("PUT /api/admin/customers/:id/archive failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not archive the customer." });
  }
});

app.put("/api/admin/customers/:id/restore", requireAdmin, async (req, res) => {
  const customerId = Number(req.params.id);
  if (!Number.isInteger(customerId) || customerId < 1) return res.status(400).json({ error: "Invalid customer ID." });
  try {
    const [result] = await pool.execute("UPDATE customers SET is_archived = FALSE WHERE customer_id = ?", [customerId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Customer not found." });
    return res.json({ message: "Customer restored.", customer_id: customerId });
  } catch (error) {
    console.error("PUT /api/admin/customers/:id/restore failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not restore the customer." });
  }
});

app.delete("/api/admin/customers/:id", requireAdmin, async (req, res) => {
  const customerId = Number(req.params.id);
  if (!Number.isInteger(customerId) || customerId < 1) return res.status(400).json({ error: "Invalid customer ID." });

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [customers] = await connection.execute(
      "SELECT customer_id, is_archived FROM customers WHERE customer_id = ? FOR UPDATE",
      [customerId]
    );
    if (!customers.length) {
      await connection.rollback();
      return res.status(404).json({ error: "Customer not found." });
    }
    if (!Boolean(Number(customers[0].is_archived))) {
      await connection.rollback();
      return res.status(409).json({ error: "Archive this customer before permanently deleting the profile." });
    }

    const [orderRows] = await connection.execute(
      "SELECT COUNT(*) AS count FROM customer_orders WHERE customer_id = ?",
      [customerId]
    );
    const [rewardRows] = await connection.execute(
      "SELECT COUNT(*) AS count FROM customer_surprise_rewards WHERE customer_id = ?",
      [customerId]
    );
    if (Number(orderRows[0].count) > 0 || Number(rewardRows[0].count) > 0) {
      await connection.rollback();
      return res.status(409).json({ error: "This profile has order or reward history, so it cannot be permanently deleted. Keep it archived instead." });
    }

    await connection.execute(
      "DELETE FROM customers WHERE customer_id = ? AND is_archived = TRUE",
      [customerId]
    );
    await connection.commit();
    return res.json({ message: "Archived customer profile permanently deleted.", customer_id: customerId });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("DELETE /api/admin/customers/:id failed:", error.code || "UNKNOWN");
    if (error.code === "ER_NO_SUCH_TABLE") {
      return res.status(503).json({ error: "Customer reward tables are not set up yet; the profile was not deleted." });
    }
    if (error.code === "ER_ROW_IS_REFERENCED_2" || error.code === "ER_ROW_IS_REFERENCED") {
      return res.status(409).json({ error: "This profile is still linked to other records and cannot be permanently deleted." });
    }
    return res.status(500).json({ error: "Could not delete the archived customer." });
  } finally {
    connection?.release();
  }
});

/* Admin: update a customer's order status. */
// Called inside the order-status transaction with its order row locked.
// A persistent marker prevents retries, reopening orders, or empty add-on slots
// from advancing the shared reward cycle twice.
export async function awardCompletedOrderReward(connection, order) {
  if (order.surprise_reward_processed_at || order.order_status !== "completed") return null;
  if (order.payment_method === "stripe" && order.payment_status !== "paid") return null;
  let earnedSurpriseReward = null;
  const foodSubtotal = Number((Number(order.total_amount) - Number(order.delivery_charge || 0) + Number(order.discount_amount || 0)).toFixed(2));
  const [existingRewards] = await connection.execute(
    "SELECT reward_id FROM customer_surprise_rewards WHERE qualifying_order_id = ? LIMIT 1",
    [order.order_id]
  );
  if (!existingRewards.length && Number(order.is_registered) === 1 && order.customer_id && foodSubtotal > 30) {
      const [[rewardSettings]] = await connection.query(
        "SELECT validity_days, cycle_config FROM surprise_reward_settings WHERE settings_id = 1 FOR UPDATE"
      );
      if (!rewardSettings) throw new Error("Surprise reward settings are not configured. Apply database migration 018.");
      let cycleConfig = rewardSettings.cycle_config;
      if (typeof cycleConfig === "string") cycleConfig = JSON.parse(cycleConfig);
      cycleConfig = normalizeRewardCycle(cycleConfig);
      if (!cycleConfig) throw new Error("Surprise reward cycle settings are invalid.");
      const [[sequence]] = await connection.query(
        "SELECT qualifying_order_count FROM surprise_reward_state WHERE state_id = 1 FOR UPDATE"
      );
      const nextCount = Number(sequence?.qualifying_order_count || 0) + 1;
      const sequencePosition = ((nextCount - 1) % 15) + 1;
      await connection.execute(
        "UPDATE surprise_reward_state SET qualifying_order_count = ? WHERE state_id = 1",
        [nextCount]
      );

      const cycleSlot = cycleConfig[sequencePosition - 1];
      let rewardType = cycleSlot.type;
      let rewardValue;
      let addonItemId = null;
      if (cycleSlot.type === "percent") {
        rewardValue = randomInt(cycleSlot.min, cycleSlot.max + 1);
      } else {
        const [choices] = await connection.query(
          `SELECT menu_items.item_id FROM menu_items
           JOIN surprise_reward_addon_items ON surprise_reward_addon_items.item_id = menu_items.item_id`
        );
        if (choices.length) addonItemId = choices[randomInt(0, choices.length)].item_id;
      }

      if (rewardType !== "addon" || addonItemId != null) {
        const [rewardResult] = await connection.execute(
          `INSERT INTO customer_surprise_rewards
           (sequence_position, customer_id, qualifying_order_id, reward_type, reward_value, addon_item_id, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? DAY))`,
          [sequencePosition, order.customer_id, order.order_id, rewardType, rewardValue ?? null, addonItemId, Number(rewardSettings.validity_days)]
        );
        const [rewardDetails] = await connection.execute(
          `SELECT reward_id, sequence_position, reward_type, reward_value,
                  addon_item_id, menu_items.item_name AS addon_item_name, expires_at
           FROM customer_surprise_rewards
           LEFT JOIN menu_items ON menu_items.item_id = customer_surprise_rewards.addon_item_id
           WHERE reward_id = ?`,
          [rewardResult.insertId]
        );
        earnedSurpriseReward = rewardDetails[0] || null;
      }
  }
  await connection.execute(
    "UPDATE customer_orders SET surprise_reward_processed_at = CURRENT_TIMESTAMP WHERE order_id = ?",
    [order.order_id]
  );
  return earnedSurpriseReward;
}

app.put(
  "/api/admin/orders/:id/status",
  requireAdmin,
  async (req, res) => {
    const allowedStatuses = [
      "pending",
      "preparing",
      "completed",
      "cancelled",
    ];

    const orderId = Number(req.params.id);
    const { order_status } = req.body;

    if (!Number.isInteger(orderId) || orderId < 1) {
      return res.status(400).json({ error: "Invalid order ID." });
    }

    if (!allowedStatuses.includes(order_status)) {
      return res.status(400).json({ error: "Invalid order status." });
    }

    let connection;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();
      const [orders] = await connection.execute(
        `SELECT o.*, c.is_registered FROM customer_orders AS o
         LEFT JOIN customers AS c ON c.customer_id = o.customer_id
         WHERE o.order_id = ? FOR UPDATE`, [orderId]
      );
      if (!orders.length) {
        await connection.rollback();
        return res.status(404).json({ error: "Order not found." });
      }
      const order = orders[0];
      if (order_status === "completed" && order.payment_method === "stripe" && order.payment_status !== "paid") {
        await connection.rollback();
        return res.status(409).json({ error: "The Stripe payment must be paid before completing this order." });
      }
      await connection.execute(
        "UPDATE customer_orders SET order_status = ? WHERE order_id = ?", [order_status, orderId]
      );
      // Commit the kitchen status independently so optional reward errors cannot undo it.
      await connection.commit();
      let earnedReward = null;
      let rewardWarning = null;
      if (order_status === "completed") {
        try {
          await connection.beginTransaction();
          const [latestOrders] = await connection.execute(
            `SELECT o.*, c.is_registered FROM customer_orders AS o
             LEFT JOIN customers AS c ON c.customer_id = o.customer_id
             WHERE o.order_id = ? FOR UPDATE`, [orderId]
          );
          if (latestOrders.length) {
            earnedReward = await awardCompletedOrderReward(connection, {
              ...latestOrders[0],
              order_status,
            });
          }
          await connection.commit();
        } catch (rewardError) {
          await connection.rollback();
          rewardWarning = "The order is completed, but its reward could not be processed.";
          console.error("Order completed; surprise reward processing failed:", rewardError.code || rewardError.message);
        }
      }
      res.json({
        message: "Order status updated successfully.",
        order_id: orderId,
        order_status,
        earned_surprise_reward: earnedReward,
        ...(rewardWarning ? { reward_warning: rewardWarning } : {}),
      });
    } catch (error) {
      if (connection) await connection.rollback();
      console.error("PUT /api/admin/orders/:id/status:", error.code || error.message);
      res.status(500).json({ error: "Could not update order status." });
    } finally {
      connection?.release();
    }
  }
);

/* Admin: update delivery charge for an order. */
app.put(
  "/api/admin/orders/:id/delivery-charge",
  requireAdmin,
  async (req, res) => {
    const orderId = Number(req.params.id);
    const deliveryCharge = Number(req.body.delivery_charge);

    if (!Number.isInteger(orderId) || orderId < 1) {
      return res.status(400).json({ error: "Invalid order ID." });
    }

    if (
      req.body.delivery_charge === undefined ||
      req.body.delivery_charge === null ||
      req.body.delivery_charge === "" ||
      !Number.isFinite(deliveryCharge) ||
      deliveryCharge < 0 ||
      !Number.isSafeInteger(Math.round(deliveryCharge * 100))
    ) {
      return res.status(400).json({
        error: "Enter a valid delivery charge of €0.00 or more.",
      });
    }

    const roundedCharge = Number(deliveryCharge.toFixed(2));

    try {
      const [orders] = await pool.execute(
        `SELECT order_id, order_type, total_amount, delivery_charge, discount_amount, customer_notes, payment_method
         FROM customer_orders
         WHERE order_id = ?`,
        [orderId]
      );

      if (orders.length === 0) {
        return res.status(404).json({ error: "Order not found." });
      }

      const order = orders[0];
      if (isOnlineOrder(order)) return res.status(409).json({error:"Use Edit receipt to issue a linked correction for an online payment."});

      if (order.order_type !== "delivery" && roundedCharge !== 0) {
        return res.status(400).json({
          error: "Takeaway orders must have a delivery charge of €0.00.",
        });
      }

      const currentCharge = Number(order.delivery_charge || 0);
      const currentTotal = Number(order.total_amount);
      const foodSubtotal = Number(
        (currentTotal - currentCharge + Number(order.discount_amount || 0)).toFixed(2)
      );

      if (foodSubtotal < 0) {
        return res.status(500).json({
          error: "The existing order total is invalid.",
        });
      }

      const newTotal = Number(
        (foodSubtotal - Number(order.discount_amount || 0) + roundedCharge).toFixed(2)
      );

      // Saving even a €0.00 fee confirms the manual review; remove its marker so receipts show the saved amount.
      const updatedCustomerNotes = String(order.customer_notes || "")
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("DELIVERY CHARGE PENDING MANUAL REVIEW"))
        .join("\n")
        .trim() || null;

      await pool.execute(
        `UPDATE customer_orders
         SET delivery_charge = ?, total_amount = ?, customer_notes = ?
         WHERE order_id = ? AND payment_method <> 'stripe'`,
        [roundedCharge, newTotal, updatedCustomerNotes, orderId]
      );

      return res.json({
        message: "Delivery charge updated successfully.",
        order_id: orderId,
        food_subtotal: foodSubtotal,
        delivery_charge: roundedCharge,
        total_amount: newTotal,
      });
    } catch (error) {
      console.error("PUT /api/admin/orders/:id/delivery-charge:", error);

      return res.status(500).json({
        error: "Could not update the delivery charge.",
      });
    }
  }
);


// Order discounts: store a percentage off the food subtotal; delivery remains full price.
app.put("/api/admin/orders/:id/discount", requireAdmin, async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).json({ error: "Invalid order ID." });
  const discountType = req.body.discount_type === "flat" ? "flat" : "percent";
  const rawValue = discountType === "flat" ? req.body.discount_amount : req.body.discount_percent;
  const discountValue = Number(rawValue);
  if (rawValue === undefined || rawValue === null || rawValue === "" || !Number.isFinite(discountValue) || discountValue < 0 || (discountType === "percent" && discountValue > 100)) {
    return res.status(400).json({ error: discountType === "flat" ? "Enter a valid discount amount of €0.00 or more." : "Discount must be between 0% and 100%." });
  }
  try {
    const [orders] = await pool.execute(
      `SELECT order_id, total_amount, delivery_charge, discount_amount, payment_method
       FROM customer_orders WHERE order_id = ?`,
      [orderId]
    );
    if (orders.length === 0) return res.status(404).json({ error: "Order not found." });
    const order = orders[0];
      if (isOnlineOrder(order)) return res.status(409).json({error:"Use Edit receipt to issue a linked correction for an online payment."});
    const deliveryCharge = Number(order.delivery_charge || 0);
    const foodSubtotal = Number((Number(order.total_amount) - deliveryCharge + Number(order.discount_amount || 0)).toFixed(2));
    if (foodSubtotal < 0) return res.status(500).json({ error: "The existing order total is invalid." });
    const discountAmount = discountType === "flat"
      ? Number(discountValue.toFixed(2))
      : Number((foodSubtotal * Number(discountValue.toFixed(2)) / 100).toFixed(2));
    if (discountAmount > foodSubtotal) return res.status(400).json({ error: "The discount cannot exceed the food subtotal." });
    const storedPercent = discountType === "flat" ? 0 : Number(discountValue.toFixed(2));
    const newTotal = Number((foodSubtotal - discountAmount + deliveryCharge).toFixed(2));
    await pool.execute(
      `UPDATE customer_orders
       SET discount_percent = ?, discount_amount = ?, total_amount = ?
       WHERE order_id = ? AND payment_method <> 'stripe'`,
      [storedPercent, discountAmount, newTotal, orderId]
    );
    return res.json({ message: "Order discount saved successfully.", order_id: orderId, discount_type: discountType, discount_percent: storedPercent, discount_amount: discountAmount, food_subtotal: foodSubtotal, delivery_charge: deliveryCharge, total_amount: newTotal });
  } catch (error) {
    console.error("PUT /api/admin/orders/:id/discount:", error);
    return res.status(500).json({ error: "Could not save the order discount." });
  }
});

/* Admin-only immutable correction history and printable copies. */
app.get("/api/admin/orders/:id/corrections", requireAdmin, async (req,res)=>{
  const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:"Invalid order ID."});
  try {
    const [rows]=await pool.execute("SELECT correction_id, order_id, created_at, admin_name, reason, original_amount, net_paid_amount, corrected_amount, balance_due FROM paid_receipt_corrections WHERE order_id = ? ORDER BY correction_id DESC",[id]);
    res.setHeader("Cache-Control","private, no-store");return res.json(rows);
  }catch(error){return res.status(503).json({error:"Correction history is unavailable. Apply database migration 033 before using paid receipt corrections."});}
});
app.get("/api/admin/orders/:id/corrections/:correctionId/pdf", requireAdmin, async(req,res)=>{
  const id=Number(req.params.id),correctionId=Number(req.params.correctionId);
  if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(correctionId)||correctionId<1)return res.status(400).send("Invalid correction ID.");
  try {
    const [rows]=await pool.execute("SELECT * FROM paid_receipt_corrections WHERE order_id = ? AND correction_id = ?",[id,correctionId]);
    if(!rows.length)return res.status(404).send("Correction not found.");
    const pdf=await buildCorrectionPdf(rows[0]);
    res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",`inline; filename=desi-dawat-correction-${correctionId}.pdf`);res.setHeader("Cache-Control","private, no-store");res.send(pdf);
  }catch{return res.status(503).send("Could not load the correction copy.");}
});

/* Admin: update the editable receipt details and its item snapshot atomically. */
app.put("/api/admin/orders/:id/edit", requireAdmin, async (req, res) => {
  const orderId = Number(req.params.id);
  const body = req.body || {};
  const customerName = String(body.customer_name || "").trim();
  const customerPhone = String(body.customer_phone || "").trim();
  const orderType = body.order_type;
  const paymentMethod = body.payment_method;
  const preferredTime = String(body.preferred_time || "");
  const deliveryAddress = String(body.delivery_address || "").trim();
  const customerNotes = String(body.customer_notes || "").trim();
  const discountType = body.discount_type === "flat" ? "flat" : "percent";
  const discountValue = Number(body.discount_value || 0);
  const additionalDiscountType = body.additional_discount_type === "percent" ? "percent" : "flat";
  const additionalDiscountValue = Number(body.additional_discount_value || 0);
  const requestedDeliveryCharge = Number(body.delivery_charge || 0);
  if (!Number.isInteger(orderId) || orderId < 1) return res.status(400).json({ error: "Invalid order ID." });
  if (customerName.length < 2 || customerName.length > 120 || !/^[\p{L}\p{M}\s'-]+$/u.test(customerName)) return res.status(400).json({ error: "Enter a valid customer name." });
  if (!/^[+]?[0-9\s()-]{7,30}$/.test(customerPhone) || customerPhone.replace(/\D/g, "").length < 7) return res.status(400).json({ error: "Enter a valid customer phone number." });
  if (!["delivery", "takeaway"].includes(orderType) || !["mobile_scan_pay", "iban_transfer", "pay_on_delivery", "stripe"].includes(paymentMethod)) return res.status(400).json({ error: "Choose a valid order type and payment method." });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(preferredTime) || customerNotes.length > 1000) return res.status(400).json({ error: "Enter a valid preferred time and customer note." });
  if (orderType === "delivery" && deliveryAddress.length < 6) return res.status(400).json({ error: "A valid delivery address is required." });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) return res.status(400).json({ error: "Keep between 1 and 50 menu items on the receipt." });
  if (!Number.isFinite(discountValue) || discountValue < 0 || (discountType === "percent" && discountValue > 100)) return res.status(400).json({ error: "Enter a valid percentage or flat discount." });
  if (!Number.isFinite(additionalDiscountValue) || additionalDiscountValue < 0 || (additionalDiscountType === "percent" && additionalDiscountValue > 100)) return res.status(400).json({ error: "Enter a valid additional discount." });
  if (!Number.isFinite(requestedDeliveryCharge) || requestedDeliveryCharge < 0) return res.status(400).json({ error: "Enter a valid delivery charge." });

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.execute("SELECT order_id, delivery_charge, customer_id, customer_phone, customer_name, order_type, payment_method, payment_status, total_amount, discount_amount, discount_percent, refunded_amount, delivery_address, preferred_time, customer_notes FROM customer_orders WHERE order_id = ? FOR UPDATE", [orderId]);
    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ error: "Order not found." });
    }
    if (isOnlineOrder(orders[0]) && !isSettledOnlineOrder(orders[0])) throw Object.assign(new Error("Only settled online payments support correction copies. Do not change an active or unpaid checkout."), {statusCode:409});
    if (!isOnlineOrder(orders[0]) && paymentMethod === "stripe") throw Object.assign(new Error("An offline receipt cannot be changed into a Stripe payment."), {statusCode:400});
    const [originalItems] = await connection.execute(
      "SELECT order_item_id, item_id, item_name, quantity, unit_price, line_total FROM customer_order_items WHERE order_id = ? ORDER BY order_item_id FOR UPDATE", [orderId]
    );
    const usedLines = new Set();
    const deliveryCharge = orderType === "delivery" ? Number(requestedDeliveryCharge.toFixed(2)) : 0;
    const savedItems = [];
    let foodSubtotal = 0;
    for (const entry of body.items) {
      const quantity = Number(entry.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw Object.assign(new Error("Each item needs a valid quantity."), { statusCode: 400 });
      let original;
      if (entry.order_item_id != null) {
        original = originalItems.find(item => Number(item.order_item_id) === Number(entry.order_item_id));
        if (!original) throw Object.assign(new Error("Original receipt item not found."), { statusCode: 409 });
      } else {
        const matches = originalItems.filter(item => item.item_id != null && Number(item.item_id) === Number(entry.item_id));
        if (matches.length > 1) throw Object.assign(new Error("Reload this receipt before editing its items."), { statusCode: 409 });
        original = matches[0];
      }
      let itemId, itemName, unitPrice;
      if (original) {
        if (usedLines.has(original.order_item_id)) throw Object.assign(new Error("A receipt item was submitted twice."), { statusCode: 400 });
        usedLines.add(original.order_item_id);
        itemId = original.item_id; itemName = original.item_name; unitPrice = Number(original.unit_price);
      } else {
        itemId = Number(entry.item_id);
        if (!Number.isInteger(itemId) || itemId < 1) throw Object.assign(new Error("Invalid menu item."), { statusCode: 400 });
        const [menuRows] = await connection.execute("SELECT item_id, item_name, display_code, price_eur FROM menu_items WHERE item_id = ?", [itemId]);
        if (!menuRows.length) throw Object.assign(new Error("One selected menu item no longer exists."), { statusCode: 409 });
        unitPrice = Number(menuRows[0].price_eur);
        itemName = menuRows[0].display_code ? `${menuRows[0].item_name} (${menuRows[0].display_code})` : menuRows[0].item_name;
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) throw Object.assign(new Error("The stored item price is invalid."), { statusCode: 409 });
      const lineTotal = Number((unitPrice * quantity).toFixed(2));
      foodSubtotal += lineTotal;
      savedItems.push({ item_id: itemId, item_name: itemName, quantity, unit_price: unitPrice, line_total: lineTotal });
    }
    foodSubtotal = Number(foodSubtotal.toFixed(2));
    const baseDiscountAmount = discountType === "flat" ? Number(discountValue.toFixed(2)) : Number((foodSubtotal * Number(discountValue.toFixed(2)) / 100).toFixed(2));
    if (baseDiscountAmount > foodSubtotal) throw Object.assign(new Error("The discount cannot exceed the food subtotal."), { statusCode: 400 });
    const remainingSubtotal = Number((foodSubtotal - baseDiscountAmount).toFixed(2));
    const additionalAmount = additionalDiscountType === "percent" ? Number((remainingSubtotal * additionalDiscountValue / 100).toFixed(2)) : Number(additionalDiscountValue.toFixed(2));
    const discountAmount = Number((baseDiscountAmount + additionalAmount).toFixed(2));
    if (discountAmount > foodSubtotal) throw Object.assign(new Error("The discount cannot exceed the food subtotal."), { statusCode: 400 });
    const discountPercent = discountType === "flat" || additionalDiscountValue > 0 ? 0 : Number(discountValue.toFixed(2));
    const totalAmount = Number((foodSubtotal - discountAmount + deliveryCharge).toFixed(2));
    if (isSettledOnlineOrder(orders[0])) {
      if (paymentMethod !== "stripe") throw Object.assign(new Error("Keep the original online payment method."), {statusCode:400});
      const correction = await savePaidCorrection(connection, req, orders[0], originalItems, {
        ...orders[0], customer_name:customerName, customer_phone:customerPhone, order_type:orderType,
        delivery_address:orderType === "delivery"?deliveryAddress:null, preferred_time:preferredTime, customer_notes:customerNotes,
        delivery_charge:deliveryCharge, discount_percent:discountPercent, discount_amount:discountAmount, total_amount:totalAmount
      }, savedItems);
      await connection.commit();
      return res.json({message:"Correction saved. Original receipt and payment are unchanged. Settle any difference separately.", correction});
    }
    const normalizedPhone = normalizeCustomerPhone(customerPhone);
    await connection.execute(
      `INSERT INTO customers (customer_name, customer_phone, phone_normalized, delivery_address)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         customer_name = IF(is_registered = FALSE, VALUES(customer_name), customer_name),
         customer_phone = IF(is_registered = FALSE, VALUES(customer_phone), customer_phone),
         delivery_address = IF(is_registered = FALSE, COALESCE(VALUES(delivery_address), delivery_address), delivery_address),
         is_archived = IF(is_registered = FALSE, FALSE, is_archived)`,
      [customerName, customerPhone, normalizedPhone, orderType === "delivery" ? deliveryAddress : null]
    );
    await connection.execute(
      `UPDATE customer_orders SET customer_name = ?, customer_phone = ?, order_type = ?, payment_method = ?, delivery_address = ?, preferred_time = ?, customer_notes = ?, delivery_charge = ?, discount_percent = ?, discount_amount = ?, total_amount = ?, customer_id = ? WHERE order_id = ?`,
      [customerName, customerPhone, orderType, paymentMethod, orderType === "delivery" ? deliveryAddress : null, preferredTime, customerNotes || null, deliveryCharge, discountPercent, discountAmount, totalAmount,
        // A changed recipient must not remain visible to the original account.
        // Do not grant a different account access merely by matching an unverified phone.
        normalizeCustomerPhone(orders[0].customer_phone) === normalizedPhone ? (orders[0].customer_id ?? null) : null,
        orderId]
    );
    await connection.execute("DELETE FROM customer_order_items WHERE order_id = ?", [orderId]);
    for (const item of savedItems) {
      await connection.execute("INSERT INTO customer_order_items (order_id, item_id, item_name, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)", [orderId, item.item_id, item.item_name, item.quantity, item.unit_price, item.line_total]);
    }
    await connection.commit();
    return res.json({ message: "Receipt updated successfully.", order_id: orderId, total_amount: totalAmount, delivery_charge: deliveryCharge, discount_amount: discountAmount, discount_percent: discountPercent });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("PUT /api/admin/orders/:id/edit:", error.code || error.message || "UNKNOWN");
    return res.status(error.statusCode || 500).json({ error: error.statusCode ? error.message : "Could not update the receipt." });
  } finally {
    connection?.release();
  }
});
/* Historical records and paid receipt links must never be physically deleted. */
app.delete("/api/admin/orders/:id", requireAdmin, (req, res) => {
  return res.status(409).json({code:"ORDER_DELETION_DISABLED", error:"Orders cannot be deleted. Cancel the order instead; its number and history will be preserved."});
});

// Delivery-distance provider settings. Keep the public routing API key in the backend environment only.
const DESI_DAWAT_DELIVERY_ORIGIN = "Lidl Pateniemi, Pateniementie, Oulu, Finland";
const HEIGIT_API_BASE = "https://api.heigit.org";
const GOOGLE_ROUTES_API_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
let cachedDeliveryOriginCoordinates = null;
let googleRouteFailures = 0;
let googleRouteCircuitOpenUntil = 0;

function qualifyFinnishDeliveryAddress(address) {
  const withoutCountry = String(address || "").trim().replace(/,?\s*finland\s*$/i, "").trim();
  const hasPostalCode = /\b\d{5}\b/.test(withoutCountry);
  const hasOulu = /\boulu\b/i.test(withoutCountry);
  const withDefaultCity = hasPostalCode || hasOulu
    ? withoutCountry
    : `${withoutCountry}, Oulu`;
  return `${withDefaultCity}, Finland`;
}

async function geocodeDeliveryAddress(address, apiKey) {
  const search = new URL(`${HEIGIT_API_BASE}/pelias/v1/search`);
  search.searchParams.set("text", address);
  search.searchParams.set("boundary.country", "FIN");
  search.searchParams.set("size", "1");

  let response;
  try {
    response = await fetch(search, {
      headers: { Authorization: apiKey },
      signal: AbortSignal.timeout(10000),
    });
  } catch (networkError) {
    console.error("HeiGIT geocoding request failed:", networkError.message);
    const error = new Error("Address lookup is temporarily unavailable. Please try again shortly.");
    error.statusCode = 503;
    error.code = "DELIVERY_ROUTE_UNAVAILABLE";
    throw error;
  }
  const result = await response.json().catch(() => ({}));
  const coordinates = result?.features?.[0]?.geometry?.coordinates;
  if (!response.ok || !Array.isArray(coordinates) || coordinates.length < 2 ||
      !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
    console.error("HeiGIT geocoding failed:", response.status, result?.message || "No location returned");
    const error = new Error("We could not locate this address in Finland. Check the address and try again.");
    error.statusCode = 422;
    error.code = "DELIVERY_ROUTE_UNAVAILABLE";
    throw error;
  }

  return coordinates;
}

async function calculateOpenRouteServiceDistance(address, apiKey) {
  if (!cachedDeliveryOriginCoordinates) {
    cachedDeliveryOriginCoordinates = await geocodeDeliveryAddress(DESI_DAWAT_DELIVERY_ORIGIN, apiKey);
  }
  const destinationCoordinates = await geocodeDeliveryAddress(qualifyFinnishDeliveryAddress(address), apiKey);
  let response;
  try {
    response = await fetch(`${HEIGIT_API_BASE}/openrouteservice/v2/directions/driving-car`, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        Authorization: apiKey,
      },
      body: JSON.stringify({
        coordinates: [cachedDeliveryOriginCoordinates, destinationCoordinates],
        units: "m",
        instructions: false,
      }),
    });
  } catch (networkError) {
    console.error("HeiGIT routing request failed:", networkError.message);
    const error = new Error("Route calculation is temporarily unavailable. Please try again shortly.");
    error.statusCode = 503;
    error.code = "DELIVERY_ROUTE_UNAVAILABLE";
    throw error;
  }

  const result = await response.json().catch(() => ({}));
  const meters = result?.routes?.[0]?.summary?.distance;
  if (!response.ok || !Number.isFinite(meters)) {
    console.error("HeiGIT routing failed:", response.status, result?.error?.message || result?.message || "No route returned");
    const error = new Error("We could not calculate a driving route for this address. Check the address and try again.");
    error.statusCode = 422;
    error.code = "DELIVERY_ROUTE_UNAVAILABLE";
    throw error;
  }

  return meters;
}

async function calculateGoogleRoutesDistance(address, apiKey) {
  let response;
  try {
    response = await fetch(GOOGLE_ROUTES_API_URL, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.distanceMeters",
      },
      body: JSON.stringify({
        origin: { address: DESI_DAWAT_DELIVERY_ORIGIN },
        destination: { address: qualifyFinnishDeliveryAddress(address) },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        regionCode: "FI",
        languageCode: "en",
        units: "METRIC",
      }),
    });
  } catch (networkError) {
    const error = new Error("Google Routes API is temporarily unavailable.");
    error.statusCode = 503;
    error.code = "GOOGLE_ROUTE_UNAVAILABLE";
    error.retryable = true;
    throw error;
  }

  const result = await response.json().catch(() => ({}));
  const meters = result?.routes?.[0]?.distanceMeters;
  if (!response.ok || !Number.isFinite(meters)) {
    const error = new Error("Google could not calculate a driving route for this address.");
    error.statusCode = response.status >= 500 || response.status === 429 ? 503 : 422;
    error.code = "GOOGLE_ROUTE_UNAVAILABLE";
    error.retryable = response.status === 429 || response.status >= 500 || response.status === 401 || response.status === 403;
    console.warn("Google Routes API request failed:", response.status, result?.error?.status || "No route returned");
    throw error;
  }

  return meters;
}

export async function calculateDesiDawatDeliveryQuote(deliveryAddress, foodSubtotal) {
  const googleApiKey = process.env.GOOGLE_MAPS_API_KEY;
  const openRouteServiceApiKey = process.env.OPENROUTESERVICE_API_KEY;
  const address = String(deliveryAddress || "").trim();
  const subtotal = Number(foodSubtotal);
  if (!address || !Number.isFinite(subtotal) || subtotal < 0) {
    const error = new Error("A valid delivery address and food subtotal are required.");
    error.statusCode = 400;
    throw error;
  }
  if (!googleApiKey && !openRouteServiceApiKey) {
    const error = new Error("Delivery distance service is not configured. Please contact Desi Dawat.");
    error.statusCode = 503;
    error.code = "DELIVERY_ROUTE_UNAVAILABLE";
    throw error;
  }

  let meters;
  let googleError = null;
  if (googleApiKey && Date.now() >= googleRouteCircuitOpenUntil) {
    try {
      meters = await calculateGoogleRoutesDistance(address, googleApiKey);
      googleRouteFailures = 0;
      googleRouteCircuitOpenUntil = 0;
    } catch (error) {
      googleError = error;
      if (error.retryable) {
        googleRouteFailures += 1;
        if (googleRouteFailures >= 2) {
          googleRouteCircuitOpenUntil = Date.now() + 60_000;
          googleRouteFailures = 0;
        }
      }
      console.warn("Google route lookup failed; attempting openrouteservice fallback:", error.code || "UNKNOWN");
    }
  }

  if (!Number.isFinite(meters) && openRouteServiceApiKey) {
    try {
      meters = await calculateOpenRouteServiceDistance(address, openRouteServiceApiKey);
    } catch (fallbackError) {
      if (googleError && (!fallbackError.statusCode || fallbackError.statusCode >= 500)) {
        const error = new Error("Route calculation is temporarily unavailable. Please try again shortly.");
        error.statusCode = 503;
        error.code = "DELIVERY_ROUTE_UNAVAILABLE";
        throw error;
      }
      throw fallbackError;
    }
  }

  if (!Number.isFinite(meters)) {
    const error = new Error("Route calculation is temporarily unavailable. Please try again shortly.");
    error.statusCode = 503;
    error.code = "DELIVERY_ROUTE_UNAVAILABLE";
    throw error;
  }

  // Keep the distance limit ahead of the €75 free-delivery rule: addresses beyond
  // 15 km are outside the standard delivery area, even for large orders.
  if (meters > 15000) {
    const error = new Error("This address is more than 15 km away from Lidl Pateniemi and is outside our standard delivery area. Please contact us to check availability.");
    error.statusCode = 422;
    error.code = "DELIVERY_OUT_OF_AREA";
    throw error;
  }

  let deliveryCharge = 0;
  let message = "";
  if (subtotal > 75) {
    deliveryCharge = 0;
    message = "Free delivery for food orders above €75.";
  } else if (meters <= 3000) {
    deliveryCharge = subtotal < 15 ? 2 : 0;
    message = subtotal < 15
      ? "€2 delivery for orders below €15 within 3 km."
      : "Free delivery within 3 km for orders of €15 or more.";
  } else if (meters <= 7000) {
    deliveryCharge = 3.5;
    message = "Delivery charge for 3–7 km.";
  } else {
    deliveryCharge = 6;
    message = "Delivery charge for over 7 km and up to 15 km.";
  }

  return {
    delivery_charge: Number(deliveryCharge.toFixed(2)),
    food_subtotal: Number(subtotal.toFixed(2)),
    total_amount: Number((subtotal + deliveryCharge).toFixed(2)),
    message,
  };
}

// Customer-facing quote endpoint. This only calculates a quote; order creation
// MUST recalculate on the server (see the POST /api/orders instructions below).
app.post("/api/delivery-quote", async (req, res) => {
  try {
    const quote = await calculateDesiDawatDeliveryQuote(
      req.body.delivery_address,
      req.body.food_subtotal
    );
    return res.json(quote);
  } catch (error) {
    // Return a stable error code so checkout can distinguish out-of-area addresses from temporary quote failures.
    return res.status(error.statusCode || 502).json({
      message: error.statusCode && error.statusCode < 500 ? error.message : "Could not calculate delivery charge. Please try again later.",
      code: error.code || "DELIVERY_QUOTE_FAILED",
    });
  }
});
// Admin: upload a food picture
app.post(
  "/api/admin/upload",
  requireAdmin,
  upload.single("image"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: "Please select an image file.",
      });
    }

    const uploaded = fs.readFileSync(req.file.path);
    const extension = path.extname(req.file.originalname).toLowerCase();
    const validImageSignature = extension === ".png"
      ? uploaded.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : extension === ".jpg" || extension === ".jpeg"
        ? uploaded.length >= 3 && uploaded[0] === 0xff && uploaded[1] === 0xd8 && uploaded[2] === 0xff
        : extension === ".webp"
          ? uploaded.length >= 12 && uploaded.toString("ascii", 0, 4) === "RIFF" && uploaded.toString("ascii", 8, 12) === "WEBP"
          : false;
    if (!validImageSignature) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "The uploaded file is not a valid JPG, PNG, or WebP image." });
    }

    res.json({
      message: "Image uploaded successfully.",
      image_url: `/uploads/${req.file.filename}`,
    });
  }
);

app.post("/api/admin/about/media", requireAdmin, aboutMediaUpload.single("media"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose an image or video to upload." });

  try {
    const uploaded = await fs.promises.readFile(req.file.path);
    const extension = path.extname(req.file.originalname).toLowerCase();
    const isPng = extension === ".png" && uploaded.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = [".jpg", ".jpeg"].includes(extension) && uploaded.length >= 3 && uploaded[0] === 0xff && uploaded[1] === 0xd8 && uploaded[2] === 0xff;
    const isWebp = extension === ".webp" && uploaded.length >= 12 && uploaded.toString("ascii", 0, 4) === "RIFF" && uploaded.toString("ascii", 8, 12) === "WEBP";
    const isMp4 = extension === ".mp4" && uploaded.length >= 12 && uploaded.toString("ascii", 4, 8) === "ftyp";
    const isWebm = extension === ".webm" && uploaded.length >= 4 && uploaded.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    if (!(isPng || isJpeg || isWebp || isMp4 || isWebm)) {
      await fs.promises.unlink(req.file.path);
      return res.status(400).json({ error: "The file content does not match a supported image or video format." });
    }

    const mediaType = isMp4 || isWebm ? "video" : "image";
    const mediaUrl = `/uploads/${req.file.filename}`;
    const altText = path.basename(req.file.originalname).slice(0, 255);
    const [result] = await pool.execute(
      "INSERT INTO about_page_media (media_url, media_type, alt_text) VALUES (?, ?, ?)",
      [mediaUrl, mediaType, altText]
    );
    return res.status(201).json({
      message: "About Us media uploaded.",
      media: { media_id: result.insertId, media_url: mediaUrl, media_type: mediaType, alt_text: altText },
    });
  } catch (error) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    console.error("POST /api/admin/about/media failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not save About Us media." });
  }
});

app.delete("/api/admin/about/media/:id", requireAdmin, async (req, res) => {
  const mediaId = Number(req.params.id);
  if (!Number.isInteger(mediaId) || mediaId < 1) return res.status(400).json({ error: "Invalid media ID." });

  try {
    const [rows] = await pool.execute(
      "SELECT media_url FROM about_page_media WHERE media_id = ? LIMIT 1",
      [mediaId]
    );
    if (!rows.length) return res.status(404).json({ error: "About Us media not found." });
    await pool.execute("DELETE FROM about_page_media WHERE media_id = ?", [mediaId]);

    const filename = path.basename(rows[0].media_url);
    const mediaPath = path.resolve(uploadDir, filename);
    if (path.dirname(mediaPath) === uploadDir) await fs.promises.unlink(mediaPath).catch(() => {});
    return res.json({ message: "About Us media removed.", media_id: mediaId });
  } catch (error) {
    console.error("DELETE /api/admin/about/media failed:", error.code || "UNKNOWN");
    return res.status(500).json({ error: "Could not remove About Us media." });
  }
});

// Inventory size validation: the Size column accepts gm/ml measurements only; package counts belong in Unit.
function isValidInventorySize(value) {
  return value == null || String(value).trim() === "" || /^[0-9]+(?:\.[0-9]+)?\s*(?:gm|ml|kg|l)$/i.test(String(value).trim());
}
const inventoryFields = [
  "item_name",
  "item_name_hindi",
  "item_name_finnish",
  "rack_number",
  "item_size",
  "quantity",
  "unit",
  "availability",
  "expiry_date",
  "expiry_note",
  "expiry_batches",
  "store_name",
  "notes",
];

let inventoryStorageZoneEnsured = false;
async function ensureNormalStorageZoneColumn() {
  if (inventoryStorageZoneEnsured) return;
  try {
    const [cols] = await pool.query("SHOW COLUMNS FROM inventory_items LIKE 'storage_zone'");
    const colType = cols?.[0]?.Type || "";
    if (colType.toLowerCase().startsWith("enum(") && !colType.includes("'normal'")) {
      await pool.query("ALTER TABLE inventory_items MODIFY COLUMN storage_zone ENUM('fridge','freezer','normal') NULL DEFAULT NULL");
    }
    inventoryStorageZoneEnsured = true;
  } catch (err) { console.warn("storage_zone enum check:", err.code || err.message); }
}
function normalizeAvailabilityValue(raw) {
  return ({ Available: "available", "Low stock": "low_stock", Unavailable: "out_of_stock", "Out of stock": "out_of_stock" })[raw] || raw || "available";
}
function resolveInventoryAvailability(qty, rawAvail, prev = null) {
  const norm = normalizeAvailabilityValue(rawAvail);
  if (qty != null && qty !== "") {
    const n = Number(qty);
    if (Number.isFinite(n)) {
      if (n <= 0) return "out_of_stock";
      const wasZeroOrOut = prev && (Number(prev.quantity) === 0 || prev.availability === "out_of_stock");
      if (wasZeroOrOut || norm === "out_of_stock") return "available";
    }
  }
  return norm;
}
function normalizeInventoryCategory(value) {
  if (value === "packing" || value === "packing_material") return "packing";
  if (value === "food" || value === "food_item") return "food";
  return null;
}

function withInventoryCategoryAlias(row) {
  return {
    ...row,
    expiry_batches: row.expiry_batches
      ? (typeof row.expiry_batches === "string" ? JSON.parse(row.expiry_batches) : row.expiry_batches)
      : [{ quantity: row.quantity ?? 0, expiry_date: row.expiry_date || null }],
    item_category: row.category === "food" ? "food_item" : "packing_material",
    storage_zone: presentStorageZone(row.category, row.storage_zone),
  };
}

app.get("/api/admin/inventory", requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT inventory_items.*, DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry_date FROM inventory_items ORDER BY item_id DESC"
    );
    res.json(rows.map(withInventoryCategoryAlias));
  } catch (err) {
    console.error("Load inventory error:", err);
    res.status(500).json({ message: "Failed to load inventory." });
  }
});

app.post("/api/admin/inventory", requireAdmin, async (req, res) => {
  if (!Object.prototype.hasOwnProperty.call(req.body, "expiry_batches") && req.body.quantity != null && req.body.quantity !== "" && (!Number.isSafeInteger(Number(req.body.quantity)) || Number(req.body.quantity) < 0)) {
    return res.status(400).json({ message: "Quantity must be a non-negative whole number." });
  }

  if (Object.prototype.hasOwnProperty.call(req.body, "expiry_batches")) {
    try {
      const normalized = normalizeInventoryBatches(req.body.expiry_batches);
      req.body.expiry_batches = JSON.stringify(normalized.batches);
      req.body.quantity = normalized.quantity;
      req.body.expiry_date = normalized.expiry_date;
    } catch (error) { return res.status(400).json({ message: error.message }); }
  } else {
    // Legacy clients retain a single quantity/date pair; never leave stale batches.
    if (Object.prototype.hasOwnProperty.call(req.body, "quantity") || Object.prototype.hasOwnProperty.call(req.body, "expiry_date")) req.body.expiry_batches = null;
  }

  if (req.body.store_name != null && (typeof req.body.store_name !== "string" || req.body.store_name.trim().length > 200)) return res.status(400).json({ message: "Store name must be 200 characters or fewer." });
  if (typeof req.body.store_name === "string") req.body.store_name = req.body.store_name.trim();
  try {
    const category = normalizeInventoryCategory(req.body.item_category ?? req.body.category);
    if (!category) {
      return res.status(400).json({ message: "Choose packing materials or food items." });
    }
    const requestedZone = parseInventoryStorageZone(req.body.storage_zone);
    if (requestedZone === null) {
      return res.status(400).json({ message: "Storage must be fridge, freezer, or normal." });
    }
    const storageZone = storageZoneForCategory(category, requestedZone);
    if (storageZone === "normal") await ensureNormalStorageZoneColumn();
    // Inventory size API guard: reject labels such as "can" or "pieces" in item_size.
    if (!isValidInventorySize(req.body.item_size)) {
      return res.status(400).json({ message: "Size must use gm, ml, kg or l." });
    }
    const values = inventoryFields.map((field) => {
      if (field === "unit") return req.body.unit || "pieces";
      if (field === "availability") return resolveInventoryAvailability(req.body.quantity, req.body.availability);
      const value = req.body[field];
      return value === "" || value === undefined ? null : value;
    });

    if (!req.body.item_name?.trim()) {
      return res.status(400).json({ message: "Item name is required." });
    }

    const columns = ["category", "storage_zone", ...inventoryFields].join(", ");
    const placeholders = [category, storageZone, ...inventoryFields].map(() => "?").join(", ");

    const [result] = await pool.query(
      `INSERT INTO inventory_items (${columns}) VALUES (${placeholders})`,
      [category, storageZone, ...values]
    );

    res.status(201).json({
      message: "Inventory item added successfully.",
      item_id: result.insertId,
    });
  } catch (err) {
    console.error("Add inventory error:", err);
    res.status(500).json({ message: "Failed to add inventory item." });
  }
});

app.put("/api/admin/inventory/:id", requireAdmin, async (req, res) => {
  if (!Object.prototype.hasOwnProperty.call(req.body, "expiry_batches") && req.body.quantity != null && req.body.quantity !== "" && (!Number.isSafeInteger(Number(req.body.quantity)) || Number(req.body.quantity) < 0)) {
    return res.status(400).json({ message: "Quantity must be a non-negative whole number." });
  }

  if (Object.prototype.hasOwnProperty.call(req.body, "expiry_batches")) {
    try {
      const normalized = normalizeInventoryBatches(req.body.expiry_batches);
      req.body.expiry_batches = JSON.stringify(normalized.batches);
      req.body.quantity = normalized.quantity;
      req.body.expiry_date = normalized.expiry_date;
    } catch (error) { return res.status(400).json({ message: error.message }); }
  } else {
    // Legacy clients retain a single quantity/date pair; never leave stale batches.
    if (Object.prototype.hasOwnProperty.call(req.body, "quantity") || Object.prototype.hasOwnProperty.call(req.body, "expiry_date")) req.body.expiry_batches = null;
  }

  if (req.body.store_name != null && (typeof req.body.store_name !== "string" || req.body.store_name.trim().length > 200)) return res.status(400).json({ message: "Store name must be 200 characters or fewer." });
  if (typeof req.body.store_name === "string") req.body.store_name = req.body.store_name.trim();
  try {
    const hasCategory = Object.prototype.hasOwnProperty.call(req.body, "item_category") ||
      Object.prototype.hasOwnProperty.call(req.body, "category");
    const category = hasCategory
      ? normalizeInventoryCategory(req.body.item_category ?? req.body.category)
      : null;
    if (hasCategory && !category) {
      return res.status(400).json({ message: "Choose packing materials or food items." });
    }
    const requestedZone = Object.prototype.hasOwnProperty.call(req.body, "storage_zone")
      ? parseInventoryStorageZone(req.body.storage_zone)
      : undefined;
    if (requestedZone === null) {
      return res.status(400).json({ message: "Storage must be fridge, freezer, or normal." });
    }
    // Inventory size API guard: apply the gm/ml rule when editing existing stock.
    if (Object.prototype.hasOwnProperty.call(req.body, "item_size") && !isValidInventorySize(req.body.item_size)) {
      return res.status(400).json({ message: "Size must use gm, ml, kg or l." });
    }
    if (requestedZone === "normal") await ensureNormalStorageZoneColumn();
    let previousInventoryRow = null;
    if (Object.prototype.hasOwnProperty.call(req.body, "quantity")) {
      const [prevRows] = await pool.query("SELECT quantity, availability FROM inventory_items WHERE item_id = ? LIMIT 1", [req.params.id]);
      previousInventoryRow = prevRows[0] || null;
      req.body.availability = resolveInventoryAvailability(req.body.quantity, Object.prototype.hasOwnProperty.call(req.body, "availability") ? req.body.availability : previousInventoryRow?.availability, previousInventoryRow);
    }
    const updates = inventoryFields.filter((field) =>
      Object.prototype.hasOwnProperty.call(req.body, field)
    );
    if (hasCategory) updates.unshift("category");
    // Storage zone (fridge/freezer) only applies to food items; packing items always keep NULL.
    const extraSets = [];
    const extraParams = [];
    if (hasCategory && category === "packing") {
      extraSets.push("storage_zone = NULL");
    } else if (requestedZone) {
      extraSets.push("storage_zone = IF(category = 'food', ?, NULL)");
      extraParams.push(requestedZone);
    } else if (hasCategory && category === "food") {
      extraSets.push("storage_zone = COALESCE(storage_zone, 'fridge')");
    }

    if (!updates.length && !extraSets.length) {
      return res.status(400).json({ message: "No fields to update." });
    }

    if (
      Object.prototype.hasOwnProperty.call(req.body, "item_name") &&
      !req.body.item_name?.trim()
    ) {
      return res.status(400).json({ message: "Item name is required." });
    }

    const values = updates.map((field) => {
      if (field === "category") return category;
      if (field === "unit") return req.body.unit || "pieces";
      if (field === "availability") return resolveInventoryAvailability(req.body.quantity, req.body.availability, previousInventoryRow);
      const value = req.body[field];
      return value === "" || value === undefined ? null : value;
    });

    const [result] = await pool.query(
      `UPDATE inventory_items SET ${[...updates.map((field) => `${field} = ?`), ...extraSets].join(", ")} WHERE item_id = ?`,
      [...values, ...extraParams, req.params.id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ message: "Inventory item not found." });
    }

    res.json({ message: "Inventory item updated successfully." });
  } catch (err) {
    console.error("Update inventory error:", err);
    res.status(500).json({ message: "Failed to update inventory item." });
  }
});

app.delete("/api/admin/inventory/:id", requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.query(
      "DELETE FROM inventory_items WHERE item_id = ?",
      [req.params.id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ message: "Inventory item not found." });
    }

    res.json({ message: "Inventory item deleted successfully." });
  } catch (err) {
    console.error("Delete inventory error:", err);
    res.status(500).json({ message: "Failed to delete inventory item." });
  }
});

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) {
  const configErrors = getProductionConfigErrors();
  if (configErrors.length) {
    throw new Error(`Invalid production configuration:\n- ${configErrors.join("\n- ")}`);
  }
  app.listen(port, "::", () => {
    console.log(`Desi Dawat API listening on port ${port}`);
  });
}

// Register last so errors from multipart parsing and every API route are handled.
app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = error.statusCode || error.status || (error instanceof multer.MulterError ? 400 : 500);
  if (status >= 500) console.error("Unexpected server error:", error.code || error.message);
  res.status(status).json({
    error: status < 500 ? error.message : "Unexpected server error.",
  });
});
