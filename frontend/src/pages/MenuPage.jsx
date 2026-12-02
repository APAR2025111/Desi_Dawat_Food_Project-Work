import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getMenu, getAllergens, getOpeningHours, getDeliveryQuote, getCustomerSession, getCustomerSurpriseRewards, submitOrder, resolveImageUrl } from "../api.js";
import { validateCheckoutDetails } from "../utils/checkoutValidation.js";
import { getPreferredTimeSlots } from "../utils/preferredTime.js";
import { getBilingualMenuLines } from "../utils/bilingualMenuText.js";
import { getSelectedCustomerRewardId, saveSelectedCustomerRewardId } from "../utils/customerRewardSelection.js";
import { useCustomerAccount } from "../CustomerAccount.jsx";
const Food3DExperience = lazy(() => import("../components/Food3DExperience.jsx"));
const euro = new Intl.NumberFormat("fi-FI", {
  style: "currency",
  currency: "EUR",
});

// Keep allergen disclosures available if a deployment has not applied the catalog migration yet.
const fallbackAllergens = [
  ["A1", "Gluteenia sisältävät viljat", "Cereals containing gluten", "A1-gluten-cereals.png"],
  ["A2", "Maapähkinät ja maapähkinätuotteet", "Peanuts and peanut products", "A2-peanuts.png"],
  ["A3", "Soijapavut ja soijapaputuotteet", "Soybeans and soybean products", "A3-soybeans.png"],
  ["A4", "Maito ja maitotuotteet (laktoosi mukaan lukien)", "Milk and milk products (including lactose)", "A4-milk.png"],
  ["A5", "Pähkinät ja pähkinätuotteet", "Nuts and nut products", "A5-nuts.png"],
  ["A6", "Sinappi ja sinappituotteet", "Mustard and mustard products", "A6-mustard.png"],
  ["A7", "Selleri ja sellerituotteet", "Celery and celery products", "A7-celery.png"],
  ["A8", "Seesaminsiemenet ja seesaminsiementuotteet", "Sesame seeds and sesame seed products", "A8-sesame.png"],
  ["A9", "Rikkidioksidi ja sulfiitit", "Sulphur dioxide and sulphites", "A9-sulphites.png"],
  ["A10", "Lupiinit ja lupiinituotteet", "Lupin and lupin products", "A10-lupin.png"],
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

function getOpeningHoursForDate(hours, dateValue) {
  if (!dateValue) return null;
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Helsinki",
    weekday: "short",
  }).format(new Date(`${dateValue}T12:00:00Z`)).toLowerCase();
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
    end: Math.min(period.end + (period.end === finalClosingTime ? 30 : 0), 23 * 60 + 59),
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

export default function MenuPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { state } = location;
  const { customer: signedInCustomer } = useCustomerAccount();
  const [items, setItems] = useState([]);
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
  const [checkoutError, setCheckoutError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isReviewingOrder, setIsReviewingOrder] = useState(false);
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
    if (!searchOverlayOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    searchOverlayInputRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSearchOverlayOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      document.querySelector(".nav-search-trigger")?.focus();
    };
  }, [searchOverlayOpen]);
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
  const [openingHours, setOpeningHours] = useState([]);
  const [hoursLoading, setHoursLoading] = useState(true);
  const hasInitializedDeliveryTime = useRef(false);
  const openingHoursRows = useMemo(() => buildOpeningHoursRows(openingHours), [openingHours]);
  const todayDateValue = getHelsinkiDateInputValue();
  const selectedDateOpeningHours = useMemo(() => getOpeningHoursForDate(openingHours, preferredDate), [openingHours, preferredDate]);
  const preferredTimeSlots = useMemo(() => {
    const slots = getPreferredTimeSlots(selectedDateOpeningHours);
    if (preferredDate !== todayDateValue) return slots;
    const nowParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(scheduleNow);
    const currentMinutes = Number(nowParts.find((part) => part.type === "hour")?.value) * 60
      + Number(nowParts.find((part) => part.type === "minute")?.value)
      + Number(nowParts.find((part) => part.type === "second")?.value) / 60;
    return slots.filter((time) => parseClockMinutes(time) >= Math.ceil(currentMinutes));
  }, [selectedDateOpeningHours, preferredDate, todayDateValue, scheduleNow]);
  const deliveryTimeRanges = useMemo(() => {
    const ranges = getDeliveryTimeRanges(selectedDateOpeningHours);
    if (preferredDate !== todayDateValue) return ranges;
    const nowParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(scheduleNow);
    const currentMinutes = Number(nowParts.find((part) => part.type === "hour")?.value) * 60
      + Number(nowParts.find((part) => part.type === "minute")?.value)
      + Number(nowParts.find((part) => part.type === "second")?.value) / 60;
    const earliestAvailable = Math.ceil(currentMinutes);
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
  const checkoutPreferredTime = orderType === "delivery"
    ? (manualHourValue && /^\d{1,2}$/.test(String(manualDeliveryMinute)) && Number(manualDeliveryMinute) <= 59
      ? `${String(manualHourValue).padStart(2, "0")}:${String(Number(manualDeliveryMinute)).padStart(2, "0")}`
      : "")
    : preferredTime;
  const isPreferredTimeValid = (time) => {
    if (!/^\d{2}:\d{2}$/.test(time)) return false;
    const inOpeningHours = orderType === "delivery"
      ? isTimeWithinDeliveryHours(time, deliveryTimeRanges)
      : preferredTimeSlots.includes(time);
    if (!inOpeningHours) return false;
    if (preferredDate === todayDateValue) {
      const nowParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
      }).formatToParts(scheduleNow);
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
    if (orderType !== "delivery") {
      const firstPickupTime = preferredTimeSlots[0];
      if (!firstPickupTime) return;
      setPreferredTime(firstPickupTime);
      hasInitializedDeliveryTime.current = true;
      return;
    }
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
    if (orderType !== "delivery" || hoursLoading || !deliveryHours.length) return;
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
  }, [deliveryHours, deliveryTimeRanges, hoursLoading, manualDeliveryMinute, manualHourValue, orderType]);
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
  const categories = useMemo(
    () => [
      "All",
      ...new Set(
        items.map((item) => item.main_category).filter(Boolean)
      ),
    ],
    [items]
  );
  // Search and category filtering.
  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filteredItems = items.filter((item) => {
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
  }, [items, search, category]);
  const searchResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return items.filter((item) => [item.item_name, item.main_category, item.subcategory, item.short_information]
      .some((value) => String(value || "").toLowerCase().includes(term)))
      .slice(0, 6);
  }, [items, search]);
  // Add a dish or increase its quantity.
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
      <h3 className="checkout-price-heading">Order summary</h3>
      <div className="checkout-price-row">
        <span>Food subtotal</span>
        <strong>{euro.format(cartTotal)}</strong>
      </div>
      {offerDiscount > 0 && (
        <div className="checkout-price-row">
          <span>{reviewedOffer.surpriseReward ? "Surprise reward" : reviewedOffer.birthday ? "Birthday-week offer" : "Sign-up offer"} ({reviewedOffer.percent}%)</span>
          <strong>−{euro.format(offerDiscount)}</strong>
        </div>
      )}
      {reviewedOffer?.surpriseReward?.reward_type === "addon" && (
        <div className="checkout-price-row"><span>Surprise reward · {reviewedOffer.surpriseReward.addon_item_name}</span><strong>Free</strong></div>
      )}
      {orderType === "delivery" ? deliveryQuote ? (
        <>
          <div className="checkout-price-row">
            <span>Estimated delivery charge</span>
            <strong>{euro.format(deliveryQuote.delivery_charge)}</strong>
          </div>
          <div className="checkout-price-row checkout-price-total">
            <span>Estimated total</span>
            <strong>{euro.format(Number(deliveryQuote.total_amount) - offerDiscount)}</strong>
          </div>
        </>
      ) : deliveryQuoteLoading ? (
        <p className="cart-note">Calculating estimated delivery charge…</p>
      ) : deliveryQuoteError ? (
        <>
          <div className="checkout-price-row">
            <span>Delivery charge</span>
            <strong>As applicable</strong>
          </div>
          <p className="checkout-delivery-fee-note">Please pay your applicable delivery fees at the time of pickup/delivery.</p>
        </>
      ) : (
        <p className="cart-note">Enter a complete delivery address to calculate the estimated charge automatically.</p>
      ) : (
        <>
          <div className="checkout-price-row">
            <span>Delivery charge</span>
            <strong>{euro.format(0)}</strong>
          </div>
          <div className="checkout-price-row checkout-price-total">
            <span>Estimated total</span>
            <strong>{euro.format(cartTotal - offerDiscount)}</strong>
          </div>
        </>
      )}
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
  const validationError = validateCheckoutDetails({
    name: customerName,
    phone: customerPhone,
    orderType,
    address: deliveryAddress,
  });
  if (validationError) return setCheckoutError(validationError);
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
  const validationError = validateCheckoutDetails({
    name: customerName,
    phone: customerPhone,
    orderType,
    address: deliveryAddress,
  });
  if (validationError) return setCheckoutError(validationError);
  if (!isPreferredTimeValid(time)) {
    return setCheckoutError("Please select an available preferred delivery or pickup time.");
  }

  if (orderType === "delivery" && manualDeliveryReview) {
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
  setIsReviewingOrder(true);
}
async function confirmOrder() {
  if (isSubmittingOrder || (customerToken && !reviewedOffer)) return;
  setCheckoutError("");
  setIsSubmittingOrder(true);
  try {
    const data = await submitOrder({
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
      customer_notes: customerNotes.trim(),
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
      orderType,
      paymentMethod,
      stripePaymentMethod: paymentMethod === "stripe" ? stripePaymentMethod : null,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      deliveryAddress: orderType === "delivery" ? deliveryAddress.trim() : "",
      preferredDate,
      preferredTime: checkoutPreferredTime,
      customerNotes: customerNotes.trim(),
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
    sessionStorage.setItem("desiDawatOrderConfirmation", JSON.stringify(confirmation));
    if (data.checkout_url) {
      window.location.assign(data.checkout_url);
      return;
    }
    sessionStorage.removeItem("desiDawatCart");
    setCart([]);
    window.location.href = `/order-confirmation?order=${data.order_id}`;
  } catch (error) {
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
        <section className="menu-search-dialog" role="dialog" aria-modal="true" aria-labelledby="menu-search-title">
          <div className="menu-search-brand-row">
            <div className="menu-search-brand">
              <img src="/images/LOGO.jpeg" alt="" />
              <div><strong id="menu-search-title">Desi Dawat</strong><span>Löydä suosikkisi / Find a favourite</span></div>
            </div>
            <button type="button" className="menu-search-close" aria-label="Sulje haku / Close search" onClick={() => setSearchOverlayOpen(false)}>×</button>
          </div>
          <label className="menu-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.8" cy="10.8" r="6.6" /><path d="m16 16 4.2 4.2" /></svg>
            <input ref={searchOverlayInputRef} aria-label="Etsi ruokia / Search dishes" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Etsi ruokia / Search dishes, breads and curries…" />
            {search && <button type="button" aria-label="Tyhjennä haku / Clear search" onClick={() => { setSearch(""); searchOverlayInputRef.current?.focus(); }}>×</button>}
          </label>
          {!search.trim() ? <p className="menu-search-hint">Hae annosta tai kategoriaa / Search by dish or category.</p> : searchResults.length ? (
            <div className="menu-search-results" role="listbox" aria-label="Hakua vastaavat annokset / Matching dishes">
              {searchResults.map((item) => <button type="button" role="option" aria-selected="false" key={item.item_id} onClick={() => selectSearchResult(item)}>
                <span><strong>{item.item_name}</strong><small>{item.main_category}{item.subcategory ? ` · ${item.subcategory}` : ""}</small></span>
                <b>{euro.format(Number(item.price_eur) || 0)}</b>
              </button>)}
            </div>
          ) : <p className="menu-search-hint">Annoksia ei löytynyt. Kokeile toista hakusanaa. / No dishes found. Try another search.</p>}
        </section>
      </div>}
      {!checkoutOpen && <>
      {/* Floating cart at the top-right. */}
      <button
        type="button"
        className="floating-cart"
        onClick={scrollToCart}
        aria-label={`Ostoskori / Cart: ${cartCount} tuotetta / items`}
      >
        <span className="floating-cart-label"><strong>Ostoskori ({cartCount})</strong><small lang="en">Cart</small></span>
        <span>{euro.format(cartTotal)}</span>
      </button>
      {/* Promotional banner. */}
      <section className="promo-banner">
        <div className="promo-main promo-bilingual">
          <div className="promo-info">
            <span className="promo-eyebrow">DESI DAWAT · OULU</span>
            <h1 className="promo-bilingual-title">
              Aitoa intialaista ruokaa
              <span lang="en">Authentic Indian food</span>
            </h1>
            <p className="promo-subtitle">
              <span>Tuoretta kasvisruokaa</span>
              <span lang="en">Fresh vegetarian food</span>
            </p>
            <div className="promo-direct-order-callout" aria-label="Order directly from our website">
              <span className="promo-direct-order-label">TILAA SUORAAN VERKKOSIVUILTAMME <small lang="en">ORDER DIRECTLY ON OUR WEBSITE</small></span>
              <span className="promo-direct-order-finnish" lang="fi">Keittiöstämme suoraan kotiovellesi</span>
              <strong lang="en">From Our Kitchen to Your Doorstep</strong>
            </div>
            <div className="promo-services">
              <div className="promo-service">
                <span className="promo-icon" aria-hidden="true">🚚</span>
                <span>
                  <strong>Kotiinkuljetus</strong>
                  <small lang="en">Home delivery</small>
                </span>
              </div>
              <div className="promo-service">
                <span className="promo-icon" aria-hidden="true">📍</span>
                <span>
                  <strong>Nouto</strong>
                  <small lang="en">Pickup</small>
                  <small className="promo-address-line">Pateniementie 59, 90800 Oulu</small>
                </span>
              </div>
            </div>
            <div className="promo-contact">
              <a className="promo-phone" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">
                WhatsApp · Soita / Call: +358 449803211
              </a>
              <p className="promo-address">
                ✉ Sähköposti / Email:{" "}
                <a href="mailto:desidawat.food@gmail.com">desidawat.food@gmail.com</a>
              </p>
            </div>
          </div>
        </div>
        <div className="promo-brand">
          <div className="promo-brand-identity">
            <img src="/images/LOGO.jpeg" alt="Desi Dawat Food and Catering logo" />
            <div className="promo-brand-copy">
              <h2>Desi Dawat</h2>
              <p>FOOD &amp; CATERING</p>
              <div className="promo-gold-line" />
              <p className="promo-brand-tagline"><span>Intialainen kasviskeittiö</span><small lang="en">Vegetarian Indian Kitchen</small></p>
            </div>
          </div>
          <div className="promo-brand-hours opening-hours-card" aria-label="Aukioloajat / Opening hours">
            <h3><span>Aukioloajat</span><small lang="en">Opening hours</small></h3>
            {hoursLoading ? (
              <p>Ladataan aukioloaikoja… / Loading opening hours…</p>
            ) : openingHoursRows.length > 0 ? (
              openingHoursRows.map((day) => (
                <div className="opening-hours-row" key={day.key}>
                  <span>
                    <strong>{day.day_fi}</strong>
                    <small lang="en">{day.day_en}</small>
                  </span>
                  <div className="opening-hours-sessions">
                    {day.periods.map((period) => (
                      <div key={`${period.label || day.key}-${period.time}`}>
                        {period.label && <strong>{period.label}: </strong>}{period.time}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p>Aukioloajat eivät ole juuri nyt saatavilla. / Opening hours are currently unavailable.</p>
            )}
          </div>
        </div>
      </section>
<section className="featured-dish-section" data-food-3d-enabled={featured3dEnabled && !systemPrefersReducedMotion ? "true" : "false"} aria-label="Esittelyssä olevat annokset / Featured dishes">
  <div className="featured-dish-shell">
    <div className="featured-dish-heading">
      <span className="eyebrow">MAKUJA DESI DAWATILTA / A TASTE OF DESI DAWAT</span>
      <h2><span>Herkullisia suosikkeja</span><small lang="en">Made to be savoured</small></h2>
    </div>
    {featuredSelection.length > 0 && (() => {
      const featured = featuredSelection[featuredIndex % featuredSelection.length];
      const image = resolveImageUrl(featured.image_url) || getDishImage(featured.item_name);
      const nameLines = getBilingualMenuLines(featured.item_name || "Today's special");
      const descriptionLines = getBilingualMenuLines(featured.short_information || "A much-loved vegetarian favourite, prepared fresh with aromatic spices.");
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
            {image ? <img src={image} alt={featured.item_name} className="featured-dish-image food-image-3d-image" /> : <div className="featured-dish-image-placeholder">Desi Dawat</div>}
            <span className="featured-dish-index">{String(featuredIndex + 1).padStart(2, "0")} / {String(featuredSelection.length).padStart(2, "0")}</span>
          </div>
          <div className="featured-dish-copy">
            <div className="featured-dish-title-block">
              <span className="featured-dish-kicker">{featured.subcategory || featured.main_category || "VEGETARIAN FAVOURITE"}</span>
              <h3 className={nameLines.join(" ").length > 48 ? "featured-dish-long-title" : ""}>{nameLines.map((line, index) => <span key={index}>{line}</span>)}</h3>
            </div>
            <div className="featured-dish-detail-block">
              <div className="featured-dish-description">{descriptionLines.map((line, index) => <p key={index}>{line}</p>)}</div>
              <div className="featured-dish-meta"><strong>{euro.format(Number(featured.price_eur) || 0)}</strong></div>
              <button type="button" className="add-to-cart-btn featured-dish-add" onClick={() => addToCart(featured)}><span>Lisää ostoskoriin</span><small lang="en">Add to cart</small></button>
            </div>
            <div className="featured-dish-controls">
              <button type="button" aria-label="Edellinen annos / Previous dish" onClick={() => setFeaturedIndex((index) => (index - 1 + featuredSelection.length) % featuredSelection.length)}>←</button>
              <button type="button" aria-label="Seuraava annos / Next dish" onClick={() => setFeaturedIndex((index) => (index + 1) % featuredSelection.length)}>→</button>
            </div>
          </div>
        </article>
      );
    })()}
  </div>
</section>
      {/* Menu. */}
      <section className="menu-section" id="menu">
        <div className="section-heading">
          <div>
            <span className="eyebrow">HUOLELLA VALMISTETTUA / MADE WITH CARE</span>
            <h2>Ruokalista / Menu</h2>
          </div>
          <span className="item-count">
            {loading ? "Ladataan ruokalistaa / Loading menu" : `${visibleItems.length} annosta / dishes`}
          </span>
        </div>
        <div className="menu-controls">
          <input
            aria-label="Hae ruokia / Search menu"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Hae annosta / Search dishes…"
          />
          <div className="category-list category-tiles" aria-label="Valitse ruokalistan kategoria / Choose a menu category">
            {categories.map((value) => (
              <button
                key={value}
                type="button"
                className={`category-chip category-tile ${
                  category === value ? "active" : ""
                }`}
                onClick={() => setCategory(value)}
              >
                <span>{value === "All" ? "All Dishes" : value}</span>
                <small>{value === "All" ? `${items.length} annosta / dishes` : `${items.filter((item) => item.main_category === value).length} annosta / dishes`}</small>
              </button>
            ))}
          </div>
        </div>
        {loading && (
          <div className="notice">
            Ladataan ruokalistaa… / Loading the menu…
          </div>
        )}
        {error && (
          <div className="notice error">
            <strong>Ruokalistan lataus epäonnistui / Could not load the menu.</strong>
            <br />
            {error}
            <br />
            Tarkista palvelinyhteys. / Check the backend server connection.
          </div>
        )}
        {!loading && !error && category && visibleItems.length === 0 && (
          <div className="notice">Hakua vastaavia annoksia ei löytynyt. / No dishes match your search.</div>
        )}
        <div className="menu-grid" data-food-3d-enabled={featured3dEnabled && !systemPrefersReducedMotion ? "true" : "false"}>
          {visibleItems.map((item) => {
            const imageUrl = resolveImageUrl(item.image_url) || getDishImage(item.item_name);
            const itemAllergenCodes = getMenuAllergenCodes(item, allergenCatalog);
            const bilingualNameLines = getBilingualMenuLines(item.item_name);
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
                    <img
                      className="dish-photo food-image-3d-image"
                      src={imageUrl}
                      alt={item.item_name}
                      loading="lazy"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                    {item.display_code && <span className="dish-number-badge" aria-label={`Menu item ${item.display_code}`}>{item.display_code}</span>}
                  </div>
                ) : (
                  <div className="dish-art">
                    {item.display_code && <span className="dish-number-badge" aria-label={`Menu item ${item.display_code}`}>{item.display_code}</span>}
                    <span>✦</span>
                    <b>
                      {item.item_name
                        ? item.item_name.slice(0, 1).toUpperCase()
                        : "D"}
                    </b>
                    <span>✦</span>
                  </div>
                )}
                <div className="menu-card-body">
              <div className="card-kicker">
                    {item.subcategory || item.main_category}
                  </div>
                  <div className="dish-title-row">
                    <h3>
                      {bilingualNameLines.map((line, index) => (
                        <span key={index} className="dish-name-line">
                          {line}
                          {index === bilingualNameLines.length - 1 && itemAllergenCodes.length > 0 && (
                            <span className="dish-allergen-links" aria-label="Allergen details">
                              {itemAllergenCodes.map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  className="dish-allergen-code-link"
                                  aria-label={`Show allergen details for ${code}`}
                                  title="View allergen information"
                                  onClick={() => setAllergenDialogCode(code)}
                                >
                                  {code}
                                </button>
                              ))}
                            </span>
                          )}
                        </span>
                      ))}
                    </h3>
                  </div>
                  <div className="menu-card-footer">
                    <strong className="price">{euro.format(Number(item.price_eur))}</strong>
                    <div className="menu-card-actions">
                      <button type="button" className="dish-details-button" onClick={() => setDetailsItem(item)}><span>Katso tiedot</span><small lang="en">View details</small></button>
                      <button
                        type="button"
                        className="add-to-cart-btn"
                        onClick={() => addToCart(item)}
                      >
                        <span>Lisää koriin</span><small lang="en">Add to cart</small>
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
          <section className="allergen-dialog" role="dialog" aria-modal="true" aria-labelledby="allergen-dialog-title">
            <button type="button" className="allergen-dialog-close" aria-label="Close allergen information" onClick={closeAllergenDialog}>×</button>
            <span className="allergen-dialog-eyebrow">DESI DAWAT · FOOD INFORMATION</span>
            <h2 id="allergen-dialog-title">{allergenDialogCode === "all" ? "Allergen guide / Allergeeniopas" : `Allergen ${allergenDialogCode}`}</h2>
            <p className="allergen-dialog-intro">Dish codes link to the allergen shown below. / Annoksen koodi avaa sitä vastaavan allergeenin.</p>
            <div className={`allergen-dialog-list ${allergenDialogCode === "all" ? "is-guide" : "is-detail"}`}>
              {allergenCatalog
                .filter((allergen) => allergenDialogCode === "all" || allergen.code === allergenDialogCode)
                .map((allergen) => (
                  <article className="allergen-dialog-item" key={allergen.code}>
                    <img src={allergen.symbol_path} alt={`${allergen.code} allergen symbol`} />
                    <div>
                      <strong>{allergen.code}</strong>
                      <p><span lang="fi">{allergen.name_fi}</span><span className="allergen-dialog-english" lang="en">{allergen.name_en}</span></p>
                    </div>
                  </article>
                ))}
            </div>
            {!allergenCatalog.length && <p className="allergen-dialog-error">Allergen information is not available right now.</p>}
            <p className="allergen-dialog-note">Please contact us before ordering if you have a food allergy. / Ilmoitathan ruoka-allergiasta ennen tilaamista.</p>
          </section>
        </div>
      )}
      {detailsItem && (
        <div className="dish-details-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsItem(null); }}>
          <section className="dish-details-dialog" role="dialog" aria-modal="true" aria-labelledby="dish-details-title">
            <button type="button" className="dish-details-close" aria-label="Close details" onClick={() => setDetailsItem(null)}>×</button>
            <span className="dish-details-kicker">{detailsItem.subcategory || detailsItem.main_category}</span>
            <h2 id="dish-details-title">{getBilingualMenuLines(detailsItem.item_name).map((line, index) => <span key={index}>{line}</span>)}</h2>
            <div className="dish-details-copy">{getBilingualMenuLines(detailsItem.short_information || "A delicious Indian vegetarian favourite.").map((line, index) => <p key={index}>{line}</p>)}</div>
            <div className="dish-details-footer"><strong>{euro.format(Number(detailsItem.price_eur))}</strong></div>
          </section>
        </div>
      )}
      {/* Keep cart content in the DOM, but hide it on review/payment steps to avoid repeating order details. */}
      <section className="cart-section" id="cart" hidden={checkoutOpen}>
        <div className="section-heading">
          <div>
            <span className="eyebrow">TILAUKSESI <small lang="en">YOUR ORDER</small></span>
            <h2>🛒 Ostoskori ({cartCount}) <small lang="en">Shopping cart</small></h2>
          </div>
        </div>
        {cart.length === 0 ? (
          <p>Ostoskorisi on tyhjä. Lisää herkullisia annoksia!<br /><small lang="en">Your cart is empty. Add some delicious dishes!</small></p>
        ) : (
          <>
            <div className="cart-items">
              {cart.map((item) => (
                <div className="cart-item" key={item.item_id}>
                  <div className="cart-item-info">
                    <strong>{getBilingualMenuLines(item.item_name).map((line, index) => <span key={index} style={{ display: "block" }}>{line}{index === 0 && item.display_code && <span className="dish-allergen-codes"> ({item.display_code})</span>}</span>)}</strong>
                    <span>
                      {euro.format(Number(item.price_eur))} / kpl <small lang="en">each</small>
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
                    <span>{item.quantity}</span>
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
                      Poista <small lang="en">Remove</small>
                    </button>
                  </div>
                  <strong>
                    {euro.format(Number(item.price_eur) * item.quantity)}
                  </strong>
                </div>
              ))}
            </div>
            <div className="cart-checkout-bar">
              <div className="cart-checkout-summary">
                <div className="cart-total">
                  <strong>Välisumma <small lang="en">Order subtotal</small></strong>
                  <strong>{euro.format(cartTotal)}</strong>
                </div>
                <p className="cart-note">
                  Toimitusmaksu lisätään tarvittaessa kassalla. <small lang="en">Any delivery charge will be added at checkout.</small>
                </p>
              </div>
              <button
                type="button"
                className="add-to-cart-btn cart-checkout-button"
                onClick={openCheckout}
              >
                Siirry kassalle <small lang="en">Continue to checkout</small>
              </button>
            </div>
            {checkoutError && (
              <p className="notice error" role="alert">
                {checkoutError}
              </p>
            )}
</>
        )}
      </section>
      {/* Checkout form. */}
      {checkoutOpen && (
      <section className="cart-section checkout-section" id="checkout">
          <ol className="checkout-progress" aria-label="Checkout progress">
            {[
              { label: "Details", index: 0 },
              { label: "Review", index: 1 },
            ].map((step) => {
              const activeStep = isReviewingOrder ? 1 : 0;
              const stepState = step.index === activeStep ? "current" : step.index < activeStep ? "complete" : "";
              return (
                <li className={stepState} key={step.label} aria-current={step.index === activeStep ? "step" : undefined}>
                  <span className="checkout-progress-number">{step.index + 1}</span>
                  <strong>{step.label}</strong>
                </li>
              );
            })}
          </ol>
          {checkoutError && <p className="notice error" role="alert">{checkoutError}</p>}
          {/* Hide the checkout heading on the review step while keeping checkout available. */}
          <div className="section-heading" hidden={isReviewingOrder}>
            <div>
              <span className="eyebrow">ALMOST THERE</span>
              <h2>Checkout</h2>
            </div>
          </div>
          {!isReviewingOrder && (
          <form onSubmit={handleCheckoutSubmit}>
            <section className="checkout-card" aria-labelledby="checkout-contact-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">01</span>
                <div><h3 id="checkout-contact-title">Contact details</h3></div>
              </header>
              <div className="checkout-fields-grid">
                <div className="checkout-field">
                  <label htmlFor="customer-name">Name *</label>
                  <input
                    id="customer-name"
                    type="text"
                    autoComplete="name"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Enter your name"
                    required
                  />
                </div>
                <div className="checkout-field">
                  <label htmlFor="customer-phone">Phone number *</label>
                  <input
                    id="customer-phone"
                    type="tel"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    placeholder="Enter your phone number"
                    required
                  />
                </div>
              </div>
            </section>
            <section className="checkout-card" aria-labelledby="checkout-options-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">02</span>
                <div><h3 id="checkout-options-title">Order options</h3></div>
              </header>
              <div className="checkout-choice-grid">
                <fieldset className="checkout-field checkout-receive-group">
              <legend>How would you like to receive your order? *</legend>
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
                />
                Home delivery
              </label>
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
                />
                Takeaway / pickup
              </label>
                {orderType === "delivery" && (
                  <div className="checkout-field">
                    <label htmlFor="delivery-address">Delivery address *</label>
                    <textarea
                      id="delivery-address"
                      autoComplete="street-address"
                      value={deliveryAddress}
                      onChange={(event) => {
                        setDeliveryAddress(event.target.value);
                        setManualDeliveryReview(false);
                      }}
                      placeholder=""
                      rows={3}
                      required
                    />
                    {customerToken && signedInCustomer && (
                      <>
                        <small className="checkout-address-note">
                          {signedInCustomer.delivery_address
                            ? "Your saved address is filled in. We'll use the address shown here for this delivery."
                            : "We'll use this address to deliver your order."}
                        </small>
                        {deliveryAddress.trim() && deliveryAddress.trim() !== String(signedInCustomer.delivery_address || "").trim() && (
                          <>
                            <small className="checkout-address-note">Use this address for this order only, or save it as your default below.</small>
                            <label className="checkout-save-address">
                              <input
                                type="checkbox"
                                checked={saveDeliveryAddress}
                                onChange={(event) => setSaveDeliveryAddress(event.target.checked)}
                              />
                              <span>Save this as my default delivery address for future orders</span>
                            </label>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
                </fieldset>
            <fieldset className="checkout-field">
              <legend>How would you like to pay? *</legend>
              <label>
                <input
                  type="radio"
                  name="payment-method"
                  value="pay_on_delivery"
                  checked={paymentMethod === "pay_on_delivery"}
                  onChange={() => setPaymentMethod("pay_on_delivery")}
                />
                Pay on delivery or pickup
              </label>
              <div className="checkout-digital-payments" role="group" aria-label="Online payment methods">
                <p className="checkout-payment-group-title">Pay online securely</p>
                {[
                  ["card", "Card", "Visa, Mastercard and other supported cards"],
                  ["mobilepay", "MobilePay", "Approve payment in the MobilePay app"],
                  ["klarna", "Klarna", "Available payment options depend on Klarna approval"],
                  ["sepa_bank_transfer", "SEPA bank transfer", "Stripe sends your transfer details by email"],
                ].map(([method, title, description]) => (
                  <label className="checkout-payment-option" key={method}>
                    <input
                      type="radio"
                      name="online-payment-method"
                      value={method}
                      checked={paymentMethod === "stripe" && stripePaymentMethod === method}
                      onChange={() => {
                        setPaymentMethod("stripe");
                        setStripePaymentMethod(method);
                      }}
                    />
                    <span><strong>{title}</strong><small>{description}</small></span>
                  </label>
                ))}
              </div>
              {paymentMethod === "stripe" && stripePaymentMethod === "sepa_bank_transfer" && (
                <label className="checkout-bank-transfer-email" htmlFor="customer-email">
                  Email for transfer instructions *
                  <input
                    id="customer-email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={customerEmail}
                    onChange={(event) => setCustomerEmail(event.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                  <small>Stripe will email you the transfer reference. Your order stays pending until the transfer arrives.</small>
                </label>
              )}
            </fieldset>
              </div>
            </section>
            <section className="checkout-card checkout-card-schedule" aria-labelledby="checkout-schedule-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">03</span>
                <div><h3 id="checkout-schedule-title">Schedule your order</h3></div>
              </header>
            <div className="schedule-date-time-row">
            <div className="checkout-field scheduled-order-date-field">
              <label htmlFor="preferred-order-date">Order date / {"Tilausp\u00e4iv\u00e4"} *</label>
              <div className="scheduled-order-date-control">
                <span aria-hidden="true" className="scheduled-order-date-icon"></span>
                <input
                  id="preferred-order-date"
                  type="date"
                  min={todayDateValue}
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
                  {preferredDate === todayDateValue ? <>Today / {"T\u00e4n\u00e4\u00e4n"}</> : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Helsinki" }).format(new Date(`${preferredDate}T12:00:00Z`))}
                </span>
              </div>
              <small>Choose today or a future date. / {"Valitse t\u00e4m\u00e4 tai tuleva p\u00e4iv\u00e4."}</small>
            </div>
            <div className="preferred-time-row">
              <div className="checkout-field">
                <label htmlFor="preferred-order-time">
                  {orderType === "delivery" ? "Preferred delivery time / Toivottu toimitusaika" : "Preferred pickup time / Toivottu noutoaika"} *
                </label>
                {orderType === "delivery" ? (
                  <>
                    <div className="delivery-time-entry">
                      <div className="delivery-manual-time" id="preferred-order-time">
                        <select
                          aria-label="Delivery hour"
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
                          {!deliveryHours.length && <option value="">Unavailable</option>}
                          {deliveryHours.map((hour) => <option key={hour} value={String(hour).padStart(2, "0")}>{String(hour).padStart(2, "0")}</option>)}
                        </select>
                        <span className="delivery-time-unit" aria-hidden="true">HRS</span>
                        <span aria-hidden="true">:</span>
                        <select
                          aria-label="Delivery minute"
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
                          {!getMinutesForDeliveryHour(Number(manualHourValue), deliveryTimeRanges).length && <option value="">Unavailable</option>}
                          {getMinutesForDeliveryHour(Number(manualHourValue), deliveryTimeRanges).map((minute) => {
                            const formattedMinute = String(minute).padStart(2, "0");
                            return <option key={formattedMinute} value={formattedMinute}>{formattedMinute}</option>;
                          })}
                        </select>
                        <span className="delivery-time-unit" aria-hidden="true">MIN</span>
                      </div>
                      <button
                        type="button"
                        className="delivery-time-picker-trigger"
                        aria-label="Choose delivery time using the clock"
                        aria-haspopup="dialog"
                        aria-expanded={deliveryTimePickerOpen}
                        disabled={!deliveryHours.length}
                        onClick={openDeliveryTimePicker}
                      >
                        <span aria-hidden="true">◷</span>
                        <span>Clock</span>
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
                    <option value="">Choose a time / Valitse aika</option>
                    {preferredTimeSlots.map((time) => <option key={time} value={time}>{time}</option>)}
                  </select>
                )}
              </div>
            </div>
            </div>
            <aside className="today-hours-card" aria-live="polite">
              <strong>Opening hours for selected date / {"Valitun p\u00e4iv\u00e4n aukioloajat"}</strong>
              <span>{hoursLoading ? "Ladataan… / Loading…" : selectedDateOpeningHours ? formatOpeningPeriods(selectedDateOpeningHours || {}) : "Ei saatavilla / Unavailable"}</span>
            </aside>
            <aside className="preparation-time-note" aria-label="Fresh preparation notice">
              <span>Toimitusaika voi vaihdella tilausjonon mukaan. Jos aika muuttuu, ilmoitamme siitä ennen ruoan valmistamista. Jos uusi aika ei sovi, voit peruuttaa tilauksesi ja saada täyden hyvityksen.</span>
              <span>The delivery time may vary depending on the order queue. If it changes, we’ll let you know before preparing your order. If the new time doesn’t suit you, you may cancel your order for a full refund.</span>
            </aside>
            </section>
            {deliveryTimePickerOpen && orderType === "delivery" && (
              <div className="delivery-time-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeliveryTimePickerOpen(false); }}>
                <section className="delivery-time-picker" role="dialog" aria-modal="true" aria-labelledby="delivery-time-picker-title" onKeyDown={(event) => { if (event.key === "Escape") setDeliveryTimePickerOpen(false); }}>
                  <button type="button" className="delivery-time-picker-close" aria-label="Close time picker" onClick={() => setDeliveryTimePickerOpen(false)}>×</button>
                  <span className="eyebrow">HOME DELIVERY · {formatOpeningPeriods(selectedDateOpeningHours || {})}</span>
                  <h2 id="delivery-time-picker-title">Choose a delivery time</h2>
                  <div className="delivery-time-picker-tabs" aria-label="Time selection steps">
                    <button type="button" className={deliveryTimePickerStep === "hour" ? "active" : ""} onClick={() => setDeliveryTimePickerStep("hour")}>1 · Hour</button>
                    <button type="button" className={deliveryTimePickerStep === "minute" ? "active" : ""} disabled={deliveryTimePickerStep === "hour"} onClick={() => setDeliveryTimePickerStep("minute")}>2 · Minute</button>
                  </div>
                  {deliveryTimePickerStep === "hour" ? (
                    <div className="delivery-hour-dial" aria-label="Choose delivery hour">
                      {deliveryHours.map((hour, index) => {
                        const angle = (index / deliveryHours.length) * Math.PI * 2;
                        const minute = getMinutesForDeliveryHour(hour, deliveryTimeRanges)[0] ?? 0;
                        return <button key={hour} type="button" style={{ left: `calc(50% + ${Math.sin(angle) * 104}px)`, top: `calc(50% - ${Math.cos(angle) * 104}px)` }} className={draftDeliveryHour === hour ? "active" : ""} onClick={() => { setDraftDeliveryHour(hour); setDraftDeliveryMinute(minute); setDeliveryTimePickerStep("minute"); }}>{String(hour).padStart(2, "0")}:00</button>;
                      })}
                      <div className="delivery-time-dial-center"><strong>{String(draftDeliveryHour).padStart(2, "0")}:{String(draftDeliveryMinute).padStart(2, "0")}</strong></div>
                    </div>
                  ) : (
                    <div
                      ref={minuteDialRef}
                      className={`delivery-minute-dial${getMinutesForDeliveryHour(draftDeliveryHour, deliveryTimeRanges).length === 1 ? " locked" : ""}`}
                      role="slider"
                      aria-label="Choose delivery minute"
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
                      {Array.from({ length: 12 }, (_, index) => {
                        const angle = index * Math.PI / 6;
                        return <span key={index} className="delivery-minute-mark" style={{ left: `calc(50% + ${Math.sin(angle) * 104}px)`, top: `calc(50% - ${Math.cos(angle) * 104}px)` }}>{String(index * 5).padStart(2, "0")}</span>;
                      })}
                      <span className="delivery-minute-hand" style={{ "--hand-angle": `${draftDeliveryMinute * 6}deg` }} />
                      <span className="delivery-minute-center"><strong>{String(draftDeliveryHour).padStart(2, "0")}:{String(draftDeliveryMinute).padStart(2, "0")}</strong></span>
                    </div>
                  )}
                  <div className="delivery-time-picker-actions">
                    {deliveryTimePickerStep === "minute" && <button type="button" className="button button-outline" onClick={() => setDeliveryTimePickerStep("hour")}>Change hour</button>}
                    <button type="button" className="button button-primary" disabled={deliveryTimePickerStep !== "minute"} onClick={applyDeliveryTime}>Use this time</button>
                  </div>
                </section>
              </div>
            )}
            <section className="checkout-card checkout-card-notes" aria-labelledby="checkout-notes-title">
              <header className="checkout-card-heading">
                <span className="checkout-card-step">04</span>
                <div><h3 id="checkout-notes-title">Allergy details (if any)</h3></div>
              </header>
              <div className="checkout-field">
                <textarea
                  id="customer-notes"
                  value={customerNotes}
                  onChange={(event) => setCustomerNotes(event.target.value)}
                  placeholder="Tell us about any food allergies or dietary needs"
                  rows={2}
                />
              </div>
            </section>
            {orderPriceSummary}
            <div className="checkout-form-actions">
  <button type="button" className="add-to-cart-btn" onClick={() => prepareOrderReview()} disabled={deliveryQuoteLoading}>
    {deliveryQuoteLoading ? "Calculating delivery charge." : "Review Order Details"}
  </button>
  <button type="button" className="add-to-cart-btn button-secondary" onClick={() => { setCheckoutOpen(false); setCheckoutError(""); }}>
    Back to Cart
  </button>
</div>
          </form>
          )}
          {showDeliveryReviewPrompt && !isReviewingOrder && (
            <div className="delivery-review-overlay" role="presentation">
              <section className="delivery-review-dialog" role="dialog" aria-modal="true" aria-labelledby="delivery-review-title">
                <h2 id="delivery-review-title">Address could not be verified</h2>
                <p className="delivery-review-instructions">
                  Please check the road distance from <strong>Lidl Store, Pateniemi</strong> to your delivery address in{" "}
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent("Lidl Store, Pateniemi, Oulu, Finland")}&destination=${encodeURIComponent(deliveryAddress)}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Google Maps
                  </a>{" "}
                  and check your delivery charge below.
                </p>
                <h3>Delivery charge criteria</h3>
                <ul>
                  <li>Food orders over €75: free delivery within 15 km.</li>
                  <li>Otherwise, up to 3 km: €2 for food orders under €15; free for €15 or more.</li>
                  <li>Over 3 km and up to 7 km: €3.50.</li>
                  <li>Over 7 km and up to 15 km: €6.</li>
                  <li>Over 15 km: outside the standard delivery area; contact the restaurant to confirm availability.</li>
                </ul>
                <div className="delivery-review-actions">
                  <button type="button" className="add-to-cart-btn" onClick={() => setShowDeliveryReviewPrompt(false)}>Edit address</button>
                  <button type="button" className="add-to-cart-btn" onClick={() => {
                    setManualDeliveryReview(true);
                    setShowDeliveryReviewPrompt(false);
                    setCheckoutError("");
                    setIsReviewingOrder(true);
                  }}>Continue with unverified address</button>
                </div>
              </section>
            </div>
          )}
{isReviewingOrder && (
  <div className="checkout-review">
    <h3>Review Your Order</h3>
    <section className="checkout-review-details" aria-labelledby="checkout-review-details-title">
      <h4 id="checkout-review-details-title">Order information</h4>
      <dl className="checkout-review-details-grid">
        <div><dt>Customer</dt><dd>{customerName}</dd></div>
        <div><dt>Phone</dt><dd>{customerPhone}</dd></div>
        <div><dt>Order type</dt><dd>{orderType === "delivery" ? "Home delivery" : "Takeaway / pickup"}</dd></div>
        <div><dt>Payment</dt><dd>{paymentMethod === "stripe" ? `Online · ${{ card: "Card", mobilepay: "MobilePay", klarna: "Klarna", sepa_bank_transfer: "SEPA bank transfer" }[stripePaymentMethod]}` : "Pay on delivery or pickup"}</dd></div>
        {orderType === "delivery" && <div className="checkout-review-address"><dt>Delivery address</dt><dd>{deliveryAddress}</dd></div>}
        <div>
          <dt>{orderType === "delivery" ? "Delivery date and time" : "Pickup date and time"}</dt>
          <dd>{new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Helsinki" }).format(new Date(`${preferredDate}T12:00:00Z`))} · {checkoutPreferredTime}</dd>
        </div>
      </dl>
    </section>
    <section className="checkout-review-items" aria-labelledby="checkout-review-items-title">
      <div className="checkout-review-items-heading">
        <h4 id="checkout-review-items-title">Items in your order</h4>
        <span>{cart.reduce((count, item) => count + Number(item.quantity || 0), 0)} items</span>
      </div>
      <div className="checkout-review-items-list">
        {cart.map((item) => {
          const itemLines = getBilingualMenuLines(item.item_name);
          const quantity = Number(item.quantity) || 0;
          const unitPrice = Number(item.price_eur) || 0;
          return (
            <article className="checkout-review-item" key={item.item_id}>
              <div className="checkout-review-item-name">
                {itemLines.map((line, index) => (
                  <span className={index === 0 ? "checkout-review-item-primary" : "checkout-review-item-secondary"} key={`${item.item_id}-${index}`}>
                    {line}{index === 0 && item.display_code ? ` (${item.display_code})` : ""}
                  </span>
                ))}
              </div>
              <div className="checkout-review-item-meta">
                <span className="checkout-review-item-quantity">Qty {quantity}</span>
                <span>{euro.format(unitPrice)} each</span>
              </div>
              <strong className="checkout-review-item-total">{euro.format(unitPrice * quantity)}</strong>
            </article>
          );
        })}
      </div>
    </section>
    {customerToken && (checkoutOffer?.surpriseRewards?.length > 0 || checkoutOffer?.birthdayPercent > 0 || checkoutOffer?.signupPercent > 0) && (
      <label className="checkout-surprise-reward">
        Choose an offer for this order
        <select value={selectedSurpriseRewardId} onChange={(event) => {
          setSelectedSurpriseRewardId(event.target.value);
          saveSelectedCustomerRewardId(checkoutOffer?.customerId, event.target.value);
        }}>
          <option value="none">No offer</option>
          {checkoutOffer.birthdayPercent > 0 && <option value="birthday">Birthday-week offer · {checkoutOffer.birthdayPercent}% off food</option>}
          {checkoutOffer.signupPercent > 0 && <option value="signup">Sign-up offer · {checkoutOffer.signupPercent}% off food</option>}
          {checkoutOffer.surpriseRewards.map((reward) => (
            <option key={reward.reward_id} value={reward.reward_id}>
              {reward.reward_type === "percent" ? `${Number(reward.reward_value)}% off food` : `Free ${reward.addon_item_name || "add-on dish"}`} · expires {new Date(reward.expires_at).toLocaleDateString("en-GB")}
            </option>
          ))}
        </select>
      </label>
    )}
    {orderPriceSummary}
    <div className="checkout-actions">
      <button
        type="button"
        className="add-to-cart-btn"
        onClick={confirmOrder}
        disabled={isSubmittingOrder || Boolean(customerToken && !reviewedOffer)}
      >
        Continue to confirm your order / Jatka tilauksen vahvistamiseen
      </button>
      <button
        type="button"
        className="add-to-cart-btn"
        onClick={() => {
          setIsReviewingOrder(false);
          setCheckoutError("");
        }}
      >
        Back to Checkout
      </button>
    </div>
  </div>
)}
        </section>
      )}
    </>
  );
}
