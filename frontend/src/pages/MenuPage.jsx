import ModalDialog from "../components/ModalDialog.jsx";
import MenuScreenImage from "../components/MenuScreenImage.jsx";
import { useLanguage } from "../Language.jsx";
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { getMenu,
  getTodaysSpecial, getAllergens, getOpeningHours, getHolidaySettings, getDeliveryQuote, getCustomerSession, getCustomerSurpriseRewards, submitOrder, resolveImageUrl } from "../api.js";
import { validateCheckoutDetails, validateOrderDateForHoliday } from "../utils/checkoutValidation.js";
import { DEFAULT_HOLIDAY_SETTINGS, getEarliestBookableDate, getHolidayNoticeContent, isDateInHolidayRange, normalizeHolidaySettings } from "../utils/holidaySettings.js";
import { getPreferredTimeSlots } from "../utils/preferredTime.js";
import { getBilingualMenuLines, getLocalizedMenuLines } from "../utils/bilingualMenuText.js";
import { getSelectedCustomerRewardId, saveSelectedCustomerRewardId } from "../utils/customerRewardSelection.js";
import { useCustomerAccount } from "../CustomerAccount.jsx";
const Food3DExperience = lazy(() => import("../components/Food3DExperience.jsx"));
const euro = new Intl.NumberFormat("fi-FI", {
  style: "currency",
  currency: "EUR",
});

// Keep allergen disclosures available if a deployment has not applied the catalog migration yet.
const fallbackAllergens = [
  ["A1", "Gluteenia sisältävät viljat", "Cereals containing gluten", "A1-gluten-cereals.webp"],
  ["A2", "Maapähkinät ja maapähkinätuotteet", "Peanuts and peanut products", "A2-peanuts.webp"],
  ["A3", "Soijapavut ja soijapaputuotteet", "Soybeans and soybean products", "A3-soybeans.webp"],
  ["A4", "Maito ja maitotuotteet (laktoosi mukaan lukien)", "Milk and milk products (including lactose)", "A4-milk.webp"],
  ["A5", "Pähkinät ja pähkinätuotteet", "Nuts and nut products", "A5-nuts.webp"],
  ["A6", "Sinappi ja sinappituotteet", "Mustard and mustard products", "A6-mustard.webp"],
  ["A7", "Selleri ja sellerituotteet", "Celery and celery products", "A7-celery.webp"],
  ["A8", "Seesaminsiemenet ja seesaminsiementuotteet", "Sesame seeds and sesame seed products", "A8-sesame.webp"],
  ["A9", "Rikkidioksidi ja sulfiitit", "Sulphur dioxide and sulphites", "A9-sulphites.webp"],
  ["A10", "Lupiinit ja lupiinituotteet", "Lupin and lupin products", "A10-lupin.webp"],
].map(([code, name_fi, name_en, icon]) => ({
  code,
  name_fi,
  name_en,
  symbol_path: `/images/allergen-icons/${icon}`,
}));

const getMenuAllergenCodes = (item, allergens) => (Array.isArray(item?.allergen_codes)
  ? item.allergen_codes
  : String(item?.allergen_codes || "").split(","))
  .map((code) => String(code).trim().toUpperCase())
  .filter((code) => allergens.some((allergen) => allergen.code === code));

const foodImages = {
  "bread pakoda": "Bread Pakoda.webp",
  "chilli paneer": "Chilli Paneer.webp",
  "chili paneer": "Chilli Paneer.webp",
  chole: "Chole.webp",
  "chana masala": "Chole.webp",
  "dahi vada": "Dahi Vada.webp",
  "dal makhani": "Dal Makhani.webp",
  "kadai paneer": "Kadai Paneer.webp",
  "karahi paneer": "Kadai Paneer.webp",
  "lobio e khas": "Lobio-e-Khas.webp",
  "lobio-e-khas": "Lobio-e-Khas.webp",
  "mushroom e khas": "Mushroom-e-Khas.webp",
  "mushroom-e-khas": "Mushroom-e-Khas.webp",
  "palak e khas": "Palak-e-Khas.webp",
  "palak-e-khas": "Palak-e-Khas.webp",
  "paneer kofta": "Paneer Kofta.webp",
  "paneer tikka masala": "Paneer Tikka Masala.webp",
  "shahi paneer": "Shahi Paneer.webp",
  "veg pulav": "Vegetable_Pulav.webp",
  "veg pulao": "Vegetable_Pulav.webp",
  "vegetable pulav": "Vegetable_Pulav.webp",
  "vegetable pulao": "Vegetable_Pulav.webp",
};
function getDishImage(itemName) {
  const name = String(itemName || "").trim().toLowerCase();
  const filename = foodImages[name];
  return filename
    ? `/images/${encodeURIComponent(filename)}`
    : null;
}

function formatOpeningPeriods(day) {
  const periods = [];
  if (!day.morning_closed && day.morning_open && day.morning_close) {
    periods.push(`${String(day.morning_open).slice(0, 5)}–${String(day.morning_close).slice(0, 5)}`);
  }
  if (!day.evening_closed && day.evening_open && day.evening_close) {
    periods.push(`${String(day.evening_open).slice(0, 5)}–${String(day.evening_close).slice(0, 5)}`);
  }
  return periods.length ? periods.join(", ") : "Suljettu / Closed";
}

function getHelsinkiDateInputValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Helsinki",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function parseOrderDate(dateValue) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue || "")) return null;
  const date = new Date(`${dateValue}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === dateValue ? date : null;
}

function getOpeningHoursForDate(hours, dateValue) {
  const date = parseOrderDate(dateValue);
  if (!date) return null;
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Helsinki",
    weekday: "short",
  }).format(date).toLowerCase();
  const dayKey = weekday === "fri" ? "fri" : weekday === "sat" || weekday === "sun" ? weekday : "mon_thu";
  return hours.find((day) => day.day_key === dayKey);
}

function getDeliveryTimeRanges(day) {
  if (!day) return [];
  const periods = [
    { open: day.morning_open, close: day.morning_close, closed: day.morning_closed },
    { open: day.evening_open, close: day.evening_close, closed: day.evening_closed },
  ].flatMap(({ open, close, closed }) => {
    if (closed === true || Number(closed) === 1 || !open || !close) return [];
    const start = parseClockMinutes(open);
    const end = parseClockMinutes(close);
    return start == null || end == null || end < start ? [] : [{ start, end }];
  });
  const finalClosingTime = Math.max(-1, ...periods.map((period) => period.end));
  return periods.map((period) => ({
    ...period,
    end: Math.min(period.end + (period.end === finalClosingTime ? 60 : 0), 23 * 60 + 59),
  }));
}

function parseClockMinutes(value) {
  const match = String(value ?? "").match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour > 23 || minute > 59 ? null : hour * 60 + minute;
}

function getDeliveryHours(ranges) {
  const hours = new Set();
  ranges.forEach(({ start, end }) => {
    for (let hour = Math.floor(start / 60); hour <= Math.floor(end / 60); hour += 1) hours.add(hour);
  });
  return [...hours].sort((first, second) => first - second);
}

function getMinutesForDeliveryHour(hour, ranges) {
  const hourStart = hour * 60;
  const minutes = new Set();
  ranges.forEach(({ start, end }) => {
    const first = Math.max(start, hourStart);
    const last = Math.min(end, hourStart + 59);
    for (let value = first; value <= last; value += 1) minutes.add(value % 60);
  });
  return [...minutes].sort((first, second) => first - second);
}

function isTimeWithinDeliveryHours(time, ranges) {
  const minutes = parseClockMinutes(time);
  return minutes != null && ranges.some(({ start, end }) => minutes >= start && minutes <= end);
}

function buildOpeningHoursRows(hours) {
  const groups = [
    { keys: ["mon_thu", "fri"], fi: "Maanantai–perjantai", en: "Monday–Friday" },
    { keys: ["sat", "sun"], fi: "Lauantai–sunnuntai", en: "Saturday–Sunday" },
  ];
  const rows = [];

  for (const group of groups) {
    const days = group.keys.map((key) => hours.find((day) => day.day_key === key)).filter(Boolean);
    if (!days.length) continue;
    const periods = days.map(formatOpeningPeriods);
    const useFirstWeekdaySchedule = group.keys[0] === "mon_thu" && days.length === group.keys.length;
    if (useFirstWeekdaySchedule || (days.length === group.keys.length && periods.every((period) => period === periods[0]))) {
      rows.push({ key: group.keys.join("-"), day_fi: group.fi, day_en: group.en, periods: [{ time: periods[0] }] });
    } else if (days.length === group.keys.length) {
      rows.push({
        key: group.keys.join("-"),
        day_fi: group.fi,
        day_en: group.en,
        periods: days.map((day, index) => ({
          label: `${day.day_fi || day.day_key} / ${day.day_en || day.day_key}`,
          time: periods[index],
        })),
      });
    } else {
      days.forEach((day) => rows.push({
        key: day.day_key,
        day_fi: day.day_fi || day.day_key,
        day_en: day.day_en || day.day_key,
        periods: [{ time: formatOpeningPeriods(day) }],
      }));
    }
  }
  return rows;
}

const ITEM_CHOICE_RULES = [
  { code: "16", match: "soft drink", choices: ["Coke", "Pepsi", "Jaffa"], en: "Choose a drink", fi: "Valitse juoma" },
  { code: "19", match: "regular curry meal for one", choices: ["Chole", "Rajma"], en: "Choose a curry", fi: "Valitse curry" },
  { code: "20", match: "paneer curry meal for one", choices: ["Paneer Tikka Masala", "Butter Paneer Masala"], en: "Choose a curry", fi: "Valitse curry" },
  { code: "22", match: "paneer curry meal for two", choices: ["Paneer Tikka Masala", "Butter Paneer Masala"], en: "Choose a curry", fi: "Valitse curry" },
  { code: "23", match: "signature curry meal for two", choices: ["Paneer Tikka Masala", "Butter Paneer Masala"], en: "Choose a curry", fi: "Valitse curry" },
];
function getItemChoiceRule(item) {
  if (!item) return null;
  const code = String(item.display_code ?? "").trim();
  const name = String(item.item_name || "").split("|")[0].toLowerCase().replace(/s+/g, " ").trim();
  return ITEM_CHOICE_RULES.find((rule) => rule.code === code) || ITEM_CHOICE_RULES.find((rule) => name.includes(rule.match)) || null;
}

export default function MenuPage() {
  const { ui } = useLanguage();
  const [showDirectDeliveryModal, setShowDirectDeliveryModal] = useState(false);
  const { language, t } = useLanguage();
  const localizedLines = (value) => {
    return getLocalizedMenuLines(value, language);
  };
  const categoryLabel = (value) => language === "fi" ? ({
    "All": "Kaikki annokset", "All Dishes": "Kaikki annokset", "Breads & Rice": "Leivät ja riisi", "Combo Meals": "Ateriat", "Curries": "Curryt", "Starters & Drinks": "Alkuruoat ja juomat", "REGULAR CURRIES": "PERINTEISET CURRYT", "PANEER CURRIES": "PANEER-CURRYT", "OUR SIGNATURE CURRIES": "TALON ERIKOISCURRYT", "BREADS": "LEIVÄT", "RICE": "RIISI", "STARTER": "ALKURUOAT", "DRINKS MENU": "JUOMAT", "MINI MEAL": "PIENI ATERIA", "MEAL FOR ONE": "ATERIA YHDELLE", "MEAL FOR TWO": "ATERIA KAHDELLE"
  })[String(value).toUpperCase()] || ({ "Breads & Rice": "Leivät ja riisi", "Combo Meals": "Ateriat", "Curries": "Curryt", "Starters & Drinks": "Alkuruoat ja juomat", "All": "Kaikki annokset" })[value] || value : value === "All" ? "All Dishes" : value;

  const location = useLocation();
  const navigate = useNavigate();
  const { state } = location;
  const { customer: signedInCustomer } = useCustomerAccount();
  const [items, setItems] = useState([]);
  const [todaysSpecialItems, setTodaysSpecialItems] = useState([]);
  const [specialHoursRows, setSpecialHoursRows] = useState([]);
  const [search, setSearch] = useState("");
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const searchOverlayInputRef = useRef(null);
  const [category, setCategory] = useState("All");
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [featuredSelection, setFeaturedSelection] = useState([]);
  const [food3dMounted, setFood3dMounted] = useState(false);
  const food3dPreviewRef = useRef(null);
  const pendingFood3dRef = useRef(null);
  const featured3dEnabled = true;
  const [systemPrefersReducedMotion, setSystemPrefersReducedMotion] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [detailsItem, setDetailsItem] = useState(null);
  const [allergenDialogCode, setAllergenDialogCode] = useState(null);
  const [allergens, setAllergens] = useState([]);
  const allergenCatalog = allergens.length ? allergens : fallbackAllergens;
  const [cart, setCart] = useState(() => {
    try {
      const savedCart = JSON.parse(sessionStorage.getItem("desiDawatCart") || "[]");
      return Array.isArray(savedCart) ? savedCart : [];
    } catch {
      return [];
    }
  });
  // Checkout form state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderType, setOrderType] = useState("delivery");
  const [paymentMethod, setPaymentMethod] = useState("pay_on_delivery");
  const [stripePaymentMethod, setStripePaymentMethod] = useState("card");
  const [customerEmail, setCustomerEmail] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [saveDeliveryAddress, setSaveDeliveryAddress] = useState(false);
  const [preferredDate, setPreferredDate] = useState(() => getHelsinkiDateInputValue());
  const [preferredTime, setPreferredTime] = useState("");
  const [deliveryTimePickerOpen, setDeliveryTimePickerOpen] = useState(false);
  const [deliveryTimePickerStep, setDeliveryTimePickerStep] = useState("hour");
  const [draftDeliveryHour, setDraftDeliveryHour] = useState(19);
  const [draftDeliveryMinute, setDraftDeliveryMinute] = useState(0);
  const [manualDeliveryHour, setManualDeliveryHour] = useState("19");
  const [manualDeliveryMinute, setManualDeliveryMinute] = useState("00");
  const [scheduleNow, setScheduleNow] = useState(() => new Date());
  const [customerNotes, setCustomerNotes] = useState("");
  const [itemChoices, setItemChoices] = useState(() => {
    try { const saved = JSON.parse(sessionStorage.getItem("desiDawatItemChoices") || "{}"); return saved && typeof saved === "object" ? saved : {}; } catch { return {}; }
  });
  const [checkoutError, setCheckoutError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isReviewingOrder, setIsReviewingOrder] = useState(false);
  const checkoutHeadingRef = useRef(null);
  const reviewHeadingRef = useRef(null);
  useEffect(() => {
    if (!checkoutOpen) return;
    const heading = isReviewingOrder ? reviewHeadingRef.current : checkoutHeadingRef.current;
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:"start",behavior:"auto"});
  }, [checkoutOpen, isReviewingOrder]);
  const [reviewedTime, setReviewedTime] = useState("");
  const [checkoutOffer, setCheckoutOffer] = useState(null);
  const [selectedSurpriseRewardId, setSelectedSurpriseRewardId] = useState("");
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const customerToken = state?.checkoutAsGuest ? null : sessionStorage.getItem("desiDawatCustomerToken");
  useEffect(() => {
    if (!checkoutOpen) return undefined;
    const timer = window.setInterval(() => setScheduleNow(new Date()), 10000);
    return () => window.clearInterval(timer);
  }, [checkoutOpen]);
  useEffect(() => {
    const openMenuSearch = () => setSearchOverlayOpen(true);
    window.addEventListener("open-menu-search", openMenuSearch);
    return () => window.removeEventListener("open-menu-search", openMenuSearch);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("payment") !== "cancelled") return;
    setCheckoutOpen(true);
    setCheckoutError("Payment was cancelled. Your cart is still here; you can try checkout again.");
    url.searchParams.delete("payment");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
  useEffect(() => {
    if (!customerToken || !signedInCustomer) return;
    setCustomerName((current) => current.trim() ? current : signedInCustomer.customer_name || "");
    setCustomerPhone((current) => current.trim() ? current : signedInCustomer.customer_phone || "");
    setCustomerEmail((current) => current.trim() ? current : signedInCustomer.email || "");
    setDeliveryAddress((current) => current.trim() ? current : signedInCustomer.delivery_address || "");
  }, [customerToken, signedInCustomer]);
  // Delivery estimate state for the customer order-review screen.
  const [deliveryQuote, setDeliveryQuote] = useState(null);
  // Track which address and subtotal produced the current quote so checkout can reuse it.
  const [deliveryQuoteKey, setDeliveryQuoteKey] = useState("");
  const [deliveryQuoteError, setDeliveryQuoteError] = useState("");
  const [deliveryQuoteLoading, setDeliveryQuoteLoading] = useState(false);
  const [showDeliveryReviewPrompt, setShowDeliveryReviewPrompt] = useState(false);
  const [manualDeliveryReview, setManualDeliveryReview] = useState(false);
  const deliveryPaymentRestricted = orderType === "delivery" && (manualDeliveryReview || Boolean(deliveryQuoteError));
  useEffect(() => {
    if (deliveryPaymentRestricted) setPaymentMethod("pay_on_delivery");
  }, [deliveryPaymentRestricted]);
  const [openingHours, setOpeningHours] = useState([]);
  const [hoursLoading, setHoursLoading] = useState(true);
  const [holidaySettings, setHolidaySettings] = useState(DEFAULT_HOLIDAY_SETTINGS);
  const hasInitializedDeliveryTime = useRef(false);
  const openingHoursRows = useMemo(() => buildOpeningHoursRows(openingHours), [openingHours]);
  const todayDateValue = getHelsinkiDateInputValue();
  const earliestBookableDate = useMemo(() => getEarliestBookableDate(todayDateValue, holidaySettings) || todayDateValue, [todayDateValue, holidaySettings]);
  const isSelectedDateHoliday = useMemo(() => isDateInHolidayRange(preferredDate, holidaySettings), [preferredDate, holidaySettings]);
  const selectedDateHolidayNotice = useMemo(() => (isSelectedDateHoliday ? getHolidayNoticeContent(holidaySettings, language === "fi" ? "fi" : "en") : null), [isSelectedDateHoliday, holidaySettings, language]);
  const selectedOrderDate = parseOrderDate(preferredDate);
  const selectedDateOpeningHours = useMemo(() => getOpeningHoursForDate(openingHours, preferredDate), [openingHours, preferredDate]);
  const preferredTimeSlots = useMemo(() => {
    if (isSelectedDateHoliday) return [];
    const slots = getPreferredTimeSlots(selectedDateOpeningHours);
    if (preferredDate !== todayDateValue) return slots;
    const nowParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(scheduleNow);
    const currentMinutes = Number(nowParts.find((part) => part.type === "hour")?.value) * 60
      + Number(nowParts.find((part) => part.type === "minute")?.value)
      + Number(nowParts.find((part) => part.type === "second")?.value) / 60;
    return slots.filter((time) => parseClockMinutes(time) >= Math.ceil(currentMinutes) + 60);
  }, [selectedDateOpeningHours, preferredDate, todayDateValue, scheduleNow, isSelectedDateHoliday]);
  const deliveryTimeRanges = useMemo(() => {
    if (isSelectedDateHoliday) return [];
    const ranges = getDeliveryTimeRanges(selectedDateOpeningHours);
    if (preferredDate !== todayDateValue) return ranges;
    const nowParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(scheduleNow);
    const currentMinutes = Number(nowParts.find((part) => part.type === "hour")?.value) * 60
      + Number(nowParts.find((part) => part.type === "minute")?.value)
      + Number(nowParts.find((part) => part.type === "second")?.value) / 60;
    const earliestAvailable = Math.ceil(currentMinutes) + 60;
    return ranges
      .map((range) => ({ ...range, start: Math.max(range.start, earliestAvailable) }))
      .filter((range) => range.start <= range.end);
  }, [selectedDateOpeningHours, preferredDate, todayDateValue, scheduleNow]);
  const deliveryHours = useMemo(() => getDeliveryHours(deliveryTimeRanges), [deliveryTimeRanges]);
  const manualHourValue = deliveryHours.includes(Number(manualDeliveryHour))
    ? manualDeliveryHour
    : String(deliveryHours[0] ?? "");
  const minuteDialRef = useRef(null);
  // Delivery uses separate hour/minute controls. Read their displayed values
  // directly so checkout cannot validate a stale preferredTime state value.
  const selectedPreferredTime = manualHourValue && /^\d{1,2}$/.test(String(manualDeliveryMinute)) && Number(manualDeliveryMinute) <= 59
    ? `${String(manualHourValue).padStart(2, "0")}:${String(Number(manualDeliveryMinute)).padStart(2, "0")}`
    : "";
  const checkoutPreferredTime = isReviewingOrder ? reviewedTime : selectedPreferredTime;
  const isPreferredTimeValid = (time, now = scheduleNow) => {
    if (!parseOrderDate(preferredDate) || preferredDate < getHelsinkiDateInputValue(now)) return false;
    if (isDateInHolidayRange(preferredDate, holidaySettings)) return false;
    if (!/^\d{2}:\d{2}$/.test(time)) return false;
    const inOpeningHours = isTimeWithinDeliveryHours(time, deliveryTimeRanges);
    if (!inOpeningHours) return false;
    if (preferredDate === getHelsinkiDateInputValue(now)) {
      const nowParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
      }).formatToParts(now);
      const currentMinutes = Number(nowParts.find((part) => part.type === "hour")?.value) * 60
        + Number(nowParts.find((part) => part.type === "minute")?.value)
        + Number(nowParts.find((part) => part.type === "second")?.value) / 60;
      if ((parseClockMinutes(time) ?? -1) < currentMinutes) return false;
    }
    return true;
  };
  useEffect(() => {
    if (checkoutError !== "Please select an available preferred delivery or pickup time.") return;
    if (isPreferredTimeValid(checkoutPreferredTime)) setCheckoutError("");
  }, [checkoutError, checkoutPreferredTime, preferredDate, preferredTimeSlots, deliveryTimeRanges, scheduleNow, orderType]);
  useEffect(() => {
    try {
      sessionStorage.setItem("desiDawatCart", JSON.stringify(cart));
    } catch {
      // The cart remains usable even when browser storage is unavailable.
    }
  }, [cart]);
  useEffect(() => {
    if (hoursLoading || hasInitializedDeliveryTime.current) return;
    if (!deliveryHours.length) return;
    const firstAvailable = deliveryTimeRanges
      .map(({ start, end }) => start <= end ? start : null)
      .filter((minute) => minute != null)
      .sort((first, second) => first - second)[0];
    const initialHour = firstAvailable == null ? null : Math.floor(firstAvailable / 60);
    const initialMinute = firstAvailable == null ? null : firstAvailable % 60;
    if (initialMinute == null) return;

    const hour = String(initialHour).padStart(2, "0");
    const minute = String(initialMinute).padStart(2, "0");
    setManualDeliveryHour(hour);
    setManualDeliveryMinute(minute);
    setPreferredTime(`${hour}:${minute}`);
    hasInitializedDeliveryTime.current = true;
  }, [deliveryHours, deliveryTimeRanges, hoursLoading, manualDeliveryHour, orderType, preferredDate, preferredTimeSlots, todayDateValue]);
  useEffect(() => {
    if (isReviewingOrder || hoursLoading || !deliveryHours.length) return;
    const currentTime = `${String(manualHourValue).padStart(2, "0")}:${String(manualDeliveryMinute).padStart(2, "0")}`;
    if (isTimeWithinDeliveryHours(currentTime, deliveryTimeRanges)) return;

    const firstAvailable = deliveryTimeRanges
      .map(({ start }) => start)
      .sort((first, second) => first - second)[0];
    if (firstAvailable == null) return;
    const hour = String(Math.floor(firstAvailable / 60)).padStart(2, "0");
    const minute = String(firstAvailable % 60).padStart(2, "0");
    setManualDeliveryHour(hour);
    setManualDeliveryMinute(minute);
    setPreferredTime(`${hour}:${minute}`);
    setCheckoutError((current) => current.includes("available preferred delivery or pickup time") ? "" : current);
  }, [deliveryHours, deliveryTimeRanges, hoursLoading, manualDeliveryMinute, manualHourValue, orderType, isReviewingOrder]);
  function openDeliveryTimePicker() {
    const [hour, minute] = preferredTime ? preferredTime.split(":").map(Number) : [NaN, NaN];
    const selectedHour = deliveryHours.includes(hour) ? hour : Number(manualHourValue);
    const availableMinutes = getMinutesForDeliveryHour(selectedHour, deliveryTimeRanges);
    const preferredMinute = Number.isFinite(minute) ? minute : Number(manualDeliveryMinute);
    const selectedMinute = availableMinutes.includes(preferredMinute) ? preferredMinute : (availableMinutes[0] ?? 0);
    setDraftDeliveryHour(selectedHour);
    setDraftDeliveryMinute(selectedMinute);
    setDeliveryTimePickerStep("hour");
    setDeliveryTimePickerOpen(true);
  }
  function updateDeliveryMinuteFromPointer(event) {
    const availableMinutes = getMinutesForDeliveryHour(draftDeliveryHour, deliveryTimeRanges);
    if (!availableMinutes.length) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    const angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
    const requestedMinute = Math.round(angle / 6) % 60;
    setDraftDeliveryMinute(availableMinutes.reduce((closest, value) => Math.abs(value - requestedMinute) < Math.abs(closest - requestedMinute) ? value : closest, availableMinutes[0]));
  }
  function applyDeliveryTime() {
    const hour = String(draftDeliveryHour).padStart(2, "0");
    const minute = String(draftDeliveryMinute).padStart(2, "0");
    if (!isTimeWithinDeliveryHours(`${hour}:${minute}`, deliveryTimeRanges)) return;
    setManualDeliveryHour(hour);
    setManualDeliveryMinute(minute);
    setPreferredTime(`${hour}:${minute}`);
    setDeliveryTimePickerOpen(false);
  }
  // Load menu from the backend.
  useEffect(() => {
    getMenu()
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch((err) => setError(err.message || "Unable to load menu."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!items.length) {
      setFeaturedSelection([]);
      setFeaturedIndex(0);
      return;
    }
    const randomizedItems = [...items];
    for (let index = randomizedItems.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [randomizedItems[index], randomizedItems[randomIndex]] = [randomizedItems[randomIndex], randomizedItems[index]];
    }
    setFeaturedSelection(randomizedItems.slice(0, 8));
    setFeaturedIndex(0);
  }, [items]);
  useEffect(() => {
    if (featuredSelection.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const rotation = window.setInterval(() => {
      setFeaturedIndex((index) => (index + 1) % featuredSelection.length);
    }, 4000);
    return () => window.clearInterval(rotation);
  }, [featuredSelection.length]);
  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setSystemPrefersReducedMotion(motionPreference.matches);
    updateMotionPreference();
    motionPreference.addEventListener?.("change", updateMotionPreference);
    return () => motionPreference.removeEventListener?.("change", updateMotionPreference);
  }, []);
  useEffect(() => {
    const dismissTouchPreview = (event) => {
      const active = pendingFood3dRef.current;
      if (event.pointerType === "touch" && active?.pointer.pointerType === "touch" && !active.frame.contains(event.target)) {
        hideFood3d();
      }
    };
    document.addEventListener("pointerdown", dismissTouchPreview, true);
    return () => document.removeEventListener("pointerdown", dismissTouchPreview, true);
  }, []);
  useEffect(() => {
    getAllergens()
      .then((data) => setAllergens(Array.isArray(data) ? data : []))
      .catch(() => setAllergens(fallbackAllergens));
  }, []);
  // Load holiday settings from the backend and keep checkout date outside active holiday range.
  useEffect(() => {
    let cancelled = false;
    getHolidaySettings()
      .then((data) => {
        if (cancelled) return;
        const normalized = normalizeHolidaySettings(data?.holiday || data);
        setHolidaySettings(normalized);
        setPreferredDate((current) =>
          isDateInHolidayRange(current, normalized)
            ? getEarliestBookableDate(getHelsinkiDateInputValue(), normalized) || current
            : current
        );
      })
      .catch(() => {
        if (!cancelled) setHolidaySettings(DEFAULT_HOLIDAY_SETTINGS);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load opening hours from the backend.
useEffect(() => {
  getOpeningHours()
    .then((data) => {
      setOpeningHours(Array.isArray(data) ? data : []);
    })
    .catch((err) => {
      console.error("Unable to load opening hours:", err);
      setOpeningHours([]);
    })
    .finally(() => setHoursLoading(false));
}, []);

useEffect(() => {
  if (location.hash === "#allergens") setAllergenDialogCode("all");
}, [location.hash]);

function closeAllergenDialog() {
  setAllergenDialogCode(null);
  if (location.hash === "#allergens") {
    navigate({ pathname: location.pathname, search: location.search }, { replace: true });
  }
}
function activateFood3d(frame, imageUrl, event) {
  if (!featured3dEnabled || systemPrefersReducedMotion) return;
  if (event.pointerType === "touch" && event.type !== "pointerdown") return;
  const current = pendingFood3dRef.current;
  if (event.pointerType === "touch" && current?.pointer.pointerType === "touch" && current.frame === frame) {
    hideFood3d();
    return;
  }
  const pointer = { pointerType: event.pointerType, clientX: event.clientX, clientY: event.clientY };
  pendingFood3dRef.current = { frame, imageUrl, pointer };
  setFood3dMounted(true);
  food3dPreviewRef.current?.show(frame, imageUrl, pointer);
}
function hideFood3d() {
  pendingFood3dRef.current = null;
  food3dPreviewRef.current?.hide();
}
function handleFood3dPointerLeave(event) {
  if (event.pointerType !== "touch") hideFood3d();
}
function handleFood3dPointerUp(event) {
  if (event.pointerType !== "touch") hideFood3d();
}
  // Menu categories.
    const effectiveItems = useMemo(() => {
    const base = Array.isArray(items) ? items : [];
    const specials = Array.isArray(todaysSpecialItems) ? todaysSpecialItems : [];
    if (!specials.length) return base;

    const norm = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
    const splitName = (raw) => {
      const parts = String(raw || "").split("|").map((p) => p.trim());
      return { en: parts[0] || "", fi: parts[1] || "" };
    };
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

    const result = [...base];
    specials.forEach((sp, idx) => {
      if (!sp || sp.shown === false) return;
      const spId = sp.item_id != null ? String(sp.item_id) : "";
      const spParsed = splitName(sp.item_name);
      const spEn = norm(spParsed.en || sp.item_name);
      const spFi = norm(spParsed.fi || sp.item_name_fi);
      const spRaw = norm(sp.item_name);
      const exists = result.some((it) => {
        if (spId && String(it.item_id) === spId) return true;
        const itParsed = splitName(it.item_name);
        const itEn = norm(itParsed.en || it.item_name);
        const itFi = norm(itParsed.fi);
        const itRaw = norm(it.item_name);
        if (itRaw && spRaw && itRaw === spRaw) return true;
        if (itEn && spEn && itEn === spEn) return true;
        if (itFi && spFi && itFi === spFi) return true;
        return false;
      });
      if (exists) return;

      const itemName = sp.item_name_fi && !String(sp.item_name || "").includes("|")
        ? String(sp.item_name || "") + " | " + String(sp.item_name_fi)
        : (sp.item_name || "Today's Special");
      const shortInfo = sp.short_information_fi && !String(sp.short_information || "").includes("|")
        ? String(sp.short_information || "") + " | " + String(sp.short_information_fi)
        : (sp.short_information || "");

      result.push({
        item_id: sp.item_id ?? sp.id ?? ("special-" + (idx + 1)),
        display_code: "",
        main_category: resolveRegularCategory(sp.main_category || sp.category),
        subcategory: sp.subcategory || "",
        item_name: itemName,
        quantity_serving: sp.quantity_serving || "1 serving",
        price_eur: Number(sp.price_eur) || 0,
        short_information: shortInfo,
        image_url: sp.image_url || "",
        allergen_codes: sp.allergen_codes || null,
        is_available: 1,
      });
    });

    return result;
  }, [items, todaysSpecialItems]);

  const categories = useMemo(
    () => [
      "All",
      ...new Set(
        effectiveItems.map((item) => item.main_category).filter(Boolean)
      ),
    ],
    [effectiveItems]
  );
  // Search and category filtering.
  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filteredItems = effectiveItems.filter((item) => {
      const matchesCategory =
        category === "All" || (category && item.main_category === category);
      const matchesSearch =
        !term ||
        [
          item.item_name,
          item.main_category,
          item.subcategory,
          item.short_information,
        ].some((value) =>
          String(value || "").toLowerCase().includes(term)
        );
      return matchesCategory && matchesSearch;
    });
    if (!category) return [];
    return filteredItems.sort((first, second) => {
      const firstId = Number(first.display_code);
      const secondId = Number(second.display_code);
      if (Number.isFinite(firstId) && Number.isFinite(secondId)) return firstId - secondId;
      if (Number.isFinite(firstId)) return -1;
      if (Number.isFinite(secondId)) return 1;
      return Number(first.item_id) - Number(second.item_id);
    });
  }, [effectiveItems, search, category]);
  const searchResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return effectiveItems.filter((item) => [item.item_name, item.main_category, item.subcategory, item.short_information]
      .some((value) => String(value || "").toLowerCase().includes(term)))
      .slice(0, 6);
  }, [effectiveItems, search]);
  // Add a dish or increase its quantity.
  const [todaysSpecialIndex, setTodaysSpecialIndex] = useState(0);
  const [todaysSpecialDismissed, setTodaysSpecialDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    getOpeningHours().then((hrs) => { if (active && Array.isArray(hrs)) setSpecialHoursRows(hrs); }).catch(() => {});
    getTodaysSpecial()
      .then((data) => {
        if (!active) return;
        const shown = Array.isArray(data?.items) ? data.items.filter((entry) => Boolean(entry?.shown)) : [];
        setTodaysSpecialItems(shown);
        setTodaysSpecialIndex(0);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const activeTodaysSpecial = todaysSpecialItems.length > 0 && !todaysSpecialDismissed
    ? todaysSpecialItems[todaysSpecialIndex % todaysSpecialItems.length]
    : null;

  const todaysSpecialDateLabel = useMemo(() => {
    const locale = language === "fi" ? "fi-FI" : "en-US";
    return new Intl.DateTimeFormat(locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(new Date());
  }, [language]);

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
  const todaysSpecialHoursLabel = useMemo(() => formatTodayHoursLabel(specialHoursRows, language), [specialHoursRows, language]);

  function handleOrderTodaysSpecial(specialItem) {
    if (!specialItem) return;
    const matchedMenuItem = effectiveItems.find((m) => String(m.item_id) === String(specialItem.item_id)) || {
      item_id: specialItem.item_id || specialItem.id,
      item_name: specialItem.item_name,
      price_eur: specialItem.price_eur,
      image_url: specialItem.image_url,
      quantity_serving: "1 serving",
    };
    addToCart(matchedMenuItem);
    setTodaysSpecialDismissed(true);
    window.requestAnimationFrame(() => {
      document.getElementById("menu")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function choiceRuleFor(cartItem) {
    const menuItem = items.find((entry) => entry.item_id === cartItem.item_id);
    return getItemChoiceRule({ ...(menuItem || {}), ...cartItem, display_code: cartItem.display_code ?? menuItem?.display_code, item_name: cartItem.item_name || menuItem?.item_name });
  }
  function setItemChoice(itemId, value) {
    setItemChoices((current) => ({ ...current, [itemId]: value }));
    setCheckoutError("");
  }
  function findMissingItemChoice() {
    return cart.find((cartItem) => Number(cartItem.quantity) > 0 && choiceRuleFor(cartItem) && !itemChoices[cartItem.item_id]);
  }
  function reportMissingItemChoice() {
    const missing = findMissingItemChoice();
    if (!missing) return false;
    const rule = choiceRuleFor(missing);
    const name = String(missing.item_name || "").split("|")[language === "fi" ? 1 : 0]?.trim() || missing.item_name;
    setCheckoutError(t("Valitse vaihtoehto tuotteelle " + name + " (" + rule.fi.toLowerCase() + ").", "Please choose an option for " + name + " (" + rule.en.toLowerCase() + ")."));
    setTimeout(() => {
      const el = checkoutOpen
        ? (document.getElementById("checkout-choice-" + missing.item_id) || document.getElementById("cart-choice-" + missing.item_id))
        : (document.getElementById("cart-choice-" + missing.item_id) || document.getElementById("checkout-choice-" + missing.item_id));
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus({ preventScroll: true }); }
    }, 0);
    return true;
  }
  function buildCustomerNotesWithChoices() {
    const base = customerNotes.trim();
    const parts = cart.filter((cartItem) => choiceRuleFor(cartItem) && itemChoices[cartItem.item_id])
      .map((cartItem) => String(cartItem.item_name || "").split("|")[0].trim() + ": " + itemChoices[cartItem.item_id]);
    if (!parts.length) return base;
    const line = "Item choices: " + parts.join("; ");
    return (line + (base ? String.fromCharCode(10) + base : "")).slice(0, 900);
  }
  function renderItemChoiceSelect(cartItem, idPrefix) {
    const rule = choiceRuleFor(cartItem);
    if (!rule) return null;
    const id = idPrefix + cartItem.item_id;
    return (
      <label className="item-choice-field" htmlFor={id}>
        <span>{ui(t(rule.fi, rule.en))} *</span>
        <select id={id} required value={itemChoices[cartItem.item_id] || ""} onChange={(event) => setItemChoice(cartItem.item_id, event.target.value)}>
          <option value="">{ui(t("Valitse…", "Select…"))}</option>
          {rule.choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
        </select>
      </label>
    );
  }
  useEffect(() => {
    setItemChoices((current) => {
      const next = {};
      cart.forEach((cartItem) => { if (Number(cartItem.quantity) > 0 && current[cartItem.item_id]) next[cartItem.item_id] = current[cartItem.item_id]; });
      return JSON.stringify(next) === JSON.stringify(current) ? current : next;
    });
  }, [cart]);
  useEffect(() => {
    try { sessionStorage.setItem("desiDawatItemChoices", JSON.stringify(itemChoices)); } catch { /* ignore */ }
  }, [itemChoices]);

  function addToCart(item) {
    setCart((previousCart) => {
      const existingItem = previousCart.find(
        (cartItem) => cartItem.item_id === item.item_id
      );
      if (existingItem) {
        if (existingItem.quantity >= 100) {
          setCheckoutError("Maximum 100 of each dish per order.");
          return previousCart;
        }
        return previousCart.map((cartItem) =>
          cartItem.item_id === item.item_id
            ? {
                ...cartItem,
                quantity: cartItem.quantity + 1,
              }
            : cartItem
        );
      }
      return [...previousCart, { ...item, quantity: 1 }];
    });
  }
  function selectSearchResult(item) {
    setCategory("All");
    setSearch(item.item_name || "");
    setSearchOverlayOpen(false);
    window.setTimeout(() => document.getElementById(`menu-item-${item.item_id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
  }
  // Decrease quantity.
  function decreaseQuantity(itemId) {
    setCart((previousCart) =>
      previousCart
        .map((item) =>
          item.item_id === itemId
            ? { ...item, quantity: item.quantity - 1 }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }
  // Remove a dish.
  function removeFromCart(itemId) {
    setCart((previousCart) =>
      previousCart.filter((item) => item.item_id !== itemId)
    );
  }
  // Number of individual dishes.
  const cartCount = cart.reduce(
    (total, item) => total + item.quantity,
    0
  );
  // Cart subtotal.
  const cartTotal = cart.reduce(
    (total, item) =>
      total + Number(item.price_eur) * item.quantity,
    0
  );
  // Debounce address-based estimates while the customer types, and ignore stale responses.
  useEffect(() => {
    if (!checkoutOpen || orderType !== "delivery" || deliveryAddress.trim().length < 6) {
      setDeliveryQuote(null);
      setDeliveryQuoteKey("");
      setDeliveryQuoteError("");
      setDeliveryQuoteLoading(false);
      return undefined;
    }

    let isCurrentRequest = true;
    const quoteKey = JSON.stringify([deliveryAddress.trim(), Number(cartTotal.toFixed(2))]);
    setDeliveryQuote(null);
    setDeliveryQuoteKey("");
    setDeliveryQuoteError("");
    setDeliveryQuoteLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const quote = await getDeliveryQuote(deliveryAddress.trim(), cartTotal);
        if (isCurrentRequest) {
          setDeliveryQuote(quote);
          setDeliveryQuoteKey(quoteKey);
        }
      } catch (quoteError) {
        if (isCurrentRequest) {
          setDeliveryQuoteError(quoteError.message || "Could not calculate the delivery charge.");
        }
      } finally {
        if (isCurrentRequest) setDeliveryQuoteLoading(false);
      }
    }, 650);

    return () => {
      isCurrentRequest = false;
      window.clearTimeout(timer);
    };
  }, [checkoutOpen, orderType, deliveryAddress, cartTotal]);
  useEffect(() => {
    if (!isReviewingOrder || !customerToken) return;
    let active = true;
    Promise.all([getCustomerSession(customerToken), getCustomerSurpriseRewards(customerToken)])
      .then(([{ customer }, { rewards }]) => {
        if (!active) return;
        const availableRewards = Array.isArray(rewards) ? rewards : [];
        const savedRewardId = getSelectedCustomerRewardId(customer.customer_id);
        const birthday = customer.birthday_discount_percent > 0;
        const signup = customer.signup_discount_percent > 0;
        const savedChoiceIsAvailable = savedRewardId === "birthday"
          ? birthday
          : savedRewardId === "signup"
            ? signup
            : availableRewards.some((reward) => String(reward.reward_id) === savedRewardId);
        const selectedRewardId = savedChoiceIsAvailable
          ? savedRewardId
          : birthday
            ? "birthday"
            : signup
              ? "signup"
              : availableRewards.length === 1 ? String(availableRewards[0].reward_id) : "";
        setSelectedSurpriseRewardId(selectedRewardId);
        saveSelectedCustomerRewardId(customer.customer_id, selectedRewardId);
        setCheckoutOffer({
          token: customerToken,
          customerId: customer.customer_id,
          birthday,
          birthdayPercent: Number(customer.birthday_discount_percent) || 0,
          signupPercent: Number(customer.signup_discount_percent) || 0,
          percent: birthday ? customer.birthday_discount_percent : customer.signup_discount_percent,
          surpriseRewards: availableRewards,
        });
      })
      .catch((error) => {
        if (active) setCheckoutError(error.message || "Could not check your offers. Go back and try again.");
      });
    return () => { active = false; };
  }, [isReviewingOrder, customerToken]);

  const reviewedOffer = isReviewingOrder && customerToken && checkoutOffer?.token === customerToken
    ? (() => {
      const selectedReward = checkoutOffer.surpriseRewards?.find((reward) => String(reward.reward_id) === String(selectedSurpriseRewardId));
      if (selectedReward) {
        return { ...checkoutOffer, birthday: false, percent: selectedReward.reward_type === "percent" ? Number(selectedReward.reward_value) : 0, surpriseReward: selectedReward };
      }
      if (selectedSurpriseRewardId === "birthday" && checkoutOffer.birthdayPercent > 0) {
        return { ...checkoutOffer, birthday: true, percent: checkoutOffer.birthdayPercent, surpriseReward: null };
      }
      if (selectedSurpriseRewardId === "signup" && checkoutOffer.signupPercent > 0) {
        return { ...checkoutOffer, birthday: false, percent: checkoutOffer.signupPercent, surpriseReward: null };
      }
      if (selectedSurpriseRewardId === "none") {
        return { ...checkoutOffer, birthday: false, percent: 0, surpriseReward: null };
      }
      return { ...checkoutOffer, surpriseReward: null };
    })()
    : null;
  const offerDiscount = reviewedOffer
    ? Math.round(Math.round(cartTotal * 100) * reviewedOffer.percent / 100) / 100
    : 0;
  // Shared pricing summary appears on review and payment steps so the estimate stays visible.
  const orderPriceSummary = (
    <div className="checkout-price-summary" aria-live="polite">
      <h3 className="checkout-price-heading">{ui("Order summary")}</h3>
      <div className="checkout-price-row">
        <span>{ui(t("Ruokien välisumma", "Food subtotal"))}</span>
        <strong>{ui(euro.format(cartTotal))}</strong>
      </div>
      {offerDiscount > 0 && (
        <div className="checkout-price-row">
          <span>{ui(reviewedOffer.surpriseReward ? "Surprise reward" : reviewedOffer.birthday ? "Birthday-week offer" : "Sign-up offer")} ({ui(reviewedOffer.percent)}%)</span>
          <strong>−{ui(euro.format(offerDiscount))}</strong>
        </div>
      )}
      {reviewedOffer?.surpriseReward?.reward_type === "addon" && (
        <div className="checkout-price-row"><span>{ui("Surprise reward ·")}{ui(reviewedOffer.surpriseReward.addon_item_name)}</span><strong>{ui("Free")}</strong></div>
      )}
      {ui(orderType === "delivery" ? deliveryQuote ? (
        <>
          <div className="checkout-price-row">
            <span>{ui("Estimated delivery charge")}</span>
            <strong>{ui(euro.format(deliveryQuote.delivery_charge))}</strong>
          </div>
          <div className="checkout-price-row checkout-price-total">
            <span>{ui("Estimated total")}</span>
            <strong>{ui(euro.format(Number(deliveryQuote.total_amount) - offerDiscount))}</strong>
          </div>
        </>
      ) : deliveryQuoteLoading ? (
        <p className="cart-note">{ui("Calculating estimated delivery charge…")}</p>
      ) : deliveryQuoteError || manualDeliveryReview ? (
        <>
          <div className="checkout-price-row">
            <span>{ui(t("Toimitusmaksu", "Delivery charge"))}</span>
            <strong>{t("Maksetaan toimitettaessa", "Payable on delivery")}</strong>
          </div>
          <p className="checkout-delivery-fee-note">{t("Toimitusmaksu lisätään ruokien hintaan. Katso toimitushinnasto. Jos sinulla on kysyttävää, ota yhteyttä kotikeittiöömme.", "The delivery fee will be added to your food total and paid on delivery. See delivery rates. Questions? Contact our home kitchen.")}</p>
        </>
      ) : (
        <p className="cart-note">{ui("Enter a complete delivery address to calculate the estimated charge automatically.")}</p>
      ) : (
        <>
          <div className="checkout-price-row">
            <span>{ui(t("Toimitusmaksu", "Delivery charge"))}</span>
            <strong>{ui(euro.format(0))}</strong>
          </div>
          <div className="checkout-price-row checkout-price-total">
            <span>{ui("Estimated total")}</span>
            <strong>{ui(euro.format(cartTotal - offerDiscount))}</strong>
          </div>
        </>
      ))}
    </div>
  );
  // Scroll to the full cart.
  function scrollToCart() {
    document.getElementById("cart")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }
  // Open checkout.
  function openCheckout() {
    if (cart.length === 0) {
      setCheckoutError("Please add at least one dish to your cart.");
      return;
    }
    if (reportMissingItemChoice()) return;
    setCheckoutError("");
    setCheckoutOpen(true);
    setTimeout(() => {
      document.getElementById("checkout")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 0);
  }  // Submit the checkout form to the backend.
function handleCheckoutSubmit(event) {
  event.preventDefault();
  if (reportMissingItemChoice()) return;
  const validationError = validateCheckoutDetails({
    name: customerName,
    phone: customerPhone,
    orderType,
    address: deliveryAddress,
  });
  if (validationError) return setCheckoutError(validationError);
  const holidayDateError = validateOrderDateForHoliday(preferredDate, holidaySettings, language === "fi" ? "fi" : "en");
  if (holidayDateError) {
    return setCheckoutError(holidayDateError);
  }
  if (!isPreferredTimeValid(checkoutPreferredTime)) {
    return setCheckoutError("Please select an available preferred delivery or pickup time.");
  }
  if (cart.length === 0) {
    setCheckoutError("Your cart is empty.");
    return;
  }
  if (orderType === "delivery" && !deliveryAddress.trim()) {
    setCheckoutError("Please enter your delivery address.");
    return;
  }
  if (paymentMethod === "stripe" && stripePaymentMethod === "sepa_bank_transfer" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
    return setCheckoutError("Enter a valid email address to receive your bank transfer instructions.");
  }
  setCheckoutError("");
  void prepareOrderReview(checkoutPreferredTime);
}
// Reuse the current address/subtotal quote; the backend recalculates again when the order is submitted.
async function prepareOrderReview(time = checkoutPreferredTime) {
  setCheckoutError("");
  setCheckoutOffer(null);
  if (cart.length === 0) return setCheckoutError("Your cart is empty.");
  if (reportMissingItemChoice()) return;
  const validationError = validateCheckoutDetails({
    name: customerName,
    phone: customerPhone,
    orderType,
    address: deliveryAddress,
  });
  if (validationError) return setCheckoutError(validationError);
  const holidayDateError = validateOrderDateForHoliday(preferredDate, holidaySettings, language === "fi" ? "fi" : "en");
  if (holidayDateError) {
    return setCheckoutError(holidayDateError);
  }
  if (!isPreferredTimeValid(time)) {
    return setCheckoutError("Please select an available preferred delivery or pickup time.");
  }

  if (orderType === "delivery" && manualDeliveryReview) {
    setPaymentMethod("pay_on_delivery");
    setReviewedTime(time);
    setIsReviewingOrder(true);
    return;
  }

  const currentQuoteKey = JSON.stringify([deliveryAddress.trim(), Number(cartTotal.toFixed(2))]);
  const hasCurrentQuote = deliveryQuote && deliveryQuoteKey === currentQuoteKey;
  if (orderType === "delivery" && !hasCurrentQuote) {
    if (deliveryQuoteError) {
      setShowDeliveryReviewPrompt(true);
      return;
    }
    setDeliveryQuote(null);
    setDeliveryQuoteKey("");
    setDeliveryQuoteError("");
    setDeliveryQuoteLoading(true);
    try {
      const quote = await getDeliveryQuote(deliveryAddress.trim(), cartTotal);
      setDeliveryQuote(quote);
      setDeliveryQuoteKey(currentQuoteKey);
      setManualDeliveryReview(false);
    } catch (quoteError) {
      setDeliveryQuoteError(quoteError.message || "Could not calculate the delivery charge.");
      setShowDeliveryReviewPrompt(true);
      return;
    } finally {
      setDeliveryQuoteLoading(false);
    }
  }
  setReviewedTime(time);
  setIsReviewingOrder(true);
}
async function confirmOrder() {
  if (isSubmittingOrder || (customerToken && !reviewedOffer)) return;
  const confirmHolidayError = validateOrderDateForHoliday(preferredDate, holidaySettings, language === "fi" ? "fi" : "en");
  if (confirmHolidayError) {
    setIsReviewingOrder(false);
    setCheckoutError(confirmHolidayError);
    return;
  }
  if (!isPreferredTimeValid(reviewedTime, new Date())) {
    setIsReviewingOrder(false);
    setCheckoutError(t("Valitsemasi aika ei ole enää saatavilla. Valitse uusi aika ja tarkista tilauksesi uudelleen.", "Your selected time is no longer available. Please choose a new time and review your order again."));
    return;
  }
  setCheckoutError("");
  if (reportMissingItemChoice()) return;
  setIsSubmittingOrder(true);
  try {
    const data = await submitOrder({
      language,
      customer_name: customerName.trim(),
      customer_phone: customerPhone.trim(),
      customer_email: customerEmail.trim(),
      order_type: orderType,
      payment_method: paymentMethod,
      stripe_payment_method: paymentMethod === "stripe" ? stripePaymentMethod : null,
      delivery_address: orderType === "delivery" ? deliveryAddress.trim() : null,
      save_delivery_address: Boolean(customerToken && orderType === "delivery" && saveDeliveryAddress),
      preferred_date: preferredDate,
      preferred_time: checkoutPreferredTime,
      delivery_charge_manual_review: orderType === "delivery" && manualDeliveryReview,
      customer_notes: buildCustomerNotesWithChoices(),
      apply_signup_offer: offerDiscount > 0 && !reviewedOffer.birthday && !reviewedOffer.surpriseReward,
      apply_birthday_offer: Boolean(reviewedOffer?.birthday && !reviewedOffer?.surpriseReward),
      apply_surprise_reward_id: reviewedOffer?.surpriseReward?.reward_id || null,
      items: cart.map((item) => ({ item_id: item.item_id, quantity: item.quantity })),
    }, customerToken);
    if (reviewedOffer?.surpriseReward || (offerDiscount > 0 && (reviewedOffer?.birthday || checkoutOffer?.signupPercent > 0))) {
      saveSelectedCustomerRewardId(checkoutOffer?.customerId, "");
    }
    const confirmation = {
      orderId: data.order_id,
      orderStatus: data.order_status,
      orderMessage: data.message,
      confirmationReason: data.confirmation_reason,
      receiptNumber: data.receipt_number || null,
      receiptToken: data.receipt_token,
      confirmationToken: data.confirmation_token,
      orderType,
      paymentMethod,
      stripePaymentMethod: paymentMethod === "stripe" ? stripePaymentMethod : null,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      deliveryAddress: orderType === "delivery" ? deliveryAddress.trim() : "",
      preferredDate,
      preferredTime: checkoutPreferredTime,
      customerNotes: buildCustomerNotesWithChoices(),
      createdAt: new Date().toISOString(),
      subtotal: Number(data.food_subtotal ?? cartTotal),
      discountAmount: Number(data.discount_amount ?? 0),
      totalAmount: Number(data.total_amount),
      deliveryChargePendingManualReview: Boolean(data.delivery_charge_pending_manual_review),
      deliveryCharge: data.delivery_charge_pending_manual_review
        ? null
        : Number(data.delivery_charge ?? (Number(data.total_amount) - cartTotal).toFixed(2)),
      items: cart.map((item) => ({
        name: item.item_name,
        displayCode: item.display_code || "",
        quantity: item.quantity,
        unitPrice: Number(item.price_eur),
        lineTotal: Number((Number(item.price_eur) * item.quantity).toFixed(2)),
      })),
    };
    try { sessionStorage.setItem("desiDawatOrderConfirmation", JSON.stringify(confirmation)); } catch { /* The private link works without browser storage. */ }
    if (data.checkout_url) {
      window.location.assign(data.checkout_url);
      return;
    }
    try { sessionStorage.removeItem("desiDawatCart"); } catch { /* Storage is optional. */ }
    setCart([]);
    window.location.href = `/order-confirmation?order=${data.order_id}#confirmation=${encodeURIComponent(data.confirmation_token || "")}`;
  } catch (error) {
    if (error.code === "DELIVERY_FEE_UNRESOLVED") {
      setDeliveryQuote(null);setDeliveryQuoteKey("");
      setDeliveryQuoteError(error.message);setPaymentMethod("pay_on_delivery");
      setManualDeliveryReview(false);setIsReviewingOrder(false);setShowDeliveryReviewPrompt(true);
      return;
    }
    setCheckoutError(error.message || "Unable to submit your order. Please try again.");
    if (error.code === "SIGNUP_OFFER_UNAVAILABLE" || error.code === "BIRTHDAY_OFFER_CHANGED") {
      setIsReviewingOrder(false);
      setCheckoutOffer(null);
    }
  } finally {
    setIsSubmittingOrder(false);
  }
}
  return (
    <>
      {food3dMounted && <Suspense fallback={null}>
        <Food3DExperience
          ref={food3dPreviewRef}
          enabled={featured3dEnabled && !systemPrefersReducedMotion}
          onReady={() => {
            const pending = pendingFood3dRef.current;
            if (pending) food3dPreviewRef.current?.show(pending.frame, pending.imageUrl, pending.pointer);
          }}
        />
      </Suspense>}
      {searchOverlayOpen && <div className="menu-search-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOverlayOpen(false); }}>
        <ModalDialog onClose={() => setSearchOverlayOpen(false)} initialFocus="input" className="menu-search-dialog"   aria-labelledby="menu-search-title">
          <div className="menu-search-brand-row">
            <div className="menu-search-brand">
              <img src="/images/LOGO.jpeg" alt={ui("")} width="1254" height="1254" loading="lazy" decoding="async" />
              <div><strong id="menu-search-title">{ui("Desi Dawat")}</strong><span>{ui("Löydä suosikkisi / Find a favourite")}</span></div>
            </div>
            <button type="button" className="menu-search-close" aria-label={ui("Sulje haku / Close search")} onClick={() => setSearchOverlayOpen(false)}>{ui("×")}</button>
          </div>
          <label className="menu-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.8" cy="10.8" r="6.6" /><path d="m16 16 4.2 4.2" /></svg>
            <input ref={searchOverlayInputRef} aria-label={ui("Etsi ruokia / Search dishes")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={ui("Etsi ruokia / Search dishes, breads and curries…")} />
            {search && <button type="button" aria-label={ui("Tyhjennä haku / Clear search")} onClick={() => { setSearch(""); searchOverlayInputRef.current?.focus(); }}>{ui("×")}</button>}
          </label>
          {ui(!search.trim() ? <p className="menu-search-hint">{ui("Hae annosta tai kategoriaa / Search by dish or category.")}</p> : searchResults.length ? (
            <div className="menu-search-results" role="listbox" aria-label={ui("Hakua vastaavat annokset / Matching dishes")}>
              {searchResults.map((item) => <button type="button" role="option" aria-selected="false" key={item.item_id} onClick={() => selectSearchResult(item)}>
                <span><strong>{ui(item.item_name)}</strong><small>{ui(item.main_category)}{ui(item.subcategory ? ` · ${item.subcategory}` : "")}</small></span>
                <b>{ui(euro.format(Number(item.price_eur) || 0))}</b>
              </button>)}
            </div>
          ) : <p className="menu-search-hint">{ui("Annoksia ei löytynyt. Kokeile toista hakusanaa. / No dishes found. Try another search.")}</p>)}
        </ModalDialog>
      </div>}
      {!checkoutOpen && <>
      {/* Floating cart at the top-right. */}
      <button
        type="button"
        className="floating-cart"
        onClick={scrollToCart}
        aria-label={`${ui(t("Ostoskori", "Cart"))} (${ui(cartCount)}) ${ui(euro.format(cartTotal))}`}
      >
        <span className="floating-cart-label"><strong>{ui(t("Ostoskori", "Cart"))} ({ui(cartCount)})</strong></span>
        <span>{ui(euro.format(cartTotal))}</span>
      </button>
      {activeTodaysSpecial ? (
          <div
            className="dd-special-overlay"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) setTodaysSpecialDismissed(true);
            }}
          >
            <div
              className="dd-special-card"
              role="dialog"
              aria-modal="false"
              aria-labelledby="dd-special-card-title"
            >
              <button
                type="button"
                className="dd-special-close"
                onClick={() => setTodaysSpecialDismissed(true)}
                aria-label={ui(t("Sulje Päivän erikoinen", "Close Today's Special"))}
              >
                ×
              </button>
              <div className="dd-special-photo-wrap">
                {activeTodaysSpecial.image_url ? (
                  <img
                    className="dd-special-photo"
                    src={resolveImageUrl(activeTodaysSpecial.image_url)}
                    alt={ui(activeTodaysSpecial.item_name)}
                  />
                ) : (
                  <div className="dd-special-photo-fallback" aria-hidden="true">Desi Dawat</div>
                )}
              </div>
              <div className="dd-special-content">
                <span className="dd-special-badge">{ui(t("PÄIVÄN ERIKOINEN", "TODAY'S SPECIAL"))}</span>
                <p className="dd-special-date">{ui(todaysSpecialDateLabel)}</p>
                {todaysSpecialHoursLabel ? <p className="dd-special-hours" style={{ margin: "2px 0 6px", fontSize: "0.9rem", fontWeight: 600, color: "#f5d78e" }}>{ui(todaysSpecialHoursLabel)}</p> : null}
                <h2 id="dd-special-card-title" className="dd-special-title">
                  {ui(language === "fi" && activeTodaysSpecial.item_name_fi ? activeTodaysSpecial.item_name_fi : activeTodaysSpecial.item_name)}
                </h2>
                <p className="dd-special-price">{ui(euro.format(Number(activeTodaysSpecial.price_eur) || 0))}</p>
                <div className="dd-special-actions">
                  <button
                    type="button"
                    className="dd-special-order-btn"
                    onClick={() => handleOrderTodaysSpecial(activeTodaysSpecial)}
                  >
                    {ui(t("Tilaa nyt", "Order Now"))}
                  </button>
                  {todaysSpecialItems.length > 1 ? (
                    <button
                      type="button"
                      className="dd-special-next-btn"
                      onClick={() => setTodaysSpecialIndex((i) => (i + 1) % todaysSpecialItems.length)}
                    >
                      {ui(t("Seuraava", "Next"))} ({(todaysSpecialIndex % todaysSpecialItems.length) + 1}/{todaysSpecialItems.length})
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        ) : null}
        {/* Promotional banner. */}
      <section className="promo-banner">
        <div className="promo-main promo-bilingual">
          <div className="promo-info">
            <span className="promo-eyebrow">{ui("DESI DAWAT · OULU")}</span>
            <h1 className="promo-bilingual-title">
              {ui(t("Aitoa intialaista ruokaa", "Authentic Indian food"))}
            </h1>
            <p className="promo-subtitle">
              <span>{ui(t("Tuoretta kasvisruokaa", "Fresh vegetarian food"))}</span>
            </p>
            <button
            type="button"
            className="promo-direct-order-callout promo-direct-order-callout-btn"
            aria-label={ui(t("Lue lisää suorasta toimituksestamme", "Learn more about our direct delivery"))}
            onClick={() => setShowDirectDeliveryModal(true)}
          >
            <span className="promo-direct-order-label">
              {ui(t("TILAA SUORAAN VERKKOSIVUILTAMME", "ORDER DIRECTLY ON OUR WEBSITE"))}
            </span>
            <strong>
              {ui(t("Keittiöstämme suoraan kotiovellesi", "From Our Kitchen to Your Doorstep"))}
            </strong>
            <span className="promo-direct-order-hint">
              {t("Lue lisää ↗", "Learn more ↗")}
            </span>
          </button>
            <div className="promo-services">
              <div className="promo-service">
                <span className="promo-icon" aria-hidden="true">🚚</span>
                <span>
                  <strong>{ui(t("Kotiinkuljetus", "Home delivery"))}</strong>
                </span>
              </div>
              <div className="promo-service">
                <span className="promo-icon" aria-hidden="true">📍</span>
                <span>
                  <strong>{ui(t("Nouto", "Pickup"))}</strong>
                  <small className="promo-address-line">{ui("Pateniementie 59, 90800 Oulu")}</small>
                </span>
              </div>
            </div>
            <div className="promo-contact">
              <a className="promo-phone" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">{ui("WhatsApp · ")}{ui(t("Soita", "Call"))}: <span style={{ whiteSpace: "nowrap" }}>+358 44 980 3211</span>
              </a>
              <p className="promo-address">
                ✉ {ui(t("Sähköposti", "Email"))}:{ui(" ")}
                <a href="mailto:desidawat.food@gmail.com">{ui("desidawat.food@gmail.com")}</a>
              </p>
            </div>
          </div>
        </div>
        <div className="promo-brand">
          <div className="promo-brand-identity">
            <img src="/images/LOGO.jpeg" alt={ui("Desi Dawat Food and Catering logo")} decoding="async" />
            <div className="promo-brand-copy">
              <h2>{ui("Desi Dawat")}</h2>
              <p>{ui("FOOD & CATERING")}</p>
              <div className="promo-gold-line" />
              <p className="promo-brand-tagline"><span>{ui(t("Intialainen kasviskeittiö", "Vegetarian Indian Kitchen"))}</span></p>
            </div>
          </div>
          <div className="promo-brand-hours opening-hours-card" aria-label={t("Aukioloajat", "Opening hours")}>
            <h3><span>{ui(t("Aukioloajat", "Opening hours"))}</span></h3>
            {ui(hoursLoading ? (
              <p>{ui(t("Ladataan aukioloaikoja…", "Loading opening hours…"))}</p>
            ) : openingHoursRows.length > 0 ? (
              openingHoursRows.map((day) => (
                <div className="opening-hours-row" key={day.key}>
                  <span>
                    <strong>{ui(t(day.day_fi, day.day_en))}</strong>
                  </span>
                  <div className="opening-hours-sessions">
                    {day.periods.map((period) => (
                      <div key={`${period.label || day.key}-${period.time === "Suljettu / Closed" ? t("Suljettu", "Closed") : period.time}`}>
                        {period.label && <strong>{ui(period.label)}: </strong>}{ui(period.time === "Suljettu / Closed" ? t("Suljettu", "Closed") : period.time)}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p>{ui(t("Aukioloajat eivät ole juuri nyt saatavilla.", "Opening hours are currently unavailable."))}</p>
            ))}
          </div>
        </div>
      </section>
<section className="featured-dish-section" data-food-3d-enabled={featured3dEnabled && !systemPrefersReducedMotion ? "true" : "false"} aria-label={ui("Esittelyssä olevat annokset / Featured dishes")}>
  <div className="featured-dish-shell">
    <div className="featured-dish-heading">
      <span className="eyebrow">{ui(t("MAKUJA DESI DAWATILTA", "A TASTE OF DESI DAWAT"))}</span>
      <h2><span>{ui(t("Herkullisia suosikkeja", "Made to be savoured"))}</span></h2>
    </div>
    {ui(featuredSelection.length > 0 && (() => {
      const featured = featuredSelection[featuredIndex % featuredSelection.length];
      const image = resolveImageUrl(featured.image_url) || getDishImage(featured.item_name);
      const nameLines = localizedLines(featured.item_name || "Today's special");
      const descriptionLines = localizedLines(featured.short_information || "A much-loved vegetarian favourite, prepared fresh with aromatic spices.");
      return (
        <article className="featured-dish-card">
          <div
            className="featured-dish-image-wrap food-image-3d-frame"
            onPointerEnter={(event) => activateFood3d(event.currentTarget, image, event)}
            onPointerMove={(event) => food3dPreviewRef.current?.move(event)}
            onPointerLeave={handleFood3dPointerLeave}
            onPointerDown={(event) => activateFood3d(event.currentTarget, image, event)}
            onPointerUp={handleFood3dPointerUp}
            onPointerCancel={hideFood3d}
          >
            {image ? <MenuScreenImage src={image} sizes="(max-width: 760px) 100vw, 600px" alt={featured.item_name} fetchPriority="high" width="900" height="507" className="featured-dish-image food-image-3d-image" /> : <div className="featured-dish-image-placeholder">{ui("Desi Dawat")}</div>}
            <span className="featured-dish-index">{ui(String(featuredIndex + 1).padStart(2, "0"))} / {ui(String(featuredSelection.length).padStart(2, "0"))}</span>
          </div>
          <div className="featured-dish-copy">
            <div className="featured-dish-title-block">
              <span className="featured-dish-kicker">{ui(categoryLabel(featured.subcategory || featured.main_category || t("KASVISRUOKASUOSIKKI", "VEGETARIAN FAVOURITE")))}</span>
              <h3 className={nameLines.join(" ").length > 48 ? "featured-dish-long-title" : ""}>{nameLines.map((line, index) => <span key={index}>{ui(line)}</span>)}</h3>
            </div>
            <div className="featured-dish-detail-block">
              <div className="featured-dish-description">{descriptionLines.map((line, index) => <p key={index}>{ui(line)}</p>)}</div>
              <div className="featured-dish-meta"><strong>{ui(euro.format(Number(featured.price_eur) || 0))}</strong></div>
              <button type="button" className="add-to-cart-btn featured-dish-add" onClick={() => addToCart(featured)}><span>{ui(t("Lisää ostoskoriin", "Add to cart"))}</span></button>
            </div>
            <div className="featured-dish-controls">
              <button type="button" aria-label={ui("Edellinen annos / Previous dish")} onClick={() => setFeaturedIndex((index) => (index - 1 + featuredSelection.length) % featuredSelection.length)}>←</button>
              <button type="button" aria-label={ui("Seuraava annos / Next dish")} onClick={() => setFeaturedIndex((index) => (index + 1) % featuredSelection.length)}>→</button>
            </div>
          </div>
        </article>
      );
    })())}
  </div>
</section>
      {/* Menu. */}
      <section className="menu-section" id="menu">
        <div className="section-heading">
          <div>
            <span className="eyebrow">{ui(t("HUOLELLA VALMISTETTUA", "MADE WITH CARE"))}</span>
            <h2>{ui(t("Ruokalista", "Menu"))}</h2>
          </div>
          <span className="item-count">
            {ui(loading ? t("Ladataan ruokalistaa", "Loading menu") : `${visibleItems.length} ${t("annosta", "dishes")}`)}
          </span>
        </div>
        <div className="menu-controls">
          <input
            id="menu-search"
              name="menuSearch"
              aria-label={t("Hae ruokia", "Search menu")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Hae annosta…", "Search dishes…")}
          />
          <div className="category-list category-tiles" aria-label={ui("Valitse ruokalistan kategoria / Choose a menu category")}>
            {categories.map((value) => (
              <button
                key={value}
                type="button"
                className={`category-chip category-tile ${
                  category === value ? "active" : ""
                }`}
                onClick={() => setCategory(value)}
              >
                <span>{ui(categoryLabel(value))}</span>
                <small>{ui(value === "All" ? `${items.length} ${t("annosta", "dishes")}` : `${items.filter((item) => item.main_category === value).length} ${t("annosta", "dishes")}`)}</small>
              </button>
            ))}
          </div>
        </div>
        {loading && (
          <div className="notice">{ui("Ladataan ruokalistaa… / Loading the menu…")}</div>
        )}
        {error && (
          <div className="notice error">
            <strong>{ui("Ruokalistan lataus epäonnistui / Could not load the menu.")}</strong>
            <br />
            {ui(error)}
            <br />{ui("Tarkista palvelinyhteys. / Check the backend server connection.")}</div>
        )}
        {!loading && !error && category && visibleItems.length === 0 && (
          <div className="notice dd-empty-state"><span className="dd-empty-icon" aria-hidden="true">🍲</span><strong>{ui(t("Hakua vastaavia annoksia ei löytynyt.", "No dishes match your search."))}</strong><p>{ui(t("Kokeile toista hakusanaa tai valitse toinen kategoria.", "Try another keyword or switch category to explore our fresh dishes."))}</p></div>
        )}
        <div className="menu-grid" data-food-3d-enabled={featured3dEnabled && !systemPrefersReducedMotion ? "true" : "false"}>
          {visibleItems.map((item) => {
            const imageUrl = resolveImageUrl(item.image_url) || getDishImage(item.item_name);
            const itemAllergenCodes = getMenuAllergenCodes(item, allergenCatalog);
            const bilingualNameLines = localizedLines(item.item_name);
            return (
              <article className="menu-card" id={`menu-item-${item.item_id}`} key={item.item_id}>
                {imageUrl ? (
                  <div
                    className="dish-photo-wrap food-image-3d-frame"
                    onPointerEnter={(event) => activateFood3d(event.currentTarget, imageUrl, event)}
                    onPointerMove={(event) => food3dPreviewRef.current?.move(event)}
                    onPointerLeave={handleFood3dPointerLeave}
                    onPointerDown={(event) => activateFood3d(event.currentTarget, imageUrl, event)}
                    onPointerUp={handleFood3dPointerUp}
                    onPointerCancel={hideFood3d}
                  >
                    <MenuScreenImage
                      className="dish-photo food-image-3d-image"
                      src={imageUrl}
                      alt={item.item_name}
                      loading="lazy"
                      width="900"
                      height="507"
                    />
                    {item.display_code && <span className="dish-number-badge" aria-label={`Menu item ${item.display_code}`}>{ui(item.display_code)}</span>}
                  </div>
                ) : (
                  <div className="dish-art">
                    {item.display_code && <span className="dish-number-badge" aria-label={`Menu item ${item.display_code}`}>{ui(item.display_code)}</span>}
                    <span>✦</span>
                    <b>
                      {ui(item.item_name
                        ? item.item_name.slice(0, 1).toUpperCase()
                        : "D")}
                    </b>
                    <span>✦</span>
                  </div>
                )}
                <div className="menu-card-body">
              <div className="card-kicker">
                    {ui(categoryLabel(item.subcategory || item.main_category))}
                  </div>
                  <div className="dish-title-row">
                    <h3>
                      {bilingualNameLines.map((line, index) => (
                        <span key={index} className="dish-name-line">
                          {ui(line)}
                          {index === bilingualNameLines.length - 1 && itemAllergenCodes.length > 0 && (
                            <span className="dish-allergen-links" aria-label={ui("Allergen details")}>
                              {itemAllergenCodes.map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  className="dish-allergen-code-link"
                                  aria-label={`Show allergen details for ${code}`}
                                  title={ui("View allergen information")}
                                  onClick={() => setAllergenDialogCode(code)}
                                >
                                  {ui(code)}
                                </button>
                              ))}
                            </span>
                          )}
                        </span>
                      ))}
                    </h3>
                  </div>
                  <div className="menu-card-footer">
                    <strong className="price">{ui(euro.format(Number(item.price_eur)))}</strong>
                    <div className="menu-card-actions">
                      <button type="button" className="dish-details-button" onClick={() => setDetailsItem(item)}><span>{ui(t("Katso tiedot", "View details"))}</span></button>
                      <button
                        type="button"
                        className="add-to-cart-btn"
                        onClick={() => addToCart(item)}
                      >
                        <span>{ui(t("Lisää koriin", "Add to cart"))}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      </>}
      {allergenDialogCode && (
        <div className="allergen-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeAllergenDialog(); }}>
          <ModalDialog onClose={closeAllergenDialog} className="allergen-dialog"   aria-labelledby="allergen-dialog-title">
            <button type="button" className="allergen-dialog-close" aria-label={ui("Close allergen information")} onClick={closeAllergenDialog}>{ui("×")}</button>
            <span className="allergen-dialog-eyebrow">{ui("DESI DAWAT · FOOD INFORMATION")}</span>
            <h2 id="allergen-dialog-title">{ui(allergenDialogCode === "all" ? t("Allergeeniopas", "Allergen guide") : `${t("Allergeeni", "Allergen")} ${allergenDialogCode}`)}</h2>
            <p className="allergen-dialog-intro">{ui(t("Annoksen koodi avaa sitä vastaavan allergeenin.", "Dish codes link to the allergen shown below."))}</p>
            <div className={`allergen-dialog-list ${allergenDialogCode === "all" ? "is-guide" : "is-detail"}`}>
              {allergenCatalog
                .filter((allergen) => allergenDialogCode === "all" || allergen.code === allergenDialogCode)
                .map((allergen) => (
                  <article className="allergen-dialog-item" key={allergen.code}>
                    <img src={String(allergen.symbol_path || "").replace(/^(\/images\/allergen-icons\/A\d+-[a-z-]+)\.png$/, "$1.webp")} alt={`${allergen.code} allergen symbol`} width="128" height="128" loading="lazy" decoding="async" />
                    <div>
                      <strong>{ui(allergen.code)}</strong>
                      <p><span>{ui(t(allergen.name_fi, allergen.name_en))}</span></p>
                    </div>
                  </article>
                ))}
            </div>
            {!allergenCatalog.length && <p className="allergen-dialog-error">{ui("Allergen information is not available right now.")}</p>}
            <p className="allergen-dialog-note">{ui(t("Ilmoitathan ruoka-allergiasta ennen tilaamista.", "Please contact us before ordering if you have a food allergy."))}</p>
          </ModalDialog>
        </div>
      )}
      {detailsItem && (
        <div className="dish-details-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsItem(null); }}>
          <ModalDialog onClose={() => setDetailsItem(null)} className="dish-details-dialog"   aria-labelledby="dish-details-title">
            <button type="button" className="dish-details-close" aria-label={ui("Close details")} onClick={() => setDetailsItem(null)}>{ui("×")}</button>
            <span className="dish-details-kicker">{ui(detailsItem.subcategory || detailsItem.main_category)}</span>
            <h2 id="dish-details-title">{localizedLines(detailsItem.item_name).map((line, index) => <span key={index}>{ui(line)}</span>)}</h2>
            <div className="dish-details-copy">{localizedLines(detailsItem.short_information || "A delicious Indian vegetarian favourite.").map((line, index) => <p key={index}>{ui(line)}</p>)}</div>
            <div className="dish-details-footer"><strong>{ui(euro.format(Number(detailsItem.price_eur)))}</strong></div>
          </ModalDialog>
        </div>
      )}
      {/* Keep cart content in the DOM, but hide it on review/payment steps to avoid repeating order details. */}
      <section className="cart-section" id="cart" hidden={checkoutOpen}>
        <div className="section-heading">
          <div>
            <span className="eyebrow">{ui(t("TILAUKSESI", "YOUR ORDER"))}</span>
            <h2>🛒 {ui(t("Ostoskori", "Shopping cart"))} ({ui(cartCount)})</h2>
          </div>
        </div>
        {cart.length === 0 ? (
          <div className="dd-empty-state dd-empty-state-cart"><span className="dd-empty-icon" aria-hidden="true">🛒</span><strong>{ui(t("Ostoskorisi on vielä tyhjä", "Your cart is empty"))}</strong><p>{ui(t("Valitse ruokalistalta suosikkiannoksesi ja lisää ne ostoskoriin.", "Browse the menu above and add your favourite freshly cooked dishes."))}</p></div>
        ) : (
          <>
            <div className="cart-items">
              {cart.map((item) => (
                <div className="cart-item" key={item.item_id}>
                  <div className="cart-item-info">
                    <strong>{localizedLines(item.item_name).map((line, index) => <span key={index} style={{ display: "block" }}>{ui(line)}{index === 0 && item.display_code && <span className="dish-allergen-codes"> ({ui(item.display_code)})</span>}</span>)}</strong>
                    <span>
                      {ui(euro.format(Number(item.price_eur)))} / {ui(t("kpl", "each"))}
                    </span>
                  </div>
                  <div className="cart-item-actions">
                    <button
                      type="button"
                      aria-label={`Decrease ${item.item_name} quantity`}
                      onClick={() => decreaseQuantity(item.item_id)}
                    >
                      −
                    </button>
                    <span>{ui(item.quantity)}</span>
                    <button
                      type="button"
                      aria-label={`Increase ${item.item_name} quantity`}
                      onClick={() => addToCart(item)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.item_id)}
                    >
                      {ui(t("Poista", "Remove"))}
                    </button>
                  </div>
                  {renderItemChoiceSelect(item, "cart-choice-")}
                  <strong>
                    {ui(euro.format(Number(item.price_eur) * item.quantity))}
                  </strong>
                </div>
              ))}
            </div>
            <div className="cart-checkout-bar">
              <div className="cart-checkout-summary">
                <div className="cart-total">
                  <strong>{ui(t("Välisumma", "Order subtotal"))}</strong>
                  <strong>{ui(euro.format(cartTotal))}</strong>
                </div>
                <p className="cart-note">
                  {ui(t("Toimitusmaksu lisätään tarvittaessa kassalla.", "Any delivery charge will be added at checkout."))}
                </p>
              </div>
              <button
                type="button"
                className="add-to-cart-btn cart-checkout-button"
                onClick={openCheckout}
              >
                {ui(t("Siirry kassalle", "Continue to checkout"))}
              </button>
            </div>
            {checkoutError && (
              <p className="notice error" role="alert">
                {ui(checkoutError)}
              </p>
            )}
</>
        )}
      </section>
      {/* Checkout form. */}
      {checkoutOpen && (
      <section className="cart-section checkout-section" id="checkout">
          <ol className="checkout-progress" aria-label={ui("Checkout progress")}>
            {[
              { label: t("Tiedot", "Details"), index: 0 },
              { label: t("Tarkistus", "Review"), index: 1 },
            ].map((step) => {
              const activeStep = isReviewingOrder ? 1 : 0;
              const stepState = step.index === activeStep ? "current" : step.index < activeStep ? "complete" : "";
              return (
                <li className={stepState} key={step.label} aria-current={step.index === activeStep ? "step" : undefined}>
                  <span className="checkout-progress-number">{ui(step.index + 1)}</span>
                  <strong>{ui(step.label)}</strong>
                </li>
              );
            })}
          </ol>
          {checkoutError && <p className="notice error" role="alert">{ui(checkoutError)}</p>}
          {/* Hide the checkout heading on the review step while keeping checkout available. */}
          <div className="section-heading" hidden={isReviewingOrder}>
            <div>
              <span className="eyebrow">{ui(t("MELKEIN VALMISTA", "ALMOST THERE"))}</span>
              <h2 ref={checkoutHeadingRef} tabIndex={-1}>{ui(t("Kassa", "Checkout"))}</h2>
            </div>
          </div>
          {!isReviewingOrder && (
          <form onSubmit={handleCheckoutSubmit}>
            <section className="checkout-card" aria-labelledby="checkout-contact-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">01</span>
                <div><h3 id="checkout-contact-title">{ui(t("Yhteystiedot", "Contact details"))}</h3></div>
              </header>
              <div className="checkout-fields-grid">
                <div className="checkout-field">
                  <label htmlFor="customer-name">{ui(t("Nimi *", "Name *"))}</label>
                  <input
                    id="customer-name"
                    type="text"
                    autoComplete="name"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder={t("Kirjoita nimesi", "Enter your name")}
                    required
                  />
                </div>
                <div className="checkout-field">
                  <label htmlFor="customer-phone">{ui(t("Puhelinnumero *", "Phone number *"))}</label>
                  <input
                    id="customer-phone"
                    type="tel"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    placeholder={t("Kirjoita puhelinnumerosi", "Enter your phone number")}
                    required
                  />
                </div>
              </div>
            </section>
            <section className="checkout-card" aria-labelledby="checkout-options-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">02</span>
                <div><h3 id="checkout-options-title">{ui(t("Tilausvaihtoehdot", "Order options"))}</h3></div>
              </header>
              <div className="checkout-choice-grid">
                <fieldset className="checkout-field checkout-receive-group">
              <legend>{ui(t("Miten haluat vastaanottaa tilauksesi? *", "How would you like to receive your order? *"))}</legend>
              <label>
                <input
                  type="radio"
                  name="order-type"
                  value="delivery"
                  checked={orderType === "delivery"}
                  onChange={() => {
                    setOrderType("delivery");
                    hasInitializedDeliveryTime.current = false;
                    setPreferredTime("");
                    setManualDeliveryHour("19");
                    setManualDeliveryMinute("00");
                    setManualDeliveryReview(false);
                  }}
                />{ui(t("Kotiinkuljetus", "Home delivery"))}</label>
              <label>
                <input
                  type="radio"
                  name="order-type"
                  value="takeaway"
                  checked={orderType === "takeaway"}
                  onChange={() => {
                    setOrderType("takeaway");
                    hasInitializedDeliveryTime.current = false;
                    setPreferredTime("");
                    setManualDeliveryHour("19");
                    setManualDeliveryMinute("00");
                    setManualDeliveryReview(false);
                  }}
                />{ui(t("Nouto", "Takeaway / pickup"))}</label>
                {orderType === "delivery" && (
                  <div className="checkout-field">
                    <label htmlFor="delivery-address">{ui(t("Toimitusosoite *", "Delivery address *"))}</label>
                    <textarea
                      id="delivery-address"
                      autoComplete="street-address"
                      value={deliveryAddress}
                      onChange={(event) => {
                        setDeliveryAddress(event.target.value);
                        setManualDeliveryReview(false);
                      }}
                      placeholder={ui("")}
                      rows={3}
                      required
                    />
                    {customerToken && signedInCustomer && (
                      <>
                        <small className="checkout-address-note">
                          {ui(signedInCustomer.delivery_address
                            ? t("Tallennettu osoitteesi on täytetty valmiiksi. Käytämme tässä näkyvää osoitetta tähän toimitukseen.", "Your saved address is filled in. We'll use the address shown here for this delivery.")
                            : t("Toimitamme tilauksesi tähän osoitteeseen.", "We'll use this address to deliver your order."))}
                        </small>
                        {deliveryAddress.trim() && deliveryAddress.trim() !== String(signedInCustomer.delivery_address || "").trim() && (
                          <>
                            <small className="checkout-address-note">{ui(t("Käytä osoitetta vain tähän tilaukseen tai tallenna se oletusosoitteeksi alla.", "Use this address for this order only, or save it as your default below."))}</small>
                            <label className="checkout-save-address">
                              <input
                                type="checkbox"
                                checked={saveDeliveryAddress}
                                onChange={(event) => setSaveDeliveryAddress(event.target.checked)}
                              />
                              <span>{ui(t("Tallenna tämä oletustoimitusosoitteekseni tulevia tilauksia varten", "Save this as my default delivery address for future orders"))}</span>
                            </label>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
                </fieldset>
            <fieldset className="checkout-field">
              <legend>{ui(t("Miten haluat maksaa? *", "How would you like to pay? *"))}</legend>
              <label>
                <input
                  type="radio"
                  name="payment-method"
                  value="pay_on_delivery"
                  checked={paymentMethod === "pay_on_delivery"}
                  onChange={() => setPaymentMethod("pay_on_delivery")}
                />{ui(t("Maksa toimituksen tai noudon yhteydessä", "Pay on delivery or pickup"))}</label>
              <div className="checkout-digital-payments" role="group" aria-label={t("Verkkomaksutavat", "Online payment methods")}>
                <p className="checkout-payment-group-title">{ui(t("Maksa turvallisesti verkossa", "Pay online securely"))}</p>
                {[
                  ["card", t("Kortti", "Card"), t("Visa, Mastercard ja muut tuetut kortit", "Visa, Mastercard and other supported cards")],
                  ["mobilepay", "MobilePay", t("Hyväksy maksu MobilePay-sovelluksessa", "Approve payment in the MobilePay app")],
                  ["klarna", "Klarna", t("Saatavilla olevat maksutavat riippuvat Klarnan hyväksynnästä", "Available payment options depend on Klarna approval")],
                ].map(([method, title, description]) => (
                  <label className="checkout-payment-option" key={method}>
                    <input
                      type="radio"
                      name="online-payment-method"
                      disabled={deliveryPaymentRestricted}
                      value={method}
                      checked={paymentMethod === "stripe" && stripePaymentMethod === method}
                      onChange={() => {
                        setPaymentMethod("stripe");
                        setStripePaymentMethod(method);
                      }}
                    />
                    <span><strong>{ui(title)}</strong><small>{ui(description)}</small></span>
                  </label>
                ))}
              </div>
              {paymentMethod === "stripe" && stripePaymentMethod === "sepa_bank_transfer" && (
                <label className="checkout-bank-transfer-email" htmlFor="customer-email">{ui(t("Sähköposti tilisiirto-ohjeita varten *", "Email for transfer instructions *"))}<input
                    id="customer-email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={customerEmail}
                    onChange={(event) => setCustomerEmail(event.target.value)}
                    placeholder={ui("you@example.com")}
                    required
                  />
                  <small>{ui(t("Stripe lähettää maksuviitteen sähköpostitse. Tilauksesi odottaa maksua, kunnes tilisiirto saapuu.", "Stripe will email you the transfer reference. Your order stays pending until the transfer arrives."))}</small>
                </label>
              )}
            </fieldset>
              </div>
            </section>
            <section className="checkout-card checkout-card-schedule" aria-labelledby="checkout-schedule-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">03</span>
                <div><h3 id="checkout-schedule-title">{ui(t("Valitse tilauksen ajankohta", "Schedule your order"))}</h3></div>
              </header>
            <div className="schedule-date-time-row">
            <div className="checkout-field scheduled-order-date-field">
              <label htmlFor="preferred-order-date">{ui(t("Tilauspäivä", "Order date"))} *</label>
              <div className="scheduled-order-date-control">
                <span aria-hidden="true" className="scheduled-order-date-icon"></span>
                <input
                  id="preferred-order-date"
                  type="date"
                  min={earliestBookableDate}
                  value={preferredDate}
                  onChange={(event) => {
                    setPreferredDate(event.target.value);
                    setPreferredTime("");
                    setCheckoutError((current) => current === "Please select an available preferred delivery or pickup time." ? "" : current);
                    hasInitializedDeliveryTime.current = false;
                    setManualDeliveryHour("19");
                    setManualDeliveryMinute("00");
                  }}
                  required
                />
                <span className="scheduled-order-date-caption">
                  {ui(preferredDate === todayDateValue ? <>{ui(t("Tänään", "Today"))}</> : !selectedOrderDate ? t("Valitse päivä", "Select a date") : new Intl.DateTimeFormat(language === "fi" ? "fi-FI" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Helsinki" }).format(selectedOrderDate))}
                </span>
              </div>
              {selectedDateHolidayNotice ? (
                <div className="dd-checkout-holiday-blocked" role="alert">
                  <span className="dd-holiday-closed-pill">{selectedDateHolidayNotice.closedLabel}</span>
                  <span className="dd-holiday-cue">{selectedDateHolidayNotice.cue}</span>
                  <span>{selectedDateHolidayNotice.dateRange} · {selectedDateHolidayNotice.reopenLabel} {selectedDateHolidayNotice.reopenDate}</span>
                </div>
              ) : (
                <small>{ui(t("Valitse tämä tai tuleva päivä.", "Choose today or a future date."))}</small>
              )}
            </div>
            <div className="preferred-time-row">
              <div className="checkout-field">
                <label htmlFor="preferred-order-time">
                  {ui(orderType === "delivery" ? t("Toivottu toimitusaika", "Preferred delivery time") : t("Toivottu noutoaika", "Preferred pickup time"))} *
                </label>
                {true ? (
                  <>
                    <div className="delivery-time-entry">
                      <div className="delivery-manual-time" id="preferred-order-time">
                        <select
                          aria-label={t("Toimitustunti", "Delivery hour")}
                          value={manualHourValue}
                          onChange={(event) => {
                            const hour = event.target.value;
                            const nextMinute = getMinutesForDeliveryHour(Number(hour), deliveryTimeRanges)[0];
                            const minute = Number.isFinite(nextMinute) ? String(nextMinute).padStart(2, "0") : "";
                            setCheckoutError((current) => current === "Please select an available preferred delivery or pickup time." ? "" : current);
                            setManualDeliveryHour(hour);
                            setManualDeliveryMinute(minute);
                            setPreferredTime(minute ? `${hour}:${minute}` : "");
                          }}
                          required
                          disabled={!deliveryHours.length}
                        >
                          {!deliveryHours.length && <option value="">{ui(t("Ei saatavilla", "Unavailable"))}</option>}
                          {deliveryHours.map((hour) => <option key={hour} value={String(hour).padStart(2, "0")}>{ui(String(hour).padStart(2, "0"))}</option>)}
                        </select>
                        <span className="delivery-time-unit" aria-hidden="true">{ui("HRS")}</span>
                        <span aria-hidden="true">:</span>
                        <select
                          aria-label={t("Toimitusminuutti", "Delivery minute")}
                          value={manualDeliveryMinute}
                          disabled={!getMinutesForDeliveryHour(Number(manualHourValue), deliveryTimeRanges).length}
                          onChange={(event) => {
                            const minute = event.target.value;
                            setCheckoutError((current) => current === "Please select an available preferred delivery or pickup time." ? "" : current);
                            setManualDeliveryMinute(minute);
                            setPreferredTime(minute ? `${manualHourValue}:${minute}` : "");
                          }}
                          required
                        >
                          {!getMinutesForDeliveryHour(Number(manualHourValue), deliveryTimeRanges).length && <option value="">{ui(t("Ei saatavilla", "Unavailable"))}</option>}
                          {getMinutesForDeliveryHour(Number(manualHourValue), deliveryTimeRanges).map((minute) => {
                            const formattedMinute = String(minute).padStart(2, "0");
                            return <option key={formattedMinute} value={formattedMinute}>{ui(formattedMinute)}</option>;
                          })}
                        </select>
                        <span className="delivery-time-unit" aria-hidden="true">{ui("MIN")}</span>
                      </div>
                      <button
                        type="button"
                        className="delivery-time-picker-trigger"
                        aria-label={t("Valitse toimitusaika kellosta", "Choose delivery time using the clock")}
                        aria-haspopup="dialog"
                        aria-expanded={deliveryTimePickerOpen}
                        disabled={!deliveryHours.length}
                        onClick={openDeliveryTimePicker}
                      >
                        <span aria-hidden="true">◷</span>
                        <span>{ui(t("Kello", "Clock"))}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <select
                    id="preferred-order-time"
                    value={preferredTime}
                    onChange={(event) => {
                      setPreferredTime(event.target.value);
                      setCheckoutError((current) => current === "Please select an available preferred delivery or pickup time." ? "" : current);
                    }}
                    required
                  >
                    <option value="">{ui(t("Valitse aika", "Choose a time / Valitse aika"))}</option>
                    {preferredTimeSlots.map((time) => <option key={time} value={time}>{ui(time)}</option>)}
                  </select>
                )}
              </div>
            </div>
            </div>
            <aside className="today-hours-card" role="complementary" aria-label={ui(t("Tämän päivän aukioloajat", "Opening hours today"))} aria-live="polite">
              <strong>{ui(t("Valitun päivän aukioloajat", "Opening hours for selected date"))}</strong>
              <span>{ui(hoursLoading ? "Ladataan… / Loading…" : selectedDateOpeningHours ? formatOpeningPeriods(selectedDateOpeningHours || {}) : t("Ei saatavilla", "Unavailable"))}</span>
            </aside>
            <aside className="preparation-time-note" role="complementary" aria-label={ui("Fresh preparation notice")}>
              <span>{ui(t("Toimitusaika voi vaihdella tilausjonon mukaan. Jos aika muuttuu, ilmoitamme siitä ennen ruoan valmistamista. Jos uusi aika ei sovi, voit peruuttaa tilauksesi ja saada täyden hyvityksen.", "The delivery time may vary depending on the order queue. If it changes, we\u2019ll let you know before preparing your order. If the new time doesn\u2019t suit you, you may cancel your order for a full refund."))}</span>
            </aside>
            </section>
            {deliveryTimePickerOpen && (
              <div className="delivery-time-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeliveryTimePickerOpen(false); }}>
                <ModalDialog onClose={() => setDeliveryTimePickerOpen(false)} className="delivery-time-picker"   aria-labelledby="delivery-time-picker-title" >
                  <button type="button" className="delivery-time-picker-close" aria-label={ui("Close time picker")} onClick={() => setDeliveryTimePickerOpen(false)}>{ui("×")}</button>
                  <span className="eyebrow">{ui("HOME DELIVERY ·")}{ui(formatOpeningPeriods(selectedDateOpeningHours || {}))}</span>
                  <h2 id="delivery-time-picker-title">{ui(t("Valitse toimitusaika", "Choose a delivery time"))}</h2>
                  <div className="delivery-time-picker-tabs" aria-label={ui("Time selection steps")}>
                    <button type="button" className={deliveryTimePickerStep === "hour" ? "active" : ""} onClick={() => setDeliveryTimePickerStep("hour")}>1 · {ui(t("Tunti", "Hour"))}</button>
                    <button type="button" className={deliveryTimePickerStep === "minute" ? "active" : ""} disabled={deliveryTimePickerStep === "hour"} onClick={() => setDeliveryTimePickerStep("minute")}>2 · {ui(t("Minuutti", "Minute"))}</button>
                  </div>
                  {deliveryTimePickerStep === "hour" ? (
                    <div className="delivery-hour-dial" aria-label={ui("Choose delivery hour")}>
                      {deliveryHours.map((hour, index) => {
                        const angle = (index / deliveryHours.length) * Math.PI * 2;
                        const minute = getMinutesForDeliveryHour(hour, deliveryTimeRanges)[0] ?? 0;
                        return <button key={hour} type="button" style={{ left: `calc(50% + ${Math.sin(angle) * 104}px)`, top: `calc(50% - ${Math.cos(angle) * 104}px)` }} className={draftDeliveryHour === hour ? "active" : ""} onClick={() => { setDraftDeliveryHour(hour); setDraftDeliveryMinute(minute); setDeliveryTimePickerStep("minute"); }}>{ui(String(hour).padStart(2, "0"))}:00</button>;
                      })}
                      <div className="delivery-time-dial-center"><strong>{ui(String(draftDeliveryHour).padStart(2, "0"))}:{ui(String(draftDeliveryMinute).padStart(2, "0"))}</strong></div>
                    </div>
                  ) : (
                    <div
                      ref={minuteDialRef}
                      className={`delivery-minute-dial${getMinutesForDeliveryHour(draftDeliveryHour, deliveryTimeRanges).length === 1 ? " locked" : ""}`}
                      role="slider"
                      aria-label={ui("Choose delivery minute")}
                      aria-valuemin={getMinutesForDeliveryHour(draftDeliveryHour, deliveryTimeRanges)[0] ?? 0}
                      aria-valuemax={getMinutesForDeliveryHour(draftDeliveryHour, deliveryTimeRanges).at(-1) ?? 0}
                      aria-valuenow={draftDeliveryMinute}
                      aria-valuetext={`${String(draftDeliveryHour).padStart(2, "0")}:${String(draftDeliveryMinute).padStart(2, "0")}`}
                      tabIndex="0"
                      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); updateDeliveryMinuteFromPointer(event); }}
                      onPointerMove={(event) => { if (event.buttons === 1) updateDeliveryMinuteFromPointer(event); }}
                      onKeyDown={(event) => {
                        const availableMinutes = getMinutesForDeliveryHour(draftDeliveryHour, deliveryTimeRanges);
                        if (event.key === "ArrowRight" || event.key === "ArrowUp") { event.preventDefault(); setDraftDeliveryMinute((minute) => availableMinutes[(availableMinutes.indexOf(minute) + 1 + availableMinutes.length) % availableMinutes.length] ?? minute); }
                        if (event.key === "ArrowLeft" || event.key === "ArrowDown") { event.preventDefault(); setDraftDeliveryMinute((minute) => availableMinutes[(availableMinutes.indexOf(minute) - 1 + availableMinutes.length) % availableMinutes.length] ?? minute); }
                      }}
                    >
                      {ui(Array.from({ length: 12 }, (_, index) => {
                        const angle = index * Math.PI / 6;
                        return <span key={index} className="delivery-minute-mark" style={{ left: `calc(50% + ${Math.sin(angle) * 104}px)`, top: `calc(50% - ${Math.cos(angle) * 104}px)` }}>{ui(String(index * 5).padStart(2, "0"))}</span>;
                      }))}
                      <span className="delivery-minute-hand" style={{ "--hand-angle": `${draftDeliveryMinute * 6}deg` }} />
                      <span className="delivery-minute-center"><strong>{ui(String(draftDeliveryHour).padStart(2, "0"))}:{ui(String(draftDeliveryMinute).padStart(2, "0"))}</strong></span>
                    </div>
                  )}
                  <div className="delivery-time-picker-actions">
                    {deliveryTimePickerStep === "minute" && <button type="button" className="button button-outline" onClick={() => setDeliveryTimePickerStep("hour")}>{ui(t("Vaihda tunti", "Change hour"))}</button>}
                    <button type="button" className="button button-primary" disabled={deliveryTimePickerStep !== "minute"} onClick={applyDeliveryTime}>{ui(t("Käytä tätä aikaa", "Use this time"))}</button>
                  </div>
                </ModalDialog>
              </div>
            )}
            <section className="checkout-card checkout-card-notes" aria-labelledby="checkout-notes-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">04</span>
                <div><h3 id="checkout-notes-title">{ui(t("Allergiatiedot (jos on)", "Allergy details (if any)"))}</h3></div>
              </header>
              {cart.some((cartItem) => choiceRuleFor(cartItem)) && (
                <div className="checkout-item-choices">
                  {cart.filter((cartItem) => choiceRuleFor(cartItem)).map((cartItem) => (
                    <div key={cartItem.item_id} className="checkout-item-choice">
                      <strong>{ui(localizedLines(cartItem.item_name)[0] || cartItem.item_name)}</strong>
                      {renderItemChoiceSelect(cartItem, "checkout-choice-")}
                    </div>
                  ))}
                </div>
              )}
              <div className="checkout-field">
                <textarea
                  id="customer-notes"
                  value={customerNotes}
                  onChange={(event) => setCustomerNotes(event.target.value)}
                  placeholder={t("Kerro ruoka-allergioista tai erityisruokavaliosta", "Tell us about any food allergies or dietary needs")}
                  rows={2}
                />
              </div>
            </section>
            {ui(orderPriceSummary)}
            <p className="privacy-inline-link"><Link to="/privacy-ordering" target="_blank" rel="noopener noreferrer">{t("Tietosuoja ja tilaaminen", "Privacy & ordering")}</Link></p>
            <div className="checkout-form-actions">
  <button type="button" className="add-to-cart-btn" onClick={() => prepareOrderReview()} disabled={deliveryQuoteLoading}>
    {ui(deliveryQuoteLoading ? t("Lasketaan toimitusmaksua…", "Calculating delivery charge…") : t("Tarkista tilauksen tiedot", "Review order details"))}
  </button>
  <button type="button" className="add-to-cart-btn button-secondary" onClick={() => { setCheckoutOpen(false); setCheckoutError(""); }}>{ui(t("Takaisin ostoskoriin", "Back to cart"))}</button>
</div>
          </form>
          )}
          {showDeliveryReviewPrompt && !isReviewingOrder && (
            <div className="delivery-review-overlay" role="presentation">
              <ModalDialog onClose={() => setShowDeliveryReviewPrompt(false)} className="delivery-review-dialog"   aria-labelledby="delivery-review-title">
                <h2 id="delivery-review-title">{t("Toimitusmaksua ei voitu laskea", "Delivery charge couldn't be calculated")}</h2>
                <p>{t("Tarkista tai muokkaa osoitettasi. Voit myös arvioida toimitusmaksun hinnastostamme.", "Please check or edit your address. You can also view our delivery rates to estimate the charge.")}</p>
                <p>{t("Voit silti tilata ja maksaa toimitettaessa. Toimitusmaksu lisätään ruokien hintaan ja maksetaan toimituksen yhteydessä.", "You can still place your order using Pay on delivery. The delivery fee will be added to your food total and paid on delivery.")}</p>
                <p>{t("Kysyttävää toimitusmaksuista?", "Questions about delivery charges?")} <a href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">{t("Ota yhteyttä kotikeittiöömme", "Contact our home kitchen")}</a>.</p>
                <details><summary>{t("Katso toimitushinnasto", "View delivery rates")}</summary>
                <p className="delivery-review-instructions">{ui("Please check the road distance from")}<strong>{ui("Lidl Store, Pateniemi")}</strong>{ui("to your delivery address in")}{ui(" ")}
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent("Lidl Store, Pateniemi, Oulu, Finland")}&destination=${encodeURIComponent(deliveryAddress)}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                  >{ui("Google Maps")}</a>{ui(" ")}{ui("and check your delivery charge below.")}</p>
                <h3>{ui(t("Toimitusmaksun perusteet", "Delivery charge criteria"))}</h3>
                <ul>
                  <li>{ui("Food orders over €75: free delivery within 15 km.")}</li>
                  <li>{ui("Otherwise, up to 3 km: €2 for food orders under €15; free for €15 or more.")}</li>
                  <li>{ui("Over 3 km and up to 7 km: €3.50.")}</li>
                  <li>{ui("Over 7 km and up to 15 km: €6.")}</li>
                  <li>{ui("Over 15 km: outside the standard delivery area; contact the restaurant to confirm availability.")}</li>
                </ul>
                </details>
                <div className="delivery-review-actions">
                  <button type="button" className="add-to-cart-btn" onClick={() => {setShowDeliveryReviewPrompt(false);setManualDeliveryReview(false);requestAnimationFrame(()=>document.getElementById("delivery-address")?.focus());}}>{ui(t("Muokkaa osoitetta", "Edit address"))}</button>
                  <button type="button" className="add-to-cart-btn" onClick={() => {
                    if (!isPreferredTimeValid(checkoutPreferredTime)) {
                      setShowDeliveryReviewPrompt(false);
                      setCheckoutError("Please select an available preferred delivery or pickup time.");
                      return;
                    }
                    setReviewedTime(checkoutPreferredTime);
                    setManualDeliveryReview(true);
                    setPaymentMethod("pay_on_delivery");
                    setShowDeliveryReviewPrompt(false);
                    setCheckoutError("");
                    if (reportMissingItemChoice()) return;
                    setIsReviewingOrder(true);
                  }}>{t("Jatka ja maksa toimitettaessa", "Continue with Pay on delivery")}</button>
                </div>
              </ModalDialog>
            </div>
          )}
{isReviewingOrder && (
  <div className="checkout-review">
    <h3 ref={reviewHeadingRef} tabIndex={-1}>{ui(t("Tarkista tilauksesi", "Review Your Order"))}</h3>
    <section className="checkout-review-details" aria-labelledby="checkout-review-details-title">
      <h4 id="checkout-review-details-title">{ui(t("Tilauksen tiedot", "Order information"))}</h4>
      <dl className="checkout-review-details-grid">
        <div><dt>{ui(t("Asiakas", "Customer"))}</dt><dd>{ui(customerName)}</dd></div>
        <div><dt>{ui(t("Puhelin", "Phone"))}</dt><dd>{ui(customerPhone)}</dd></div>
        <div><dt>{ui(t("Tilaustapa", "Order type"))}</dt><dd>{ui(orderType === "delivery" ? t("Kotiinkuljetus", "Home delivery") : t("Nouto", "Takeaway / pickup"))}</dd></div>
        <div><dt>{ui(t("Maksutapa", "Payment"))}</dt><dd>{ui(paymentMethod === "stripe" ? `Online · ${{ card: t("Kortti", "Card"), mobilepay: "MobilePay", klarna: "Klarna", sepa_bank_transfer: t("SEPA-tilisiirto", "SEPA bank transfer") }[stripePaymentMethod]}` : t("Maksa toimituksen tai noudon yhteydessä", "Pay on delivery or pickup"))}</dd></div>
        {orderType === "delivery" && <div className="checkout-review-address"><dt>{ui(t("Toimitusosoite", "Delivery address"))}</dt><dd>{ui(deliveryAddress)}</dd></div>}
        <div>
          <dt>{ui(orderType === "delivery" ? t("Toimituspäivä ja -aika", "Delivery date and time") : t("Noutopäivä ja -aika", "Pickup date and time"))}</dt>
          <dd>{ui(!selectedOrderDate ? t("Valitse päivä", "Select a date") : new Intl.DateTimeFormat(language === "fi" ? "fi-FI" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Helsinki" }).format(selectedOrderDate))} · {ui(checkoutPreferredTime)}</dd>
        </div>
      </dl>
    </section>
    <section className="checkout-review-items" aria-labelledby="checkout-review-items-title">
      <div className="checkout-review-items-heading">
        <h4 id="checkout-review-items-title">{ui(t("Tilauksesi tuotteet", "Items in your order"))}</h4>
        <span>{ui(cart.reduce((count, item) => count + Number(item.quantity || 0), 0))} {ui(t("tuotetta", "items"))}</span>
      </div>
      <div className="checkout-review-items-list">
        {cart.map((item) => {
          const itemLines = localizedLines(item.item_name);
          const quantity = Number(item.quantity) || 0;
          const unitPrice = Number(item.price_eur) || 0;
          return (
            <article className="checkout-review-item" key={item.item_id}>
              <div className="checkout-review-item-name">
                {itemLines.map((line, index) => (
                  <span className={index === 0 ? "checkout-review-item-primary" : "checkout-review-item-secondary"} key={`${item.item_id}-${index}`}>
                    {ui(line)}{ui(index === 0 && item.display_code ? ` (${item.display_code})` : "")}
                  </span>
                ))}
              </div>
              <div className="checkout-review-item-meta">
                <span className="checkout-review-item-quantity">{ui(t("Määrä", "Qty"))} {ui(quantity)}</span>
                {itemChoices[item.item_id] && <span className="checkout-review-item-choice">{itemChoices[item.item_id]}</span>}
                <span>{ui(euro.format(unitPrice))} / {ui(t("kpl", "each"))}</span>
              </div>
              <strong className="checkout-review-item-total">{ui(euro.format(unitPrice * quantity))}</strong>
            </article>
          );
        })}
      </div>
    </section>
    {customerToken && (checkoutOffer?.surpriseRewards?.length > 0 || checkoutOffer?.birthdayPercent > 0 || checkoutOffer?.signupPercent > 0) && (
      <label className="checkout-surprise-reward">{ui(t("Valitse tarjous tälle tilaukselle", "Choose an offer for this order"))}<select value={selectedSurpriseRewardId} onChange={(event) => {
          setSelectedSurpriseRewardId(event.target.value);
          saveSelectedCustomerRewardId(checkoutOffer?.customerId, event.target.value);
        }}>
          <option value="none">{ui(t("Ei tarjousta", "No offer"))}</option>
          {checkoutOffer.birthdayPercent > 0 && <option value="birthday">{ui("Birthday-week offer ·")}{ui(checkoutOffer.birthdayPercent)}{ui("% off food")}</option>}
          {checkoutOffer.signupPercent > 0 && <option value="signup">{ui("Sign-up offer ·")}{ui(checkoutOffer.signupPercent)}{ui("% off food")}</option>}
          {checkoutOffer.surpriseRewards.map((reward) => (
            <option key={reward.reward_id} value={reward.reward_id}>
              {ui(reward.reward_type === "percent" ? `${Number(reward.reward_value)}% off food` : `Free ${reward.addon_item_name || "add-on dish"}`)}{ui("· expires")}{ui(new Date(reward.expires_at).toLocaleDateString("en-GB"))}
            </option>
          ))}
        </select>
      </label>
    )}
    {ui(orderPriceSummary)}
    <div className="checkout-actions">
      <button
        type="button"
        className="add-to-cart-btn"
        onClick={confirmOrder}
        disabled={isSubmittingOrder || Boolean(customerToken && !reviewedOffer)}
      >
        {ui(t("Jatka tilauksen vahvistamiseen", "Continue to confirm your order"))}
      </button>
      <button
        type="button"
        className="add-to-cart-btn"
        onClick={() => {
          setIsReviewingOrder(false);
          setCheckoutError("");
        }}
      >{ui(t("Takaisin kassalle", "Back to Checkout"))}</button>
    </div>
  </div>
)}
        </section>
      )}
    
      {showDirectDeliveryModal && (
        <div
          className="dd-direct-delivery-backdrop"
          role="presentation"
          onClick={() => setShowDirectDeliveryModal(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setShowDirectDeliveryModal(false);
          }}
        >
          <div
            className="dd-direct-delivery-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dd-direct-delivery-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="dd-direct-delivery-close"
              aria-label={t("Sulje", "Close")}
              onClick={() => setShowDirectDeliveryModal(false)}
            >
              ×
            </button>
            <span className="dd-direct-delivery-eyebrow">
              {t("DESI DAWAT · SUORA TOIMITUS", "DESI DAWAT · DIRECT DELIVERY")}
            </span>
            <h2 id="dd-direct-delivery-title" className="dd-direct-delivery-title">
              {t("🍛 Keittiöstämme suoraan kotiovellesi", "🍛 From Our Kitchen to Your Doorstep")}
            </h2>
            <div className="dd-direct-delivery-body">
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
            <div className="dd-direct-delivery-actions">
              <button
                type="button"
                className="dd-direct-delivery-ok"
                onClick={() => setShowDirectDeliveryModal(false)}
              >
                {t("Selvä", "Got it")}
              </button>
            </div>
          </div>
        </div>
      )}
</>
  );
}
