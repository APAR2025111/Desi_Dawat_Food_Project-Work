// Live Order Queue: pure frontend helpers (combo expansion, clubbing, burner schedule, timings).
// No network writes and no database access happen here.

const MIN = 60000;
export const PACKING_MINUTES = 5;
export const BURNER_LAG_MINUTES = 3;
export const START_BUFFER_MIN = 5;
export const DEFAULT_TRAVEL_MINUTES = 10;

export function normalizeName(value) {
  return String(value ?? "")
    .split("|")[0]
    .toLowerCase()
    .replace(/(\d+)\s*(pcs|pc|kpl)\b/g, "$1 $2")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Local photos shipped with the site, used when the menu has no image for a component.
const LOCAL_PHOTOS = [
  ["mutter paneer", "mutter-paneer"],
  ["butter paneer", "butter-paneer-masala"],
  ["paneer tikka masala", "paneer-tikka-masala"],
  ["kadhai paneer", "kadhai-paneer"],
  ["kadai paneer", "kadhai-paneer"],
  ["kaju paneer", "kaju-paneer"],
  ["palak paneer", "palak-paneer"],
  ["dal makhani", "dal-makhani"],
  ["lobio", "lobio-e-khas"],
  ["basmati jeera rice", "basmati-jeera-rice"],
  ["jeera rice", "basmati-jeera-rice"],
  ["dahi vada", "dahi-vada-6pcs"],
  ["soft drink", "diet-soft-drinks"],
  ["raita", "full-vegetable-raita"],
  ["paneer paratha", "paneer-paratha-2pcs"],
  ["tofu paratha", "tofu-paratha-2pcs"],
  ["puri", "puri-5pcs"],
  ["rajma", "rajma"],
  ["chole", "chole"],
  ["pickle", "pickle"],
];

export function localPhotoFor(name) {
  const key = normalizeName(name);
  const hit = LOCAL_PHOTOS.find(([needle]) => key.includes(needle));
  return hit ? `/images/order-menu/${hit[1]}.jpg` : "";
}

const READY_WORDS = ["pickle", "soft drink", "drink", "coke", "pepsi", "jaffa"];
export function isReadyItem(name) {
  const key = normalizeName(name);
  return READY_WORDS.some((word) => key.includes(word));
}

function cleanDisplayName(value) {
  return String(value ?? "")
    .split("|")[0]
    .replace(/\((\d+)\s*(pcs|Pcs|PCS)\)/g, "($1 Pcs)")
    .replace(/\s*\(\d{1,2}\)\s*$/, "")
    .trim();
}

const PURI = "Puri (5 Pcs)";
const RICE = "Basmati Jeera Rice";
const DAHI = "Dahi Vada (6 Pcs)";
const PICKLE = { name: "Pickle", ready: true };
const RAITA = "Full Vegetable Raita";

// Combo meals #18-#23 broken into their components. curry: fixed curry, or list of choices.
const COMBOS = [
  { code: "18", match: "regular curry puri", parts: [{ curry: "Chole" }, { name: PURI }, { name: RICE }] },
  { code: "19", match: "regular curry meal for one", parts: [{ curry: ["Chole", "Rajma"] }, { name: PURI }, { name: RICE }, { name: DAHI }, PICKLE] },
  { code: "20", match: "paneer curry meal for one", parts: [{ curry: ["Paneer Tikka Masala", "Butter Paneer Masala"] }, { name: PURI }, { name: RICE }, { name: DAHI }, PICKLE] },
  { code: "21", match: "signature curry meal for one", parts: [{ curry: "Desi Dawat Lobio-E-Khas" }, { name: PURI }, { name: RICE }, { name: DAHI }, PICKLE] },
  { code: "22", match: "paneer curry meal for two", parts: [{ curry: "Chole" }, { curry: ["Paneer Tikka Masala", "Butter Paneer Masala"] }, { name: PURI, qty: 2 }, { name: RICE }, { name: DAHI }, PICKLE, { name: RAITA }] },
  { code: "23", match: "signature curry meal for two", parts: [{ curry: ["Paneer Tikka Masala", "Butter Paneer Masala"] }, { curry: "Desi Dawat Lobio-E-Khas" }, { name: PURI, qty: 2 }, { name: RICE }, { name: DAHI }, PICKLE, { name: RAITA }] },
];

function comboFor(item) {
  const code = String(item?.display_code ?? "").trim();
  const key = normalizeName(item?.item_name);
  const codeInName = (key.match(/\b(1[89]|2[0-3])$/) || [])[1];
  return COMBOS.find((combo) => combo.code === code || combo.code === codeInName)
    || COMBOS.find((combo) => key.includes(combo.match)
      || (combo.code === "18" && key.includes("regular curry") && key.includes("puri") && key.includes("rice")))
    || null;
}

// Customer choices are saved in the order notes, e.g. "Item choices: Paneer Curry Meal for One: Butter Paneer Masala".
export function parseChoices(notes) {
  const choices = [];
  for (const line of String(notes ?? "").split(/\r?\n/)) {
    const match = line.match(/item choices\s*:\s*(.*)$/i);
    if (!match) continue;
    for (const part of match[1].split(";")) {
      const idx = part.lastIndexOf(":");
      if (idx > 0) choices.push({ item: normalizeName(part.slice(0, idx)), choice: part.slice(idx + 1).trim() });
    }
  }
  // WhatsApp form style: "Choice: Chole" cannot be tied to an item, handled by caller via plain text search.
  return choices;
}

function findChoice(order, item, options) {
  const itemKey = normalizeName(item?.item_name);
  const raw = String(item?.item_name ?? "").toLowerCase();
  const notes = String(order?.customer_notes ?? "");
  const saved = parseChoices(notes).find((entry) => entry.item && (itemKey.includes(entry.item) || entry.item.includes(itemKey.replace(/ \d{1,2}$/, ""))));
  const haystacks = [saved?.choice || "", raw, options.length > 1 ? notes : ""];
  for (const hay of haystacks) {
    const lower = hay.toLowerCase();
    const hit = options.find((option) => lower.includes(option.toLowerCase()));
    if (hit) return hit;
  }
  // Notes that mention only one option anywhere (e.g. WhatsApp "Choice: Rajma").
  const mentioned = options.filter((option) => notes.toLowerCase().includes(option.toLowerCase()));
  return mentioned.length === 1 ? mentioned[0] : "";
}

function drinkChoice(order, item) {
  const text = `${item?.item_name ?? ""} ${order?.customer_notes ?? ""}`.toLowerCase();
  return ["Coke", "Pepsi", "Jaffa"].find((drink) => text.includes(drink.toLowerCase())) || "";
}

// Returns the kitchen components of one order line: [{ key, name, qty, ready, sourceName }]
export function expandOrderItem(order, item) {
  const lineQty = Math.max(1, Number(item?.quantity) || 1);
  const combo = comboFor(item);
  if (combo) {
    return combo.parts.map((part) => {
      let name;
      if (part.curry) {
        if (Array.isArray(part.curry)) name = findChoice(order, item, part.curry) || part.curry.join(" or ");
        else name = part.curry;
      } else name = part.name;
      return { key: normalizeName(name), name, qty: lineQty * (part.qty || 1), ready: Boolean(part.ready), sourceName: cleanDisplayName(item.item_name) };
    });
  }
  let name = cleanDisplayName(item?.item_name) || "Item";
  const ready = isReadyItem(name);
  if (ready && normalizeName(name).includes("drink")) {
    const drink = drinkChoice(order, item);
    if (drink) name = `${name} · ${drink}`;
  }
  return [{ key: normalizeName(cleanDisplayName(item?.item_name)) || normalizeName(name), name, qty: lineQty, ready, sourceName: name, itemId: item?.item_id ?? null }];
}

export const PREORDER_LEAD_MIN = 90;
export const PREORDER_START_BEFORE_MIN = 60;
export const BUSINESS_TIME_ZONE = "Europe/Helsinki";

// Calendar date + clock + weekday of an instant, in Finland time.
export function helsinkiParts(ms) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(ms));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return { dateKey: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")), weekday: get("weekday") };
}

// Instant for a Finland wall-clock date + time (handles summer/winter time).
export function helsinkiToMs(dateKey, hour = 0, minute = 0) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const wanted = Date.UTC(y, m - 1, d, hour, minute, 0);
  let instant = wanted;
  for (let i = 0; i < 3; i += 1) {
    const p = helsinkiParts(instant);
    const [py, pm, pd] = p.dateKey.split("-").map(Number);
    const shown = Date.UTC(py, pm - 1, pd, p.hour, p.minute, 0);
    instant += wanted - shown;
  }
  return instant;
}

export function helsinkiDateKey(ms) {
  return helsinkiParts(ms).dateKey;
}

function weekdayOfDateKey(dateKey) {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay();
}

// Kitchen opening: Mon-Fri 19:00, Sat-Sun 16:00 (Finland time).
export function kitchenOpeningMs(dateKey) {
  const day = weekdayOfDateKey(dateKey);
  return helsinkiToMs(dateKey, day === 0 || day === 6 ? 16 : 19, 0);
}

function scheduledDateKey(order) {
  const raw = order?.scheduled_date ?? order?.preferred_date ?? order?.delivery_date ?? "";
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(text).getTime();
  if (!Number.isNaN(parsed) && /T|\s\d/.test(text)) return helsinkiDateKey(parsed);
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

// First clock time in the value: "19:00", "19:00:00", "19:00-19:30", "7:00 PM".
function parseClockTime(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const match = text.match(/(?:T|\s|^)(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?/i) || text.match(/^(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = (match[3] || "").toLowerCase();
  if (meridiem.startsWith("p") && hour < 12) hour += 12;
  if (meridiem.startsWith("a") && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

// Scheduled date/time of an order, or null when it has no scheduled date.
export function scheduledInfo(order) {
  const dateKey = scheduledDateKey(order) || (/T|\s\d/.test(String(order?.preferred_time ?? "")) ? helsinkiDateKey(new Date(order.preferred_time).getTime()) : "");
  if (!dateKey) return null;
  const clock = parseClockTime(order?.scheduled_time ?? order?.preferred_time ?? order?.delivery_time);
  return { dateKey, clock, ms: clock ? helsinkiToMs(dateKey, clock.hour, clock.minute) : null };
}

// Classify an order relative to "now": live, preorder (today), or future (later day).
export function classifyOrderTiming(order, nowMs = Date.now()) {
  const createdMs = orderTimeMs(order);
  const todayKey = helsinkiDateKey(nowMs);
  const info = scheduledInfo(order);
  const liveStart = createdMs + START_BUFFER_MIN * MIN;
  if (info && info.dateKey > todayKey) {
    const scheduledAt = info.ms ?? kitchenOpeningMs(info.dateKey);
    return { kind: "future", isPreOrder: true, scheduledAt, scheduledDateKey: info.dateKey, startMs: scheduledAt - PREORDER_START_BEFORE_MIN * MIN };
  }
  // Orders for an earlier day (still open) keep the normal live timing.
  if (info && info.dateKey === todayKey) {
    const openingMs = kitchenOpeningMs(todayKey);
    const lead = PREORDER_LEAD_MIN * MIN;
    const bySchedule = info.ms != null && info.ms - createdMs > lead;
    const byOpening = (info.ms == null || info.ms <= openingMs) && openingMs - createdMs > lead;
    if (bySchedule || byOpening) {
      const scheduledAt = info.ms ?? openingMs;
      return { kind: "preorder", isPreOrder: true, scheduledAt, scheduledDateKey: info.dateKey, startMs: scheduledAt - PREORDER_START_BEFORE_MIN * MIN };
    }
    return { kind: "live", isPreOrder: false, scheduledAt: info.ms, scheduledDateKey: info.dateKey, startMs: liveStart };
  }
  return { kind: "live", isPreOrder: false, scheduledAt: info?.ms ?? null, scheduledDateKey: info?.dateKey ?? "", startMs: liveStart };
}

function futurePreOrderView(order, timing) {
  return {
    id: String(order.order_id),
    label: orderLabel(order),
    name: order.customer_name || "Customer",
    scheduledAt: timing.scheduledAt,
    scheduledDateKey: timing.scheduledDateKey,
    startMs: timing.startMs,
    mode: String(order.order_type || "").toLowerCase() === "delivery" ? "delivery" : "pickup",
    source: order,
  };
}

export function orderTimeMs(order) {
  const value = new Date(order?.created_at).getTime();
  return Number.isNaN(value) ? Date.now() : value;
}

export function orderLabel(order) {
  return String(order?.receipt_number || order?.order_id || "");
}

export function roundUpTo5Min(ms) {
  const step = 5 * MIN;
  return Math.ceil(ms / step - 1e-9) * step;
}

// orders: active orders (pending/preparing). Returns everything the tab renders.
export function dishTickKey(orderId, dishKey) {
  return String(orderId) + "::" + String(dishKey);
}

export function buildKitchenQueue(orders, { burners = 4, avgDishTime = 20, modes = {}, travel = {}, done = {}, now = Date.now() } = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  // Future-day pre-orders stay out of today's kitchen queue and are listed separately.
  const futurePreOrders = [];
  const timingById = new Map();
  const todays = [];
  for (const order of orders || []) {
    const timing = classifyOrderTiming(order, nowMs);
    if (timing.kind === "future") futurePreOrders.push(futurePreOrderView(order, timing));
    else { timingById.set(order, timing); todays.push(order); }
  }
  futurePreOrders.sort((a, b) => a.scheduledAt - b.scheduledAt || Number(a.id) - Number(b.id));
  // Kitchen order follows each order's kitchen start time (live: placed + 5 min, pre-order: scheduled - 60 min).
  const sorted = todays.sort((a, b) => timingById.get(a).startMs - timingById.get(b).startMs || orderTimeMs(a) - orderTimeMs(b) || Number(a.order_id) - Number(b.order_id));
  const B = Math.min(5, Math.max(1, Number(burners) || 4));
  const cook = Math.max(1, Number(avgDishTime) || 20);

  const orderViews = sorted.map((order, index) => {
    const components = [];
    for (const item of order.items || []) {
      for (const component of expandOrderItem(order, item)) {
        component.done = Boolean(done[dishTickKey(order.order_id, component.key)]);
        const existing = components.find((entry) => entry.key === component.key);
        if (existing) existing.qty += component.qty;
        else components.push({ ...component });
      }
    }
    const id = String(order.order_id);
    const timing = timingById.get(order);
    const backendMode = String(order.order_type || "").toLowerCase() === "delivery" ? "delivery" : "pickup";
    return {
      id,
      index,
      label: orderLabel(order),
      name: order.customer_name || "Customer",
      phone: order.customer_phone || "",
      timeMs: orderTimeMs(order),
      startMs: timing.startMs,
      isPreOrder: timing.isPreOrder,
      scheduledAt: timing.scheduledAt,
      scheduledDateKey: timing.scheduledDateKey,
      source: order,
      components,
      itemCount: components.length,
      backendMode,
      mode: modes[id] || backendMode,
      travelMinutes: travel[id] === undefined || travel[id] === "" ? DEFAULT_TRAVEL_MINUTES : Math.max(0, Number(travel[id]) || 0),
    };
  });

  // Club identical components across all active orders.
  const groups = new Map();
  let appearance = 0;
  for (const view of orderViews) {
    for (const component of view.components) {
      // Ticked (done) dishes leave the right-side cooking queue and free their burner.
      if (component.done) continue;
      if (!groups.has(component.key)) {
        groups.set(component.key, { key: component.key, name: component.name, ready: component.ready, itemId: component.itemId ?? null, totalQty: 0, orders: [], firstSeen: appearance++, earliest: view.startMs });
      }
      const group = groups.get(component.key);
      group.totalQty += component.qty;
      group.orders.push({ id: view.id, label: view.label, timeMs: view.timeMs, index: view.index, qty: component.qty, isPreOrder: view.isPreOrder, scheduledAt: view.scheduledAt });
    }
  }
  const allGroups = [...groups.values()];
  const cooking = allGroups
    .filter((group) => !group.ready)
    .sort((a, b) => a.earliest - b.earliest || a.firstSeen - b.firstSeen);

  // Burner schedule: first B burners start at t0, t0+3, t0+6 ...; later batches start 3 min after the earliest-freeing burner finishes.
  if (cooking.length && orderViews.length) {
    // Cooking starts at the earliest kitchen start time (live orders: 5 min after placing; pre-orders: 60 min before the scheduled time).
    const t0 = Math.min(...orderViews.map((view) => view.startMs));
    const slots = Array.from({ length: B }, (_, i) => ({ burner: i + 1, nextStart: t0 + i * BURNER_LAG_MINUTES * MIN }));
    for (const batch of cooking) {
      let slot = slots[0];
      for (const candidate of slots) if (candidate.nextStart < slot.nextStart) slot = candidate;
      const startMs = Math.max(slot.nextStart, batch.earliest);
      batch.burner = slot.burner;
      batch.startMs = startMs;
      batch.finishMs = startMs + cook * MIN;
      slot.nextStart = batch.finishMs + BURNER_LAG_MINUTES * MIN;
    }
  }
  const finishByKey = new Map(cooking.map((batch) => [batch.key, batch.finishMs]));

  for (const view of orderViews) {
    const finishes = view.components.filter((c) => !c.ready).map((c) => finishByKey.get(c.key)).filter((v) => v != null);
    view.cookedMs = finishes.length ? Math.max(...finishes) : (view.isPreOrder ? view.startMs : view.timeMs);
    view.pickupMs = roundUpTo5Min(view.cookedMs + PACKING_MINUTES * MIN);
    view.expectedMs = view.mode === "delivery" ? roundUpTo5Min(view.pickupMs + view.travelMinutes * MIN) : view.pickupMs;
    view.waitMinutes = Math.max(0, Math.round((view.expectedMs - (view.isPreOrder ? view.startMs : view.timeMs)) / MIN));
  }

  const clubbed = allGroups.filter((group) => group.orders.length >= 2 || group.totalQty >= 2)
    .sort((a, b) => Number(a.ready) - Number(b.ready) || b.totalQty - a.totalQty || a.firstSeen - b.firstSeen);
  const separate = allGroups.filter((group) => !(group.orders.length >= 2 || group.totalQty >= 2))
    .sort((a, b) => Number(a.ready) - Number(b.ready) || (a.startMs ?? 0) - (b.startMs ?? 0) || a.firstSeen - b.firstSeen);

  return {
    orders: orderViews,
    futurePreOrders,
    clubbed,
    separate,
    totalItems: orderViews.reduce((sum, view) => sum + view.itemCount, 0),
    burners: B,
    avgDishTime: cook,
  };
}
