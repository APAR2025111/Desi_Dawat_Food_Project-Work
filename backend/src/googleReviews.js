import { createHash } from "node:crypto";

export const GOOGLE_MAPS_REVIEW_URL = "https://maps.app.goo.gl/m9tC7X394josP3Rr8";
const PLACE_QUERY = "Desi Dawat Pateniementie 59 Oulu Finland";
const ensured = new WeakMap();

export async function ensureGoogleReviewsTables(pool) {
  let p = ensured.get(pool);
  if (!p) {
    p = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS google_reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        google_review_id VARCHAR(255) NOT NULL UNIQUE,
        author_name VARCHAR(255) NOT NULL,
        author_photo_url TEXT NULL,
        rating TINYINT NOT NULL,
        relative_date VARCHAR(120) NULL,
        review_time DATETIME NULL,
        text TEXT NULL,
        language VARCHAR(16) NULL,
        is_visible TINYINT(1) NOT NULL DEFAULT 1,
        first_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await pool.query(`CREATE TABLE IF NOT EXISTS google_reviews_meta (
        id TINYINT PRIMARY KEY DEFAULT 1,
        place_id VARCHAR(255) NULL,
        overall_rating DECIMAL(3,2) NULL,
        total_ratings INT NOT NULL DEFAULT 0,
        last_synced_at TIMESTAMP NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    })().catch((e) => { ensured.delete(pool); throw e; });
    ensured.set(pool, p);
  }
  return p;
}

function toDt(v) {
  if (v == null || v === "") return null;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v.trim())) return v.trim();
  const d = typeof v === "number" ? new Date(v > 1e12 ? v : v * 1000) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19).replace("T", " ");
}

function norm(r) {
  const author = String(r?.author_name ?? r?.authorName ?? r?.author ?? "Google user").trim().slice(0, 255) || "Google user";
  const photo = r?.author_photo_url ?? r?.authorPhotoUrl ?? r?.profile_photo_url ?? null;
  const rn = Number(r?.rating);
  const rating = Number.isFinite(rn) ? Math.min(5, Math.max(1, Math.round(rn))) : 5;
  const rel = r?.relative_date ?? r?.relativeDate ?? r?.relative_time_description ?? null;
  const dt = toDt(r?.review_time ?? r?.reviewTime ?? r?.publishTime ?? r?.time ?? null);
  const text = r?.text != null ? String(r.text) : "";
  const lang = r?.language ? String(r.language).trim().slice(0, 16) : null;
  const rawId = r?.google_review_id ?? r?.googleReviewId ?? r?.id ?? r?.name;
  const id = rawId && String(rawId).trim()
    ? String(rawId).trim().slice(0, 255)
    : "gmr_" + createHash("sha256").update([author, dt || rel || "", String(rating), text].join("|")).digest("hex").slice(0, 40);
  return { id, author, photo: photo ? String(photo).trim() : null, rating, rel: rel ? String(rel).trim().slice(0, 120) : null, dt, text, lang };
}

function mapV1(place, fallbackId) {
  return {
    placeId: place.id || fallbackId,
    overallRating: place.rating ?? null,
    totalRatings: Number(place.userRatingCount || 0),
    reviews: (place.reviews || []).map((r) => ({
      google_review_id: r.name || undefined,
      author_name: r.authorAttribution?.displayName || "Google user",
      author_photo_url: r.authorAttribution?.photoUri || null,
      rating: r.rating,
      relative_date: r.relativePublishTimeDescription || null,
      review_time: r.publishTime || null,
      text: r.originalText?.text ?? r.text?.text ?? "",
      language: r.originalText?.languageCode ?? r.text?.languageCode ?? null,
    })),
  };
}

async function fetchNew(key, pid) {
  if (!pid) {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.id,places.rating,places.userRatingCount,places.reviews" },
      body: JSON.stringify({ textQuery: PLACE_QUERY }),
    });
    if (!res.ok) throw new Error(`Places New search ${res.status}`);
    const p = (await res.json())?.places?.[0];
    if (!p?.id) throw new Error("Places New no match");
    return mapV1(p, p.id);
  }
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(pid)}`, {
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "id,rating,userRatingCount,reviews" },
  });
  if (!res.ok) throw new Error(`Places New details ${res.status}`);
  return mapV1(await res.json(), pid);
}

async function fetchLegacy(key, pid) {
  if (!pid) {
    const u = `https://maps.googleapis.com/maps/api/place/findplacefromtext/json?input=${encodeURIComponent(PLACE_QUERY)}&inputtype=textquery&fields=place_id&key=${encodeURIComponent(key)}`;
    const d = await (await fetch(u)).json();
    if (d.status !== "OK" || !d.candidates?.[0]?.place_id) throw new Error(`Legacy find ${d.status}`);
    pid = d.candidates[0].place_id;
  }
  const u = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(pid)}&fields=place_id,rating,user_ratings_total,reviews&reviews_sort=newest&reviews_no_translations=true&key=${encodeURIComponent(key)}`;
  const d = await (await fetch(u)).json();
  if (d.status !== "OK" || !d.result) throw new Error(`Legacy details ${d.status}`);
  const r = d.result;
  return {
    placeId: r.place_id || pid,
    overallRating: r.rating ?? null,
    totalRatings: Number(r.user_ratings_total || 0),
    reviews: (r.reviews || []).map((x) => ({
      author_name: x.author_name || "Google user",
      author_photo_url: x.profile_photo_url || null,
      rating: x.rating,
      relative_date: x.relative_time_description || null,
      review_time: x.time || null,
      text: x.text ?? "",
      language: x.language || null,
    })),
  };
}

export async function fetchGooglePlacesReviews(pool = null) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) throw new Error("GOOGLE_MAPS_API_KEY is not configured.");
  let pid = process.env.GOOGLE_PLACE_ID ? process.env.GOOGLE_PLACE_ID.trim() : "";
  if (!pid && pool) {
    await ensureGoogleReviewsTables(pool);
    const [rows] = await pool.query("SELECT place_id FROM google_reviews_meta WHERE id = 1");
    if (rows?.[0]?.place_id) pid = String(rows[0].place_id).trim();
  }
  try { return await fetchNew(key, pid || undefined); }
  catch (e1) {
    try { return await fetchLegacy(key, pid || undefined); }
    catch (e2) { throw new Error(`Google Places fetch failed (New: ${e1.message}; Legacy: ${e2.message})`); }
  }
}

export async function upsertGoogleReviews(pool, payload = {}) {
  await ensureGoogleReviewsTables(pool);
  const list = Array.isArray(payload.reviews) ? payload.reviews : [];
  for (const raw of list) {
    const r = norm(raw);
    await pool.query(
      `INSERT INTO google_reviews (google_review_id, author_name, author_photo_url, rating, relative_date, review_time, text, language)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         author_name = VALUES(author_name), author_photo_url = VALUES(author_photo_url),
         rating = VALUES(rating), relative_date = VALUES(relative_date),
         review_time = VALUES(review_time), text = VALUES(text),
         language = VALUES(language), last_synced_at = CURRENT_TIMESTAMP`,
      [r.id, r.author, r.photo, r.rating, r.rel, r.dt, r.text, r.lang]
    );
  }
  const placeId = payload.placeId ?? payload.place_id ?? null;
  const rawRating = payload.overallRating ?? payload.overall_rating;
  const rawTotal = payload.totalRatings ?? payload.total_ratings;
  const overallRating = rawRating != null && Number.isFinite(Number(rawRating)) ? Number(rawRating) : null;
  const totalRatings = rawTotal != null && Number.isFinite(Number(rawTotal)) ? Math.max(0, Math.round(Number(rawTotal))) : null;
  await pool.query(
    `INSERT INTO google_reviews_meta (id, place_id, overall_rating, total_ratings, last_synced_at)
     VALUES (1, ?, ?, ?, CURRENT_TIMESTAMP)
     ON DUPLICATE KEY UPDATE
       place_id = COALESCE(VALUES(place_id), place_id),
       overall_rating = COALESCE(VALUES(overall_rating), overall_rating),
       total_ratings = COALESCE(VALUES(total_ratings), total_ratings),
       last_synced_at = CURRENT_TIMESTAMP`,
    [placeId ? String(placeId).trim() : null, overallRating, totalRatings ?? 0]
  );
  return { syncedCount: list.length, placeId, overallRating, totalRatings };
}

async function queryReviews(pool, all) {
  await ensureGoogleReviewsTables(pool);
  const [[metaRows], [rows]] = await Promise.all([
    pool.query("SELECT place_id, overall_rating, total_ratings, last_synced_at FROM google_reviews_meta WHERE id = 1"),
    pool.query(`SELECT id, google_review_id, author_name, author_photo_url, rating, relative_date, review_time, text, language, is_visible, first_seen_at, last_synced_at FROM google_reviews ${all ? "" : "WHERE is_visible = 1"} ORDER BY review_time DESC, id DESC`),
  ]);
  const m = metaRows?.[0] || null;
  return {
    overallRating: m?.overall_rating != null ? Number(m.overall_rating) : null,
    totalRatings: m?.total_ratings ? Number(m.total_ratings) : rows.length,
    ...(all ? { placeId: m?.place_id || null } : {}),
    lastSyncedAt: m?.last_synced_at || null,
    googleMapsUrl: GOOGLE_MAPS_REVIEW_URL,
    reviews: rows.map((r) => ({
      id: r.id, googleReviewId: r.google_review_id, authorName: r.author_name,
      authorPhotoUrl: r.author_photo_url, rating: Number(r.rating),
      relativeDate: r.relative_date, reviewTime: r.review_time,
      text: r.text || "", language: r.language,
      ...(all ? { isVisible: Boolean(r.is_visible), firstSeenAt: r.first_seen_at, lastSyncedAt: r.last_synced_at } : {}),
    })),
  };
}

export const getPublicReviews = (pool) => queryReviews(pool, false);
export const getAllAdminReviews = (pool) => queryReviews(pool, true);

export async function setReviewVisibility(pool, id, isVisible) {
  await ensureGoogleReviewsTables(pool);
  const num = Number(id);
  if (!Number.isInteger(num) || num <= 0) return { updated: false, invalidId: true };
  const [res] = await pool.query("UPDATE google_reviews SET is_visible = ? WHERE id = ?", [isVisible ? 1 : 0, num]);
  return { updated: res.affectedRows > 0, id: num, isVisible: Boolean(isVisible) };
}

export function registerGoogleReviewsRoutes(app, { requireAdmin, pool }) {
  app.get("/api/reviews", async (_req, res) => {
    try {
      const data = await getPublicReviews(pool);
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      return res.json(data);
    }
    catch (e) { console.error("GET /api/reviews failed:", e.code || e.message); return res.status(500).json({ error: "Could not load customer reviews." }); }
  });
  app.get("/api/admin/reviews", requireAdmin, async (_req, res) => {
    try { return res.json(await getAllAdminReviews(pool)); }
    catch (e) { console.error("GET /api/admin/reviews failed:", e.code || e.message); return res.status(500).json({ error: "Could not load admin reviews." }); }
  });
  app.post("/api/admin/reviews/sync", requireAdmin, async (req, res) => {
    try {
      const direct = Array.isArray(req.body?.reviews);
      const payload = direct ? req.body : await fetchGooglePlacesReviews(pool);
      const summary = await upsertGoogleReviews(pool, payload);
      return res.json({ message: "Google reviews synced.", source: direct ? "payload" : "google_places", ...summary });
    } catch (e) { console.error("POST /api/admin/reviews/sync failed:", e.message); return res.status(502).json({ error: e.message || "Could not sync Google reviews." }); }
  });
  app.patch("/api/admin/reviews/:id/visibility", requireAdmin, async (req, res) => {
    try {
      const val = req.body?.is_visible !== undefined ? req.body.is_visible : req.body?.isVisible;
      if (typeof val !== "boolean") return res.status(400).json({ error: "Boolean is_visible is required." });
      const result = await setReviewVisibility(pool, req.params.id, val);
      if (result.invalidId) return res.status(400).json({ error: "Invalid review id." });
      if (!result.updated) return res.status(404).json({ error: "Review not found." });
      return res.json({ id: result.id, is_visible: result.isVisible });
    } catch (e) { console.error("PATCH /api/admin/reviews/:id/visibility failed:", e.code || e.message); return res.status(500).json({ error: "Could not update review visibility." }); }
  });
}
