import React, { useEffect, useMemo, useState } from "react";
import { API_BASE, API_ORIGIN } from "../../api.js";
import OrderTimingSelector, { slotsForDate, FALLBACK_OPENING_HOURS } from "./OrderTimingSelector.jsx";
import {
  FALLBACK_HOLIDAY_SETTINGS,
  normalizeHolidaySettings,
  isDateInHolidayRange,
  getEarliestBookableDate,
} from "./holidaySettings.js";

const MENU_GROUPS = [
  {
    title: "Curries",
    titleFi: "Curry-annokset",
    items: [
      { id: "chole", name: "Chole", nameFi: "Kikhernecurry", price: 6.99, description: "Chickpeas cooked in a flavorful Indian onion-tomato gravy with aromatic spices.", descriptionFi: "Mausteisia kikherneitä haudutettuna maukkaassa intialaisessa sipuli-tomaattikastikkeessa.", image: "/images/order-menu/chole.jpg", allergenCodes: [] },
      { id: "rajma", name: "Rajma", nameFi: "Kidneypapucurry", price: 6.99, description: "Red kidney beans slow-cooked in a rich, spiced tomato-based gravy.", descriptionFi: "Punaisia kidneypapuja haudutetaan täyteläisessä, mausteisessa tomaattikastikkeessa.", image: "/images/order-menu/rajma.jpg", allergenCodes: [] },
      { id: "dal-makhani", name: "Dal Makhani", nameFi: "Täyteläinen mustalinssicurry", price: 8.99, description: "Creamy slow-cooked black lentils prepared in a rich, buttery Indian style.", descriptionFi: "Mustia linssejä haudutetaan hitaasti täyteläiseen, voita sisältävään intialaiseen tapaan.", image: "/images/order-menu/dal-makhani.jpg", allergenCodes: ["A4"] },
      { id: "butter-paneer", name: "Butter Paneer Masala", nameFi: "Paneer-juustoa tomaattisessa voikastikkeessa", price: 9.99, description: "Paneer cooked in a smooth, mildly spiced buttery tomato gravy.", descriptionFi: "Paneer-juustoa pehmeässä, miedosti maustetussa tomaatti-voikastikkeessa.", image: "/images/order-menu/butter-paneer-masala.jpg", allergenCodes: ["A4", "A5"] },
      { id: "kadhai-paneer", name: "Kadhai Paneer", nameFi: "Paneer-juustoa kadhai-mausteilla", price: 8.99, description: "Paneer cooked with peppers, onions and aromatic kadhai spices.", descriptionFi: "Paneer-juustoa paprikan, sipulin ja aromaattisten kadhai-mausteiden kanssa.", image: "/images/order-menu/kadhai-paneer.jpg", allergenCodes: ["A4", "A5"] },
      { id: "mutter-paneer", name: "Mutter Paneer", nameFi: "Paneer-juustoa ja vihreitä herneitä curryssa", price: 8.99, description: "Paneer and green peas cooked together in a flavorful Indian curry.", descriptionFi: "Paneer-juustoa ja vihreitä herneitä maukkaassa intialaisessa curryssa.", image: "/images/order-menu/mutter-paneer.jpg", allergenCodes: ["A4", "A5"] },
      { id: "paneer-tikka", name: "Paneer Tikka Masala", nameFi: "Paneer tikka -curry", price: 9.99, description: "Paneer tikka pieces served in a rich, spiced masala gravy.", descriptionFi: "Paneer tikka -paloja täyteläisessä, mausteisessa masalakastikkeessa.", image: "/images/order-menu/paneer-tikka-masala.jpg", allergenCodes: ["A5", "A4"] },
      { id: "palak-paneer", name: "Palak Paneer", nameFi: "Paneer-juustoa pinaattikastikkeessa", price: 8.99, description: "Paneer cooked in a creamy spinach-based gravy with Indian spices.", descriptionFi: "Paneer-juustoa kermaisessa pinaattikastikkeessa intialaisilla mausteilla.", image: "/images/order-menu/palak-paneer.jpg", allergenCodes: ["A4", "A5"] },
      { id: "kaju-paneer", name: "Kaju Paneer", nameFi: "Cashewpaneer", price: 9.99, description: "Paneer prepared with cashews in a rich, aromatic creamy gravy.", descriptionFi: "Paneer-juustoa cashewpähkinöiden kera täyteläisessä ja aromaattisessa kermaisessa kastikkeessa.", image: "/images/order-menu/kaju-paneer.jpg", allergenCodes: ["A4", "A5"] },
      { id: "lobio", name: "Desi Dawat Lobio-E-Khas", nameFi: "Desi Dawatin papucurry", price: 12.99, description: "A special Desi Dawat bean-based signature curry prepared with aromatic spices.", descriptionFi: "Desi Dawatin oma papupohjainen erikoiscurry, valmistettu aromaattisilla mausteilla.", image: "/images/order-menu/lobio-e-khas.jpg", allergenCodes: ["A4", "A5"] },
    ],
  },
  {
    title: "Breads & Rice",
    titleFi: "Leivät ja riisi",
    items: [
      { id: "puri", name: "Puri (5 pcs)", nameFi: "Puri (5 kpl)", price: 3.99, description: "Light, puffy deep-fried Indian flatbread traditionally served with curries.", descriptionFi: "Kevyt ja kuohkea friteerattu intialainen leipä, joka tarjoillaan perinteisesti curryn kanssa.", image: "/images/order-menu/puri-5pcs.jpg", allergenCodes: ["A1"] },
      { id: "tofu-paratha", name: "Tofu Paratha (2 pcs)", nameFi: "Tofu-paratha (2 kpl)", price: 4.99, description: "Indian stuffed flatbread prepared with a savory tofu filling.", descriptionFi: "Intialainen täytetty leipä, jossa on maukas tofu-täyte.", image: "/images/order-menu/tofu-paratha-2pcs.jpg", allergenCodes: ["A1", "A3"] },
      { id: "paneer-paratha", name: "Paneer Paratha (2 pcs)", nameFi: "Paneer-paratha (2 kpl)", price: 5.99, description: "Indian stuffed flatbread filled with seasoned paneer.", descriptionFi: "Intialainen täytetty leipä maustetulla paneer-juustotäytteellä.", image: "/images/order-menu/paneer-paratha-2pcs.jpg", allergenCodes: ["A1", "A4"] },
      { id: "jeera-rice", name: "Basmati Jeera Rice", nameFi: "Jeeralla maustettu basmatiriisi", price: 3.99, description: "Fragrant basmati rice prepared with cumin for a simple aromatic side.", descriptionFi: "Aromaattinen basmatiriisi, joka on maustettu juustokuminalla.", image: "/images/order-menu/basmati-jeera-rice.jpg", allergenCodes: [] },
    ],
  },
  {
    title: "Starters & Drinks",
    titleFi: "Alkupalat ja juomat",
    items: [
      { id: "dahi-vada", name: "Dahi Vada (6 pcs)", nameFi: "Dahi Vada (6 kpl)", price: 5.99, description: "Soft lentil dumplings topped with yogurt and flavorful Indian seasonings.", descriptionFi: "Pehmeitä linssipyöryköitä jogurtilla ja maukkailla intialaisilla mausteilla.", image: "/images/order-menu/dahi-vada-6pcs.jpg", allergenCodes: ["A1", "A4"] },
      { id: "soft-drinks", name: "Diet Soft Drinks (Coke/Pepsi/Jaffa)", nameFi: "Kevyet virvoitusjuomat (Coke/Pepsi/Jaffa)", price: 2.99, description: "330 ml diet soft drink; choose Coke, Pepsi or Jaffa below.", descriptionFi: "330 ml:n kevyt virvoitusjuoma; valitse Coke, Pepsi tai Jaffa alta.", image: "/images/order-menu/diet-soft-drinks.jpg", allergenCodes: [], choices: ["Coke", "Pepsi", "Jaffa"], choiceLabelFi: "Valitse juoma", choiceLabelEn: "Choose a drink" },
      { id: "raita", name: "Full Vegetable Raita", nameFi: "Kasvisraita", price: 4.99, description: "Yogurt with mixed vegetables.", descriptionFi: "Jogurttia ja tuoreita kasviksia.", image: "/images/order-menu/full-vegetable-raita.jpg", allergenCodes: ["A4"] },
    ],
  },
  {
    title: "Combo Meals",
    titleFi: "Yhdistelmäateriat",
    items: [
      { id: "curry-puri-rice", name: "Regular Curry + Puri (5 pcs) + Basmati Jeera Rice", nameFi: "Tavallinen curry + puri (5 kpl) + jeeralla maustettu basmatiriisi", price: 12.99, description: "Chole served with five puris and jeera rice.", descriptionFi: "Chole-kikhernecurry tarjoillaan viiden purin ja jeera-riisin kanssa.", image: "/images/order-menu/regular-curry-puri-rice.jpg", allergenCodes: ["A1"] },
      { id: "regular-meal-one", name: "Regular Curry Meal for One", nameFi: "Tavallinen curryateria yhdelle", price: 15.99, description: "Puri (5 pcs), basmati jeera rice, Dahi Vada (6 pcs), pickle and Chole or Rajma.", descriptionFi: "Puri (5 kpl), jeera-riisi, Dahi Vada (6 kpl), suolakurkku sekä Chole- tai Rajma-curry.", image: "/images/order-menu/regular-curry-meal-one.jpg", allergenCodes: ["A1", "A4"], choices: ["Chole", "Rajma"] },
      { id: "paneer-meal-one", name: "Paneer Curry Meal for One", nameFi: "Paneer-curryateria yhdelle", price: 17.99, description: "Puri (5 pcs), basmati jeera rice, Dahi Vada (6 pcs), pickle and Paneer Tikka Masala or Butter Paneer Masala.", descriptionFi: "Puri (5 kpl), jeera-riisi, Dahi Vada (6 kpl), suolakurkku ja Paneer Tikka Masala- tai Butter Paneer Masala -curry.", image: "/images/order-menu/paneer-curry-meal-one.jpg", allergenCodes: ["A1", "A4", "A5"], choices: ["Paneer Tikka Masala", "Butter Paneer Masala"] },
      { id: "signature-meal-one", name: "Signature Curry Meal for One", nameFi: "Desi Dawatin erikoiscurryateria yhdelle", price: 19.99, description: "Puri (5 pcs), basmati jeera rice, Dahi Vada (6 pcs), pickle and Desi Dawat Special Lobio-E-Khas.", descriptionFi: "Puri (5 kpl), jeera-riisi, Dahi Vada (6 kpl), suolakurkku ja Desi Dawatin erikoisannos Lobio-E-Khas.", image: "/images/order-menu/signature-curry-meal-one.jpg", allergenCodes: ["A1", "A4", "A5"] },
      { id: "paneer-meal-two", name: "Paneer Curry Meal for Two", nameFi: "Paneer-curryateria kahdelle", price: 29.99, description: "Puri (10 pcs), basmati jeera rice, Dahi Vada (6 pcs), pickle, vegetable raita and Paneer Tikka Masala or Butter Paneer Masala.", descriptionFi: "Puri (10 kpl), jeera-riisi, Dahi Vada (6 kpl), suolakurkku, kasvisraita ja Paneer Tikka Masala- tai Butter Paneer Masala -curry.", image: "/images/order-menu/paneer-curry-meal-two.jpg", allergenCodes: ["A1", "A4", "A5"], choices: ["Paneer Tikka Masala", "Butter Paneer Masala"] },
      { id: "signature-meal-two", name: "Signature Curry Meal for Two", nameFi: "Desi Dawatin erikoiscurryateria kahdelle", price: 32.99, description: "Puri (10 pcs), basmati jeera rice, Dahi Vada (6 pcs), pickle, vegetable raita, Paneer Tikka Masala or Butter Paneer Masala, and Desi Dawat Special Lobio-E-Khas.", descriptionFi: "Puri (10 kpl), jeera-riisi, Dahi Vada (6 kpl), suolakurkku, kasvisraita, Paneer Tikka Masala- tai Butter Paneer Masala -curry sekä Desi Dawatin erikoisannos Lobio-E-Khas.", image: "/images/order-menu/signature-curry-meal-two.jpg", allergenCodes: ["A1", "A4", "A5"], choices: ["Paneer Tikka Masala", "Butter Paneer Masala"] },
    ],
  },
];

const ALL_ITEMS = MENU_GROUPS.flatMap((group) => group.items);
// Printed master-menu numbers (display codes), shown only in the checkout summary and WhatsApp order.
const MENU_NUMBERS = {
  chole: 1, rajma: 2, "dal-makhani": 3, "butter-paneer": 4, "kadhai-paneer": 5,
  "mutter-paneer": 6, "paneer-tikka": 7, "palak-paneer": 8, "kaju-paneer": 9, lobio: 10,
  puri: 11, "tofu-paratha": 12, "paneer-paratha": 13, "jeera-rice": 14, "dahi-vada": 15,
  "soft-drinks": 16, raita: 17, "curry-puri-rice": 18, "regular-meal-one": 19,
  "paneer-meal-one": 20, "signature-meal-one": 21, "paneer-meal-two": 22, "signature-meal-two": 23,
};
const WHATSAPP_NUMBER = "358449803211";
const ALLERGEN_INFO = {
  A1: { nameFi: "Gluteenia sisältävät viljat", nameEn: "Cereals containing gluten", icon: "/images/allergen-icons/A1-gluten-cereals.png" },
  A3: { nameFi: "Soijapavut ja soijapaputuotteet", nameEn: "Soybeans and soybean products", icon: "/images/allergen-icons/A3-soybeans.png" },
  A4: { nameFi: "Maito ja maitotuotteet (laktoosi mukaan lukien)", nameEn: "Milk and milk products (including lactose)", icon: "/images/allergen-icons/A4-milk.png" },
  A5: { nameFi: "Pähkinät ja pähkinätuotteet", nameEn: "Nuts and nut products", icon: "/images/allergen-icons/A5-nuts.png" },
};

function formatEuro(value) {
  return `€${value.toFixed(2)}`;
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getOpeningHour(date) {
  return [0, 6].includes(date.getDay()) ? 16 : 19;
}

function formatMinutesHHMM(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = String(Math.floor(clamped / 60)).padStart(2, "0");
  const m = String(clamped % 60).padStart(2, "0");
  return `${h}:${m}`;
}

// Display-only: round an HH:MM time UP to the next 5-minute step for the WhatsApp message text.
// The time input, validation and backend preferred_time keep the original value.
function roundTimeUpTo5Min(timeText) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(timeText || "").trim());
  if (!match) return timeText;
  const total = Number(match[1]) * 60 + Number(match[2]);
  const rounded = (Math.ceil(total / 5) * 5) % (24 * 60);
  const h = String(Math.floor(rounded / 60)).padStart(2, "0");
  const m = String(rounded % 60).padStart(2, "0");
  return h + ":" + m;
}
function getDefaultOrderTime(now = new Date(), openingHoursRows = null) {
  const oneHourFromNow = new Date(now.getTime() + 60 * 60 * 1000);
  const candidateMin = oneHourFromNow.getHours() * 60 + oneHourFromNow.getMinutes();
  const dayHours = getDayHoursWindow(now, openingHoursRows);

  if (dayHours && !dayHours.closed && Array.isArray(dayHours.windows) && dayHours.windows.length > 0) {
    const matching = dayHours.windows.find(([openMin, closeMin]) => candidateMin <= closeMin);
    if (matching) {
      return formatMinutesHHMM(Math.max(candidateMin, matching[0]));
    }
    const last = dayHours.windows[dayHours.windows.length - 1];
    return formatMinutesHHMM(last[1]);
  }

  const fallbackOpenMin = [0, 6].includes(now.getDay()) ? 16 * 60 : 19 * 60;
  const fallbackCloseMin = 21 * 60;
  return formatMinutesHHMM(Math.min(fallbackCloseMin, Math.max(candidateMin, fallbackOpenMin)));
}


// Use the main website's API base (VITE_API_BASE_URL through src/api.js), like the rest of the site.
const API_BASE_URL = String(API_BASE || "").replace(/\/+$/, "");
const API_ORIGIN_URL = API_ORIGIN;

const CATEGORY_FI_MAP = {
  "Curries": "Curry-annokset",
  "Breads & Rice": "Leivät ja riisi",
  "Sides & Drinks": "Lisukkeet ja juomat",
  "Combos": "Ateriapaketit",
  "Meal Combos": "Ateriapaketit",
};

function splitBilingualText(raw) {
  const text = String(raw || "").trim();
  if (!text) return { en: "", fi: "" };
  const parts = text.split(" | ");
  if (parts.length >= 2) {
    return { en: parts[0].trim(), fi: parts.slice(1).join(" | ").trim() };
  }
  return { en: text, fi: text };
}

function mergeMenuWithApi(baseGroups, apiItems) {
  if (!Array.isArray(apiItems) || !apiItems.length) return baseGroups;
  const byDisplayCode = new Map();
  for (const row of apiItems) {
    if (!row || typeof row !== "object") continue;
    const code = String(row.display_code ?? "").trim();
    if (code) byDisplayCode.set(code, row);
  }
  const matchedCodes = new Set();
  const nextGroups = baseGroups
    .map((group) => {
      const items = [];
      for (const item of group.items) {
        const num = (MENU_NUMBERS[item.id] ?? item.displayCode ?? item.id);
        const code = num != null ? String(num) : "";
        const apiRow = code ? byDisplayCode.get(code) : null;
        if (!apiRow) {
          items.push(item);
          continue;
        }
        matchedCodes.add(code);
        if (apiRow.is_available === 0 || apiRow.is_available === false) {
          continue;
        }
        const parsedName = splitBilingualText(apiRow.item_name);
        const parsedDesc = splitBilingualText(apiRow.short_information);
        const apiPrice = Number(apiRow.price_eur);
        items.push({
          ...item,
          itemId: apiRow.item_id,
          name: parsedName.en || item.name,
          nameFi: parsedName.fi || item.nameFi,
          description: parsedDesc.en || item.description,
          descriptionFi: parsedDesc.fi || item.descriptionFi,
          price: Number.isFinite(apiPrice) && apiPrice > 0 ? apiPrice : item.price,
        });
      }
      return { ...group, items };
    })
    .filter((group) => group.items.length > 0);

  // Append any newly added backend items that are not in the built-in list
  for (const row of apiItems) {
    if (!row || row.is_available === 0 || row.is_available === false) continue;
    const code = String(row.display_code ?? "").trim();
    if (code && matchedCodes.has(code)) continue;
    const parsedName = splitBilingualText(row.item_name);
    const parsedDesc = splitBilingualText(row.short_information);
    const apiPrice = Number(row.price_eur);
    if (!parsedName.en || !Number.isFinite(apiPrice)) continue;
    const catTitle = String(row.main_category || "Menu").trim();
    const itemId = "api-item-" + (row.item_id ?? code ?? parsedName.en.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
    const newItem = {
      id: itemId,
      displayCode: code || String(row.item_id || ""),
      name: parsedName.en,
      nameFi: parsedName.fi || parsedName.en,
      price: apiPrice,
      description: parsedDesc.en || "",
      descriptionFi: parsedDesc.fi || parsedDesc.en || "",
      image: row.image_url || "",
      allergenCodes: Array.isArray(row.allergen_codes) ? row.allergen_codes : [],
    };
    const existingGroup = nextGroups.find((g) => g.title.toLowerCase() === catTitle.toLowerCase());
    if (existingGroup) {
      existingGroup.items.push(newItem);
    } else {
      nextGroups.push({
        title: catTitle,
        titleFi: CATEGORY_FI_MAP[catTitle] || catTitle,
        items: [newItem],
      });
    }
  }
  return nextGroups;
}

function getBusinessDateKey(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Helsinki",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return localDateString(now);
}

function parseIsoDateKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || "").trim());
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function addDaysIso(key, days) {
  const dt = parseIsoDateKey(key);
  if (!dt) return "";
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateFi(key) {
  const dt = parseIsoDateKey(key);
  if (!dt) return key;
  return `${dt.getUTCDate()}.${dt.getUTCMonth() + 1}.${dt.getUTCFullYear()}`;
}

function formatDateEn(key) {
  const dt = parseIsoDateKey(key);
  if (!dt) return key;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function getActiveHolidayCard(settings, todayKey = getBusinessDateKey()) {
  if (!settings || !settings.enabled) return null;
  const from = String(settings.from_date || "").trim();
  const to = String(settings.to_date || "").trim();
  if (!parseIsoDateKey(from) || !parseIsoDateKey(to) || from > to) return null;
  if (todayKey < from || todayKey > to) return null;
  const reopenKey = addDaysIso(to, 1);
  return {
    key: from + "_" + to,
    cueFi: String(settings.cue_fi || "Loma").trim() || "Loma",
    cueEn: String(settings.cue_en || "Vacation").trim() || "Vacation",
    greetingFi: typeof settings.greeting_fi === "string" ? settings.greeting_fi.trim().slice(0, 250) : "",
    greetingEn: typeof settings.greeting_en === "string" ? settings.greeting_en.trim().slice(0, 250) : "",
    rangeFi: from === to ? formatDateFi(from) : `${formatDateFi(from)}–${formatDateFi(to)}`,
    rangeEn: from === to ? formatDateEn(from) : `${formatDateEn(from)} – ${formatDateEn(to)}`,
    reopenFi: formatDateFi(reopenKey),
    reopenEn: formatDateEn(reopenKey),
  };
}

function parseTimeToMinutes(raw) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(raw || "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

function getDayHoursWindow(date, openingHoursRows) {
  if (Array.isArray(openingHoursRows) && openingHoursRows.length) {
    const dow = date.getDay();
    const dayKey = dow === 0 ? "sun" : dow === 6 ? "sat" : dow === 5 ? "fri" : "mon_thu";
    const row = openingHoursRows.find((r) => r && r.day_key === dayKey);
    if (row) {
      if (Number(row.is_closed) === 1) {
        return { closed: true, windows: [] };
      }
      const windows = [];
      if (Number(row.morning_closed) !== 1 && row.morning_open && row.morning_close) {
        const s = parseTimeToMinutes(row.morning_open);
        const e = parseTimeToMinutes(row.morning_close);
        if (s != null && e != null && e > s) windows.push([s, e]);
      }
      if (Number(row.evening_closed) !== 1 && row.evening_open && row.evening_close) {
        const s = parseTimeToMinutes(row.evening_open);
        const e = parseTimeToMinutes(row.evening_close);
        if (s != null && e != null && e > s) windows.push([s, e]);
      }
      if (!windows.length && row.open_time && row.close_time) {
        const s = parseTimeToMinutes(row.open_time);
        const e = parseTimeToMinutes(row.close_time);
        if (s != null && e != null && e > s) windows.push([s, e]);
      }
      if (windows.length) return { closed: false, windows };
    }
  }
  const openH = getOpeningHour(date);
  return { closed: false, windows: [[openH * 60, 21 * 60]] };
}

const GOOGLE_MAPS_REVIEWS_URL = "https://maps.app.goo.gl/m9tC7X394josP3Rr8";

export default function WhatsAppOrderFormPage() {
  const [lang, setLang] = useState(() => {
    try {
      const saved = window.localStorage.getItem("dd_wa_lang");
      if (saved === "en" || saved === "fi") return saved;
    } catch {}
    return "fi";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("dd_wa_lang", lang);
    } catch {}
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);
  const t = (fi, en) => (lang === "fi" ? fi : en);
  const [quantities, setQuantities] = useState({});
  const [choices, setChoices] = useState({});
  const [fulfilment, setFulfilment] = useState("pickup");
  const [error, setError] = useState("");
  const [openInfoPanel, setOpenInfoPanel] = useState(null);
  const [showDirectDeliveryModal, setShowDirectDeliveryModal] = useState(false);

  useEffect(() => {
    if (!showDirectDeliveryModal) return;
    const onKeyDown = (event) => { if (event.key === "Escape") setShowDirectDeliveryModal(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDirectDeliveryModal]);
  const [selectedAllergenCode, setSelectedAllergenCode] = useState(null);
  const [openingHours, setOpeningHours] = useState(null);
  // Start with the known holiday range; replaced by the live Admin holiday settings when they load.
  const [holidaySettings, setHolidaySettings] = useState(() => normalizeHolidaySettings(FALLBACK_HOLIDAY_SETTINGS));
  // Order timing (same ASAP / Schedule for later choice as the main website).
  const [timing, setTiming] = useState({ mode: "", date: "", time: "" });
  const [scheduleNow, setScheduleNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setScheduleNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const todayKey = getBusinessDateKey(scheduleNow);
  const timingHours = Array.isArray(openingHours) && openingHours.length ? openingHours : FALLBACK_OPENING_HOURS;
  const timingSlots = (date) => slotsForDate(timingHours, date, todayKey, scheduleNow, holidaySettings);
  // Until the customer confirms a choice, pre-select the earliest open day (skipping holidays)
  // at its first available time, like the website.
  const effectiveTiming = useMemo(() => {
    if (timing.mode && timing.date && timing.time && !(timing.mode === "asap" && timing.date !== todayKey) && timingSlots(timing.date).includes(timing.time)) {
      return timing;
    }
    let d = getEarliestBookableDate(todayKey, holidaySettings) || todayKey;
    for (let i = 0; i < 60 && !timingSlots(d).length; i += 1) {
      d = addDaysIso(d, 1);
      while (isDateInHolidayRange(d, holidaySettings)) d = addDaysIso(d, 1);
    }
    const slots = timingSlots(d);
    return { mode: "later", date: d, time: slots[0] || "" };
  }, [timing, todayKey, scheduleNow, openingHours, holidaySettings]);
  const [openCategory, setOpenCategory] = useState(null);
  const [menuGroups, setMenuGroups] = useState(MENU_GROUPS);
  const [todaysSpecialItems, setTodaysSpecialItems] = useState([]);
  const [specialHoursRows, setSpecialHoursRows] = useState([]);
  const [specialModalDismissed, setSpecialModalDismissed] = useState(false);
  const [specialIndex, setSpecialIndex] = useState(0);
  // Google reviews badge: safe fallback until the live Hostinger /api/reviews data loads.
  const [googleReviewsSummary, setGoogleReviewsSummary] = useState({ rating: 5.0, count: 14 });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/reviews`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (!active || !data) return;
        const rating = Number(data.overallRating);
        const count = Number(data.totalRatings);
        if (Number.isFinite(rating) && rating > 0 && rating <= 5 && Number.isFinite(count) && count > 0) {
          setGoogleReviewsSummary({ rating, count: Math.round(count) });
        }
      } catch {
        // Keep the fallback values if the network fails or the request is aborted.
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadPublicSettings() {
      const fetchJson = async (endpoint) => {
        try {
          const response = await fetch(`${API_BASE_URL}${endpoint}`, { cache: "no-store" });
          if (!response.ok) return null;
          return await response.json();
        } catch {
          return null;
        }
      };
      const [holidayData, hoursData, menuData, specialData] = await Promise.all([
        fetchJson("/holiday-settings"),
        fetchJson("/opening-hours"),
        fetchJson("/menu"),
        fetchJson("/todays-special"),
      ]);
      if (!active) return;
      if (holidayData && typeof holidayData === "object") {
        setHolidaySettings(normalizeHolidaySettings(holidayData.holiday || holidayData));
      }
      if (Array.isArray(hoursData) && hoursData.length) {
        setOpeningHours(hoursData);
      }
      if (Array.isArray(menuData) && menuData.length) {
        setMenuGroups(mergeMenuWithApi(MENU_GROUPS, menuData));
      }
      if (Array.isArray(hoursData)) setSpecialHoursRows(hoursData);
      if (Array.isArray(specialData?.items)) {
        const shown = specialData.items.filter((entry) => Boolean(entry?.shown));
        setTodaysSpecialItems(shown);
        try {
          if (window.sessionStorage.getItem("dd_wa_special_modal_dismissed") === "1") {
            setSpecialModalDismissed(true);
          }
        } catch {}
      }
    }
    loadPublicSettings();
    return () => {
      active = false;
    };
  }, []);

    const displayedMenuGroups = useMemo(() => {
    const groups = menuGroups.map((group) => ({
      ...group,
      items: Array.isArray(group.items) ? [...group.items] : [],
    }));
    const specials = Array.isArray(todaysSpecialItems) ? todaysSpecialItems : [];
    if (!specials.length || !groups.length) return groups;

    const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
    const REGULAR_CATEGORIES = ["Curries", "Breads & Rice", "Starters & Drinks", "Combo Meals"];
    const resolveRegularCategory = (rawCat) => {
      const c = norm(rawCat);
      if (!c || c === "today special" || c === "today's special" || c === "todays special") return "Curries";
      if (c.includes("main dish") || c.includes("curry") || c.includes("curries")) return "Curries";
      if (c.includes("bread") || c.includes("rice")) return "Breads & Rice";
      if (c.includes("starter") || c.includes("drink") || c.includes("snack")) return "Starters & Drinks";
      if (c.includes("combo") || c.includes("meal")) return "Combo Meals";
      const exact = REGULAR_CATEGORIES.find((cat) => norm(cat) === c);
      return exact || "Curries";
    };
    const resolveImg = (url) => {
      const raw = String(url || "").trim();
      if (!raw) return "";
      if (/^https?:\/\//i.test(raw)) return raw;
      const origin = API_ORIGIN_URL;
      return raw.startsWith("/") ? origin + raw : origin + "/" + raw;
    };

    specials.forEach((sp, idx) => {
      if (!sp || sp.shown === false) return;
      const parsed = splitBilingualText(sp.item_name);
      const parsedDesc = splitBilingualText(sp.short_information);
      const targetEn = norm(parsed.en || sp.item_name);
      const targetFi = norm(parsed.fi || sp.item_name_fi);
      const targetRaw = norm(sp.item_name);
      const targetId = sp.item_id != null ? String(sp.item_id) : "";

      const exists = groups.some((group) =>
        group.items.some((it) => {
          if (targetId && String(it.itemId ?? it.item_id ?? it.id) === targetId) return true;
          const nameEn = norm(it.name);
          const nameFi = norm(it.nameFi);
          if (nameEn && (nameEn === targetEn || nameEn === targetRaw)) return true;
          if (nameFi && targetFi && nameFi === targetFi) return true;
          return false;
        })
      );
      if (exists) return;

      const targetTitle = resolveRegularCategory(sp.main_category || sp.category);
      const targetGroup = groups.find((g) => norm(g.title) === norm(targetTitle)) || groups[0];
      const slug = targetEn.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || String(idx + 1);
      targetGroup.items.push({
        id: "special-" + String(sp.item_id ?? sp.id ?? slug),
        itemId: sp.item_id ?? sp.id,
        name: parsed.en || sp.item_name || "Today's Special",
        nameFi: parsed.fi || sp.item_name_fi || parsed.en || sp.item_name || "",
        description: parsedDesc.en || "",
        descriptionFi: parsedDesc.fi || sp.short_information_fi || parsedDesc.en || "",
        price: Number(sp.price_eur) || 0,
        image: resolveImg(sp.image_url),
        allergenCodes: Array.isArray(sp.allergen_codes)
          ? sp.allergen_codes
          : typeof sp.allergen_codes === "string" && sp.allergen_codes.trim()
            ? sp.allergen_codes.split(",").map((c) => c.trim()).filter(Boolean)
            : [],
      });
    });

    return groups;
  }, [menuGroups, todaysSpecialItems]);

  const allItems = useMemo(() => displayedMenuGroups.flatMap((group) => group.items), [displayedMenuGroups]);
  const activeHoliday = useMemo(() => getActiveHolidayCard(holidaySettings), [holidaySettings]);
  const [holidayModalDismissed, setHolidayModalDismissed] = useState(false);

  useEffect(() => {
    if (!activeHoliday) {
      setHolidayModalDismissed(false);
      return;
    }
    try {
      const dismissed = window.sessionStorage.getItem(`dd_holiday_modal_dismissed_${activeHoliday.key}`) === "1";
      setHolidayModalDismissed(dismissed);
    } catch {
      setHolidayModalDismissed(false);
    }
  }, [activeHoliday]);

  const dismissSpecialModal = () => {
    setSpecialModalDismissed(true);
    try {
      window.sessionStorage.setItem("dd_wa_special_modal_dismissed", "1");
    } catch {}
  };

  const activeSpecial = !activeHoliday && todaysSpecialItems.length > 0 && !specialModalDismissed
    ? todaysSpecialItems[specialIndex % todaysSpecialItems.length]
    : null;

  const specialDateLabel = useMemo(() => new Intl.DateTimeFormat(lang === "fi" ? "fi-FI" : "en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date()), [lang]);

  const formatTodayHoursLabel = (hoursList, lang = "en") => {
    if (!Array.isArray(hoursList) || hoursList.length === 0) return "";
    const d = new Date().getDay();
    const key = d === 0 ? "sun" : d === 5 ? "fri" : d === 6 ? "sat" : "mon_thu";
    const row = hoursList.find((r) => String(r?.day_key || "").toLowerCase() === key);
    if (!row) return "";
    if (Number(row.is_closed) === 1) {
      return lang === "fi" ? "Tänään: Suljettu" : "Today: Closed";
    }
    const fmt = (t) => String(t || "").slice(0, 5);
    const slots = [];
    if (!Number(row.morning_closed) && row.morning_open && row.morning_close) {
      slots.push(`${fmt(row.morning_open)}–${fmt(row.morning_close)}`);
    }
    if (!Number(row.evening_closed) && row.evening_open && row.evening_close) {
      slots.push(`${fmt(row.evening_open)}–${fmt(row.evening_close)}`);
    }
    if (!slots.length && row.open_time && row.close_time) {
      slots.push(`${fmt(row.open_time)}–${fmt(row.close_time)}`);
    }
    if (!slots.length) return "";
    return lang === "fi" ? `Avoinna tänään: ${slots.join(" & ")}` : `Open today: ${slots.join(" & ")}`;
  };
  const specialHoursLabel = useMemo(() => formatTodayHoursLabel(specialHoursRows, lang), [specialHoursRows, lang]);

  const handleOrderSpecial = (specialItem) => {
    if (!specialItem) return;
    const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
    const parsed = splitBilingualText(specialItem.item_name);
    const targetEn = norm(parsed.en || specialItem.item_name);
    const targetFi = norm(parsed.fi || specialItem.item_name_fi);
    const targetRaw = norm(specialItem.item_name);
    const targetId = specialItem.item_id != null ? String(specialItem.item_id) : "";
    let matchedGroup = null;
    let match = null;
    for (const group of displayedMenuGroups) {
      const found = group.items.find((it) => {
        if (targetId && String(it.itemId ?? it.item_id ?? it.id) === targetId) return true;
        const nameEn = norm(it.name);
        const nameFi = norm(it.nameFi);
        if (nameEn && (nameEn === targetEn || nameEn === targetRaw)) return true;
        if (nameFi && targetFi && nameFi === targetFi) return true;
        if (nameEn && targetEn && (nameEn.includes(targetEn) || targetEn.includes(nameEn))) return true;
        return false;
      });
      if (found) {
        matchedGroup = group;
        match = found;
        break;
      }
    }
    if (match) {
      setQuantity(match.id, Number(quantities[match.id] || 0) + 1);
      if (matchedGroup) {
        setOpenCategory(matchedGroup.title);
      }
    }
    dismissSpecialModal();
  };

  const resolveSpecialImage = (url) => {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
    const origin = API_ORIGIN_URL;
    return raw.startsWith("/") ? origin + raw : origin + "/" + raw;
  };

  const dismissHolidayModal = () => {
    setHolidayModalDismissed(true);
    if (!activeHoliday) return;
    try {
      window.sessionStorage.setItem(`dd_holiday_modal_dismissed_${activeHoliday.key}`, "1");
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  };

  useEffect(() => {
    if (!activeHoliday || holidayModalDismissed) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") dismissHolidayModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeHoliday, holidayModalDismissed]);

  const selectedItems = useMemo(
    () => allItems.filter((item) => Number(quantities[item.id]) > 0),
    [allItems, quantities],
  );
  const subtotal = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.price * Number(quantities[item.id]), 0),
    [selectedItems, quantities],
  );

  function setQuantity(id, value) {
    const quantity = Math.max(0, Math.min(99, Number(value) || 0));
    setQuantities((current) => ({ ...current, [id]: quantity }));
  }

  async function submitToWhatsApp(event) {
    event.preventDefault();
    setError("");
    const form = event.currentTarget;
    if (!selectedItems.length) {
      setError(t("Lisää tilaukseesi vähintään yksi annos.", "Please add at least one menu item to your order."));
      return;
    }

    const values = new FormData(form);
    const phone = String(values.get("customer_phone") || "").trim();
    const chosen = effectiveTiming;
    const date = chosen.date;
    const time = chosen.time;
    if (!date || !time) {
      setError(t("Valitse tilauksen ajankohta.", "Please choose your order timing."));
      return;
    }
    if (isDateInHolidayRange(date, holidaySettings)) {
      setError(t("Keittiö on suljettu valittuna päivänä. Valitse toinen päivä.", "The kitchen is closed on the selected date. Please choose another date."));
      return;
    }
    if (!timingSlots(date).includes(time)) {
      setError(t("Valittu aika ei ole enää saatavilla. Valitse tilauksen ajankohta uudelleen.", "The selected time is no longer available. Please choose your order timing again."));
      return;
    }
    const isAsap = chosen.mode === "asap";
    if (!phone) {
      setError(t("Anna WhatsApp-numerosi.", "Please enter your WhatsApp number."));
      return;
    }
    if (fulfilment === "delivery" && !String(values.get("delivery_address") || "").trim()) {
      setError(t("Anna toimitusosoite.", "Please enter the delivery address."));
      return;
    }
    const missingChoice = selectedItems.find((item) => item.choices && !choices[item.id]);
    if (missingChoice) {
      const isDrinkChoice = missingChoice.id === "soft-drinks";
      const finnishPrompt = isDrinkChoice ? "Valitse juoma" : "Valitse curry";
      const englishPrompt = isDrinkChoice ? "Please choose a drink" : "Please choose a curry";
      setError(t(`${finnishPrompt} tuotteelle ${missingChoice.nameFi}.`, `${englishPrompt} for ${missingChoice.name}.`));
      document.getElementById(`combo-choice-${missingChoice.id}`)?.focus();
      return;
    }

    const address = String(values.get("delivery_address") || "").trim();
    const allergies = String(values.get("allergies") || "").trim();
    const dateOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric" };
    const formattedDate = new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === "fi" ? "fi-FI" : "en-GB", { ...dateOptions, timeZone: "UTC" });
    const timingText = isAsap
      ? t(`Heti kun mahdollista (tänään ${formattedDate} klo ${time})`, `ASAP (today ${formattedDate} at ${time})`)
      : t(`Ajastettu: ${formattedDate} klo ${time}`, `Scheduled: ${formattedDate} at ${time}`);
    const orderLines = selectedItems.flatMap((item) => [
      `${(MENU_NUMBERS[item.id] ?? item.displayCode ?? item.id)} - ${t(item.nameFi || item.name, item.name)}`,
      `   ${t("Määrä", "Quantity")}: ${quantities[item.id]}`,
      ...(choices[item.id] ? [`   ${t("Valinta", "Choice")}: ${choices[item.id]}`] : []),
      `   ${t("Rivisumma", "Line total")}: ${formatEuro(item.price * Number(quantities[item.id]))}`,
    ]);
    const message = [
      t("*DESI DAWAT — TILAUS*", "*DESI DAWAT — ORDER REQUEST*"),
      "",
      t("*ASIAKAS*", "*CUSTOMER*"),
      ...(String(values.get("customer_name") || "").trim() ? [`${t("Nimi", "Name")}: ${String(values.get("customer_name") || "").trim()}`] : []),
      `${t("WhatsApp-numero", "WhatsApp number")}: ${phone}`,
      "",
      t("*TILAUSTAPA*", "*FULFILMENT*"),
      fulfilment === "pickup" ? t("Nouto", "Pickup") : t("Kotiinkuljetus", "Home delivery"),
      ...(fulfilment === "delivery" && address ? [`${t("Osoite", "Address")}: ${address}`] : []),
      `${t("Tilauksen ajankohta", "Order timing")}: ${timingText}`,
      `${t("Päivä", "Date")}: ${formattedDate}`,
      `${t("Toivottu aika", "Preferred time")}: ${time}`,
      "",
      t("*TUOTTEET*", "*ORDER ITEMS*"),
      ...orderLines,
      "",
      t("*HINTAYHTEENVETO*", "*PRICE SUMMARY*"),
      `${t("Valitut tuotteet", "Selected items")}: ${selectedItems.reduce((sum, item) => sum + Number(quantities[item.id]), 0)}`,
      `${t("Yhteensä", "Total")}: ${formatEuro(subtotal)}`,
      ...(fulfilment === "delivery" ? [t("Toimitusmaksu vahvistetaan WhatsAppissa", "Delivery fee will be confirmed on WhatsApp")] : []),
      ...(allergies ? ["", t("*RUOKA-ALLERGIAT*", "*FOOD ALLERGIES*"), allergies] : []),
      "",
      t("Vahvistathan tilauksen.", "Please confirm the order."),
    ].join("\n");

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      try {
        let apiMenuRows = null;
        const needsLookup = selectedItems.some((item) => !Number.isInteger(Number(item.itemId ?? item.item_id)));
        if (needsLookup) {
          const menuRes = await fetch(`${API_BASE_URL}/menu`, { signal: controller.signal });
          if (menuRes.ok) {
            const parsed = await menuRes.json();
            apiMenuRows = Array.isArray(parsed) ? parsed : [];
          }
        }
        const normName = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
        const orderItems = [];
        for (const item of selectedItems) {
          let itemId = Number(item.itemId ?? item.item_id);
          if (!Number.isInteger(itemId) && Array.isArray(apiMenuRows)) {
            const code = String(MENU_NUMBERS[item.id] ?? item.displayCode ?? "").trim();
            const targetEn = normName(item.name);
            const targetFi = normName(item.nameFi);
            const matched = apiMenuRows.find((row) => {
              if (!row) return false;
              if (code && String(row.display_code ?? "").trim() === code) return true;
              const parsed = splitBilingualText(row.item_name);
              const rowEn = normName(parsed.en || row.item_name);
              const rowFi = normName(parsed.fi);
              return (targetEn && rowEn === targetEn) || (targetFi && rowFi === targetFi);
            });
            if (matched) itemId = Number(matched.item_id);
          }
          const qty = Number(quantities[item.id]);
          if (Number.isInteger(itemId) && itemId > 0 && Number.isInteger(qty) && qty >= 1) {
            orderItems.push({ item_id: itemId, quantity: qty });
          }
        }
        if (orderItems.length > 0) {
          const rawName = String(values.get("customer_name") || "").trim();
          const customerName = rawName.length >= 2 && rawName.length <= 120 && /^[\p{L}\p{M}\s'-]+$/u.test(rawName) ? rawName : "WhatsApp Customer";
          const choiceNotes = selectedItems.filter((item) => choices[item.id]).map((item) => `${item.name}: ${choices[item.id]}`);
          const noteParts = [];
          if (choiceNotes.length) noteParts.push(`Choices: ${choiceNotes.join(", ")}`);
          if (allergies) noteParts.push(`Notes/Allergies: ${allergies}`);
          const customerNotes = (noteParts.length ? `[WhatsApp Form] ${noteParts.join(" | ")}` : "[WhatsApp Form]").slice(0, 1000);
          const orderPayload = {
            customer_name: customerName,
            customer_phone: phone,
            order_type: fulfilment === "delivery" ? "delivery" : "takeaway",
            payment_method: "pay_on_delivery",
            ...(fulfilment === "delivery" ? { delivery_address: address } : {}),
            preferred_date: date,
            preferred_time: String(time || "").trim().slice(0, 5),
            customer_notes: customerNotes,
            items: orderItems,
          };
          await fetch(`${API_BASE_URL}/orders`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(orderPayload),
            signal: controller.signal,
          });
        }
      } finally {
        clearTimeout(timeoutId);
      }
    } catch {
      // Never block opening WhatsApp if backend sync fails or times out.
    }

    window.location.assign(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`);
  }

  return (
    <section className="nlo-whatsapp-order-page" aria-labelledby="whatsapp-order-title">
      {activeHoliday && !holidayModalDismissed ? (
        <div
          className="nlo-dd-holiday-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) dismissHolidayModal();
          }}
        >
          <div
            className="nlo-dd-holiday-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dd-holiday-modal-title"
          >
            <div className="nlo-dd-holiday-modal-bar" aria-hidden="true" />
            <button
              type="button"
              className="nlo-dd-holiday-modal-close"
              onClick={dismissHolidayModal}
              aria-label="Close / Sulje"
            >
              ×
            </button>
            <div className="nlo-dd-holiday-modal-body">
              <div className="nlo-dd-holiday-modal-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2.5" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </div>
              <div className="nlo-dd-holiday-modal-section" lang={lang}>
                {(lang === "fi" ? activeHoliday.greetingFi : activeHoliday.greetingEn) ? (
                  <p className="nlo-dd-holiday-modal-greeting">
                    {lang === "fi" ? activeHoliday.greetingFi : activeHoliday.greetingEn}
                  </p>
                ) : null}
                <h2 id="dd-holiday-modal-title">{lang === "fi" ? (activeHoliday.cueFi ? `Keittiö suljettu (${activeHoliday.cueFi})` : "Keittiö suljettu") : (activeHoliday.cueEn ? `Kitchen Closed (${activeHoliday.cueEn})` : "Kitchen Closed")}</h2>
                <p className="nlo-dd-holiday-modal-dates">{lang === "fi" ? activeHoliday.rangeFi : activeHoliday.rangeEn}</p>
                <p className="nlo-dd-holiday-modal-note">{lang === "fi" ? `Avaamme jälleen ${activeHoliday.reopenFi}.` : `We will reopen on ${activeHoliday.reopenEn}.`}</p>
              </div>
              <button
                type="button"
                className="nlo-dd-holiday-modal-btn"
                onClick={dismissHolidayModal}
              >
                {t("Sulje", "OK")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activeSpecial ? (
        <div
          className="nlo-dd-holiday-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) dismissSpecialModal();
          }}
        >
          <div
            className="nlo-dd-wa-special-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dd-wa-special-title"
          >
            <button
              type="button"
              className="nlo-dd-holiday-modal-close"
              onClick={dismissSpecialModal}
              aria-label="Close / Sulje"
            >
              ×
            </button>
            <div className="nlo-dd-wa-special-photo-wrap">
              {activeSpecial.image_url ? (
                <img
                  className="nlo-dd-wa-special-photo"
                  src={resolveSpecialImage(activeSpecial.image_url)}
                  alt={activeSpecial.item_name}
                />
              ) : (
                <div className="nlo-dd-wa-special-photo-fallback" aria-hidden="true">Desi Dawat</div>
              )}
            </div>
            <div className="nlo-dd-wa-special-content">
              <span className="nlo-dd-wa-special-badge">{t("PÄIVÄN ERIKOISANNOS", "TODAY'S SPECIAL")}</span>
              <p className="nlo-dd-wa-special-date">{specialDateLabel}</p>
              {specialHoursLabel ? <p className="nlo-dd-wa-special-hours" style={{ margin: "2px 0 6px", fontSize: "0.9rem", fontWeight: 600, color: "#f5d78e" }}>{specialHoursLabel}</p> : null}
              <h2 id="dd-wa-special-title" className="nlo-dd-wa-special-title">{t(activeSpecial.item_name_fi || splitBilingualName(activeSpecial.item_name).fi || activeSpecial.item_name, splitBilingualName(activeSpecial.item_name).en || activeSpecial.item_name)}</h2>
              <p className="nlo-dd-wa-special-price">{formatEuro(Number(activeSpecial.price_eur) || 0)}</p>
              <div className="nlo-dd-wa-special-actions">
                <button
                  type="button"
                  className="nlo-dd-holiday-modal-btn"
                  onClick={() => handleOrderSpecial(activeSpecial)}
                >
                  {t("Tilaa nyt", "Order Now")}
                </button>
                {todaysSpecialItems.length > 1 ? (
                  <button
                    type="button"
                    className="nlo-dd-wa-special-next"
                    onClick={() => setSpecialIndex((i) => (i + 1) % todaysSpecialItems.length)}
                  >
                    {t("Seuraava", "Next")} ({(specialIndex % todaysSpecialItems.length) + 1}/{todaysSpecialItems.length})
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="nlo-whatsapp-order-hero">
        <div className="nlo-whatsapp-order-hero-copy">
          <p className="nlo-eyebrow">DESI DAWAT · OULU</p>
          <h1 id="whatsapp-order-title">{t("Tilaa ruokalistalta", "Order from our menu")}</h1>
          <p className="nlo-whatsapp-order-hero-en">{t("Valitse annokset ja määrät. Lähetä tilaus meille WhatsAppissa.", "Choose your dishes and quantities, then send your order to us on WhatsApp.")}</p>
          <div className="nlo-dd-wa-hero-reviews-row">
            <a
              href={GOOGLE_MAPS_REVIEWS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="nlo-dd-wa-hero-reviews-badge"
              aria-label={t(`Google-arvosana ${Number(googleReviewsSummary.rating).toFixed(1)} / 5 (${googleReviewsSummary.count} arvostelua) · Katso Google-arvostelut`, `Google rating ${Number(googleReviewsSummary.rating).toFixed(1)} out of 5 (${googleReviewsSummary.count} reviews) · Read Google reviews`)}
            >
              <svg className="nlo-dd-wa-google-g" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.4v3.09A12 12 0 0 0 12 24Z" />
                <path fill="#FBBC05" d="M5.39 14.32a7.22 7.22 0 0 1 0-4.64V6.59H1.4a12 12 0 0 0 0 10.82l3.99-3.09Z" />
                <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.15 7.15 0 0 1 12 4.75Z" />
              </svg>
              <span className="nlo-dd-wa-reviews-score">{Number(googleReviewsSummary.rating).toFixed(1)}</span>
              <span className="nlo-dd-wa-reviews-stars" aria-hidden="true">★★★★★</span>
              <span className="nlo-dd-wa-reviews-count">({googleReviewsSummary.count})</span>
              <span className="nlo-dd-wa-reviews-label">{t("Google-arvostelut", "Google Reviews")}</span>
            </a>
          </div>
        </div>
        {activeHoliday ? (
          <div className="nlo-dd-wa-hero-holiday" role="status" aria-live="polite">
            <div className="nlo-dd-wa-hero-holiday-row" lang={lang}>
              <span className="nlo-dd-wa-hero-holiday-pill">{t("Keittiö suljettu", "Kitchen Closed")}</span>
              <span className="nlo-dd-wa-hero-holiday-cue">{lang === "fi" ? activeHoliday.cueFi : activeHoliday.cueEn}</span>
              <span className="nlo-dd-wa-hero-holiday-dates">{lang === "fi" ? `${activeHoliday.rangeFi} · Avoinna ${activeHoliday.reopenFi}` : `${activeHoliday.rangeEn} · Reopens ${activeHoliday.reopenEn}`}</span>
            </div>
          </div>
        ) : null}
        <button
          type="button"
          className="nlo-dd-wa-direct-callout"
          onClick={() => setShowDirectDeliveryModal(true)}
          aria-haspopup="dialog"
          aria-label={t("Lue lisää suorasta toimituksestamme", "Learn more about our direct delivery")}
        >
          <span className="nlo-dd-wa-direct-callout-eyebrow">{t("TILAA SUORAAN", "ORDER DIRECTLY")}</span>
          <span className="nlo-dd-wa-direct-callout-title">{t("Keittiöstämme suoraan kotiovellesi", "From Our Kitchen to Your Doorstep")}</span>
          <span className="nlo-dd-wa-direct-callout-link">{t("Lue lisää ↗", "Learn more ↗")}</span>
        </button>
        <div className="nlo-dd-wa-hero-right">
          <div className="nlo-dd-wa-lang-switch" role="group" aria-label={t("Kieli", "Language")}>
            <button
              type="button"
              className={`nlo-dd-wa-lang-btn${lang === "fi" ? " nlo-is-active" : ""}`}
              aria-pressed={lang === "fi"}
              aria-label="Suomi"
              onClick={() => setLang("fi")}
            >
              FI
            </button>
            <button
              type="button"
              className={`nlo-dd-wa-lang-btn${lang === "en" ? " nlo-is-active" : ""}`}
              aria-pressed={lang === "en"}
              aria-label="English"
              onClick={() => setLang("en")}
            >
              EN
            </button>
          </div>
          <img className="nlo-whatsapp-order-hero-logo" src="./images/LOGO-160-v2.jpg" alt="Desi Dawat" />
        </div>
      </div>

      <div className="nlo-whatsapp-order-info">
        <div className="nlo-whatsapp-info-tabs" role="group" aria-label="Order information">
          <button id="whatsapp-info-button-delivery" className={`nlo-whatsapp-info-tab${openInfoPanel === "delivery" ? " nlo-is-active" : ""}`} type="button" aria-expanded={openInfoPanel === "delivery"} aria-controls="whatsapp-info-panel-delivery" onClick={() => setOpenInfoPanel((current) => current === "delivery" ? null : "delivery")}>
            <span className="nlo-whatsapp-info-tab-label"><span>{t("Toimitusmaksut", "Delivery charges")}</span></span><span className="nlo-whatsapp-info-tab-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg></span>
          </button>
        </div>

        <section id="whatsapp-info-panel-delivery" className="nlo-whatsapp-info-expanded" role="region" aria-labelledby="whatsapp-info-button-delivery" hidden={openInfoPanel !== "delivery"}>
          <div className="nlo-whatsapp-delivery-guide">
            <div className="nlo-whatsapp-info-panel-heading">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v10H3zM14 10h4l3 4v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="18" cy="18" r="1.8"/></svg>
              <div><span>{t("Toimitusmaksut", "Delivery charges")}</span></div>
            </div>
            <p className="nlo-whatsapp-delivery-reference">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/></svg>
              <span>{t("Lähtöpaikka: Lidl Pateniemen myymälä", "Distance reference: Lidl Store, Pateniemi")}</span>
            </p>
            <div className="nlo-whatsapp-delivery-rates">
              <div><strong>{t("Enintään 3 km", "Up to 3 km")}</strong><span>{t("2 € alle 15 € tilauksille, muuten maksuton", "€2 under €15, otherwise free")}</span></div>
              <div><strong>{t("Yli 3–7 km", "Over 3–7 km")}</strong><span>{t("3,50 € toimitusmaksu", "€3.50 delivery fee")}</span></div>
              <div><strong>{t("Yli 7–15 km", "Over 7–15 km")}</strong><span>{t("6 € toimitusmaksu", "€6 delivery fee")}</span></div>
              <div><strong>{t("Yli 75 € tilaukset", "Orders over €75")}</strong><span>{t("Maksuton toimitus", "Free delivery")}</span></div>
            </div>
            <p className="nlo-whatsapp-delivery-confirmation">{t("Vahvistamme toimitusmaksun WhatsAppissa.", "We will confirm the delivery fee on WhatsApp.")}</p>
          </div>
        </section>

      </div>

      <div className="nlo-whatsapp-order-layout">
        <div className="nlo-whatsapp-menu-groups">
          {displayedMenuGroups.map((group) => (
            <section className="nlo-whatsapp-menu-group" key={group.title} aria-labelledby={`whatsapp-group-${group.title}`}>
              <button
                className="nlo-whatsapp-menu-group-heading"
                type="button"
                aria-expanded={openCategory === group.title}
                aria-controls={`whatsapp-menu-${group.title}`}
                onClick={() => setOpenCategory((current) => current === group.title ? null : group.title)}
              >
                <span className="nlo-whatsapp-menu-group-title">
                  <span className="nlo-whatsapp-menu-group-title-fi" id={`whatsapp-group-${group.title}`} lang={lang}>{t(group.titleFi, group.title)}</span>
                </span>
                <span className="nlo-whatsapp-menu-group-count">{group.items.length} {t("tuotetta", "items")}</span>
                <span className="nlo-whatsapp-category-toggle" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14" /><path d="M12 5v14" /></svg></span>
              </button>
              <div id={`whatsapp-menu-${group.title}`} className="nlo-whatsapp-menu-grid" hidden={openCategory !== group.title}>
                {group.items.map((item) => (
                  <article className={`nlo-whatsapp-menu-item${quantities[item.id] ? " nlo-is-selected" : ""}`} key={item.id}>
                    {item.image ? (
                      <img className="nlo-whatsapp-menu-item-image" src={item.image} alt={item.name} loading="lazy" />
                    ) : (
                      <span className="nlo-whatsapp-menu-item-placeholder" aria-hidden="true">{item.name.slice(0, 1)}</span>
                    )}
                    <div className="nlo-whatsapp-menu-item-content">
                      <div className="nlo-whatsapp-menu-item-meta-row">
                        <span className={`nlo-whatsapp-allergen-badges${item.allergenCodes?.length ? "" : " nlo-is-empty"}`} aria-label={item.allergenCodes?.length ? `Allergens: ${item.allergenCodes.join(", ")}` : undefined}>
                          {item.allergenCodes?.map((code) => <button key={code} type="button" className="nlo-dish-allergen-code-link" title="View allergen information" aria-label={`Show allergen details for ${code}`} onClick={() => setSelectedAllergenCode(code)}>{code}</button>)}
                        </span>
                        <strong className="nlo-whatsapp-menu-item-price">{formatEuro(item.price)}</strong>
                      </div>
                      <div className="nlo-whatsapp-menu-item-name">
                        <div className="nlo-whatsapp-menu-item-names">
                          <h3 lang={lang}>{t(item.nameFi || item.name, item.name)}</h3>
                        </div>
                      </div>
                      <div className="nlo-whatsapp-menu-item-descriptions">
                        <p lang={lang}>{t(item.descriptionFi || item.description, item.description)}</p>
                      </div>
                      {item.choices && Number(quantities[item.id]) > 0 && (
                        <label className="nlo-whatsapp-combo-choice" htmlFor={`combo-choice-${item.id}`}>
                          <span lang={lang}>{t(item.choiceLabelFi || "Valitse curry", item.choiceLabelEn || "Choose a curry")}</span>
                          <select
                            id={`combo-choice-${item.id}`}
                            value={choices[item.id] || ""}
                            onChange={(event) => setChoices((current) => ({ ...current, [item.id]: event.target.value }))}
                          >
                            <option value="">{t(item.choiceLabelFi || "Valitse", item.choiceLabelEn || "Choose")}</option>
                            {item.choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                    <div className="nlo-whatsapp-quantity-control" aria-label={`Quantity for ${item.name}`}>
                      <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => setQuantity(item.id, Number(quantities[item.id] || 0) - 1)} disabled={!quantities[item.id]}>−</button>
                      <input
                        aria-label={`${item.name} quantity`}
                        type="number"
                        min="0"
                        max="99"
                        inputMode="numeric"
                        value={quantities[item.id] || 0}
                        onChange={(event) => setQuantity(item.id, event.target.value)}
                      />
                      <button type="button" aria-label={`Add one ${item.name}`} onClick={() => setQuantity(item.id, Number(quantities[item.id] || 0) + 1)}>+</button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        <form className="nlo-whatsapp-order-checkout" onSubmit={submitToWhatsApp}>
          <div className="nlo-whatsapp-cart-summary">
            <div className="nlo-whatsapp-cart-heading">
              <div><p className="nlo-eyebrow">{t("TILAUS", "YOUR ORDER")}</p><h2>{t("Tilausyhteenveto", "Order summary")}</h2></div>
              <span>{selectedItems.reduce((sum, item) => sum + Number(quantities[item.id]), 0)} {t("tuotetta", "items")}</span>
            </div>
            {selectedItems.length ? (
              <ul className="nlo-whatsapp-cart-list">
                {selectedItems.map((item) => (
                  <li key={item.id}>
                    <span>{quantities[item.id]} × {(MENU_NUMBERS[item.id] ?? item.displayCode ?? item.id)} - {t(item.nameFi || item.name, item.name)}{choices[item.id] ? ` (${choices[item.id]})` : ""}</span>
                    <strong>{formatEuro(item.price * Number(quantities[item.id]))}</strong>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="nlo-whatsapp-cart-total"><span>{t("Yhteensä", "Total")}</span><strong>{formatEuro(subtotal)}</strong></div>
          </div>

          <div className="nlo-whatsapp-checkout-fields">
            <h2>{t("Yhteystietosi", "Your details")}</h2>
            <label>
              <span className="nlo-whatsapp-label-fi">{t("Nimi", "Name")}</span>
              <input name="customer_name" type="text" autoComplete="name" maxLength="120" />
            </label>
            <label className="nlo-whatsapp-phone-field">
              <span className="nlo-whatsapp-label-fi">{t("WhatsApp-numero", "WhatsApp number")} <i aria-hidden="true">*</i></span>
              <input name="customer_phone" type="tel" autoComplete="tel" maxLength="30" required />
            </label>

            <fieldset className="nlo-whatsapp-fulfilment">
              <legend>{t("Nouto vai kotiinkuljetus", "Pickup or delivery")} <span aria-hidden="true">*</span></legend>
              <label><input type="radio" name="fulfilment" checked={fulfilment === "pickup"} onChange={() => setFulfilment("pickup")} /><span>{t("Nouto", "Pickup")}</span></label>
              <label><input type="radio" name="fulfilment" checked={fulfilment === "delivery"} onChange={() => setFulfilment("delivery")} /><span>{t("Kotiinkuljetus", "Home delivery")}</span></label>
            </fieldset>

            {fulfilment === "delivery" && (
              <label>
                <span className="nlo-whatsapp-label-fi">{t("Toimitusosoite", "Delivery address")} <i aria-hidden="true">*</i></span>
                <textarea name="delivery_address" autoComplete="street-address" rows="2" maxLength="300" required />
                <small>{t("Toimitus enintään 15 km:n päähän Lidl Pateniemen myymälästä. Vahvistamme maksun.", "Delivery is available within 15 km of Lidl Store, Pateniemi. We will confirm the fee.")}</small>
              </label>
            )}

            <div className="nlo-whatsapp-timing-field">
              <OrderTimingSelector
                language={lang}
                preferredDate={effectiveTiming.date}
                preferredTime={effectiveTiming.time}
                openingHours={timingHours}
                holidaySettings={holidaySettings}
                todayDateValue={todayKey}
                now={scheduleNow}
                orderType={fulfilment === "delivery" ? "delivery" : "takeaway"}
                asapSelected={effectiveTiming.mode === "asap"}
                onConfirm={(d, tm, mode) => { setTiming({ mode: mode === "asap" ? "asap" : "later", date: d, time: tm }); setError(""); }}
              />
              <input type="hidden" name="order_date" value={effectiveTiming.date} />
              <input type="hidden" name="order_time" value={effectiveTiming.time} />
            </div>

            <label>
              <span className="nlo-whatsapp-label-fi">{t("Ruoka-allergiat", "Food allergies")} <i className="nlo-whatsapp-optional">{t("(vapaaehtoinen)", "(optional)")}</i></span>
              <input name="allergies" type="text" maxLength="200" />
            </label>
          </div>

          {error && <p className="nlo-whatsapp-order-error" role="alert">{error}</p>}
          <button className="nlo-button nlo-whatsapp-submit-button" type="submit" disabled={!selectedItems.length}>
            <svg className="nlo-whatsapp-submit-icon" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M16 3.1a12.7 12.7 0 0 0-10.9 19.2L3.4 29l6.9-1.8A12.7 12.7 0 1 0 16 3.1Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M11.2 9.9c-.3-.7-.7-.7-1-.7h-.8c-.3 0-.8.1-1.2.6-.4.4-1.5 1.5-1.5 3.6s1.5 4.1 1.7 4.4c.2.3 2.9 4.6 7.1 6.2 3.5 1.4 4.2 1.1 5 .9.8-.1 2.5-1 2.9-2.1.4-1 .4-1.9.3-2.1-.1-.2-.4-.3-.9-.6-.5-.2-2.5-1.2-2.9-1.3-.4-.2-.7-.2-.9.2-.3.5-1.1 1.3-1.4 1.6-.3.3-.5.3-1 .1-.5-.2-1.9-.7-3.7-2.3-1.4-1.2-2.3-2.7-2.6-3.2-.3-.5 0-.7.2-.9.2-.2.5-.6.7-.8.2-.3.3-.5.5-.8.2-.3.1-.6 0-.8-.1-.2-.9-2.2-1.2-3Z" fill="currentColor" transform="translate(3 0) scale(.78)" />
            </svg>
            <span className="nlo-whatsapp-submit-label"><span>{t("Jatka WhatsAppiin", "Place order on WhatsApp")}</span></span>
          </button>
        </form>
      </div>

      {selectedAllergenCode && ALLERGEN_INFO[selectedAllergenCode] && (
        <div className="nlo-allergen-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAllergenCode(null); }}>
          <section className="nlo-allergen-dialog" role="dialog" aria-modal="true" aria-labelledby="whatsapp-allergen-dialog-title" onKeyDown={(event) => { if (event.key === "Escape") setSelectedAllergenCode(null); }}>
            <button type="button" className="nlo-allergen-dialog-close" aria-label="Close allergen information" autoFocus onClick={() => setSelectedAllergenCode(null)}>×</button>
            <span className="nlo-allergen-dialog-eyebrow">{t("DESI DAWAT · ELINTARVIKETIEDOT", "DESI DAWAT · FOOD INFORMATION")}</span>
            <h2 id="whatsapp-allergen-dialog-title">{t("Allergeeniopas", "Allergen guide")}</h2>
            <p className="nlo-allergen-dialog-intro">{t("Tämä annos sisältää alla mainitun allergeenin.", "This dish contains the allergen shown below.")}</p>
            <div className="nlo-allergen-dialog-list nlo-is-detail">
              <article className="nlo-allergen-dialog-item">
                <img src={ALLERGEN_INFO[selectedAllergenCode].icon} alt="" aria-hidden="true" />
                <div>
                  <strong>{selectedAllergenCode}</strong>
                  <p lang={lang}>{t(ALLERGEN_INFO[selectedAllergenCode].nameFi, ALLERGEN_INFO[selectedAllergenCode].nameEn)}</p>
                </div>
              </article>
            </div>
            <p className="nlo-allergen-dialog-note">{t("Ilmoitathan ruoka-allergiasta ennen tilaamista.", "Please contact us before ordering if you have a food allergy.")}</p>
          </section>
        </div>
      )}

      {showDirectDeliveryModal && (
        <div
          className="nlo-dd-wa-direct-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowDirectDeliveryModal(false);
          }}
        >
          <section
            className="nlo-dd-wa-direct-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dd-wa-direct-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="nlo-dd-wa-direct-modal-close"
              aria-label={t("Sulje", "Close")}
              onClick={() => setShowDirectDeliveryModal(false)}
            >
              ×
            </button>
            <span className="nlo-dd-wa-direct-modal-eyebrow">
              {t("DESI DAWAT · SUORA TOIMITUS", "DESI DAWAT · DIRECT DELIVERY")}
            </span>
            <h2 id="dd-wa-direct-modal-title">
              {t("🍛 Keittiöstämme suoraan kotiovellesi", "🍛 From Our Kitchen to Your Doorstep")}
            </h2>
            <div className="nlo-dd-wa-direct-modal-body">
              <p>
                {t(
                  "🏠 Toimitamme ruoan suoraan omasta keittiöstämme kotiovellesi ilman välikäsiä tai ylimääräistä käsittelyä.",
                  "🏠 We deliver straight from our kitchen to your door, with no middlemen or extra handling."
                )}
              </p>
              <p>
                {t(
                  "✨ Näin voimme pitää sekä laadun että hinnat täysin omissa käsissämme.",
                  "✨ That lets us keep both the quality and the prices in our own hands."
                )}
              </p>
              <p>
                {t(
                  "❤️ Jokainen ateria saapuu luoksesi tuoreena, lämpimänä ja juuri sellaisena kuin sen valmistimme.",
                  "❤️ Every meal reaches you fresh, warm, and just the way we made it."
                )}
              </p>
            </div>
            <div className="nlo-dd-wa-direct-modal-actions">
              <button
                type="button"
                className="nlo-dd-wa-direct-modal-btn"
                onClick={() => setShowDirectDeliveryModal(false)}
              >
                {t("Selvä", "Got it")}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}


