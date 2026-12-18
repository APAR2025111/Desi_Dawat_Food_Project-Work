import "../admin-styles.css";
import { useLanguage } from "../Language.jsx";
import { printSelfCheckPlan, currentSelfCheckMonth } from "../utils/selfCheckPlan.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE, API_ORIGIN, getAdminMenu, getLocalAiModels, getMenu, getOpeningHours, getTodaysSpecial, resolveImageUrl, saveMenuItem, saveTodaysSpecial, translateMenuText, writeMenuItemDescription } from "../api.js";
import { LETTERHEAD, renderLetterheadHtml, letterheadStyles } from "../letterhead.js";
import { formatBilingualMenuText, getBilingualMenuLines, getLocalizedMenuLines } from "../utils/bilingualMenuText.js";

// Flyer manager: provide the dedicated flyer page with menu selection and print controls.
const flyerDays = [
  ["mon", "Monday / Maanantai"],
  ["tue", "Tuesday / Tiistai"],
  ["wed", "Wednesday / Keskiviikko"],
  ["thu", "Thursday / Torstai"],
  ["fri", "Friday / Perjantai"],
  ["sat", "Saturday / Lauantai"],
  ["sun", "Sunday / Sunnuntai"],
  ["all-menu", "Full menu / Koko ruokalista"],
];

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);

const flyerAllergenOptions = [
  ["A1", "Gluteenia sisältävät viljat / Cereals containing gluten"],
  ["A2", "Maapähkinät ja maapähkinätuotteet / Peanuts and peanut products"],
  ["A3", "Soijapavut ja soijapaputuotteet / Soybeans and soybean products"],
  ["A4", "Maito ja maitotuotteet (laktoosi mukaan lukien) / Milk and milk products (including lactose)"],
  ["A5", "Pähkinät ja pähkinätuotteet / Nuts and nut products"],
  ["A6", "Sinappi ja sinappituotteet / Mustard and mustard products"],
  ["A7", "Selleri ja sellerituotteet / Celery and celery products"],
  ["A8", "Seesaminsiemenet ja seesaminsiementuotteet / Sesame seeds and sesame seed products"],
  ["A9", "Rikkidioksidi ja sulfiitit (yli 10 mg/kg tai 10 mg/l kokonaisrikkidioksidina) / Sulphur dioxide and sulphites (above 10 mg/kg or 10 mg/l as total sulphur dioxide)"],
  ["A10", "Lupiinit ja lupiinituotteet / Lupin and lupin products"],
];

const allergenIconAssetPaths = {
  A1: "/images/allergen-icons/A1-gluten-cereals.webp",
  A2: "/images/allergen-icons/A2-peanuts.webp",
  A3: "/images/allergen-icons/A3-soybeans.webp",
  A4: "/images/allergen-icons/A4-milk.webp",
  A5: "/images/allergen-icons/A5-nuts.webp",
  A6: "/images/allergen-icons/A6-mustard.webp",
  A7: "/images/allergen-icons/A7-celery.webp",
  A8: "/images/allergen-icons/A8-sesame.webp",
  A9: "/images/allergen-icons/A9-sulphites.webp",
  A10: "/images/allergen-icons/A10-lupin.webp",
};

const renderAllergenIconPng = async (code) => {
  const assetPath = allergenIconAssetPaths[code];
  if (!assetPath) throw new Error(`No allergen symbol is defined for ${code}.`);
  const image = await loadFlyerImage(assetPath);
  if (!image) throw new Error(`Could not load the ${code} allergen symbol.`);
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  canvas.getContext("2d").drawImage(image, 0, 0, 96, 96);
  return canvas.toDataURL("image/png");
};

const flyerCategoryOrder = [
  "Curries",
  "Breads & Rice",
  "Starters & Drinks",
  "Combo Meals",
  "Dewali Carnival Special",
];

const compareFlyerItemIds = (first, second) => {
  const getId = (item) => {
    const displayCode = String(item.display_code ?? "").trim();
    return displayCode && Number.isFinite(Number(displayCode)) ? Number(displayCode) : Number(item.item_id);
  };
  return getId(first) - getId(second);
};

const orderFlyerCategories = (categories) => [...categories].sort((first, second) => {
  const firstIndex = flyerCategoryOrder.indexOf(first);
  const secondIndex = flyerCategoryOrder.indexOf(second);
  const normalizedFirstIndex = firstIndex < 0 ? flyerCategoryOrder.length : firstIndex;
  const normalizedSecondIndex = secondIndex < 0 ? flyerCategoryOrder.length : secondIndex;
  return normalizedFirstIndex - normalizedSecondIndex || first.localeCompare(second);
});

const getFlyerAllergenCodes = (item) => (Array.isArray(item.allergen_codes)
  ? item.allergen_codes
  : String(item.allergen_codes || "").split(","))
  .map((code) => String(code).trim().toUpperCase())
  .filter((code) => flyerAllergenOptions.some(([option]) => option === code));

const getFinnishFirstDayLabel = (day) => {
  const label = flyerDays.find(([key]) => key === day)?.[1];
  if (!label) return "Tänään / Today";
  const [english, finnish] = label.split(" / ");
  return `${finnish} / ${english}`;
};

function printBlankLetterhead() {
  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (!printWindow) return false;
  printWindow.document.write(`<!doctype html><html lang="fi"><head><meta charset="utf-8"><title>Desi Dawat Letterhead</title><style>*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#fff}body{padding:17mm 18mm;font:12pt Arial,sans-serif}${letterheadStyles()}.desi-letterhead{padding-bottom:12px!important;margin-bottom:0!important}.desi-letterhead img{width:78px!important;height:78px!important}.desi-letterhead h1{font-size:25px!important}.desi-letterhead p{font-size:12px!important}@page{size:A4;margin:0}@media print{body{padding:17mm 18mm}}</style></head><body>${renderLetterheadHtml()}<main aria-label="Blank letterhead"></main></body></html>`);
  printWindow.document.close();
  printWindow.onload = () => { printWindow.focus(); printWindow.print(); };
  return true;
}

const getFlyerPeriod = (entry) => {
  const periods = [];
  if (!entry.morning_closed && entry.morning_open && entry.morning_close) {
    periods.push(`${String(entry.morning_open).slice(0, 5)}–${String(entry.morning_close).slice(0, 5)}`);
  }
  if (!entry.evening_closed && entry.evening_open && entry.evening_close) {
    periods.push(`${String(entry.evening_open).slice(0, 5)}–${String(entry.evening_close).slice(0, 5)}`);
  }
  return periods.length ? periods.join(", ") : "Suljettu / Closed";
};

const getFlyerScheduleLines = (hours) => {
  const entries = Array.isArray(hours) ? hours : [];
  const groups = [
    { keys: ["mon_thu", "fri"], fi: "Maanantai–perjantai", en: "Monday–Friday" },
    { keys: ["sat", "sun"], fi: "Lauantai–sunnuntai", en: "Saturday–Sunday" },
  ];
  const lines = [];

  for (const group of groups) {
    const groupedEntries = group.keys.map((key) => entries.find((entry) => entry.day_key === key)).filter(Boolean);
    if (!groupedEntries.length) continue;
    const periods = groupedEntries.map(getFlyerPeriod);
    if (groupedEntries.length === group.keys.length && periods.every((period) => period === periods[0])) {
      lines.push(`${group.fi} / ${group.en}: ${periods[0]}`);
    } else {
      groupedEntries.forEach((entry) => {
        const label = `${entry.day_fi || entry.day_key} / ${entry.day_en || entry.day_key}`;
        lines.push(`${label}: ${getFlyerPeriod(entry)}`);
      });
    }
  }
  return lines.length ? lines : ["Aukioloajat eivät saatavilla / Opening hours unavailable"];
};

const getFlyerScheduleMarkup = (hours, includeSpecialBadge = false) => {
  const lines = getFlyerScheduleLines(hours)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
  const badge = includeSpecialBadge
    ? '<div class="special-badge">✨ PÄIVÄN ERIKOISET / TODAY’S SPECIAL ✨</div>'
    : "";
  return `<div class="hours"><strong>Aukioloajat / Opening hours</strong>${lines}${badge}</div>`;
};

const getSelectedDayScheduleMarkup = (hours, day, includeSpecialBadge = false) => {
  const dayKeys = { mon: ["mon", "mon_thu"], tue: ["tue", "mon_thu"], wed: ["wed", "mon_thu"], thu: ["thu", "mon_thu"], fri: ["fri"], sat: ["sat"], sun: ["sun"] };
  const entry = (dayKeys[day] || [day]).map((key) => hours.find((row) => row.day_key === key)).find(Boolean);
  const label = flyerDays.find(([key]) => key === day)?.[1];
  const dayName = label ? getFinnishFirstDayLabel(day) : "Tänään / Today";
  const period = entry ? getFlyerPeriod(entry) : "Aukioloajat eivät saatavilla / Opening hours unavailable";
  const badge = includeSpecialBadge
    ? '<div class="special-badge">✨ PÄIVÄN ERIKOISET / TODAY’S SPECIAL ✨</div>'
    : "";
  return `<div class="hours"><strong>${escapeHtml(dayName)}</strong><p><span class="hours-label">Aukioloajat / Timings</span><br><span class="day-hours-time">${escapeHtml(period)}</span></p>${badge}</div>`;
};


const flyerFoodImages = {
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

const getFlyerFallbackUrl = (item) => {
  const name = String(item.item_name || item.item_name_en || "").trim().toLowerCase();
  const fallback = flyerFoodImages[name];
  return fallback ? `/images/${encodeURIComponent(fallback)}` : "/images/LOGO.jpeg";
};

const getFlyerImageUrl = (item) => {
  const savedUrl = String(item.image_url || "").trim();
  // Some older menu rows explicitly saved the logo as their image. Prefer the
  // matching food photo for those rows, as the menu page does when no photo exists.
  if (savedUrl && !/LOGO\.jpeg(?:$|[?#])/i.test(savedUrl)) {
    return resolveImageUrl(savedUrl, { driveThumbnailWidth: 360 });
  }
  return getFlyerFallbackUrl(item);
};

const waitForFlyerImages = async (documentRef) => {
  await Promise.all(Array.from(documentRef.images, (image) => new Promise((resolve) => {
    let finished = false;
    let timeout;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      resolve();
    };
    timeout = setTimeout(finish, 8000);
    const retryWithFallback = () => {
      const fallback = image.dataset.fallback;
      if (fallback && image.src !== fallback) {
        image.addEventListener("load", finish, { once: true });
        image.addEventListener("error", finish, { once: true });
        image.src = fallback;
      } else finish();
    };
    if (image.complete) {
      if (image.naturalWidth > 0) finish();
      else retryWithFallback();
      return;
    }
    image.addEventListener("load", finish, { once: true });
    image.addEventListener("error", retryWithFallback, { once: true });
  })));
};

const prepareFlyerForPrint = async (flyerWindow, optimizeMenuImages = false) => {
  const documentRef = flyerWindow.document;
  if (documentRef.readyState !== "complete") {
    await new Promise((resolve) => flyerWindow.addEventListener("load", resolve, { once: true }));
  }
  await waitForFlyerImages(documentRef);
  if (optimizeMenuImages) {
    for (const image of Array.from(documentRef.querySelectorAll(".dish img"))) {
      if (!image.naturalWidth || !image.naturalHeight) continue;
      try {
        // Flyer dish photos render at about 48 CSS pixels; 160px stays crisp in print.
        const maxEdge = 160;
        const ratio = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = documentRef.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) continue;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        image.src = canvas.toDataURL("image/jpeg", 0.72);
        try {
          await image.decode();
        } catch {
          // Browsers without decode support still print the optimized data URL.
        }
      } catch {
        // Keep the original image if its host prevents canvas conversion.
      }
    }
  }
  if (documentRef.fonts?.ready) {
    await Promise.race([documentRef.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]);
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
};

const openFlyerPrintDialog = async (flyerWindow, optimizeMenuImages = false) => {
  await prepareFlyerForPrint(flyerWindow, optimizeMenuImages);
  flyerWindow.focus();
  // Let the browser activate the new tab/window before opening its print dialog.
  await new Promise((resolve) => setTimeout(resolve, 350));
  flyerWindow.focus();
  flyerWindow.print();
};

const loadFlyerImage = (src) => new Promise((resolve) => {
  if (!src) return resolve(null);
  const image = new Image();
  image.crossOrigin = "anonymous";
  const finish = (result) => {
    clearTimeout(timeout);
    image.onload = null;
    image.onerror = null;
    if (!result) image.removeAttribute("src");
    resolve(result);
  };
  const timeout = setTimeout(() => finish(null), 8000);
  image.onload = () => finish(image);
  image.onerror = () => finish(null);
  image.src = src;
});

function drawWrappedText(context, text, x, y, maxWidth, lineHeight) {
  for (const paragraph of String(text || "").split(/\n+/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > maxWidth) {
        context.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else line = next;
    }
    if (line) {
      context.fillText(line, x, y);
      y += lineHeight;
    }
  }
  return y;
}

export default function FlyerManagement({ token, publicMode = false }) {
  const { ui } = useLanguage();
  const { t, language } = useLanguage();
  const [activeOtherFlyer, setActiveOtherFlyer] = useState("");
  const [items, setItems] = useState([]);
  const [openingHours, setOpeningHours] = useState([]);
  const [day, setDay] = useState(() => {
    if (publicMode) return "all-menu";
    const todayKey = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Helsinki",
      weekday: "short",
    }).format(new Date()).toLowerCase().slice(0, 3);
    return flyerDays.some(([key]) => key === todayKey) ? todayKey : "sun";
  });
  const [format, setFormat] = useState(publicMode ? "one-page" : "today-special");
  const [selectedIds, setSelectedIds] = useState([]);
  const [daywiseAction, setDaywiseAction] = useState("select");
  const [customSpecialItems, setCustomSpecialItems] = useState([]);
  const [customDishDraft, setCustomDishDraft] = useState({ display_code: "", main_category: "DaySpecial", subcategory: "", item_name: "", item_name_fi: "", quantity_serving: "1 serving", price_eur: "", short_information: "", short_information_fi: "", known_details: "", image_url: "", allergen_codes: [], is_available: true });
  const [uploadingCustomDishImage, setUploadingCustomDishImage] = useState(false);
  const [savingCustomDish, setSavingCustomDish] = useState(false);
  const [todaysSpecialList, setTodaysSpecialList] = useState([]);
  const [savingTodaysSpecial, setSavingTodaysSpecial] = useState(false);
  const [todaysSpecialStatus, setTodaysSpecialStatus] = useState("");

  useEffect(() => {
    if (publicMode) return;
    let active = true;
    getTodaysSpecial()
      .then((data) => {
        if (active && Array.isArray(data?.items)) setTodaysSpecialList(data.items);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [publicMode]);

  const publishDaySpecialToPopup = async () => {
    const selectedFromDaySpecial = [
      ...availableMenuItems.filter((item) => selectedIds.includes(String(item.item_id))),
      ...customSpecialItems.filter((item) => item.is_available),
    ];
    if (!selectedFromDaySpecial.length) {
      setTodaysSpecialStatus("Select at least one dish in Day Special Menu above first.");
      return;
    }
    const existingById = new Map(todaysSpecialList.map((e) => [String(e.item_id), e]));
    const nextList = selectedFromDaySpecial.map((picked) => {
      const prev = existingById.get(String(picked.item_id));
      return {
        id: prev?.id || "special-" + picked.item_id,
        item_id: picked.item_id,
        item_name: picked.item_name || "",
        item_name_fi: picked.item_name_fi || "",
        price_eur: Number(picked.price_eur) || 0,
        image_url: picked.image_url || "",
        short_information: picked.short_information || "",
        short_information_fi: picked.short_information_fi || "",
        shown: prev ? Boolean(prev.shown) : true,
      };
    });
    setSavingTodaysSpecial(true);
    setTodaysSpecialStatus("");
    try {
      const saved = await saveTodaysSpecial(token, nextList);
      setTodaysSpecialList(Array.isArray(saved?.items) ? saved.items : nextList);
      setTodaysSpecialStatus("Live pop-up updated from Day Special Menu.");
    } catch (err) {
      setTodaysSpecialStatus(err?.message || "Could not save Day Special pop-up.");
    } finally {
      setSavingTodaysSpecial(false);
    }
  };

  const toggleTodaysSpecialShown = (id) => {
    setTodaysSpecialList((prev) => prev.map((entry) => (entry.id === id ? { ...entry, shown: !entry.shown } : entry)));
    setTodaysSpecialStatus("Unsaved visibility change — click Save Pop-up Changes.");
  };

  const removeTodaysSpecialItem = (id) => {
    setTodaysSpecialList((prev) => prev.filter((entry) => entry.id !== id));
    setTodaysSpecialStatus("Unsaved change — click Save Pop-up Changes.");
  };

  const handleSaveTodaysSpecial = async (overrideList) => {
    const listToSave = Array.isArray(overrideList) ? overrideList : todaysSpecialList;
    setSavingTodaysSpecial(true);
    setTodaysSpecialStatus("");
    try {
      const saved = await saveTodaysSpecial(token, listToSave);
      setTodaysSpecialList(Array.isArray(saved?.items) ? saved.items : listToSave);
      setTodaysSpecialStatus(listToSave.some((e) => e.shown) ? "Live pop-up saved." : "Live pop-up saved (currently hidden — no dishes marked Shown).");
    } catch (err) {
      setTodaysSpecialStatus(err?.message || "Could not save Day Special pop-up.");
    } finally {
      setSavingTodaysSpecial(false);
    }
  };
  const [customDishUploadError, setCustomDishUploadError] = useState("");
  const [dishAiModel, setDishAiModel] = useState("");
  const [dishAiAvailable, setDishAiAvailable] = useState(null);
  const [dishAiStatus, setDishAiStatus] = useState("");
  const [dishAiBusy, setDishAiBusy] = useState("");
  const customSpecialSequence = useRef(0);
  const savedDishPickerRef = useRef(null);
  const addDishPanelRef = useRef(null);
  const daywiseButtonsRef = useRef(null);
  useEffect(() => {
    function closePickerOnOutsideClick(event) {
      const picker = savedDishPickerRef.current;
      const addPanel = addDishPanelRef.current;
      const buttons = daywiseButtonsRef.current;
      const clickedInsideButtons = Boolean(buttons?.contains(event.target));
      if (picker) {
        picker.querySelectorAll(".flyer-category[open]").forEach((category) => {
          if (!category.contains(event.target)) category.open = false;
        });
      }
      const activePanel = daywiseAction === "select" ? picker : daywiseAction === "add" ? addPanel : null;
      if (activePanel && !activePanel.contains(event.target) && !clickedInsideButtons) setDaywiseAction("");
    }
    document.addEventListener("pointerdown", closePickerOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closePickerOnOutsideClick);
  }, [daywiseAction]);
  useEffect(() => {
    let active = true;
    if (!token || publicMode) return undefined;
    getLocalAiModels(token).then((result) => {
      if (!active) return;
      const models = Array.isArray(result?.models) ? result.models : [];
      const preferred = models.find(({ name }) => /translategemma/i.test(name)) || models[0];
      setDishAiAvailable(Boolean(result?.available && preferred));
      setDishAiModel(preferred?.name || "");
      setDishAiStatus(result?.available && preferred ? `Ollama ready · ${preferred.name}` : "Ollama unavailable. Start it locally to use writing tools.");
    }).catch(() => {
      if (active) { setDishAiAvailable(false); setDishAiStatus("Could not connect to Ollama. Start it locally to use writing tools."); }
    });
    return () => { active = false; };
  }, [token, publicMode]);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [downloadingCategory, setDownloadingCategory] = useState("");
  const [downloadingInfoImage, setDownloadingInfoImage] = useState("");
  const [selfCheckMonth, setSelfCheckMonth] = useState(currentSelfCheckMonth);
  const [currentMenuLanguage, setCurrentMenuLanguage] = useState("en");
  const [downloadingCurrentMenu, setDownloadingCurrentMenu] = useState(false);
  const [currentMenuProgress, setCurrentMenuProgress] = useState("");
  const [currentMenuDownload, setCurrentMenuDownload] = useState(null);
  // COMMUNITY FLYER START: state and capture target for the one-page local-market flyer.
  const [communityFlyerDownload, setCommunityFlyerDownload] = useState(null);
  const [downloadingCommunityFlyer, setDownloadingCommunityFlyer] = useState(false);
  const communityFlyerRef = useRef(null);
  const communityFlyerBlobUrl = useRef("");
  // COMMUNITY FLYER END
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [twoPageImageUrls, setTwoPageImageUrls] = useState([]);
  const [clickablePage2Url, setClickablePage2Url] = useState("");
  const publicFlyerStarted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function loadFlyerData() {
      setLoading(true);
      setError("");
      try {
        const [menuData, hoursData] = await Promise.all([
          publicMode ? getMenu() : getAdminMenu(token),
          getOpeningHours(),
        ]);
        if (cancelled) return;
        const menu = Array.isArray(menuData) ? menuData : menuData?.items || [];
        setItems(menu);
        // Today’s Special starts empty so admins choose only the dishes they want to feature.
        setSelectedIds(publicMode ? menu.filter((item) => Boolean(Number(item.is_available))).map((item) => String(item.item_id)) : []);
        setOpeningHours(Array.isArray(hoursData) ? hoursData : hoursData?.hours || []);
      } catch (loadError) {
        if (!cancelled) setError(loadError.message || "Could not load menu items for the flyer.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (publicMode || token) loadFlyerData();
    else {
      setLoading(false);
      setError("Your admin session has expired. Please sign in again.");
    }
    return () => { cancelled = true; };
  }, [token, publicMode]);

  const availableItems = useMemo(
    () => items.filter((item) => (publicMode ? Boolean(Number(item.is_available)) : true) && selectedIds.includes(String(item.item_id))),
    [items, selectedIds, publicMode]
  );
  const visibleMenuItems = useMemo(
    () => items.filter((item) => Boolean(Number(item.is_available))).sort(compareFlyerItemIds),
    [items]
  );
  const availableMenuItems = useMemo(
    () => (publicMode ? visibleMenuItems : items).slice().sort(compareFlyerItemIds),
    [items, publicMode, visibleMenuItems]
  );
  const todaySpecialItems = useMemo(() => [...availableItems, ...customSpecialItems.filter((item) => item.is_available)], [availableItems, customSpecialItems]);
  const availableMenuCategories = useMemo(
    () => orderFlyerCategories(new Set(availableMenuItems.map((item) => item.main_category || "Menu"))),
    [availableMenuItems]
  );
  const visibleMenuCategories = useMemo(
    () => orderFlyerCategories(new Set(visibleMenuItems.map((item) => item.main_category || "Menu"))),
    [visibleMenuItems]
  );

  // COMMUNITY FLYER START: keep community materials limited to customer-visible menu items.
  const communityFlyerGroups = useMemo(() => visibleMenuCategories.map((category) => ({
    category,
    items: visibleMenuItems.filter((item) => (item.main_category || "Menu") === category),
  })), [visibleMenuCategories, visibleMenuItems]);
  // COMMUNITY FLYER END

  // COMMUNITY FLYER START: render the styled flyer to a downloadable PNG.
  async function downloadCommunityFlyer() {
    if (!communityFlyerRef.current) return;
    setDownloadingCommunityFlyer(true);
    setError("");
    setMessage("");
    try {
      await document.fonts?.ready;
      await Promise.all(Array.from(communityFlyerRef.current.querySelectorAll("img"), async (image) => {
        if (image.decode) {
          try { await image.decode(); } catch { /* Continue so a missing photo is reported by the canvas capture. */ }
        }
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { default: html2canvas } = await import("html2canvas");
      const flyerHeight = Math.ceil(communityFlyerRef.current.getBoundingClientRect().height);
      const canvas = await html2canvas(communityFlyerRef.current, {
        width: 1080,
        height: flyerHeight,
        scale: 2,
        useCORS: true,
        backgroundColor: "#fffaf3",
        logging: false,
      });
      const blob = await new Promise((resolve, reject) => canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error("The flyer image could not be created.")),
        "image/png"
      ));
      if (communityFlyerBlobUrl.current) URL.revokeObjectURL(communityFlyerBlobUrl.current);
      const url = URL.createObjectURL(blob);
      communityFlyerBlobUrl.current = url;
      setCommunityFlyerDownload({ url, filename: "desi-dawat-community-flyer.png" });
      const link = document.createElement("a");
      link.href = url;
      link.download = "desi-dawat-community-flyer.png";
      link.click();
      setMessage("Community flyer PNG downloaded.");
    } catch (flyerError) {
      setError(flyerError.message || "Could not create the flyer image.");
    } finally {
      setDownloadingCommunityFlyer(false);
    }
  }
  useEffect(() => () => {
    if (communityFlyerBlobUrl.current) URL.revokeObjectURL(communityFlyerBlobUrl.current);
  }, []);
  // COMMUNITY FLYER END

  useEffect(() => {
    if (!publicMode || loading || error || publicFlyerStarted.current) return;
    publicFlyerStarted.current = true;
    generateFlyer();
  }, [publicMode, loading, error, availableItems.length]);

  function toggleItem(itemId, checked) {
    const id = String(itemId);
    setSelectedIds((current) => checked
      ? (current.includes(id) ? current : [...current, id])
      : current.filter((existing) => existing !== id));
  }

  function toggleCategory(category, checked) {
    const categoryIds = items
      .filter((item) => (publicMode ? Boolean(Number(item.is_available)) : true) && (item.main_category || "Menu") === category)
      .map((item) => String(item.item_id));
    setSelectedIds((current) => checked
      ? [...new Set([...current, ...categoryIds])]
      : current.filter((id) => !categoryIds.includes(id)));
  }

  // COMMUNITY FLYER START: reusable category card renderer with continuous main-menu numbering.
  function renderCommunityFlyerCategory({ category, items: dishes }) {
    const categoryIndex = communityFlyerGroups.findIndex((group) => group.category === category);
    const numberOffset = communityFlyerGroups.slice(0, categoryIndex).reduce((total, group) => total + group.items.length, 0);
    const categoryClass = ({ "Curries": "curries", "Breads & Rice": "breads", "Starters & Drinks": "starters", "Combo Meals": "combos" })[category];
    const categoryLabel = ({ "Curries": "Curryt", "Breads & Rice": "Leivät ja riisi", "Starters & Drinks": "Alkupalat ja juomat", "Combo Meals": "Yhdistelmäannokset" })[category] || category;
    return <section className={`community-ad-menu-category community-ad-menu-${categoryClass}`} key={category}>
      <h3><span>{ui(categoryLabel)}</span><small>{ui(dishes.length)}</small></h3>
      <ol>
        {dishes.map((dish, index) => {
          const displayName = dish.item_name_fi || dish.item_name || dish.item_name_en || "";
          const bilingualNameParts = String(displayName).split(/\s*\|\s*/).filter(Boolean);
          const finnishName = dish.item_name_fi?.trim()
            || (bilingualNameParts.length > 1 ? bilingualNameParts[bilingualNameParts.length - 1] : getBilingualMenuLines(displayName)[0])
            || displayName;
          return <li key={`${category}-${dish.item_id}`}>
            <span className="community-ad-menu-number">{ui(numberOffset + index + 1)}.</span>
            <span className="community-ad-menu-name">{ui(finnishName)}{getFlyerAllergenCodes(dish).length > 0 && <small>({ui(getFlyerAllergenCodes(dish).join(", "))})</small>}</span>
            {dish.price_eur !== undefined && dish.price_eur !== null && <b>€{ui(Number(dish.price_eur).toFixed(2))}</b>}
          </li>;
        })}
      </ol>
      {category === "Curries" && <img className="community-ad-card-photo community-ad-paneer-photo" src="/images/Paneer%20Tikka%20Masala.webp" alt={ui("Paneer Tikka Masala")} width="900" height="507" loading="lazy" decoding="async" />}
      {category === "Combo Meals" && <>
        <img className="community-ad-card-photo community-ad-meal-photo" src="/images/Paneer-Kofta-Rice-Puri-Bhature.webp" width="1377" height="1142" loading="lazy" decoding="async" alt={ui("Paneer Kofta with rice, puri and bhature")} />
        <img className="community-ad-card-photo community-ad-kofta-photo" src="/images/Paneer-Kofta.jpeg" alt={ui("Paneer Kofta")} width="863" height="857" loading="lazy" decoding="async" />
      </>}
    </section>;
  }
  // COMMUNITY FLYER END

  async function downloadCurrentMenu() {
    setError("");
    setMessage("Starting menu PDF download…");
    setDownloadingCurrentMenu(true);
    setCurrentMenuProgress("Starting download…");
    let staging;
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);
      const latestHoursData = await getOpeningHours();
      const pdfOpeningHours = Array.isArray(latestHoursData)
        ? latestHoursData
        : Array.isArray(latestHoursData?.hours) ? latestHoursData.hours : [];
      setOpeningHours(pdfOpeningHours);
      const showProgress = async (status) => {
        setCurrentMenuProgress(status);
        setMessage(status);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      };
      await showProgress("Preparing menu pages…");
      // All Menu follows current storefront visibility, independently of day-flyer selections.
      const latestMenuData = await (publicMode ? getMenu() : getAdminMenu(token));
      const latestMenu = Array.isArray(latestMenuData) ? latestMenuData : latestMenuData?.items || [];
      const menu = latestMenu
        .filter((item) => Boolean(Number(item.is_available)))
        .sort(compareFlyerItemIds);
      if (!menu.length) throw new Error("No visible menu items are available. Mark dishes visible in Menu Management before generating All Menu.");
      const menuNumbers = new Map(menu.map((item, index) => [
        String(item.item_id),
        item.display_code || index + 1,
      ]));
      const finnish = currentMenuLanguage === "fi";
      const textForLanguage = (value) =>
        getLocalizedMenuLines(value, currentMenuLanguage).join(" ");
      const categoryName = (category) => finnish ? ({
        "Curries": "Curry-annokset", "Breads & Rice": "Leivät ja riisi",
        "Starters & Drinks": "Alkuruoat ja juomat", "Combo Meals": "Ateriat",
        "Dewali Carnival Special": "Dewali-karnevaalin erikoiset",
      }[category] || category) : category;
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 12;
      const contentWidth = pageWidth - margin * 2;
      staging = document.createElement("div");
      Object.assign(staging.style, { position: "fixed", left: "-10000px", top: "0", width: "760px", padding: "28px", boxSizing: "border-box", background: "#fffaf3", color: "#35231d", font: "16px Arial,sans-serif" });
      staging.innerHTML = `<header style="display:flex;align-items:stretch;gap:14px;padding:10px;margin-bottom:4px;border:2px solid #c79b35;background:#fffdf8;color:#791d2a;box-sizing:border-box"><div class="pdf-weekly-hours-slot" style="flex:0 0 44%;display:flex;align-items:stretch"></div><div style="flex:1;min-width:0;display:flex;align-items:center;justify-content:flex-end;gap:12px"><img src="${escapeHtml(new URL(LETTERHEAD.logo, window.location.origin).href)}" alt="Desi Dawat" width="1254" height="1254" style="display:block;width:66px;height:66px;object-fit:contain;flex:0 0 66px"><div style="min-width:0;text-align:left"><h1 style="margin:0 0 3px;color:#791d2a;font:700 24px/1.1 Georgia,serif;letter-spacing:.3px">${escapeHtml(LETTERHEAD.name)}</h1><p style="margin:2px 0;font:700 10px/1.25 Arial,sans-serif">${escapeHtml(LETTERHEAD.finnish)}</p><p style="margin:2px 0;font:700 10px/1.25 Arial,sans-serif">${escapeHtml(LETTERHEAD.english)}</p><p style="margin:2px 0;font:600 9px/1.25 Arial,sans-serif">${escapeHtml(LETTERHEAD.address)} &nbsp;|&nbsp; Puh. / Tel. ${escapeHtml(LETTERHEAD.phone)}</p><p style="margin:2px 0;font:600 9px/1.25 Arial,sans-serif">Email: ${escapeHtml(LETTERHEAD.email)}</p></div></div></header><h1 style="text-align:center;color:#791d2a;font:700 22px Georgia,serif;margin:8px 0 10px;padding-bottom:7px;border-bottom:2px solid #c79b35">${finnish ? "RUOKALISTA" : "MENU CARD"}</h1>`;
      const hoursEntries = pdfOpeningHours;
      const getPdfPeriod = (entry) => {
        const periods = [];
        if (!entry.morning_closed && entry.morning_open && entry.morning_close) periods.push(`${String(entry.morning_open).slice(0, 5)}–${String(entry.morning_close).slice(0, 5)}`);
        if (!entry.evening_closed && entry.evening_open && entry.evening_close) periods.push(`${String(entry.evening_open).slice(0, 5)}–${String(entry.evening_close).slice(0, 5)}`);
        return periods.join(", ") || (finnish ? "Suljettu" : "Closed");
      };
      const hourGroups = [
        { keys: ["mon_thu", "fri"], fi: "Maanantai–perjantai", en: "Monday–Friday" },
        { keys: ["sat", "sun"], fi: "Lauantai–sunnuntai", en: "Saturday–Sunday" },
      ];
      const hourLines = hourGroups.flatMap((group) => {
        const rows = group.keys.map((key) => hoursEntries.find((entry) => entry.day_key === key)).filter(Boolean);
        if (!rows.length) return [];
        const periods = rows.map(getPdfPeriod);
        if (periods.every((period) => period === periods[0])) {
          return [{ label: finnish ? group.fi : group.en, period: periods[0] }];
        }
        return rows.map((entry) => ({ label: finnish ? (entry.day_fi || entry.day_key) : (entry.day_en || entry.day_key), period: getPdfPeriod(entry) }));
      });
      const hoursSection = document.createElement("section");
      Object.assign(hoursSection.style, { width: "100%", margin: "0", padding: "8px 10px", border: "1.5px solid #d6ae5c", borderRadius: "9px", background: "#fff2d4", textAlign: "left", boxSizing: "border-box" });
      hoursSection.innerHTML = `<h2 style="margin:0 0 5px;color:#791d2a;font:700 16px Georgia,serif">${finnish ? "Aukioloajat" : "Opening hours"}</h2>${hourLines.length ? `<div style="display:grid;gap:4px">${hourLines.map(({ label, period }) => `<p style="margin:0;color:#791d2a;font:600 13px/1.4 Georgia,serif">${escapeHtml(label)}: ${escapeHtml(period)}</p>`).join("")}</div>` : `<p style="margin:0;color:#791d2a">${finnish ? "Aukioloajat eivät saatavilla" : "Opening hours unavailable"}</p>`}`;
      staging.querySelector(".pdf-weekly-hours-slot").append(hoursSection);
      const groups = orderFlyerCategories(new Set(menu.map((item) => item.main_category || "Menu")));
      groups.forEach((category) => {
        const section = document.createElement("section");
        section.style.marginBottom = "14px";
        section.innerHTML = `<h2 style="font:700 20px Georgia,serif;color:#791d2a;border-bottom:1px solid #c79b35;padding-bottom:5px;margin:12px 0">${escapeHtml(categoryName(category))}</h2>`;
        menu.filter((item) => (item.main_category || "Menu") === category).forEach((item) => {
          const row = document.createElement("article");
          Object.assign(row.style, { display: "flex", alignItems: "center", gap: "12px", padding: "9px 0", borderBottom: "1px dotted #c79b35", minHeight: "76px", boxSizing: "border-box" });
          const itemNumber = document.createElement("strong");
          itemNumber.textContent = `${menuNumbers.get(String(item.item_id))}.`;
          Object.assign(itemNumber.style, { flex: "0 0 22px", color: "#087f8c", textAlign: "right", font: "700 16px Arial,sans-serif" });
          const image = document.createElement("img");
          image.src = new URL(getFlyerImageUrl(item), window.location.origin).href;
          image.alt = "";
          Object.assign(image.style, { width: "62px", height: "62px", objectFit: "cover", flex: "0 0 62px", borderRadius: "5px" });
          image.onerror = () => { image.src = new URL(getFlyerFallbackUrl(item), window.location.origin).href; };
          const details = document.createElement("div");
          details.style.flex = "1";
          const allergenCodes = getFlyerAllergenCodes(item);
          details.innerHTML = `<strong style="font-size:17px">${escapeHtml(textForLanguage(item.item_name || item.item_name_en))}${allergenCodes.length ? ` <span style="color:#087f8c;font:700 12px Arial,sans-serif">(${allergenCodes.join(", ")})</span>` : ""}</strong>${item.short_information ? `<p style="margin:5px 0 0;color:#554b43;line-height:1.4">${escapeHtml(textForLanguage(item.short_information))}</p>` : ""}`;
          const price = document.createElement("strong");
          price.textContent = `€${Number(item.price_eur || 0).toFixed(2)}`;
          price.style.cssText = "color:#791d2a;white-space:nowrap";
          row.append(itemNumber, image, details, price);
          section.append(row);
        });
        staging.append(section);
      });
      document.body.append(staging);
      await Promise.all(Array.from(staging.querySelectorAll("img"), (image) => new Promise((resolve) => {
        if (image.complete) return resolve();
        image.onload = resolve;
        image.onerror = resolve;
        setTimeout(resolve, 6000);
      })));
      const blocks = Array.from(staging.children).flatMap((block) =>
        block.tagName === "SECTION" ? Array.from(block.children) : [block]
      );
      let y = margin;
      const pageHeight = doc.internal.pageSize.getHeight();
      for (const [blockIndex, block] of blocks.entries()) {
        if (blockIndex % 5 === 0) {
          await showProgress(`Preparing menu content (${blockIndex + 1} of ${blocks.length})…`);
        }
        const canvas = await html2canvas(block, { scale: 1.5, useCORS: true, backgroundColor: "#fffaf3", logging: false });
        const height = canvas.height * contentWidth / canvas.width;
        if (y + height > pageHeight - margin && y > margin) { doc.addPage(); y = margin; }
        const fittedHeight = Math.min(height, pageHeight - margin * 2);
        doc.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, y, contentWidth, fittedHeight, undefined, "FAST");
        y += fittedHeight + 3;
      }

      const drawPanel = (borderColor, fillColor) => {
        doc.setFillColor(255, 250, 243);
        doc.rect(0, 0, pageWidth, pageHeight, "F");
        doc.setDrawColor(...borderColor);
        doc.setFillColor(...fillColor);
        doc.setLineWidth(1.1);
        doc.roundedRect(13, 13, pageWidth - 26, pageHeight - 26, 5, 5, "FD");
      };
      const wrappedText = (text, x, y, width, fontSize = 11, bold = false, color = [49, 31, 26]) => {
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(fontSize);
        doc.setTextColor(...color);
        const lines = doc.splitTextToSize(text, width);
        doc.text(lines, x, y);
        return y + lines.length * fontSize * 0.42;
      };
      const drawBullet = (text, x, y, width) => {
        doc.setFillColor(49, 31, 26);
        doc.circle(x + 1.2, y - 1.1, 0.75, "F");
        return wrappedText(text, x + 4, y, width - 4, 10, true) + 5;
      };

      const usedAllergenCodes = new Set(menu.flatMap(getFlyerAllergenCodes));
      const allergenDetails = flyerAllergenOptions
        .filter(([code]) => usedAllergenCodes.has(code))
        .map(([code, bilingualLabel]) => {
          const [finnishLabel, englishLabel] = bilingualLabel.split(" / ");
          return { code, label: finnish ? finnishLabel : englishLabel };
        });
      if (allergenDetails.length) {
        await showProgress(finnish ? "Luodaan allergeenitietosivua…" : "Creating the allergen information page…");
        doc.addPage();
        drawPanel([202, 151, 43], [255, 253, 248]);
        doc.setFont("times", "bold");
        doc.setFontSize(21);
        doc.setTextColor(121, 29, 42);
        doc.text(finnish ? "ALLERGEENITIEDOT" : "ALLERGEN INFORMATION", pageWidth / 2, 37, { align: "center" });
        wrappedText(
          finnish
            ? "Alla lueteltuja allergeeneja saattaa esiintyä annoksissa, joiden kohdalla on vastaava koodi."
            : "The allergens listed below may be present in dishes marked with the corresponding code.",
          21, 53, pageWidth - 42, 11, false,
        );
        const cardWidth = (pageWidth - 50) / 2;
        const rowsPerColumn = Math.ceil(allergenDetails.length / 2);
        const iconImages = new Map(await Promise.all(allergenDetails.map(async ({ code }) => [code, await renderAllergenIconPng(code)])));
        const columnY = [68, 68];
        allergenDetails.forEach(({ code, label }, index) => {
          const column = index < rowsPerColumn ? 0 : 1;
          const x = 21 + column * (cardWidth + 8);
          const y = columnY[column];
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9.5);
          const labelLines = doc.splitTextToSize(label, cardWidth - 32);
          const cardHeight = Math.max(23, labelLines.length * 4.2 + 12);
          doc.setDrawColor(221, 190, 117);
          doc.setFillColor(255, 255, 255);
          doc.setLineWidth(0.35);
          doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, "FD");
          doc.addImage(iconImages.get(code), "PNG", x + 3, y + (cardHeight - 10) / 2, 10, 10);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9.5);
          doc.setTextColor(7, 127, 140);
          doc.text(code, x + 15, y + cardHeight / 2 + 1.3);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9.5);
          doc.setTextColor(49, 31, 26);
          doc.text(labelLines, x + 28, y + (cardHeight - labelLines.length * 4.2) / 2 + 4);
          columnY[column] += cardHeight + 4;
        });
        const legendBottom = Math.max(...columnY) - 4;
        const noteY = legendBottom + 10;
        wrappedText(
          finnish
            ? "Kerrothan meille mahdollisista ruoka-allergioistasi ennen tilausta."
            : "Please inform us of any food allergies before placing your order.",
          21, noteY, pageWidth - 42, 10, true, [121, 29, 42],
        );
      }

      await showProgress("Creating the order instructions page…");
      doc.addPage();
      drawPanel([11, 132, 143], [239, 249, 249]);
      doc.setFont("times", "bold");
      doc.setFontSize(22);
      doc.setTextColor(7, 91, 101);
      doc.text(finnish ? "TILAUSOHJEET" : "ORDER INSTRUCTIONS", 21, 37);
      let orderY = 53;
      if (finnish) {
        orderY = wrappedText("Tee tilaus WhatsAppilla:", 21, orderY, 168, 12, false) + 10;
        orderY = wrappedText("Koska kaikki annokset valmistetaan tuoreina, tee tilauksesi vähintään tuntia ennen toivomaasi nouto- tai toimitusaikaa.", 21, orderY, 168, 11, true) + 9;
      } else {
        orderY = wrappedText("Place your order via WhatsApp:", 21, orderY, 168, 12, false) + 10;
        orderY = wrappedText("As all orders are prepared fresh, please place your order via WhatsApp at least one hour before your preferred pickup or delivery time.", 21, orderY, 168, 11, true) + 9;
      }
      doc.setDrawColor(19, 145, 81);
      doc.setFillColor(232, 247, 236);
      doc.setLineWidth(0.8);
      doc.roundedRect(21, orderY, 106, 18, 4, 4, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(9, 102, 57);
      doc.text("WhatsApp: +358 44 980 3211", 25, orderY + 11.5);
      orderY += 31;
      doc.setFontSize(12);
      doc.setTextColor(7, 91, 101);
      const finnishOrderDetails = ["Annoksen numero", "Määrä", "Toivottu nouto- tai toimitusaika", "Toimitusosoite kotiinkuljetuksessa", "Mahdolliset ruoka-allergiat"];
      const englishOrderDetails = ["Item number", "Quantity", "Preferred pickup or delivery time", "Delivery address (for home delivery)", "Food allergies (if any)"];
      const orderDetails = finnish ? finnishOrderDetails : englishOrderDetails;
      doc.text(finnish ? "Ilmoita viestissäsi:" : "Please include these details:", 21, orderY);
      let orderLeftY = orderY + 10;
      let orderRightY = orderY + 10;
      orderDetails.forEach((line, index) => {
        if (index % 2 === 0) orderLeftY = drawBullet(line, 21, orderLeftY, 78);
        else orderRightY = drawBullet(line, 109, orderRightY, 78);
      });

      await showProgress("Creating the delivery charges page…");
      doc.addPage();
      drawPanel([202, 151, 43], [255, 253, 248]);
      const deliveryX = 21;
      const deliveryWidth = pageWidth - 42;
      const drawDeliveryTitle = (title, subtitle, y) => {
        doc.setFont("times", "bold");
        doc.setFontSize(18);
        doc.setTextColor(121, 29, 42);
        doc.text(title, pageWidth / 2, y, { align: "center" });
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(121, 29, 42);
        doc.text(subtitle, pageWidth / 2, y + 7, { align: "center" });
      };
      const drawDeliveryRows = (rows, startY, rowHeight) => {
        rows.forEach(([heading, ...details], index) => {
          const top = startY + index * rowHeight;
          if (index === rows.length - 1) {
            doc.setFillColor(255, 242, 207);
            doc.rect(deliveryX, top - 5, deliveryWidth, rowHeight - 1, "F");
          }
          doc.setFont("times", "bold");
          doc.setFontSize(11.5);
          doc.setTextColor(121, 29, 42);
          doc.text(heading, deliveryX + 3, top + 1);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9.5);
          doc.setTextColor(49, 31, 26);
          details.forEach((detail, detailIndex) => doc.text(detail, deliveryX + 3, top + 7 + detailIndex * 5));
          if (index < rows.length - 1) {
            doc.setDrawColor(221, 190, 117);
            doc.setLineWidth(0.25);
            doc.line(deliveryX, top + rowHeight - 2, deliveryX + deliveryWidth, top + rowHeight - 2);
          }
        });
      };
      if (finnish) {
        drawDeliveryTitle("TOIMITUSMAKSUT", "Laskettu Lidl Pateniemen myymälästä", 34);
        drawDeliveryRows([
          ["Enintään 3 km", "Alle 15 €: 2 € toimitusmaksu", "Vähintään 15 €: ilmainen toimitus"],
          ["Yli 3 km – enintään 7 km", "3,50 € toimitusmaksu"],
          ["Yli 7 km – enintään 15 km", "6 € toimitusmaksu"],
          ["Yli 75 € tilaukset", "Ilmainen toimitus"],
        ], 56, 25);
      } else {
        drawDeliveryTitle("DELIVERY CHARGES", "From Lidl Store, Pateniemi", 34);
        drawDeliveryRows([
          ["Within 3 km", "Orders below €15: €2 delivery fee", "Orders of €15 and above: free delivery"],
          ["More than 3 km – up to 7 km", "€3.50 delivery fee"],
          ["More than 7 km – up to 15 km", "€6 delivery fee"],
          ["Orders above €75", "Free delivery"],
        ], 56, 25);
      }

      await showProgress("Starting the PDF download…");
      const filename = `desi-dawat-current-menu-${finnish ? "fi" : "en"}.pdf`;
      const pdfUrl = URL.createObjectURL(doc.output("blob"));
      setCurrentMenuDownload((previous) => {
        if (previous?.url) URL.revokeObjectURL(previous.url);
        return { url: pdfUrl, filename, language: finnish ? "Finnish" : "English" };
      });
      const link = document.createElement("a");
      link.href = pdfUrl;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setMessage(`${finnish ? "Finnish" : "English"} menu PDF is ready. If it did not download automatically, use the link below.`);
    } catch (downloadError) {
      setError(downloadError.message || "Could not create the menu PDF.");
    } finally {
      staging?.remove();
      setDownloadingCurrentMenu(false);
      setCurrentMenuProgress("");
    }
  }

  async function downloadCategoryImage(category) {
    setError("");
    setMessage("");
    setDownloadingCategory(category);
    try {
      const menuData = await getAdminMenu(token);
      const freshMenu = Array.isArray(menuData) ? menuData : menuData?.items || [];
      const categoryItems = freshMenu.filter((item) =>
        (publicMode ? Boolean(Number(item.is_available)) : true) &&
        selectedIds.includes(String(item.item_id)) &&
        (item.main_category || "Menu") === category
      );
      if (!categoryItems.length) {
        throw new Error(`Select at least one available dish in ${category} before downloading its image.`);
      }
      setItems(freshMenu);

      const width = 1200;
      const scale = 2;
      const pad = 72;
      const hasLetterhead = category === "Curries";
      const headerHeight = hasLetterhead ? 450 : 190;
      const footerHeight = 54;
      const rowHeights = categoryItems.map((item) => {
        const descriptionLines = Math.min(3, Math.max(1, Math.ceil(String(item.short_information || "").length / 82)));
        const extraNameLine = Math.max(0, getBilingualMenuLines(item.item_name || item.item_name_en).length - 1) * 28;
        return 128 + descriptionLines * 25 + extraNameLine;
      });
      const height = headerHeight + rowHeights.reduce((sum, value) => sum + value, 0) + footerHeight;
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the category image.");
      context.scale(scale, scale);
      context.fillStyle = "#fffaf3";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#c79b35";
      context.lineWidth = 5;
      context.strokeRect(28, 28, width - 56, height - 56);

      context.textAlign = "center";
      context.fillStyle = "#791d2a";
      if (hasLetterhead) {
        const logo = await loadFlyerImage("/images/LOGO.jpeg");
        if (logo) context.drawImage(logo, (width - 108) / 2, 50, 108, 108);
        context.font = "bold 42px Georgia, serif";
        context.fillText(LETTERHEAD.name, width / 2, 204);
        context.fillStyle = "#791d2a";
        context.font = "bold 20px Arial, sans-serif";
        context.fillText(LETTERHEAD.finnish, width / 2, 238);
        context.fillText(LETTERHEAD.english, width / 2, 264);
        context.fillStyle = "#30150e";
        context.font = "18px Arial, sans-serif";
        context.fillText(LETTERHEAD.address, width / 2, 292);
        context.fillText(`Puh. / Tel. ${LETTERHEAD.phone}`, width / 2, 318);
        context.fillText(`Email: ${LETTERHEAD.email}`, width / 2, 344);
      }
      context.strokeStyle = "#c79b35";
      context.lineWidth = 4;
      context.beginPath();
      const dividerY = hasLetterhead ? 366 : 126;
      context.moveTo(pad, dividerY);
      context.lineTo(width - pad, dividerY);
      context.stroke();

      context.fillStyle = "#791d2a";
      context.font = "bold 34px Georgia, serif";
      context.fillText(category, width / 2, hasLetterhead ? 414 : 100);

      const images = await Promise.all(categoryItems.map(async (item) =>
        (await loadFlyerImage(getFlyerImageUrl(item))) || await loadFlyerImage(getFlyerFallbackUrl(item))
      ));
      let y = headerHeight;
      categoryItems.forEach((item, index) => {
        const rowHeight = rowHeights[index];
        context.fillStyle = index % 2 === 0 ? "#eaf7f6" : "#fff2db";
        context.fillRect(pad, y, width - pad * 2, rowHeight - 10);
        context.textAlign = "left";
        context.fillStyle = "#087f8c";
        context.font = "bold 26px Arial, sans-serif";
        context.fillText(item.display_code ? `${item.display_code}.` : "", pad + 14, y + 66);
        if (images[index]) context.drawImage(images[index], pad + 72, y + 22, 92, 92);
        context.fillStyle = "#30150e";
        context.font = "bold 25px Georgia, serif";
        const itemNameLines = getBilingualMenuLines(item.item_name || item.item_name_en || "Menu item");
        itemNameLines.forEach((line, lineIndex) => context.fillText(line, pad + 184, y + 48 + lineIndex * 28, 640));
        context.textAlign = "right";
        context.fillStyle = "#791d2a";
        context.font = "bold 25px Arial, sans-serif";
        context.fillText(`€${Number(item.price_eur || 0).toFixed(2)}`, width - pad - 18, y + 48);
        context.textAlign = "left";
        context.fillStyle = "#51443a";
        context.font = "19px Arial, sans-serif";
        drawWrappedText(context, formatBilingualMenuText(item.short_information || ""), pad + 184, y + 82 + Math.max(0, itemNameLines.length - 1) * 28, width - 2 * pad - 220, 25);
        y += rowHeight;
      });

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error(`Could not create the ${category} image.`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const filename = category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "menu";
      link.href = url;
      link.download = `desi-dawat-${filename}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`${category} image downloaded.`);
    } catch (downloadError) {
      setError(downloadError.message || `Could not create the ${category} image.`);
    } finally {
      setDownloadingCategory("");
    }
  }

  async function downloadInfoImage(kind) {
    setError("");
    setMessage("");
    setDownloadingInfoImage(kind);
    try {
      const width = 1200;
      const height = kind === "order" ? 1120 : kind === "delivery" ? 1320 : 1500;
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the information image.");
      context.scale(scale, scale);
      context.fillStyle = "#fffaf3";
      context.fillRect(0, 0, width, height);

      const margin = 72;
      const cardX = margin;
      const cardY = 64;
      const cardWidth = width - margin * 2;
      const cardHeight = height - cardY - 64;
      context.fillStyle = kind === "order" ? "#eefafa" : "#fffdf7";
      context.strokeStyle = kind === "order" ? "#087f8c" : "#c79b35";
      context.lineWidth = 5;
      context.beginPath();
      context.roundRect(cardX, cardY, cardWidth, cardHeight, 20);
      context.fill();
      context.stroke();

      const x = cardX + 40;
      const contentWidth = cardWidth - 80;
      let y = cardY + 70;
      context.textAlign = "left";
      context.fillStyle = kind === "order" ? "#07515a" : "#791d2a";
      context.font = "bold 38px Georgia, serif";

      if (kind === "order") {
        context.fillText("TILAUS / ORDER", x, y);
        y += 62;
        context.fillStyle = "#30150e";
        context.font = "26px Arial, sans-serif";
        y = drawWrappedText(context, "Tee tilaus WhatsAppilla:", x, y, contentWidth, 36) + 18;
        y = drawWrappedText(context, "Place your order via WhatsApp:", x, y, contentWidth, 36) + 28;
        context.font = "bold 25px Arial, sans-serif";
        y = drawWrappedText(context, "Koska kaikki annokset valmistetaan tuoreina, tee tilauksesi vähintään tuntia ennen toivomaasi nouto- tai toimitusaikaa.", x, y, contentWidth, 36) + 18;
        y = drawWrappedText(context, "As all orders are prepared fresh, please place your order via WhatsApp at least one hour before your preferred pickup or delivery time.", x, y, contentWidth, 36) + 30;

        context.fillStyle = "#e8f5ec";
        context.strokeStyle = "#128c4a";
        context.lineWidth = 4;
        context.beginPath();
        context.roundRect(x, y - 38, 550, 72, 12);
        context.fill();
        context.stroke();
        context.fillStyle = "#075e36";
        context.font = "bold 32px Arial, sans-serif";
        context.fillText("WhatsApp: +358 44 980 3211", x + 22, y + 8);
        y += 82;

        context.fillStyle = "#07515a";
        context.font = "bold 26px Arial, sans-serif";
        context.fillText("Ilmoita viestissäsi:", x, y);
        y += 44;
        context.fillStyle = "#30150e";
        context.font = "bold 24px Arial, sans-serif";
        const fiFields = ["• Annoksen numero", "• Määrä", "• Toivottu nouto- tai toimitusaika", "• Toimitusosoite kotiinkuljetuksessa", "• Mahdolliset ruoka-allergiat"];
        const enFields = ["• Item number", "• Quantity", "• Preferred pickup or delivery time", "• Delivery address (for home delivery)", "• Food allergies (if any)"];
        const drawFieldColumns = (fields) => {
          const columnWidth = contentWidth / 2 - 12;
          for (let i = 0; i < fields.length; i += 2) {
            const rowY = y;
            const leftY = drawWrappedText(context, fields[i], x, rowY, columnWidth, 34);
            const rightY = fields[i + 1]
              ? drawWrappedText(context, fields[i + 1], x + contentWidth / 2, rowY, columnWidth, 34)
              : rowY;
            y = Math.max(leftY, rightY) + 10;
          }
        };
        drawFieldColumns(fiFields);
        y += 16;
        context.fillStyle = "#07515a";
        context.font = "bold 26px Arial, sans-serif";
        context.fillText("Please include these details:", x, y);
        y += 44;
        context.fillStyle = "#30150e";
        context.font = "bold 24px Arial, sans-serif";
        drawFieldColumns(enFields);
      } else if (kind === "delivery") {
        context.textAlign = "center";
        context.fillText("TOIMITUSMAKSUT", width / 2, y);
        y += 42;
        context.font = "bold 21px Arial, sans-serif";
        context.fillText("Laskettu Lidl Pateniemen myymälästä", width / 2, y);
        y += 46;
        const rows = [
          ["Enintään 3 km", "Alle 15 €: 2 € toimitusmaksu", "Vähintään 15 €: ilmainen toimitus"],
          ["Yli 3 km – enintään 7 km", "3,50 € toimitusmaksu"],
          ["Yli 7 km – enintään 15 km", "6 € toimitusmaksu"],
          ["Yli 75 € tilaukset", "Ilmainen toimitus"],
        ];
        const enRows = [
          ["Within 3 km", "Orders below €15: €2 delivery fee", "Orders of €15 and above: free delivery"],
          ["More than 3 km – up to 7 km", "€3.50 delivery fee"],
          ["More than 7 km – up to 15 km", "€6 delivery fee"],
          ["Orders above €75", "Free delivery"],
        ];
        const drawChargeRows = (data) => {
          data.forEach((row, index) => {
            context.textAlign = "left";
            context.fillStyle = index === data.length - 1 ? "#fff2d1" : "#fffdf7";
            const rowHeight = row.length > 2 ? 126 : 100;
            context.fillRect(x, y, contentWidth, rowHeight);
            context.fillStyle = "#791d2a";
            context.font = "bold 27px Georgia, serif";
            context.fillText(row[0], x + 18, y + 34);
            context.fillStyle = "#30150e";
            context.font = "23px Arial, sans-serif";
            let rowY = y + 68;
            row.slice(1).forEach((detail) => {
              rowY = drawWrappedText(context, detail, x + 18, rowY, contentWidth - 36, 30);
            });
            y += rowHeight + 6;
            context.strokeStyle = "#d8b66a";
            context.lineWidth = 1;
            context.beginPath();
            context.moveTo(x, y - 4);
            context.lineTo(x + contentWidth, y - 4);
            context.stroke();
          });
        };
        drawChargeRows(rows);
        // Leave a clear gap between the Finnish and English sections. The
        // heading must begin below the final Finnish row, not on top of it.
        y += 44;
        context.textAlign = "center";
        context.fillStyle = "#791d2a";
        context.font = "bold 36px Georgia, serif";
        context.fillText("DELIVERY CHARGES", width / 2, y);
        y += 40;
        context.fillStyle = "#51443c";
        context.font = "bold 21px Arial, sans-serif";
        context.fillText("From Lidl Store, Pateniemi", width / 2, y);
        y += 42;
        drawChargeRows(enRows);
      } else {
        context.textAlign = "center";
        context.fillStyle = "#791d2a";
        context.font = "bold 38px Georgia, serif";
        context.fillText("ALLERGEENIOPAS / ALLERGEN GUIDE", width / 2, y);
        y += 44;
        context.fillStyle = "#51443c";
        context.font = "21px Arial, sans-serif";
        context.fillText("Annoksen koodi kertoo, mitä allergeeneja annos voi sisältää.", width / 2, y);
        y += 30;
        context.fillText("Dish codes show which allergens a dish may contain.", width / 2, y);

        const allergens = await Promise.all(flyerAllergenOptions.map(async ([code, bilingualLabel]) => {
          const [finnish, english] = bilingualLabel.split(" / ");
          return {
            code,
            finnish: finnish || bilingualLabel,
            english: english || "",
            icon: await loadFlyerImage(allergenIconAssetPaths[code]),
          };
        }));
        const columns = 2;
        const gapX = 20;
        const gapY = 14;
        const cardWidth = (contentWidth - gapX) / columns;
        const cardHeight = 204;
        const gridY = cardY + 238;

        allergens.forEach(({ code, finnish, english, icon }, index) => {
          const column = index % columns;
          const row = Math.floor(index / columns);
          const cardX = x + column * (cardWidth + gapX);
          const cardTop = gridY + row * (cardHeight + gapY);

          context.fillStyle = "#fffdf8";
          context.strokeStyle = "#dfbd78";
          context.lineWidth = 2;
          context.beginPath();
          context.roundRect(cardX, cardTop, cardWidth, cardHeight, 12);
          context.fill();
          context.stroke();
          context.fillStyle = "#791d2a";
          context.beginPath();
          context.roundRect(cardX, cardTop, 8, cardHeight, [12, 0, 0, 12]);
          context.fill();

          if (icon) context.drawImage(icon, cardX + 22, cardTop + 24, 58, 58);
          context.textAlign = "left";
          context.fillStyle = "#087f8c";
          context.font = "bold 25px Arial, sans-serif";
          context.fillText(code, cardX + 22, cardTop + 116);
          const labelX = cardX + 96;
          const labelWidth = cardWidth - 116;
          context.fillStyle = "#791d2a";
          context.font = "bold 19px Arial, sans-serif";
          const finnishEnd = drawWrappedText(context, finnish, labelX, cardTop + 42, labelWidth, 25);
          context.fillStyle = "#51443c";
          context.font = "18px Arial, sans-serif";
          drawWrappedText(context, english, labelX, finnishEnd + 5, labelWidth, 24);
        });

        context.textAlign = "center";
        context.fillStyle = "#51443c";
        context.font = "18px Arial, sans-serif";
        context.fillText("Kerrothan meille mahdollisista ruoka-allergioistasi. / Please inform us of any food allergies.", width / 2, height - 98);
      }

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Could not create the information image.");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = kind === "order"
        ? "desi-dawat-order-instructions.png"
        : kind === "delivery"
          ? "desi-dawat-delivery-charges.png"
          : "desi-dawat-allergen-guide.png";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(kind === "order"
        ? "Order instructions image downloaded."
        : kind === "delivery"
          ? "Delivery charges image downloaded."
          : "Allergen information image downloaded.");
    } catch (downloadError) {
      setError(downloadError.message || "Could not create the information image.");
    } finally {
      setDownloadingInfoImage("");
    }
  }

  async function uploadCustomDishImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const data = new FormData();
    data.append("image", file);
    setCustomDishUploadError("");
    setUploadingCustomDishImage(true);
    try {
      const response = await fetch(`${API_BASE}/admin/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: data,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Image upload failed.");
      setCustomDishDraft((draft) => ({ ...draft, image_url: `${API_ORIGIN}${result.image_url}` }));
    } catch (uploadError) {
      setCustomDishUploadError(uploadError.message || "Could not upload the food image.");
    } finally {
      setUploadingCustomDishImage(false);
      event.target.value = "";
    }
  }

  async function runDishAi(action) {
    if (!dishAiModel) { setDishAiStatus("Start Ollama and install a local model first."); return; }
    const sourceName = customDishDraft.item_name.trim();
    if (!sourceName) { setDishAiStatus("Enter the English dish name first."); return; }
    setDishAiBusy(action);
    setDishAiStatus(action === "description" ? "Ollama is writing a description…" : "Ollama is translating…");
    try {
      if (action === "description") {
        const result = await writeMenuItemDescription(token, {
          name: sourceName,
          category: "DaySpecial",
          subcategory: customDishDraft.subcategory,
          known_details: customDishDraft.known_details || "",
          model: dishAiModel,
        });
        setCustomDishDraft((draft) => ({ ...draft, short_information: result.description || "" }));
        setDishAiStatus(`Description written with ${result.model || dishAiModel}. Review and edit before saving.`);
      } else {
        const result = await translateMenuText(token, {
          text: action === "name" ? sourceName : customDishDraft.short_information.trim(),
          field: action === "description-translate" ? "description" : action,
          model: dishAiModel,
          max_characters: action === "name" ? 200 : 240,
        });
        setCustomDishDraft((draft) => ({ ...draft, [action === "name" ? "item_name_fi" : "short_information_fi"]: result.translation || "" }));
        setDishAiStatus(`Finnish translation added with ${result.model || dishAiModel}. Review and edit before saving.`);
      }
    } catch (aiError) {
      setDishAiStatus(aiError.message || "Ollama could not complete that request.");
    } finally {
      setDishAiBusy("");
    }
  }

  async function addCustomSpecial() {
    const itemName = customDishDraft.item_name.trim();
    const price = Number(customDishDraft.price_eur);
    if (!itemName) { setError("Enter the English name for the new special dish."); return; }
    if (customDishDraft.price_eur === "" || !Number.isFinite(price) || price < 0) { setError("Enter a valid price for the new special dish."); return; }
    const finnishName = customDishDraft.item_name_fi.trim();
    const englishInfo = customDishDraft.short_information.trim();
    const finnishInfo = customDishDraft.short_information_fi.trim();
    const bilingual = (english, finnish) => [english.trim(), finnish.trim()].filter(Boolean).join(" | ");
    const payload = {
      ...customDishDraft,
      display_code: customDishDraft.display_code.trim(),
      main_category: "DaySpecial",
      item_name: bilingual(itemName, finnishName),
      short_information: bilingual(englishInfo, finnishInfo),
      item_name_fi: finnishName,
      short_information_fi: finnishInfo,
      price_eur: price,
      allergen_codes: [...customDishDraft.allergen_codes],
      is_available: Boolean(customDishDraft.is_available),
    };
    setSavingCustomDish(true);
    setError("");
    setMessage("");
    try {
      const savedItem = await saveMenuItem(token, payload);
      if (!savedItem?.item_id) throw new Error("The dish was saved, but the menu did not return its item record. Refresh the menu before adding another copy.");
      setItems((current) => [...current.filter((item) => String(item.item_id) !== String(savedItem.item_id)), savedItem]);
      if (savedItem.is_available && customDishDraft.is_available) toggleItem(savedItem.item_id, true);
      setCustomDishDraft({ display_code: "", main_category: "DaySpecial", subcategory: "", item_name: "", item_name_fi: "", quantity_serving: "1 serving", price_eur: "", short_information: "", short_information_fi: "", known_details: "", image_url: "", allergen_codes: [], is_available: true });
      setCustomDishUploadError("");
      setMessage("Dish saved to the DaySpecial menu category and added to this flyer.");
    } catch (saveError) {
      setError(saveError.message || "Could not save this dish to the menu.");
    } finally {
      setSavingCustomDish(false);
    }
  }

  function changeFlyerFormat(nextFormat) {
    if (nextFormat === "today-special") {
      // Start with no dishes selected so the administrator deliberately chooses today's specials.
      setSelectedIds([]);
    } else if (format === "today-special") {
      setSelectedIds(items.filter((item) => Boolean(Number(item.is_available))).map((item) => String(item.item_id)));
    }
    setFormat(nextFormat);
  }

  async function downloadTodaySpecialImage() {
    if (format !== "today-special") return;
    setGenerating(true);
    setError("");
    setMessage("");
    try {
      const [menuData, hoursData] = await Promise.all([getAdminMenu(token), getOpeningHours()]);
      const freshMenu = Array.isArray(menuData) ? menuData : menuData?.items || [];
      const selectedMenuItems = freshMenu.filter((item) =>
        (publicMode ? Boolean(Number(item.is_available)) : true) && selectedIds.includes(String(item.item_id))
      );
      const selectedItems = [
        ...selectedIds.map((id) => selectedMenuItems.find((item) => String(item.item_id) === String(id))).filter(Boolean),
        ...customSpecialItems.filter((item) => item.is_available),
      ];
      const latestHours = Array.isArray(hoursData) ? hoursData : hoursData?.hours || [];
      if (!selectedItems.length) throw new Error("Select at least one available dish for Today's Special.");
      setItems(freshMenu);
      setOpeningHours(latestHours);

      const canvas = document.createElement("canvas");
      const scale = 2;
      const width = 1200;
      const pad = 56;
      const rowHeights = selectedItems.map((item) => 154 + ((item.short_information || "").length > 115 ? 24 : 0) + Math.max(0, getBilingualMenuLines(item.item_name || item.item_name_en).length - 1) * 22);
      const usedAllergenCodes = new Set(selectedItems.flatMap(getFlyerAllergenCodes));
      const selectedAllergens = flyerAllergenOptions.filter(([code]) => usedAllergenCodes.has(code));
      const allergenImages = new Map(await Promise.all(selectedAllergens.map(async ([code]) => [code, await loadFlyerImage(allergenIconAssetPaths[code])])));
      const allergenLegendHeight = selectedAllergens.length ? 230 + Math.ceil(selectedAllergens.length / 2) * 48 : 0;
      // Keep the image sized to the letterhead, timings and selected dishes;
      // order instructions are provided as a separate downloadable image.
      const height = 478 + rowHeights.reduce((sum, value) => sum + value, 0) + allergenLegendHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const context = canvas.getContext("2d");
      context.scale(scale, scale);
      context.fillStyle = "#fffaf3";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#c79b35";
      context.lineWidth = 5;
      context.strokeRect(28, 28, width - 56, height - 56);

      const dayKeys = { mon: ["mon", "mon_thu"], tue: ["tue", "mon_thu"], wed: ["wed", "mon_thu"], thu: ["thu", "mon_thu"], fri: ["fri"], sat: ["sat"], sun: ["sun"] };
      const dayEntry = (dayKeys[day] || [day]).map((key) => latestHours.find((entry) => entry.day_key === key)).find(Boolean);
      const dayPeriod = dayEntry ? getFlyerPeriod(dayEntry) : "Opening hours unavailable";
      const weekdayNumbers = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
      const flyerDate = new Date();
      flyerDate.setHours(12, 0, 0, 0);
      if (weekdayNumbers[day] !== undefined) flyerDate.setDate(flyerDate.getDate() + ((weekdayNumbers[day] - flyerDate.getDay() + 7) % 7));
      const finnishDate = new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "long", year: "numeric" }).format(flyerDate);
      const englishDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "long", year: "numeric" }).format(flyerDate);
      const finnishDay = new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", weekday: "long" }).format(flyerDate);
      const englishDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", weekday: "long" }).format(flyerDate);

      // Compact masthead; the dishes remain the visual focus.
      context.fillStyle = "#fffdf8";
      context.fillRect(30, 30, width - 60, 190);
      context.strokeStyle = "#d6b56f";
      context.lineWidth = 2;
      context.strokeRect(30, 30, width - 60, 190);
      const logo = await loadFlyerImage("/images/LOGO.jpeg");
      if (logo) context.drawImage(logo, 54, 52, 96, 96);
      context.textAlign = "left";
      context.fillStyle = "#791d2a";
      context.font = "bold 38px Georgia, serif";
      context.fillText(LETTERHEAD.name, 172, 88);
      context.fillStyle = "#51443c";
      context.font = "bold 15px Arial, sans-serif";
      context.fillText(LETTERHEAD.finnish, 174, 116, 520);
      context.fillText(LETTERHEAD.english, 174, 138, 520);
      context.font = "15px Arial, sans-serif";
      context.fillText(LETTERHEAD.address + "  |  " + LETTERHEAD.phone, 174, 169, 540);
      context.fillText(LETTERHEAD.email, 174, 192, 540);

      const scheduleX = 760;
      const scheduleY = 48;
      const scheduleWidth = 380;
      context.fillStyle = "#fff2d4";
      context.strokeStyle = "#d6ae5c";
      context.beginPath(); context.roundRect(scheduleX, scheduleY, scheduleWidth, 152, 16); context.fill(); context.stroke();
      context.textAlign = "center";
      context.fillStyle = "#791d2a";
      context.font = "bold 21px Arial, sans-serif";
      context.fillText(finnishDay.toUpperCase() + " / " + englishDay.toUpperCase(), scheduleX + scheduleWidth / 2, scheduleY + 34, scheduleWidth - 24);
      context.fillStyle = "#51443c";
      context.font = "15px Arial, sans-serif";
      context.fillText(finnishDate + " / " + englishDate, scheduleX + scheduleWidth / 2, scheduleY + 62, scheduleWidth - 24);
      context.fillStyle = "#6f4c16";
      context.font = "bold 14px Arial, sans-serif";
      context.fillText("AUKIOLOAJAT / OPENING HOURS", scheduleX + scheduleWidth / 2, scheduleY + 94);
      context.fillStyle = "#30150e";
      context.font = "bold 26px Arial, sans-serif";
      context.fillText(dayPeriod, scheduleX + scheduleWidth / 2, scheduleY + 132);

      context.textAlign = "center";
      context.fillStyle = "#791d2a";
      context.font = "bold 31px Georgia, serif";
      context.fillText("P\u00c4IV\u00c4N ERIKOISET / TODAY SPECIAL", width / 2, 278, width - 120);
      context.strokeStyle = "#c79b35";
      context.lineWidth = 3;
      context.beginPath(); context.moveTo(220, 296); context.lineTo(width - 220, 296); context.stroke();
      let y = 310;
      context.fillStyle = "#f5ead5";
      context.beginPath();
      context.roundRect(pad, y, width - pad * 2, 42, 8);
      context.fill();
      context.textAlign = "left";
      context.fillStyle = "#6f1d2b";
      context.font = "bold 14px Arial, sans-serif";
      context.fillText("ANNOKSEN NRO", pad + 8, y + 17);
      context.fillText("ITEM NO.", pad + 8, y + 32);
      context.font = "bold 16px Arial, sans-serif";
      context.fillText("KUVAUS / DESCRIPTION", pad + 174, y + 26);
      context.textAlign = "right";
      context.fillText("HINTA / PRICE", width - pad - 12, y + 26);
      y += 50;

      const images = await Promise.all(selectedItems.map((item) => loadFlyerImage(getFlyerImageUrl(item))));
      for (let index = 0; index < selectedItems.length; index += 1) {
        const item = selectedItems[index];
        const rowHeight = rowHeights[index];
        context.fillStyle = index % 2 === 0 ? "#ffffff" : "#fffaf1";
        context.strokeStyle = "#e2c98f";
        context.lineWidth = 2;
        context.beginPath(); context.roundRect(pad, y, width - pad * 2, rowHeight - 10, 14); context.fill(); context.stroke();
        context.fillStyle = "#791d2a";
        context.beginPath(); context.roundRect(pad, y, 8, rowHeight - 10, 4); context.fill();
        context.textAlign = "left";
        context.fillStyle = "#087f8c";
        context.font = "bold 28px Arial, sans-serif";
        context.fillText(item.display_code ? `${item.display_code}.` : "", pad + 14, y + 46);
        if (images[index]) context.drawImage(images[index], pad + 70, y + 20, 96, 96);
        context.fillStyle = "#30150e";
        context.font = "bold 25px Georgia, serif";
        const itemNameLines = getBilingualMenuLines(item.item_name || item.item_name_en || "Menu item");
        const itemAllergenCodes = getFlyerAllergenCodes(item);
        itemNameLines.forEach((line, lineIndex) => {
          const lineY = y + 40 + lineIndex * 24;
          const isLastLineWithCodes = lineIndex === itemNameLines.length - 1 && itemAllergenCodes.length > 0;
          if (!isLastLineWithCodes) {
            context.fillText(line, pad + 174, lineY, 650);
            return;
          }

          const nameWidth = 520;
          context.fillText(line, pad + 174, lineY, nameWidth);
          const measuredNameWidth = Math.min(context.measureText(line).width, nameWidth);
          context.fillStyle = "#075e6b";
          context.font = "bold 18px Arial, sans-serif";
          context.fillText(`(${itemAllergenCodes.join(", ")})`, pad + 184 + measuredNameWidth, lineY, 125);
          context.fillStyle = "#30150e";
          context.font = "bold 25px Georgia, serif";
        });
        context.fillStyle = "#791d2a";
        context.textAlign = "right";
        context.font = "bold 25px Arial, sans-serif";
        context.fillText(`\u20ac${Number(item.price_eur || 0).toFixed(2)}`, width - pad - 18, y + 42);
        context.textAlign = "left";
        context.fillStyle = "#555555";
        context.font = "20px Arial, sans-serif";
        drawWrappedText(context, formatBilingualMenuText(item.short_information || ""), pad + 174, y + 72 + Math.max(0, itemNameLines.length - 1) * 24, width - 2 * pad - 210, 27);
        y += rowHeight;
      }

      if (selectedAllergens.length) {
        y += 24;
        const legendX = pad;
        const legendWidth = width - pad * 2;
        const legendTop = y;
        const legendHeight = allergenLegendHeight - 30;
        context.fillStyle = "#fffaf2";
        context.strokeStyle = "#c79b35";
        context.lineWidth = 2;
        context.beginPath();
        context.roundRect(legendX, legendTop, legendWidth, legendHeight, 12);
        context.fill();
        context.stroke();

        context.textAlign = "left";
        context.fillStyle = "#791d2a";
        context.font = "bold 25px Georgia, serif";
        context.fillText("Allergen information / Allergeenitiedot", legendX + 24, legendTop + 38);
        context.fillStyle = "#30150e";
        context.font = "18px Arial, sans-serif";
        drawWrappedText(
          context,
          "Allergens listed below may be present in dishes marked with the corresponding code. / Alla lueteltuja allergeeneja saattaa esiintyä ruoissa, joissa on vastaava koodi.",
          legendX + 24,
          legendTop + 70,
          legendWidth - 48,
          25
        );

        context.font = "bold 18px Arial, sans-serif";
        const columnGap = 34;
        const columnWidth = (legendWidth - 48 - columnGap) / 2;
        const listTop = legendTop + 126;
        selectedAllergens.forEach(([code, label], index) => {
          const column = index < Math.ceil(selectedAllergens.length / 2) ? 0 : 1;
          const row = column === 0 ? index : index - Math.ceil(selectedAllergens.length / 2);
          const textX = legendX + 24 + column * (columnWidth + columnGap);
          const itemY = listTop + row * 48;
          const icon = allergenImages.get(code);
          if (icon) context.drawImage(icon, textX, itemY - 24, 32, 32);
          context.fillStyle = "#791d2a";
          context.fillText(code, textX + 40, itemY);
          context.fillStyle = "#30150e";
          context.font = "17px Arial, sans-serif";
          drawWrappedText(context, label, textX + 86, itemY, columnWidth - 86, 22);
          context.font = "bold 18px Arial, sans-serif";
        });

        context.fillStyle = "#51443a";
        context.font = "16px Arial, sans-serif";
        context.fillText("Kerrothan meille mahdollisista ruoka-allergioistasi. / Please inform us of any food allergies.", legendX + 24, legendTop + legendHeight - 18);
      }

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("The flyer image could not be created. Please try again.");
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      const nextUrl = URL.createObjectURL(blob);
      setImageUrl(nextUrl);
      const link = document.createElement("a");
      link.href = nextUrl;
      link.download = `desi-dawat-todays-special-${day}.png`;
      link.click();
      setMessage("Today's Special image is ready. Use the download link below to save it again.");
    } catch (downloadError) {
      setError(downloadError.message || "Could not create the flyer image.");
    } finally {
      setGenerating(false);
    }
  }

  async function downloadTwoPageImages() {
    if (format !== "two-page") return;
    const isTodaySpecial = false;
    setGenerating(true);
    setError("");
    setMessage("");
    twoPageImageUrls.forEach(({ url }) => URL.revokeObjectURL(url));
    setTwoPageImageUrls([]);
    if (clickablePage2Url) URL.revokeObjectURL(clickablePage2Url);
    setClickablePage2Url("");
    try {
      const [menuData, hoursData] = await Promise.all([getAdminMenu(token), getOpeningHours()]);
      const freshMenu = Array.isArray(menuData) ? menuData : menuData?.items || [];
      const flyerItems = freshMenu.filter((item) =>
        (publicMode ? Boolean(Number(item.is_available)) : true) && selectedIds.includes(String(item.item_id))
      );
      const latestHours = Array.isArray(hoursData) ? hoursData : hoursData?.hours || [];
      if (!flyerItems.length) throw new Error("Select at least one menu item before generating the flyer.");
      setItems(freshMenu);
      setOpeningHours(latestHours);

      const width = 1200;
      const height = 1697;
      const pad = 76;
      const scale = 2;
      const pageCanvas = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = width * scale;
        canvas.height = height * scale;
        const context = canvas.getContext("2d");
        context.scale(scale, scale);
        context.fillStyle = "#fffaf3";
        context.fillRect(0, 0, width, height);
        context.strokeStyle = "#c79b35";
        context.lineWidth = 5;
        context.strokeRect(28, 28, width - 56, height - 56);
        const logo = await loadFlyerImage("/images/LOGO.jpeg");
        if (logo) context.drawImage(logo, (width - 116) / 2, 56, 116, 116);
        context.textAlign = "center";
        context.fillStyle = "#791d2a";
        context.font = "bold 45px Georgia, serif";
        context.fillText(LETTERHEAD.name, width / 2, 208);
        context.fillStyle = "#791d2a";
        context.font = "bold 20px Arial, sans-serif";
        context.fillText(LETTERHEAD.finnish, width / 2, 242);
        context.fillText(LETTERHEAD.english, width / 2, 268);
        context.fillStyle = "#30150e";
        context.font = "19px Arial, sans-serif";
        context.fillText(LETTERHEAD.address, width / 2, 294);
        context.fillText(`Puh. / Tel. ${LETTERHEAD.phone}`, width / 2, 320);
        context.fillText(`Email: ${LETTERHEAD.email}`, width / 2, 346);
        context.strokeStyle = "#c79b35";
        context.lineWidth = 4;
        context.beginPath(); context.moveTo(pad, 352); context.lineTo(width - pad, 352); context.stroke();
        return { canvas, context };
      };
      const scheduleLines = getFlyerScheduleLines(latestHours);
      const eveningText = scheduleLines.join(" • ");

      const first = await pageCanvas();
      const ctx = first.context;
      const flyerTitle = day === "all-menu" ? "MENU CARD / RUOKALISTA" : `${(flyerDays.find(([key]) => key === day)?.[1] || "Daily").toUpperCase()} MENU / PÄIVÄN RUOKALISTA`;
      ctx.fillStyle = "#791d2a";
      ctx.font = "bold 30px Georgia, serif";
      ctx.fillText(isTodaySpecial ? "PÄIVÄN ERIKOISET / TODAY’S SPECIAL" : flyerTitle, width / 2, 390);
      let y = 430;
      if (isTodaySpecial) {
        const selectedDay = flyerDays.find(([key]) => key === day)?.[1] || "Today";
        ctx.fillStyle = "#791d2a";
        ctx.font = "bold 24px Georgia, serif";
        ctx.fillText(selectedDay, width / 2, y);
        y += 20;
        ctx.fillStyle = "#d7f7f5";
        ctx.strokeStyle = "#087f8c";
        ctx.lineWidth = 3;
        ctx.fillRect(width / 2 - 225, y, 450, 66);
        ctx.strokeRect(width / 2 - 225, y, 450, 66);
        ctx.fillStyle = "#07515a";
        ctx.font = "bold 28px Arial, sans-serif";
        ctx.fillText("✨ TODAY’S SPECIAL ✨", width / 2, y + 43);
        y += 94;
      }
      ctx.fillStyle = "#07515a";
      ctx.font = "bold 19px Arial, sans-serif";
      ctx.fillText(`Aukioloajat / Opening hours: ${eveningText}`, width / 2, y, width - 2 * pad);
      ctx.textAlign = "left";
      y += 54;
      const categories = [...new Set(flyerItems.map((item) => item.main_category || "Menu"))];
      const itemImageEntries = await Promise.all(flyerItems.map(async (item) => [String(item.item_id), await loadFlyerImage(getFlyerImageUrl(item))]));
      const itemImages = new Map(itemImageEntries);
      const rowHeight = Math.min(150, Math.max(68, 1030 / flyerItems.length));
      for (const category of categories) {
        ctx.fillStyle = "#791d2a";
        ctx.font = "bold 26px Georgia, serif";
        ctx.fillText(category, pad, y);
        y += 38;
        for (const item of flyerItems.filter((entry) => (entry.main_category || "Menu") === category)) {
          ctx.fillStyle = flyerItems.indexOf(item) % 2 ? "#eef8f7" : "#fff2db";
          ctx.fillRect(pad, y, width - 2 * pad, rowHeight - 8);
          const itemImage = itemImages.get(String(item.item_id));
          ctx.textAlign = "left";
          ctx.fillStyle = "#087f8c";
          const compact = rowHeight < 95;
          ctx.font = `bold ${compact ? 15 : 18}px Arial, sans-serif`;
          ctx.fillText(item.display_code ? `${item.display_code}.` : "", pad + 8, y + (compact ? 30 : 34));
          if (itemImage) ctx.drawImage(itemImage, pad + 48, y + 9, 60, 60);
          ctx.fillStyle = "#30150e";
          ctx.font = `${compact ? "bold 17px" : "bold 22px"} Georgia, serif`;
          const itemNameLines = getBilingualMenuLines(item.item_name || item.item_name_en || "Menu item");
          itemNameLines.forEach((line, lineIndex) => ctx.fillText(line, pad + 122, y + (compact ? 27 : 30) + lineIndex * (compact ? 18 : 23), 660));
          ctx.textAlign = "right";
          ctx.fillStyle = "#791d2a";
          ctx.font = `bold ${compact ? 18 : 22}px Arial, sans-serif`;
          ctx.fillText(`€${Number(item.price_eur || 0).toFixed(2)}`, width - pad - 12, y + (compact ? 27 : 30));
          ctx.textAlign = "left";
          ctx.fillStyle = "#555";
          ctx.font = `${compact ? 14 : 17}px Arial, sans-serif`;
          drawWrappedText(ctx, formatBilingualMenuText(item.short_information || ""), pad + 122, y + (compact ? 50 : 60) + Math.max(0, itemNameLines.length - 1) * (compact ? 18 : 23), width - 2 * pad - 148, compact ? 17 : 22);
          y += rowHeight;
        }
        y += 10;
      }

      const second = await pageCanvas();
      const c2 = second.context;
      if (isTodaySpecial) {
        // Recreate the PDF's second-page pre-order card. The matching SVG below
        // adds a real WhatsApp link while keeping the visible artwork unchanged.
        c2.fillStyle = "#ffffff";
        c2.fillRect(0, 0, width, height);
        const cardX = 150;
        const cardY = 430;
        const cardW = 900;
        const cardH = 800;
        c2.strokeStyle = "#008c99";
        c2.lineWidth = 3;
        c2.beginPath();
        c2.roundRect(cardX, cardY, cardW, cardH, 20);
        c2.stroke();
        c2.textAlign = "left";
        c2.fillStyle = "#07515a";
        c2.font = "bold 32px Georgia, serif";
        c2.fillText("ENNAKKOTILAUS / PRE-ORDER", cardX + 32, cardY + 58);
        c2.fillStyle = "#30150e";
        c2.font = "21px Georgia, serif";
        c2.fillText("Tee ennakkotilaus WhatsAppilla:", cardX + 32, cardY + 106);
        c2.fillText("Place your pre-order via WhatsApp:", cardX + 32, cardY + 144);
        c2.fillStyle = "#e8f5ec";
        c2.strokeStyle = "#128c4a";
        c2.lineWidth = 3;
        c2.beginPath();
        c2.roundRect(cardX + 32, cardY + 164, 420, 62, 12);
        c2.fill();
        c2.stroke();
        c2.fillStyle = "#075e36";
        c2.font = "bold 24px Arial, sans-serif";
        c2.fillText("WhatsApp: +358 44 980 3211", cardX + 52, cardY + 204);
        c2.fillStyle = "#07515a";
        c2.font = "bold 22px Georgia, serif";
        c2.fillText("Ilmoita viestissäsi:", cardX + 32, cardY + 274);
        c2.fillStyle = "#30150e";
        c2.font = "bold 21px Georgia, serif";
        const fiY = [cardY + 316, cardY + 354];
        ["•  Annoksen numero", "•  Toivottu nouto- tai toimitusaika", "•  Mahdolliset ruoka-allergiat"].forEach((text, index) => c2.fillText(text, cardX + 42, fiY[index] || cardY + 392));
        ["•  Määrä", "•  Toimitusosoite kotiinkuljetuksessa"].forEach((text, index) => c2.fillText(text, cardX + 500, fiY[index]));
        c2.fillStyle = "#07515a";
        c2.font = "bold 22px Georgia, serif";
        c2.fillText("Please include these details:", cardX + 32, cardY + 432);
        c2.fillStyle = "#30150e";
        c2.font = "bold 21px Georgia, serif";
        ["•  Item number", "•  Preferred pickup or delivery time", "•  Food allergies (if any)"].forEach((text, index) => c2.fillText(text, cardX + 42, cardY + 474 + index * 38));
        ["•  Quantity", "•  Delivery address (for home delivery)"].forEach((text, index) => c2.fillText(text, cardX + 500, cardY + 474 + index * 38));
        c2.textAlign = "center";
        c2.fillStyle = "#791d2a";
        c2.font = "bold 22px Georgia, serif";
        c2.fillText("🙏 Kiitos, että valitset Desi Dawatin! ❤️", width / 2, cardY + 690);
        c2.fillText("🙏 Thank you for choosing Desi Dawat! ❤️", width / 2, cardY + 730);
      } else {
        c2.textAlign = "center";
        c2.fillStyle = "#791d2a";
        c2.font = "bold 38px Georgia, serif";
        c2.fillText("NÄIN TILAAT / HOW TO ORDER", width / 2, 386);
        c2.fillStyle = "#07515a";
        c2.font = "bold 28px Arial, sans-serif";
        c2.fillText("WhatsApp: +358 44 980 3211", width / 2, 456);
        c2.fillStyle = "#30150e";
        c2.font = "24px Arial, sans-serif";
        c2.fillText("Lähetä tuotenumero, määrä ja toivottu nouto- tai toimitusaika.", width / 2, 510, width - 2 * pad);
        c2.fillText("Send the item number, quantity and preferred pickup or delivery time.", width / 2, 550, width - 2 * pad);

        let boxY = 620;
        const orderCards = [
          ["1. Valitse annokset / Choose your items", "Ilmoita ruokalistan tuotenumero ja määrä. / Include each menu item number and quantity."],
          ["2. Nouto tai kotiinkuljetus / Pickup or delivery", "Kerro toivottu aika ja toimitusosoite kotiinkuljetuksessa. / State your preferred time and delivery address for home delivery."],
          ["3. Aukioloajat / Opening hours", eveningText || "Tarkista ajantasaiset aukioloajat / Check current opening hours."],
        ];
        for (const [heading, detail] of orderCards) {
          c2.fillStyle = "#eef8f7";
          c2.strokeStyle = "#087f8c";
          c2.lineWidth = 2;
          c2.fillRect(pad, boxY, width - 2 * pad, 176);
          c2.strokeRect(pad, boxY, width - 2 * pad, 176);
          c2.textAlign = "left";
          c2.fillStyle = "#07515a";
          c2.font = "bold 25px Georgia, serif";
          c2.fillText(heading, pad + 24, boxY + 48);
          c2.fillStyle = "#30150e";
          c2.font = "21px Arial, sans-serif";
          drawWrappedText(c2, detail, pad + 24, boxY + 90, width - 2 * pad - 48, 30);
          boxY += 202;
        }
        c2.textAlign = "center";
        c2.fillStyle = "#791d2a";
        c2.font = "bold 25px Georgia, serif";
        c2.fillText("Kiitos, että valitset Desi Dawatin!", width / 2, boxY + 35);
        c2.fillText("Thank you for choosing Desi Dawat!", width / 2, boxY + 75);
      }

      const makeUrl = (canvas) => new Promise((resolve, reject) => canvas.toBlob((blob) => {
        if (blob) resolve(URL.createObjectURL(blob));
        else reject(new Error("Could not create the flyer images."));
      }, "image/png"));
      const nextUrls = await Promise.all([makeUrl(first.canvas), makeUrl(second.canvas)]);
      twoPageImageUrls.forEach(({ url }) => URL.revokeObjectURL(url));
      setTwoPageImageUrls(nextUrls.map((url, index) => ({ url, page: index + 1 })));
      if (clickablePage2Url) URL.revokeObjectURL(clickablePage2Url);
      if (isTodaySpecial) {
        const svgPage = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="1697" viewBox="0 0 1200 1697" role="img" aria-label="Desi Dawat pre-order page">
  <rect width="1200" height="1697" fill="#fff"/>
  <rect x="150" y="430" width="900" height="800" rx="20" fill="#fff" stroke="#008c99" stroke-width="3"/>
  <g font-family="Georgia,serif" fill="#30150e">
    <text x="182" y="488" font-size="32" font-weight="bold" fill="#07515a">ENNAKKOTILAUS / PRE-ORDER</text>
    <text x="182" y="536" font-size="21">Tee ennakkotilaus WhatsAppilla:</text>
    <text x="182" y="574" font-size="21">Place your pre-order via WhatsApp:</text>
  </g>
  <a xlink:href="https://wa.me/358449803211" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer" aria-label="Message Desi Dawat on WhatsApp">
    <rect x="182" y="594" width="420" height="62" rx="12" fill="#e8f5ec" stroke="#128c4a" stroke-width="3"/>
    <text x="202" y="634" font-family="Arial,sans-serif" font-size="24" font-weight="bold" fill="#075e36" text-decoration="underline">WhatsApp: +358 44 980 3211</text>
  </a>
  <g font-family="Georgia,serif" fill="#30150e" font-size="21" font-weight="bold">
    <text x="182" y="704" fill="#07515a" font-size="22">Ilmoita viestissäsi:</text>
    <text x="192" y="746">• Annoksen numero</text><text x="192" y="784">• Toivottu nouto- tai toimitusaika</text><text x="192" y="822">• Mahdolliset ruoka-allergiat</text>
    <text x="650" y="746">• Määrä</text><text x="650" y="784">• Toimitusosoite kotiinkuljetuksessa</text>
    <text x="182" y="862" fill="#07515a" font-size="22">Please include these details:</text>
    <text x="192" y="904">• Item number</text><text x="192" y="942">• Preferred pickup or delivery time</text><text x="192" y="980">• Food allergies (if any)</text>
    <text x="650" y="904">• Quantity</text><text x="650" y="942">• Delivery address (for home delivery)</text>
  </g>
  <g text-anchor="middle" font-family="Georgia,serif" font-size="22" font-weight="bold" fill="#791d2a">
    <text x="600" y="1120">🙏 Kiitos, että valitset Desi Dawatin! ❤️</text>
    <text x="600" y="1160">🙏 Thank you for choosing Desi Dawat! ❤️</text>
  </g>
</svg>`;
        const svgUrl = URL.createObjectURL(new Blob([svgPage], { type: "image/svg+xml;charset=utf-8" }));
        setClickablePage2Url(svgUrl);
      } else {
        setClickablePage2Url("");
      }
      setMessage(isTodaySpecial
        ? "Both Today's Special page images are ready. Download each page using its link below."
        : "Both flyer page images are ready. Download each page using its link below.");
    } catch (downloadError) {
      setError(downloadError.message || "Could not create the two flyer page images.");
    } finally {
      setGenerating(false);
    }
  }

  async function generateFlyer() {
    const hasFlyerItems = format === "today-special" ? todaySpecialItems.length > 0 : availableItems.length > 0;
    if (format !== "welcome-message" && !hasFlyerItems) {
      setError(format === "today-special"
        ? "Select at least one available dish for Today's Special."
        : "Select at least one available menu item before generating the flyer.");
      return;
    }
    const flyerWindow = publicMode ? window : window.open("", "_blank", "width=1100,height=900");
    if (!flyerWindow) {
      setError("Please allow pop-ups to open and print the flyer.");
      return;
    }
    flyerWindow.focus();
    setGenerating(true);
    setError("");
    setMessage("");

    // Refresh immediately before rendering so an open manager cannot print stale menu text.
    let flyerItems = format === "today-special" ? todaySpecialItems : availableItems;
    let flyerOpeningHours = openingHours;
    try {
      const [menuData, hoursData] = await Promise.all([
        publicMode ? getMenu() : getAdminMenu(token),
        getOpeningHours(),
      ]);
      const freshMenu = Array.isArray(menuData) ? menuData : menuData?.items || [];
      const selectedMenuItems = freshMenu.filter((item) =>
        (publicMode ? Boolean(Number(item.is_available)) : true) && selectedIds.includes(String(item.item_id))
      );
      flyerItems = format === "today-special"
        ? [
            ...selectedIds.map((id) => selectedMenuItems.find((item) => String(item.item_id) === String(id))).filter(Boolean),
            ...customSpecialItems.filter((item) => item.is_available),
          ]
        : selectedMenuItems;
      flyerOpeningHours = Array.isArray(hoursData) ? hoursData : hoursData?.hours || [];
      setItems(freshMenu);
      setOpeningHours(flyerOpeningHours);
    } catch (refreshError) {
      if (!publicMode) flyerWindow.close();
      setError(refreshError.message || "Could not refresh menu data. Please try again.");
      setGenerating(false);
      return;
    }
    if (format !== "welcome-message" && flyerItems.length === 0) {
      if (!publicMode) flyerWindow.close();
      setError(format === "today-special"
        ? "Select at least one available dish for Today's Special."
        : "Select at least one available menu item before generating the flyer.");
      setGenerating(false);
      return;
    }

    const isSelectedDayFlyer = format !== "welcome-message";
    const hoursMarkup = format === "today-special"
      ? getSelectedDayScheduleMarkup(flyerOpeningHours, day, true)
      : day !== "all-menu" && format !== "welcome-message"
        ? getSelectedDayScheduleMarkup(flyerOpeningHours, day, false)
        : getFlyerScheduleMarkup(flyerOpeningHours, false);
    const weekdayNumbers = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
    const flyerDate = new Date();
    flyerDate.setHours(12, 0, 0, 0);
    if (weekdayNumbers[day] !== undefined) {
      flyerDate.setDate(flyerDate.getDate() + ((weekdayNumbers[day] - flyerDate.getDay() + 7) % 7));
    }
    const finnishFlyerDate = new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "long", year: "numeric" }).format(flyerDate);
    const englishFlyerDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", day: "numeric", month: "long", year: "numeric" }).format(flyerDate);
    const [finnishFlyerDay, englishFlyerDay] = getFinnishFirstDayLabel(day).split(" / ");
    const dayKeys = { mon: ["mon", "mon_thu"], tue: ["tue", "mon_thu"], wed: ["wed", "mon_thu"], thu: ["thu", "mon_thu"], fri: ["fri"], sat: ["sat"], sun: ["sun"] };
    const dayEntry = (dayKeys[day] || [day]).map((key) => flyerOpeningHours.find((entry) => entry.day_key === key)).find(Boolean);
    const dayPeriod = dayEntry ? getFlyerPeriod(dayEntry) : "Opening hours unavailable";
    const dayFlyerScheduleHeading = day === "all-menu" ? "AUKIOLOAJAT / OPENING HOURS" : "AUKIOLOAJAT / OPENING HOURS";
    const dayFlyerScheduleContent = day === "all-menu"
      ? getFlyerScheduleLines(flyerOpeningHours).map((line) => `<span>${escapeHtml(line)}</span>`).join("")
      : `<strong class="day-flyer-day">${escapeHtml(`${finnishFlyerDay} / ${englishFlyerDay}`.toUpperCase())}</strong><span>${escapeHtml(`${finnishFlyerDate} / ${englishFlyerDate}`)}</span><strong class="day-flyer-hours">${escapeHtml(dayPeriod)}</strong>`;
    const dayFlyerHeaderMarkup = isSelectedDayFlyer ? `
      <header class="day-flyer-masthead">
        <div class="day-flyer-brand">
          <img src="${escapeHtml(new URL(LETTERHEAD.logo, window.location.origin).href)}" alt="Desi Dawat logo" width="1254" height="1254" />
          <div class="day-flyer-brand-copy">
            <h1>${escapeHtml(LETTERHEAD.name)}</h1>
            <p><strong>${escapeHtml(LETTERHEAD.finnish)}</strong></p>
            <p><strong>${escapeHtml(LETTERHEAD.english)}</strong></p>
            <p>${escapeHtml(LETTERHEAD.address)} &nbsp;|&nbsp; ${escapeHtml(LETTERHEAD.phone)}</p>
            <p>${escapeHtml(LETTERHEAD.email)}</p>
          </div>
        </div>
        <div class="day-flyer-schedule">
          <strong class="day-flyer-hours-label">${dayFlyerScheduleHeading}</strong>
          ${dayFlyerScheduleContent}
        </div>
      </header>` : "";
    const welcomeHoursMarkup = getFlyerScheduleLines(flyerOpeningHours)
      .map((line) => `<strong>${escapeHtml(line)}</strong><br />`)
      .join("");

    let deliveryChargesPage = "";
    // Welcome flyer: keep this content and print layout aligned with the full admin console version.
    if (format === "welcome-message") {
      flyerWindow.document.write(`
        <!DOCTYPE html>
        <html lang="en">
          <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <base href="${escapeHtml(window.location.origin)}/" />
            <title>Desi Dawat - Welcome_message</title>
            <style>
              body {
                font-family: Georgia, serif;
                color: #30150e;
                background: #fff8ef;
                margin: 0;
                padding: 18mm;
                font-size: 15pt;
                line-height: 1.5;
              }
              h1, h2, h3 { color: #791d2a; }
              h1 { margin: 5px 0; }
              h2 { font-size: 20pt; line-height: 1.2; margin: 14px 0 8px; }
              p { margin: 8px 0; }
              hr { border: 0; border-top: 1px solid #c79b35; margin: 12px 0; }
              a { color: #791d2a; overflow-wrap: anywhere; }
              .welcome-link {
                display: inline-block;
                padding: 7px 12px;
                border: 2px solid #c79b35;
                border-radius: 8px;
                background: #fff0c2;
                color: #651923;
                font: bold 16pt/1.25 Arial, sans-serif;
                text-decoration: underline;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .welcome-whatsapp {
                border-color: #128c4a;
                background: #e8f5ec;
                color: #075e36;
                font-size: 19pt;
              }
              .welcome-opening-hours { font-size: 15pt; }
              @page { size: A4; margin: 12mm; }
              ${letterheadStyles()}
              @media print {
                body { padding: 0; font-size: 14pt; line-height: 1.42; }
                h2 { font-size: 18pt; }
              }
            </style>
          </head>
          <body>
            ${renderLetterheadHtml()}
            <p class="welcome-opening-hours">
              🕒 <strong>AU KIOLOAJAT / OPENING HOURS</strong>
            </p>
            <p class="welcome-opening-hours">${welcomeHoursMarkup}</p>
            <p>Tarjoamme tuoretta ja aitoa intialaista kasvisruokaa: herkullisia aterioita, leipiä, riisiä ja välipaloja.</p>
            <p>We offer fresh, authentic Indian vegetarian food, including delicious meals, breads, rice and snacks.</p>
            <p>🚗 Kotiinkuljetus ja nouto saatavilla!</p>
            <p>🚗 Home delivery and pickup available!</p>
            <hr />
            <h2>📋 RUOKALISTAN ENNAKKOTILAUKSET / MENU PRE-ORDERS</h2>
            <p>
              <a class="welcome-link" href="https://drive.google.com/file/d/148Jb31MPW50SbUWmTFwsH1td9DkigM6V/view?usp=sharing" target="_blank" rel="noopener noreferrer">
                Avaa ruokalista/View Menu
              </a>
            </p>
            <h2>📲 NÄIN TEET ENNAKKOTILAUKSEN / HOW TO PRE-ORDER</h2>
            <p>🇫🇮 Tee ennakkotilaus WhatsAppilla ja ilmoita tuotenumero, määrä sekä toivottu nouto- tai toimitusaika.</p>
            <p>🇬🇧 Place your pre-order via WhatsApp and include the item number, quantity, and preferred pickup or delivery time.</p>
            <p><a class="welcome-link welcome-whatsapp" href="https://wa.me/358449803211">WhatsApp: +358 44 980 3211</a></p>
            <hr />
            <hr />
            <h2>📞KYSYMYKSET JA APU/QUERIES &amp; ASSISTANCE</h2>
            <p><a class="welcome-link" href="tel:+358413279444">+358 41 327 9444</a></p>
            <p>🙏 Kiitos, että valitset Desi Dawatin! ❤️</p>
            <p>🙏 Thank you for choosing Desi Dawat! ❤️</p>
          </body>
        </html>
      `);
      flyerWindow.document.close();
      await openFlyerPrintDialog(flyerWindow);
      setMessage("Flyer opened in a new window. Choose your print settings there.");
      setGenerating(false);
      return;
    } else {
      const flyerCategories = [...new Set(flyerItems.map((item) => item.main_category || "Menu"))]
        .sort((first, second) => {
          const firstIndex = flyerCategoryOrder.indexOf(first);
          const secondIndex = flyerCategoryOrder.indexOf(second);
          const normalizedFirstIndex = firstIndex < 0 ? flyerCategoryOrder.length : firstIndex;
          const normalizedSecondIndex = secondIndex < 0 ? flyerCategoryOrder.length : secondIndex;
          return normalizedFirstIndex - normalizedSecondIndex || first.localeCompare(second);
        });
      const renderDish = (item) => {
        const number = item.display_code ? `<b class="dish-number">${escapeHtml(item.display_code)}.</b>` : "";
        const itemName = escapeHtml(item.item_name || item.item_name_en || "Menu item");
        const itemNameLines = getBilingualMenuLines(item.item_name || item.item_name_en || "Menu item");
        const name = itemNameLines.map(escapeHtml).join("<br>");
        const allergenCodes = getFlyerAllergenCodes(item);
        const allergenCodeMarkup = allergenCodes.length ? `<span class="dish-allergen-codes"> (${allergenCodes.join(", ")})</span>` : "";
        const desc = item.short_information ? `<p class="description">${getBilingualMenuLines(item.short_information).map(escapeHtml).join("<br>")}</p>` : "";
        const rawImageUrl = getFlyerImageUrl(item);
        const imageUrl = escapeHtml(rawImageUrl);
        let imageOrigin = "";
        try { imageOrigin = new URL(rawImageUrl, window.location.origin).origin; } catch { /* fallback below */ }
        const canCanvasOptimize = imageOrigin === window.location.origin || imageOrigin === API_ORIGIN;
        const crossOrigin = canCanvasOptimize ? 'crossorigin="anonymous"' : "";
        return `<article class="dish">${number}<img ${crossOrigin} src="${imageUrl}" alt="${itemName}" width="900" height="507" data-fallback="${escapeHtml(new URL(getFlyerFallbackUrl(item), window.location.origin).href)}"><div class="details"><strong>${name}${allergenCodeMarkup}</strong>${desc}</div><b class="dish-price">€${Number(item.price_eur || 0).toFixed(2)}</b></article>`;
      };
      const menuMarkup = format === "today-special"
        ? flyerItems.map(renderDish).join("")
        : flyerCategories.map((category) => {
            const rows = flyerItems
              .filter((item) => (item.main_category || "Menu") === category)
              .sort(compareFlyerItemIds)
              .map(renderDish)
              .join("");
            return `<h2>${escapeHtml(category)}</h2>${rows}`;
          }).join("");
      const usedAllergenCodes = new Set(flyerItems.flatMap(getFlyerAllergenCodes));
      const selectedAllergens = flyerAllergenOptions.filter(([code]) => usedAllergenCodes.has(code));
      const allergenIconImages = new Map(await Promise.all(selectedAllergens.map(async ([code]) => [code, await renderAllergenIconPng(code)])));
      const allergenLegendMarkup = selectedAllergens.length
        ? `<aside class="flyer-allergen-legend"><h2>Allergen information / Allergeenitiedot</h2><p>Allergens listed below may be present in dishes marked with the corresponding code. / Alla lueteltuja allergeeneja saattaa esiintyä ruoissa, joissa on vastaava koodi.</p><ul>${selectedAllergens.map(([code, label]) => `<li><img src="${allergenIconImages.get(code)}" alt="" width="128" height="128"><strong>${code}</strong><span>— ${escapeHtml(label)}</span></li>`).join("")}</ul><small>Kerrothan meille mahdollisista ruoka-allergioistasi. / Please inform us of any food allergies.</small></aside>`
        : "";
      const title = format === "today-special"
        ? "PÄIVÄN ERIKOISET / TODAY’S SPECIAL"
        : day === "all-menu" ? "MENU CARD / RUOKALISTA" : `${escapeHtml((flyerDays.find(([key]) => key === day)?.[1] || "Daily").split(" /")[0].toUpperCase())} MENU / PÄIVÄN RUOKALISTA`;
      const specialIntro = isSelectedDayFlyer || day === "all-menu" ? "" : `<div class="hours-grid">${hoursMarkup}</div>`;
      const preOrderMarkup = format === "today-special"
        ? `<section class="preorder"><h2>ENNAKKOTILAUS / PRE-ORDER</h2><p><strong>Tee ennakkotilaus nyt.</strong> Tilaukset valmistetaan noutoa tai toimitusta varten klo 16–21.</p><p><strong>Place your pre-order now via WhatsApp.</strong> Orders will be prepared for pickup or delivery between 4:00 PM and 9:00 PM.</p><p><a class="whatsapp-link" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">WhatsApp: +358 44 980 3211</a></p><p class="order-prompt"><strong>Ilmoita viestissäsi:</strong></p><ul class="order-fields"><li>Annoksen numero</li><li>Määrä</li><li>Toivottu nouto- tai toimitusaika</li><li>Toimitusosoite kotiinkuljetuksessa</li><li>Mahdolliset ruoka-allergiat</li></ul><p class="order-prompt"><strong>Please include these details:</strong></p><ul class="order-fields"><li>Item number</li><li>Quantity</li><li>Preferred pickup or delivery time</li><li>Delivery address (for home delivery)</li><li>Food allergies (if any)</li></ul></section>`
        : `<section class="preorder"><h2>TILAUS / ORDER</h2><p>Tee tilaus WhatsAppilla:</p><p>Place your order via WhatsApp:</p><p>Koska kaikki annokset valmistetaan tuoreina, tee tilauksesi vähintään tuntia ennen toivomaasi nouto- tai toimitusaikaa.</p><p>As all orders are prepared fresh, please place your order via WhatsApp at least one hour before your preferred pickup or delivery time.</p><p><a class="whatsapp-link" href="https://wa.me/358449803211" target="_blank" rel="noopener noreferrer">WhatsApp: +358 44 980 3211</a></p><p class="order-prompt"><strong>Ilmoita viestissäsi:</strong></p><ul class="order-fields"><li>Annoksen numero</li><li>Määrä</li><li>Toivottu nouto- tai toimitusaika</li><li>Toimitusosoite kotiinkuljetuksessa</li><li>Mahdolliset ruoka-allergiat</li></ul><p class="order-prompt"><strong>Please include these details:</strong></p><ul class="order-fields"><li>Item number</li><li>Quantity</li><li>Preferred pickup or delivery time</li><li>Delivery address (for home delivery)</li><li>Food allergies (if any)</li></ul></section>`;
      const orderPage = preOrderMarkup ? `<section class="order-page">${preOrderMarkup}</section>` : "";
      deliveryChargesPage = format !== "welcome-message" ? `
        <section class="delivery-charges-page">
          <h1>TOIMITUSMAKSUT</h1>
          <p class="delivery-source">Laskettu Lidl Pateniemen myymälästä</p>
          <div class="delivery-charge-row"><h2>Enintään 3 km</h2><p>Alle 15 €: 2 € toimitusmaksu</p><p>Vähintään 15 €: ilmainen toimitus</p></div>
          <div class="delivery-charge-row"><h2>Yli 3 km – enintään 7 km</h2><p>3,50 € toimitusmaksu</p></div>
          <div class="delivery-charge-row"><h2>Yli 7 km – enintään 15 km</h2><p>6 € toimitusmaksu</p></div>
          <div class="delivery-charge-row delivery-free"><h2>Yli 75 € tilaukset</h2><p>Ilmainen toimitus</p></div>
          <hr />
          <h1>DELIVERY CHARGES</h1>
          <p class="delivery-source">From Lidl Store, Pateniemi</p>
          <div class="delivery-charge-row"><h2>Within 3 km</h2><p>Orders below €15: €2 delivery fee</p><p>Orders of €15 and above: free delivery</p></div>
          <div class="delivery-charge-row"><h2>More than 3 km – up to 7 km</h2><p>€3.50 delivery fee</p></div>
          <div class="delivery-charge-row"><h2>More than 7 km – up to 15 km</h2><p>€6 delivery fee</p></div>
          <div class="delivery-charge-row delivery-free"><h2>Orders above €75</h2><p>Free delivery</p></div>
        </section>` : "";
      flyerWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><base href="${escapeHtml(window.location.origin)}/"><title>Desi Dawat - ${format === "today-special" ? "Today's Special" : "Menu Flyer"}</title><style>body{font:14px Georgia,serif;color:#30150e;background:#fff8ef;margin:0;padding:14mm}.flyer-heading{text-align:center;border-bottom:3px solid #c79b35;padding-bottom:10px}.flyer-heading .desi-letterhead{border:0;margin:0;padding:0}.flyer-heading .desi-letterhead img{width:74px;height:74px}.flyer-heading .desi-letterhead h1{margin:5px 0}.flyer-heading .desi-letterhead p{margin:2px 0;font-size:14.3px;line-height:1.35}.flyer-heading .desi-letterhead h1{font-size:28.6px;line-height:1.2}.flyer-heading>.flyer-title{margin:0}h1,h2{color:#791d2a}.dish{display:flex;gap:12px;align-items:center;border-bottom:1px dotted #c79b35;padding:8px 0}.dish img{width:53px;height:53px;object-fit:cover}.details{flex:1}.details>strong{font-size:18px;line-height:1.25}.dish-allergen-codes{color:#075e6b;font:bold 15px Arial,sans-serif;white-space:nowrap}.dish-menu-code{color:#07515a;font:bold 14px Arial,sans-serif;white-space:nowrap}.flyer-allergen-legend{margin:18px 0;padding:13px 16px;border:1.5px solid #c79b35;border-left:5px solid #791d2a;border-radius:6px;background:#fffaf2;break-inside:avoid;page-break-inside:avoid;font:15px/1.45 Arial,sans-serif}.flyer-allergen-legend h2{margin:0 0 8px;font:bold 20px Georgia,serif}.flyer-allergen-legend p{margin:5px 0 9px;font-size:15px;line-height:1.4}.flyer-allergen-legend ul{columns:2;column-gap:24px;margin:5px 0;padding-left:20px}.flyer-allergen-legend li{display:flex;align-items:center;gap:7px;break-inside:avoid;margin:3px 0;font-size:15px;line-height:1.4}.flyer-allergen-legend li img{flex:0 0 34px;width:34px;height:34px;object-fit:contain}.flyer-allergen-legend small{display:block;margin-top:9px;color:#51443a;font-size:13px;line-height:1.35}.dish-price{font-size:17px;white-space:nowrap}.description{margin:5px 0 2px;color:#49413b;font:15px/1.35 Arial,sans-serif}.dish-number{min-width:24px;color:#087f8c;font:700 16px Arial,sans-serif}.hours-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:16px auto;max-width:620px;text-align:center}.hours{padding:13px 16px;background:#fff0c2;border:2px solid #c79b35;border-radius:8px;color:#791d2a}.hours strong{display:block;font-size:19px;margin-bottom:5px}.hours p{margin:4px 0;font-size:19px;line-height:1.35}.hours-label{font-size:18px;font-weight:700}.day-hours-time{display:inline-block;margin-top:3px;font-size:24px;font-weight:800;letter-spacing:.2px}.hours-time{display:inline-block;color:#075e36;font-size:22px;font-weight:800;letter-spacing:.3px}.special-badge{display:block;width:max-content;max-width:100%;box-sizing:border-box;margin:8px auto;padding:12px 22px;border:3px solid #087f8c;border-radius:12px;background:#d7f7f5;color:#07515a;font-family:Arial,sans-serif;font-size:21px;font-weight:900;letter-spacing:1.2px;text-align:center;box-shadow:0 3px 0 #087f8c,0 6px 16px rgba(8,127,140,.22);animation:special-pulse 1.4s ease-in-out infinite alternate}@keyframes special-pulse{from{filter:brightness(.94);transform:scale(.99)}to{filter:brightness(1.06);transform:scale(1.03)}}.order-page{page-break-before:always;break-before:page;min-height:240mm;display:flex;align-items:center;justify-content:center;padding:0}.preorder{width:100%;margin:0 auto;min-height:210mm;box-sizing:border-box;page-break-before:auto;break-before:auto;padding:24px 30px;border:3px solid #087f8c;border-radius:16px;background:#eefafa;page-break-inside:avoid;break-inside:avoid;font:18px/1.35 Arial,sans-serif}.preorder h2{margin:0 0 12px;color:#07515a;font-size:28px;line-height:1.2}.preorder p{margin:11px 0;font-size:18px;line-height:1.35}.whatsapp-link{display:inline-block;padding:10px 18px;border:3px solid #128c4a;border-radius:10px;background:#e8f5ec;color:#075e36!important;font:bold 22px Arial,sans-serif;text-decoration:underline;-webkit-print-color-adjust:exact;print-color-adjust:exact}.order-prompt{margin:12px 0 4px!important;color:#07515a;font-size:18px}.order-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 18px;margin:6px 0;padding-left:22px;font-weight:bold;font-size:17px;line-height:1.3}.thanks{margin-top:14px!important;text-align:center;font-weight:bold;color:#791d2a;font-size:18px}.second-page{page-break-before:always;break-before:page}@media print{.order-page{page-break-before:always;break-before:page}}@page{size:A4;margin:12mm}@media print{.special-badge{animation:none;filter:none;opacity:1;transform:none}}${letterheadStyles()}</style></head><body><section><div class="flyer-heading">${renderLetterheadHtml()}${format === "today-special" ? "" : `<h2 class="flyer-title">${title}</h2>`}</div>${specialIntro}${menuMarkup}${allergenLegendMarkup}</section>${orderPage}</body></html>`);
    }
      if (isSelectedDayFlyer) {
        const heading = flyerWindow.document.querySelector(".flyer-heading");
        heading.classList.add("day-flyer-heading");
        const sharedFlyerTitle = format === "today-special" ? "PÄIVÄN ERIKOISET / TODAY’S SPECIAL" : title;
        heading.innerHTML = `${dayFlyerHeaderMarkup}<h2 class="flyer-title day-flyer-title">${sharedFlyerTitle}</h2>`;
        flyerWindow.document.querySelector(".hours-grid")?.remove();
        const headerStyle = flyerWindow.document.createElement("style");
        headerStyle.textContent = `
          .day-flyer-heading { text-align: left; border: 0; padding: 0; }
          .day-flyer-masthead { display: grid; grid-template-columns: minmax(0, 1fr) minmax(240px, .82fr); gap: 14px; align-items: center; min-height: 112px; padding: 10px 12px; border: 2px solid #c79b35; border-bottom-width: 3px; background: #fffdf8; box-sizing: border-box; }
          .day-flyer-brand { display: flex; align-items: center; gap: 14px; min-width: 0; }
          .day-flyer-brand > img { flex: 0 0 66px; width: 66px; height: 66px; object-fit: contain; }
          .day-flyer-brand-copy { min-width: 0; }
          .day-flyer-brand-copy h1 { margin: 0 0 3px; color: #791d2a; font: 700 25px/1.1 Georgia, serif; letter-spacing: .3px; }
          .day-flyer-brand-copy p { margin: 2px 0; color: #51443c; font: 10px/1.25 Arial, sans-serif; overflow-wrap: anywhere; }
          .day-flyer-schedule { display: flex; min-height: 90px; flex-direction: column; justify-content: center; align-items: center; gap: 5px; padding: 8px 10px; border: 1.5px solid #d6ae5c; border-radius: 12px; background: #fff2d4; color: #51443c; text-align: center; box-sizing: border-box; }
          .day-flyer-schedule .day-flyer-day { color: #791d2a; font: 700 13px/1.2 Arial, sans-serif; }
          .day-flyer-schedule > span { font: 10px/1.2 Arial, sans-serif; }
          .day-flyer-schedule .day-flyer-hours-label { margin-top: 2px; color: #6f4c16; font: 700 9px/1.2 Arial, sans-serif; }
          .day-flyer-schedule .day-flyer-hours { color: #30150e; font: 700 19px/1.1 Arial, sans-serif; }
          .day-flyer-heading > .day-flyer-title { margin: 14px 0 12px; padding: 0 0 7px; border-bottom: 2px solid #c79b35; color: #791d2a; font: 700 21px/1.2 Georgia, serif; text-align: center; }
          @media print { .day-flyer-masthead { -webkit-print-color-adjust: exact; print-color-adjust: exact; break-inside: avoid; page-break-inside: avoid; } }
        `;
        flyerWindow.document.head.appendChild(headerStyle);
      }
      if (deliveryChargesPage) {
      const deliveryStyle = flyerWindow.document.createElement("style");
      deliveryStyle.textContent = `.delivery-charges-page{page-break-before:always;break-before:page;box-sizing:border-box;min-height:245mm;padding:12mm 14mm;border:2px solid #e5d3ad;background:#fffdf7;color:#3c2c22;font:16px/1.35 Arial,sans-serif}.delivery-charges-page h1{text-align:center;margin:0;color:#791d2a;font:700 27px Georgia,serif}.delivery-charges-page .delivery-source{text-align:center;margin:4px 0 12px;font-weight:700;color:#51443c}.delivery-charge-row{padding:8px 12px;border-bottom:1px solid #d8b66a;break-inside:avoid}.delivery-charge-row h2{margin:0 0 3px;color:#791d2a;font:700 19px Georgia,serif}.delivery-charge-row p{margin:2px 0}.delivery-charge-row.delivery-free{margin-top:8px;padding:10px 12px;background:#fff6df;border:0}.delivery-charge-row.delivery-free p{font-weight:700;color:#6e1d2b}.delivery-charges-page hr{margin:12px 0;border:0;border-top:2px solid #c79b35}@media print{.delivery-charges-page{page-break-before:always;break-before:page;min-height:245mm}}`;
      flyerWindow.document.head.appendChild(deliveryStyle);
      flyerWindow.document.body.insertAdjacentHTML("beforeend", deliveryChargesPage);
    }
    flyerWindow.document.close();
    await openFlyerPrintDialog(flyerWindow, format === "one-page");
    if (!publicMode) {
      setMessage("Flyer opened in a new window. Choose your print settings there.");
      setGenerating(false);
    }
  }

  return (
    <div className="time-management flyer-management">
      {publicMode && <h2>{ui(t("Esitteiden luonti", "Flyer Generator" ))}</h2>}
      <p>{ui(t("Valitse päivä ja annokset ja luo tulostettava esite.", "Choose a day, select the available menu items, and create a printable flyer." ))}</p>
      {loading && <p>{ui(t("Ladataan ruokalistaa ja aukioloaikoja...", "Loading menu and opening hours..." ))}</p>}
      {error && <p className="form-error">{ui(error)}</p>}
      {message && <p className="form-success">{ui(message)}</p>}
      {!loading && !error && <>

        <details className="flyer-section-accordion flyer-all-menu">
          <summary>
            <span>{ui(t("Koko ruokalista", "All Menu" ))}</span>
            <small>{ui(t("Pääruokalista PDF-muodossa", "Main menu PDF \u00b7 English / Finnish" ))}</small>
          </summary>
          <section className="flyer-download-panel" aria-label={ui("All menu print and download options")}>
            <h3>{ui(t("Pääruokalista", "Main menu" ))}</h3>
          <div className="flyer-download-row current-menu-download-row">
            <span>{ui(t("Nykyinen ruokalista PDF-muodossa", "Current Menu PDF" ))}</span>
            <div className="flyer-download-actions current-menu-actions">
              <button type="button" onClick={downloadCurrentMenu} disabled={downloadingCurrentMenu || loading}>
                {ui(downloadingCurrentMenu ? currentMenuProgress : t("Lataa ruokalista PDF-muodossa", "Download menu PDF"))}
              </button>
              <label className="current-menu-language">{ui(t("Ruokalistan kieli", "Menu language" ))}
                <select value={currentMenuLanguage} onChange={(event) => {
                  setCurrentMenuLanguage(event.target.value);
                  setCurrentMenuDownload((previous) => {
                    if (previous?.url) URL.revokeObjectURL(previous.url);
                    return null;
                  });
                }}>
                  <option value="en">{ui(t("Englanti", "English" ))}</option><option value="fi">{ui(t("Suomi", "Finnish" ))}</option>
                </select>
              </label>
            </div>
            <small>{ui(t("Sisältää saatavilla olevat annokset, kuvat, tilausohjeet ja toimitusmaksut.", "Includes available dishes, photos, ordering details, and delivery fees." ))}</small>
            {currentMenuDownload && <a className="current-menu-pdf-link" href={currentMenuDownload.url} download={currentMenuDownload.filename}>{ui("Download")}{ui(currentMenuDownload.language)}{ui("menu PDF")}</a>}
          </div>
          </section>
        </details>
        <details className="flyer-section-accordion flyer-other-flyers">
          <summary>
            <span>{ui(t("Muut esitteet", "Other Flyers" ))}</span>
            <small>{ui(t("Mainos, kirjelomake, tietosivut, QR-koodit ja päiväkohtaiset ruokalistat", "Community flyer, letterhead, information pages, QR codes and Day Special Menus" ))}</small>
          </summary>
          <section className="flyer-download-panel" aria-label={ui("Other flyer and information downloads")}>
            <h3>{ui(t("Muut esitteet ja tiedot", "Other flyers and information" ))}</h3>
          <div className="other-flyer-card-grid" role="group" aria-label={t("Esitetyökalut", "Flyer tools")}>
            {[
              { id: "self-check", icon: "✓", title: t("Omavalvontasuunnitelma", "Self-check Plan"), description: t("Valitse kuukausi ja tulosta seurantalomake.", "Monthly plan and hygiene record.") },
              { id: "day-special", icon: "♨", title: t("Päivän erikoisruokalista", "Day Special Menu"), description: t("Valitse päivän annokset ja luo PDF tai kuva.", "Choose dishes and create a PDF or image.") },
              { id: "letterhead", icon: "▤", title: t("Kirjelomake ja tiedot", "Letterhead & Information"), description: t("Kirjelomake, ohjeet ja paikallinen mainos.", "Letterhead, information and community flyer.") },
              { id: "qr", icon: "▦", title: t("QR-koodit", "QR Codes"), description: t("Arvostelut, WhatsApp, maksut ja tilaukset.", "Reviews, WhatsApp, payments and orders.") },
            ].map(card => <button key={card.id} id={`other-flyer-card-${card.id}`} type="button" className={`other-flyer-tool-card${activeOtherFlyer === card.id ? " is-active" : ""}`} aria-expanded={activeOtherFlyer === card.id} aria-controls={`other-flyer-${card.id}`} onClick={() => setActiveOtherFlyer(current => current === card.id ? "" : card.id)}>
              <span className="other-flyer-tool-icon" aria-hidden="true">{ui(card.icon)}</span>
              <span className="other-flyer-tool-copy"><strong>{ui(card.title)}</strong><small>{ui(card.description)}</small><span className="other-flyer-tool-badge">{ui(activeOtherFlyer === card.id ? t("Avoinna", "Expanded") : t("Avaa työkalu", "Click to expand"))}</span></span>
              <span className="other-flyer-tool-toggle" aria-hidden="true">{ui(activeOtherFlyer === card.id ? "−" : "+")}</span>
            </button>)}
          </div>
          <div className="other-flyer-quick-actions" role="group" aria-label={t("Pikatoiminnot", "Quick actions")}>
            <button type="button" aria-controls="other-flyer-self-check" aria-expanded={activeOtherFlyer === "self-check"} onClick={() => setActiveOtherFlyer("self-check")}>{ui(t("Omavalvontasuunnitelma", "Self-check Plan"))}</button>
            <button type="button" aria-controls="other-flyer-qr" aria-expanded={activeOtherFlyer === "qr"} onClick={() => setActiveOtherFlyer("qr")}>{ui(t("QR-koodit", "QR Codes"))}</button>
          </div>
          <div id="other-flyer-self-check" role="region" aria-labelledby="other-flyer-card-self-check" hidden={activeOtherFlyer !== "self-check"} className="flyer-tool-panel flyer-download-row">
            <span>{ui(t("Omavalvontasuunnitelma", "Self-check plan" ))}</span>
            <p>{ui(t("Sivu 1: omavalvontasuunnitelma. Sivu 2: lämpötilojen ja hygienian seurantalomake.", "Page 1: self-check plan. Page 2: temperature and hygiene recording table." ))}</p>
            <div className="flyer-download-actions">
              <label>{ui(t("Kuukausi", "Month" ))}
                <input type="month" min="1000-01" max="9999-12" value={selfCheckMonth} onChange={(event) => { if (event.target.value) setSelfCheckMonth(event.target.value); }} />
              </label>
              <button type="button" className="button button-outline" onClick={() => setMessage(printSelfCheckPlan(selfCheckMonth, language) ? "Self-check plan opened. Print or Save as PDF (A4, no browser headers or footers)." : "Please allow pop-ups to open the self-check plan.")}>{ui(t("Tulosta omavalvontasuunnitelma", "Print self-check plan" ))}</button>
            </div>
          </div>

        <div id="other-flyer-day-special" role="region" aria-labelledby="other-flyer-card-day-special" hidden={activeOtherFlyer !== "day-special"} className="flyer-tool-panel flyer-download-row flyer-daywise-menu">
            <span>{ui(t("Päivän erikoisruokalista", "Day Special Menu" ))}</span>
            <small>{ui(t("Valitse päivä ja luo tai lataa sen esite", "Choose a day and create or download its flyer" ))}</small>
          <div className="flyer-daywise-content">
            <div className={publicMode ? "form-grid" : "form-grid flyer-day-only-grid flyer-daywise-choice-row"}>
              <label>{ui(t("Valitse päivä", "Select day" ))}
                <select value={day} onChange={(event) => { setDay(event.target.value); setSelectedIds([]); setCustomSpecialItems([]); setImageUrl((previous) => { if (previous) URL.revokeObjectURL(previous); return ""; }); setDaywiseAction(""); setMessage(t("Päivä vaihdettu. Valitse tämän päivän annokset.", "Day changed. Choose dishes for this day.")); }}>
                  {flyerDays.filter(([key]) => key !== "all-menu").map(([key, label]) => <option key={key} value={key}>{ui(label)}</option>)}
                </select>
              </label>
              {!publicMode && format !== "welcome-message" && <div className="flyer-daywise-sub-buttons" role="group" aria-label={ui("Daily flyer item options")} ref={daywiseButtonsRef}>
                <button type="button" className={`flyer-daywise-sub-button flyer-daywise-select-button${daywiseAction === "select" ? " is-active" : ""}`} aria-pressed={daywiseAction === "select"} onClick={() => setDaywiseAction((current) => current === "select" ? "" : "select")}>{ui(t("Valitse annos", "Select an item" ))}</button>
                {format === "today-special" && <button type="button" className={`flyer-daywise-sub-button flyer-daywise-add-button${daywiseAction === "add" ? " is-active" : ""}`} aria-pressed={daywiseAction === "add"} onClick={() => setDaywiseAction((current) => current === "add" ? "" : "add")}>{ui(t("Lisää uusi annos", "Add new item" ))}</button>}
              </div>}
              {publicMode && (
                <label>{ui("Flyer format / Esitteen muoto")}<select value={format} onChange={(event) => changeFlyerFormat(event.target.value)}>
                    <option value="one-page">{ui("One-page menu / Yhden sivun menu")}</option>
                    <option value="today-special">{ui("Today's Special / Päivän erikoiset")}</option>
                  </select>
                </label>
              )}
            </div>
        {format !== "welcome-message" && daywiseAction === "select" && <section className="flyer-saved-menu-panel" ref={savedDishPickerRef}>
          <div className="flyer-item-selection">
            <div className="flyer-saved-menu-heading"><h3>{ui(t("Valitse tallennetusta ruokalistasta", "Select from saved menu" ))}</h3><small>{ui(availableMenuItems.length)}{ui("menu items ·")}{ui(availableItems.length)}{ui("selected")}</small></div>
            <h3>{ui(format === "today-special" ? "Select Today's Special dishes / Valitse päivän erikoisannokset" : "Select dishes / Valitse annokset")}</h3>
            <p>{ui(t("Valitse tallennettuja annoksia haluamastasi kategoriasta. Valitut annokset lisätään esitteeseen.", "Choose saved dishes from any menu category. Selected dishes are included in this flyer." ))}</p>
            <div className="flyer-selection-actions">
              <button type="button" onClick={() => setSelectedIds([])}>{ui(t("Tyhjennä valinnat", "Clear all selections" ))}</button>
              <span>{ui(t("Avaa kategoria ja valitse annokset.", "Open a category to choose individual dishes." ))}</span>
            </div>
            {availableMenuItems.length === 0 && <p>{ui(t("Annoksia ei löytynyt.", "No menu items were found." ))}</p>}
            <div className="flyer-category-grid">{availableMenuCategories.map((category) => {
              const categoryItems = availableMenuItems.filter((item) => (item.main_category || "Menu") === category);
              const categoryIds = categoryItems.map((item) => String(item.item_id));
              const selectedCount = categoryIds.filter((id) => selectedIds.includes(id)).length;
              return <details className="flyer-category" key={category}>
                <summary className="flyer-category-heading"><h4>{ui(category)}</h4><small>{ui(selectedCount)} / {ui(categoryItems.length)}{ui("selected")}</small></summary>
                <div className="flyer-category-actions">
                  <button type="button" onClick={() => toggleCategory(category, true)}>{ui(t("Valitse kategorian kaikki annokset", "Select all in category" ))}</button>
                  <button type="button" onClick={() => toggleCategory(category, false)}>{ui(t("Tyhjennä kategorian valinnat", "Clear category" ))}</button>
                </div>
                {categoryItems.map((item) => <label className="check-label" key={item.item_id}>
                  <input type="checkbox" checked={selectedIds.includes(String(item.item_id))} onChange={(event) => toggleItem(item.item_id, event.target.checked)} />
                  {item.image_url ? <img src={resolveImageUrl(item.image_url)} alt="" width="32" height="32" loading="lazy" style={{ width: "32px", height: "32px", objectFit: "cover", borderRadius: "6px", flexShrink: 0 }} /> : null}
                  {ui(item.item_name || item.item_name_en)}{ui(item.display_code ? ` (${item.display_code})` : "")} — €{ui(Number(item.price_eur || 0).toFixed(2))}{!Boolean(Number(item.is_available)) && <small className="flyer-hidden-item-badge">{ui(t("Piilotettu asiakkaiden ruokalistasta", "Not visible on customer menu" ))}</small>}
                </label>)}
              </details>;
            })}</div>
          </div>
        </section>}
                        {format === "today-special" && daywiseAction === "add" && <section className="flyer-custom-specials" aria-label={t("Tallenna uusi ruokalistan annos", "Save a new menu dish")} ref={addDishPanelRef}>
              <h3>{ui(t("Lisää uusi annos esitteeseen", "Save a new dish to the menu" ))}</h3>
              <p>{t("Annos tallennetaan pysyvästi DaySpecial-kategoriaan. Alla oleva valinta näyttää annoksen myös asiakkaiden ruokalistassa ja lisää sen tähän esitteeseen.", "This permanently saves the dish under DaySpecial. The checkbox below also makes it visible on the customer menu and includes it in this flyer.")}</p>
              <div className="flyer-custom-special-form">
                <label>{ui(t("Annoksen englanninkielinen nimi *", "English dish name *" ))}
                  <input value={customDishDraft.item_name} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, item_name: event.target.value }))} placeholder={ui("e.g. Spinach Paneer")} />
                  <button type="button" className="flyer-ai-action" onClick={() => runDishAi("name")} disabled={!dishAiAvailable || Boolean(dishAiBusy)}>{ui(dishAiBusy === "name" ? "Translating…" : "Translate name to Finnish")}</button>
                </label>
                <label>{ui(t("Annoksen suomenkielinen nimi", "Finnish dish name" ))}
                  <input value={customDishDraft.item_name_fi} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, item_name_fi: event.target.value }))} placeholder={ui("e.g. Pinaattipaneer")} />
                </label>
                <label>{ui("Item number")}<input value={customDishDraft.display_code} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, display_code: event.target.value.replace(/\D/g, "") }))} maxLength="9" placeholder={ui("Auto-assigned from 24 onward")} />
                </label>
                <label>{ui("Main category")}<input value="DaySpecial" readOnly />
                </label>
                <label>{ui("Subcategory")}<input value={customDishDraft.subcategory} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, subcategory: event.target.value }))} placeholder={ui("Optional")} />
                </label>
                <label>{ui("Serving size")}<input value={customDishDraft.quantity_serving} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, quantity_serving: event.target.value }))} placeholder={ui("1 serving")} />
                </label>
                <label>{ui("Price (€) *")}<input type="number" min="0" step="0.01" value={customDishDraft.price_eur} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, price_eur: event.target.value }))} placeholder={ui("12.50")} />
                </label>
                <label className="flyer-custom-special-description">{ui("Known ingredients or details (for the writer)")}<textarea value={customDishDraft.known_details || ""} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, known_details: event.target.value }))} placeholder={ui("Optional: ingredients or preparation details you can confirm")} rows="2" />
                </label>
                <label className="flyer-custom-special-description">{ui("English description")}<textarea value={customDishDraft.short_information} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, short_information: event.target.value }))} placeholder={ui("Short dish description")} rows="2" />
                  <button type="button" className="flyer-ai-action" onClick={() => runDishAi("description")} disabled={!dishAiAvailable || Boolean(dishAiBusy)}>{ui(dishAiBusy === "description" ? "Writing…" : "Write description with Ollama")}</button>
                  <button type="button" className="flyer-ai-action" onClick={() => runDishAi("description-translate")} disabled={!dishAiAvailable || Boolean(dishAiBusy)}>{ui("Translate description to Finnish")}</button>
                </label>
                <label className="flyer-custom-special-description">{ui("Finnish description")}<textarea value={customDishDraft.short_information_fi} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, short_information_fi: event.target.value }))} placeholder={ui("Lyhyt kuvaus annoksesta")} rows="2" />
                </label>
                <p className="flyer-custom-ai-status" role="status">{ui(dishAiBusy ? (dishAiBusy === "description" ? "Ollama is writing…" : "Ollama is translating…") : dishAiStatus || (dishAiAvailable ? `Local Ollama · ${dishAiModel}` : "Ollama writing tools unavailable"))}</p>
                <label>{ui("Food image URL")}<input type="url" value={customDishDraft.image_url} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, image_url: event.target.value }))} placeholder={ui("Paste an image URL or upload below")} />
                </label>
                <label>{ui("Upload food image")}<input type="file" accept="image/*" onChange={uploadCustomDishImage} disabled={uploadingCustomDishImage} />
                  {uploadingCustomDishImage && <small>{ui("Uploading image…")}</small>}
                </label>
                {customDishDraft.image_url && <div className="flyer-custom-special-preview"><img src={resolveImageUrl(customDishDraft.image_url)} alt={ui("New dish preview")} loading="lazy" decoding="async" /><button type="button" onClick={() => setCustomDishDraft((draft) => ({ ...draft, image_url: "" }))}>{ui("Remove image")}</button></div>}
                <fieldset className="flyer-custom-special-allergens"><legend>{ui("Allergens")}</legend>
                  {flyerAllergenOptions.map(([code, label]) => <label key={code}><input type="checkbox" checked={customDishDraft.allergen_codes.includes(code)} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, allergen_codes: event.target.checked ? [...draft.allergen_codes, code] : draft.allergen_codes.filter((value) => value !== code) }))} />{ui(code)} · {ui(label)}</label>)}
                </fieldset>
                <label className="flyer-custom-special-available"><input type="checkbox" checked={customDishDraft.is_available} onChange={(event) => setCustomDishDraft((draft) => ({ ...draft, is_available: event.target.checked }))} />{t("Näytä asiakkaiden ruokalistassa ja lisää esitteeseen", "Show on customer menu and include in flyer")}</label>
                {customDishUploadError && <p className="flyer-custom-special-error" role="alert">{ui(customDishUploadError)}</p>}
                <button type="button" onClick={addCustomSpecial} disabled={uploadingCustomDishImage || savingCustomDish}>{ui(savingCustomDish ? "Saving…" : "Save dish and add")}</button>
              </div>
              {customSpecialItems.length > 0 && <ul className="flyer-custom-special-list">{customSpecialItems.map((item) => <li key={item.item_id}>
                {item.image_url && <img src={resolveImageUrl(item.image_url)} alt={ui("")} loading="lazy" decoding="async" />}
                <span><strong>{ui(item.display_code)}. {ui(item.item_name)}</strong> — €{ui(Number(item.price_eur).toFixed(2))}{ui(item.quantity_serving ? ` · ${item.quantity_serving}` : "")}{ui(item.short_information ? ` · ${item.short_information}` : "")}{ui(!item.is_available ? " · Excluded from flyer" : "")}</span>
                <button type="button" onClick={() => setCustomSpecialItems((current) => current.filter((dish) => dish.item_id !== item.item_id))} aria-label={`Remove ${item.item_name}`}>{ui("Remove")}</button>
              </li>)}</ul>}
            </section>}
            {!publicMode && (
              <section className="flyer-day-special-popup-panel" aria-label={ui("Live Website & Order Form Pop-up")} style={{ marginTop: "14px", padding: "14px 16px", borderRadius: "12px", border: "1px solid rgba(199, 155, 53, 0.45)", background: "rgba(77, 16, 23, 0.08)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <div>
                    <strong>{ui("Live Website & WhatsApp Form Pop-up")}</strong>
                    <p className="hint" style={{ margin: "4px 0 0" }}>{ui("Publish the dishes selected in Day Special Menu above to the floating 3D pop-up, and toggle Shown per dish. If none are marked Shown, the pop-up stays hidden.")}</p>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button type="button" className="button button-primary" onClick={publishDaySpecialToPopup} disabled={savingTodaysSpecial}>
                      {savingTodaysSpecial ? ui("Saving…") : ui(`Publish selected dishes to Live Pop-up (${selectedIds.length + customSpecialItems.filter((c) => c.is_available).length} selected)`)}
                    </button>
                    {todaysSpecialList.length > 0 && (
                      <button type="button" className="button button-outline" onClick={() => handleSaveTodaysSpecial()} disabled={savingTodaysSpecial}>
                        {ui("Save Pop-up Changes")}
                      </button>
                    )}
                    {todaysSpecialList.some((e) => e.shown) && (
                      <button type="button" className="button button-outline" onClick={() => handleSaveTodaysSpecial(todaysSpecialList.map((e) => ({ ...e, shown: false })))} disabled={savingTodaysSpecial}>
                        {ui("Hide Pop-up")}
                      </button>
                    )}
                  </div>
                </div>
                {todaysSpecialStatus ? <p className="hint" style={{ marginTop: "8px", fontWeight: 600 }}>{ui(todaysSpecialStatus)}</p> : null}
                {todaysSpecialList.length === 0 ? (
                  <p className="hint" style={{ marginTop: "8px" }}>{ui("No Day Special dishes published to the live pop-up yet. The pop-up is currently hidden.")}</p>
                ) : (
                  <div style={{ display: "grid", gap: "8px", marginTop: "10px" }}>
                    {todaysSpecialList.map((entry) => (
                      <div key={entry.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "8px 12px", borderRadius: "10px", border: "1px solid rgba(199, 155, 53, 0.35)", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          {entry.image_url ? <img src={resolveImageUrl(entry.image_url)} alt={entry.item_name} width="44" height="44" style={{ width: "44px", height: "44px", objectFit: "cover", borderRadius: "8px" }} /> : null}
                          <div>
                            <strong>{entry.item_name}</strong>
                            <div className="hint">{Number(entry.price_eur || 0).toFixed(2)} €</div>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: 600 }}>
                            <input type="checkbox" checked={Boolean(entry.shown)} onChange={() => toggleTodaysSpecialShown(entry.id)} />
                            <span>{entry.shown ? ui("Shown") : ui("Hidden")}</span>
                          </label>
                          <button type="button" className="button button-outline" onClick={() => removeTodaysSpecialItem(entry.id)}>
                            {ui("Remove")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
            <div className="flyer-download-actions flyer-daywise-action-row">
              <button type="button" onClick={generateFlyer} disabled={generating}>
                {ui(generating ? t("Valmistellaan...", "Preparing...") : format === "today-special" ? t("Luo päivän erikoisannosten PDF", "Generate Today's Special PDF") : t("Luo päivän esite", "Generate Day Special Menu"))}
              </button>
              {format === "today-special" && <button type="button" onClick={downloadTodaySpecialImage} disabled={generating}>
                {ui(generating ? t("Valmistellaan kuvaa...", "Preparing image...") : t("Lataa päivän erikoisannosten kuva", "Download Today's Special image"))}
              </button>}
            </div>
          </div>
        </div>
          <div id="other-flyer-letterhead" role="region" aria-labelledby="other-flyer-card-letterhead" hidden={activeOtherFlyer !== "letterhead"} className="flyer-tool-panel flyer-download-row">
            <span>{ui(t("Kirjelomake ja tietosivut", "Letterhead & information pages" ))}</span>
            <div className="flyer-download-actions other-flyer-actions">
              <button type="button" className="button button-outline flyer-letterhead-button" onClick={() => setMessage(printBlankLetterhead() ? "Blank letterhead opened. Choose Print or Save as PDF." : "Please allow pop-ups to print the blank letterhead.")}>{ui(t("Tulosta tyhjä kirjelomake", "Print blank letterhead" ))}</button>
              <button type="button" onClick={() => downloadInfoImage("order")} disabled={Boolean(downloadingInfoImage)}>
                {ui(downloadingInfoImage === "order" ? t("Valmistellaan...", "Preparing...") : t("Tilausohjeet", "Order instructions"))}
              </button>
              <button type="button" onClick={() => downloadInfoImage("delivery")} disabled={Boolean(downloadingInfoImage)}>
                {ui(downloadingInfoImage === "delivery" ? t("Valmistellaan...", "Preparing...") : t("Toimitusmaksut", "Delivery charges"))}
              </button>
              <button type="button" onClick={() => downloadInfoImage("allergens")} disabled={Boolean(downloadingInfoImage)}>
                {ui(downloadingInfoImage === "allergens" ? t("Valmistellaan...", "Preparing...") : t("Allergeenitiedot", "Allergen information"))}
              </button>
            </div>
          {/* COMMUNITY FLYER START: removable download control for the coded local-group advertisement. */}
          <div className="flyer-download-row community-flyer-download-row">
            <span>{ui(t("Paikallisen ryhmän mainos", "Local community advertisement" ))}</span>
            <div className="flyer-download-actions">
              <button type="button" onClick={downloadCommunityFlyer} disabled={downloadingCommunityFlyer || loading}>
                {ui(downloadingCommunityFlyer ? "Creating flyer…" : t("Luo mainos PNG-muodossa", "Create community flyer PNG"))}
              </button>
            </div>
            {communityFlyerDownload && <img className="community-flyer-preview" src={communityFlyerDownload.url} loading="lazy" decoding="async" alt={ui("Preview of the Desi Dawat community flyer")} />}
          </div>
          {/* COMMUNITY FLYER END */}
          </div>
        {/* QR CODES START: card nested inside Other Flyers. */}
        <div id="other-flyer-qr" role="region" aria-labelledby="other-flyer-card-qr" hidden={activeOtherFlyer !== "qr"} className="flyer-tool-panel flyer-download-row flyer-qr-codes">
            <span>{ui(t("QR-koodit", "QR Codes" ))}</span>
            <small>{ui(t("Google-arvostelut · WhatsApp-ryhmä · Maksaminen · Tilauslomake", "Google Reviews \u00b7 WhatsApp Group \u00b7 Payment \u00b7 Online Order Form" ))}</small>
          <section className="flyer-download-panel flyer-qr-code-panel" aria-label={ui("QR code downloads")}>
            <div className="flyer-qr-code-grid">
              {[
                { label: "Google Reviews", src: "/images/qr-codes/google-reviews.png", filename: "google-reviews.png", alt: "QR code for Google Reviews" },
                { label: "Join WhatsApp Group", src: "/images/qr-codes/whatsapp-group.jpeg", previewSrc: "/images/whatsapp-community-group-qr.webp", filename: "whatsapp-group.jpeg", alt: "QR code for the Desi Dawat WhatsApp group" },
                { label: "Payment QR", src: "/images/qr-codes/payment.jpeg", filename: "payment.jpeg", alt: "Desi Dawat payment QR code" },
                { label: "Online Order Form", src: "/images/qr-codes/online-order-form.png", filename: "online-order-form.png", alt: "QR code for the online order form" },
              ].map(({ label, src, previewSrc, filename, alt }) => <article className="flyer-qr-code-card" key={label}>
                <h4>{ui(t(({"Google Reviews":"Google-arvostelut","Join WhatsApp Group":"Liity WhatsApp-ryhmään","Payment QR":"Maksamisen QR-koodi","Online Order Form":"Tilauslomake"})[label] || label, label))}</h4>
                <a className="flyer-qr-code-preview flyer-qr-code-image" href={src} download={filename} aria-label={`Download ${label}`}>
                  <img src={previewSrc || src} alt={alt} loading="lazy" decoding="async" />
                </a>
                <a className="flyer-qr-code-download" href={src} download={filename}>{ui(t("Lataa", "Download"))} {ui(t(({"Google Reviews":"Google-arvostelut","Join WhatsApp Group":"WhatsApp-ryhmä","Payment QR":"Maksamisen QR-koodi","Online Order Form":"Tilauslomake"})[label] || label, label))}</a>
              </article>)}
                <article className="flyer-qr-code-card flyer-logo-download-card">
                  <h4>{ui("Desi Dawat Logo")}</h4>
                  <a className="flyer-qr-code-preview flyer-qr-code-image" href={LETTERHEAD.logo} download="Desi-Dawat-Logo.jpeg" aria-label={t("Lataa logo", "Download Logo")}>
                    <img src={LETTERHEAD.logo} alt={ui("Desi Dawat Food & Catering logo")} width="1254" height="1254" loading="lazy" decoding="async" />
                  </a>
                  <a className="flyer-qr-code-download flyer-logo-download" href={LETTERHEAD.logo} download="Desi-Dawat-Logo.jpeg">{ui(t("Lataa logo", "Download Logo"))}</a>
                </article>
            </div>
          </section>
        </div>
        {/* QR CODES END */}
          </section>
        </details>
        {/* COMMUNITY FLYER START: content-sized flyer canvas, captured as a PNG above. */}
        <div className="community-flyer-capture-stage" aria-hidden="true">
          <article className="community-ad-flyer" ref={communityFlyerRef}>
            <header className="community-ad-letterhead">
              <section className="community-ad-hours">
                <h2>{ui("Aukioloajat / Opening hours")}</h2>
                {getFlyerScheduleLines(openingHours).map((line) => <p key={line}>{ui(line)}</p>)}
              </section>
              <div className="community-ad-brand">
                <img src={LETTERHEAD.logo} alt={ui("Desi Dawat logo")} width="1254" height="1254" decoding="async" />
                <div>
                  <h1>{ui(LETTERHEAD.name)}</h1>
                  <p>{ui(LETTERHEAD.finnish)}</p>
                  <p>{ui(LETTERHEAD.english)}</p>
                  <p>{ui(LETTERHEAD.address)}</p>
                  <p className="community-ad-phone">{ui("Puh. / Tel.")}{ui(LETTERHEAD.phone)}</p>
                  <p>{LETTERHEAD.email}</p>
                </div>
              </div>
            </header>

            <div className="community-ad-heading">
              <span>{ui("RUOKALISTA ·")}{ui(communityFlyerGroups.reduce((total, group) => total + group.items.length, 0))}{ui("ANNOSTA · OULU")}</span>
              <h2>{ui("Tuoretta kasvisruokaa kotiovellesi")}</h2>
              <p>{ui("Valmistamme ruoat omassa kotikeittiössämme ja toimitamme ne suoraan kotiovellesi – ilman välikäsiä.")}</p>
            </div>

            <main className="community-ad-menu-grid">
              {communityFlyerGroups.filter((group) => group.category === "Curries").map(renderCommunityFlyerCategory)}
              <div className="community-ad-middle-column">
                {communityFlyerGroups.filter((group) => ["Breads & Rice", "Starters & Drinks"].includes(group.category)).map(renderCommunityFlyerCategory)}
                <img className="community-ad-card-photo community-ad-chole-photo" src="/images/Chole.webp" alt={ui("Chole")} width="900" height="507" loading="lazy" decoding="async" />
              </div>
              {communityFlyerGroups.filter((group) => group.category === "Combo Meals").map(renderCommunityFlyerCategory)}
            </main>

            <section className="community-ad-order">
              <div className="community-ad-order-title">
                <svg className="community-ad-leaf" viewBox="0 0 32 32" aria-hidden="true"><path d="M26.5 4.5C16 4.5 7 8.7 7 17.1c0 4 2.8 6.3 6.5 6.3 8.2 0 13-9 13-18.9Z"/><path d="M5 28c3.8-7 9.2-11.8 17.5-16"/></svg>
                <div><h3>{ui("Tilaa helposti WhatsAppilla")}</h3><p>{ui("Suoraan keittiöltä kotiovellesi")}</p></div>
              </div>
              <div className="community-ad-steps">
                {["Kerro annoksen numero", "Kerro annosten määrä", "Valitse nouto tai kotiinkuljetus ja kerro aika", "Jos valitset kotiinkuljetuksen, anna toimitusosoite", "Jos sinulla on ruoka-allergioita, kerro niistä meille"].map((step, index) => <div className="community-ad-step" key={step}>
                  <span>{ui(index + 1)}</span><p>{ui(step)}</p>
                </div>)}
              </div>
              <a className="community-ad-whatsapp" href="https://wa.me/358449803211">
                <svg className="community-ad-whatsapp-mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 5.5a14.2 14.2 0 0 0-12.1 21.7L6 34l7-1.8A14.3 14.3 0 1 0 20 5.5Z"/><path d="M15.2 13.7c-.5-.8-1-.8-1.5-.8h-1c-.4 0-.9.2-1.3.7-.5.5-1.7 1.7-1.7 4.1s1.8 4.7 2 5c.3.4 3.5 5.6 8.6 7.6 4.2 1.7 5.1 1.4 6 .9s2.7-1.1 3.1-2.2c.4-1.1.4-2 .3-2.2-.2-.2-.5-.4-1.1-.7l-3.3-1.6c-.5-.2-.9-.4-1.3.4-.4.7-1.5 1.8-1.8 2.2-.3.4-.7.4-1.2.1-.6-.3-2.3-.9-4.3-2.7-1.6-1.4-2.7-3.2-3-3.7-.3-.5 0-.8.3-1.1.2-.2.5-.7.8-1 .2-.4.3-.7.5-1.1.1-.4 0-.8-.1-1.1l-1.7-4.1Z"/></svg>
                <span>+358 44 980 3211</span>
                <small>{ui("Avaa WhatsApp-tilaus")}</small>
              </a>
            </section>

            <footer className="community-ad-footer">
              <div className="community-ad-allergens">
                <h3>{ui("Allergeenikoodit")}</h3>
                <div className="community-ad-allergen-grid">
                  {[["A1", "Gluteenia sisältävät viljat"], ["A3", "Soija"], ["A4", "Maito ja maitotuotteet"], ["A5", "Pähkinät"]].map(([code, label]) => <div className="community-ad-allergen" key={code}>
                    <img src={allergenIconAssetPaths[code]} alt={ui("")} width="128" height="128" loading="lazy" decoding="async" /><span><b>{ui(code)}</b> {ui(label)}</span>
                  </div>)}
                </div>
              </div>
              {/* COMMUNITY FLYER START: WhatsApp group invitation and supplied, scannable join QR. */}
              <aside className="community-ad-group-invite">
                <div>
                  <h3>{ui("Liity WhatsApp-ryhmäämme")}</h3>
                  <p>{ui("Skannaa QR-koodi ja liity mukaan")}</p>
                </div>
                <img src="/images/whatsapp-community-group-qr.webp" width="475" height="475" loading="lazy" decoding="async" alt={ui("QR-koodi Desi Dawatin WhatsApp-ryhmään liittymiseen")} />
              </aside>
              {/* COMMUNITY FLYER END */}
              <p>{ui("Kasvisruokaa · Tuoreena valmistettua · Aitoja intialaisia makuja")}</p>
            </footer>
          </article>
        </div>
        {/* COMMUNITY FLYER END */}
      </>}
    </div>
  );
}
