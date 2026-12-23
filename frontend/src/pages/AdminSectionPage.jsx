import "../admin-styles.css";
import RackManagement from "../components/RackManagement.jsx";
import InventorySizeInput from "../components/InventorySizeInput.jsx";
import { STORAGE_ZONES, itemStorageZone, storageZoneLabel, countInventoryByZone } from "../utils/inventoryStorage.js";
import ModalDialog from "../components/ModalDialog.jsx";
import { useLanguage } from "../Language.jsx";

import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Letterhead from "../components/Letterhead.jsx";
// Inventory report: normalize legacy package labels to measurement-only gm/ml sizes.
import { normalizeInventorySize } from "../utils/inventorySize.js";
import {
  DEFAULT_HOLIDAY_SETTINGS,
  normalizeHolidaySettings,
  validateHolidaySettings,
} from "../utils/holidaySettings.js";
import {
  getOpeningHours,
  saveOpeningHours,
  getHolidaySettings,
  saveHolidaySettings,
  getAdminInventory,
  addInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
} from "../api.js";
// Flyer page: use the dedicated manager for its menu selection and print workflow.
import FlyerManagement from "./FlyerManagement.jsx";
// Menu page: use the dedicated item manager on the dashboard route.
import MenuManagement from "./MenuManagement.jsx";
import CustomerManagement from "./CustomerManagement.jsx";
// Reports page: connect dashboard receipts and reports to their dedicated view.
import ReportsManagement from "./ReportsManagement.jsx";
import DocumentsManagement from "./DocumentsManagement.jsx";
import RewardsManagement from "./RewardsManagement.jsx";


function inventoryExpiryKey(item) {
  const dates = item.expiry_batches?.length
    ? item.expiry_batches.map(batch => batch.expiry_date).filter(Boolean)
    : [item.expiry_date].filter(Boolean);
  return dates.map(date => String(date).slice(0, 10)).sort()[0] || "9999-12-31";
}

const inventoryStoreOptions = ["Lidl", "S Market / Prisma", "K Market", "Tokmanni", "Sale", "Tuiran Oriental Kauppa Oy", "Mosaiikki Ruoka", "Sham Itämaan Herkku", "Euro Fresh Oulu"];
const inventoryStoreLabels = {
  "Tuiran Oriental Kauppa Oy": "Tuiran Oriental Kauppa Oy (Asian and African groceries)",
  "Mosaiikki Ruoka": "Mosaiikki Ruoka (International groceries, including Asian and African food)",
  "Sham Itämaan Herkku": "Sham Itämaan Herkku (Middle Eastern groceries)",
};

const sectionDetails = {
  "/admin/time": {
    title: "Date and Time Management",
    description: "Set morning and evening opening hours for each day and manage scheduled holiday closures.",
  },
  "/admin/inventory": {
    title: "Inventory Management",
    description: "Manage stock, expiry dates and inventory reports.",
  },
  "/admin/flyers": {
    title: "Flyer Management",
    description: "Create and print daily menu flyers and welcome messages.",
  },
  "/admin/menu": {
    title: "Menu Management / Ruokalistan hallinta",
    description: "Manage menu items, prices, photos and availability. / Hallitse ruokalistan annoksia, hintoja, kuvia ja saatavuutta.",
  },
  "/admin/rewards": {
    title: "Rewards Management",
    description: "Configure surprise reward cycles, free add-on choices and coupon validity.",
  },
  "/admin/customers": {
    title: "Customer Management",
    description: "Manage saved customer profiles and purchase history.",
  },
  "/admin/reports": {
    title: "Order Management / Tilausten hallinta",
    description: "Manage live orders, order history and receipts. / Hallitse live-tilauksia, tilaushistoriaa ja kuitteja.",
  },
  "/admin/documents": {
    title: "Document Management / Asiakirjahallinta",
    description: "Upload business files, create AI-assisted drafts, and manage saved documents. / Lataa yritysasiakirjoja, luo tekoälyluonnoksia ja hallitse tallennettuja asiakirjoja.",
  },
};

export default function AdminSectionPage() {
  const { ui } = useLanguage();
  const { t } = useLanguage();
  const location = useLocation();
  const section = sectionDetails[location.pathname];

  const [openingHours, setOpeningHours] = useState([]);
  const [hoursLoading, setHoursLoading] = useState(false);
  const [hoursSaving, setHoursSaving] = useState(false);
  const [hoursError, setHoursError] = useState("");
  const [hoursMessage, setHoursMessage] = useState("");
  const [hoursChanged, setHoursChanged] = useState(false);
  const [holidaySettings, setHolidaySettings] = useState(DEFAULT_HOLIDAY_SETTINGS);
  const [holidayLoading, setHolidayLoading] = useState(false);
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [holidayError, setHolidayError] = useState("");
  const [holidayMessage, setHolidayMessage] = useState("");
  const [inventoryItems, setInventoryItems] = useState([]);
const [inventoryLoading, setInventoryLoading] = useState(false);
const [inventoryError, setInventoryError] = useState("");
const [inventoryMessage, setInventoryMessage] = useState("");
const [editingInventoryId, setEditingInventoryId] = useState(null);
const [editingInventory, setEditingInventory] = useState(null);
const [activeInventoryCategory, setActiveInventoryCategory] = useState("");
const [inventorySearch, setInventorySearch] = useState("");
const [activeStorageZone, setActiveStorageZone] = useState("fridge");
const [showRackManagement, setShowRackManagement] = useState(false);

async function saveInventoryEdit(event) {
  event.preventDefault();
  setInventoryError("");
  setInventoryMessage("");
  if (editingInventory.expiry_batches.some(batch => !/^[0-9]+$/.test(String(batch.quantity)) || !Number.isSafeInteger(Number(batch.quantity)))) {
    setInventoryError(t("Määrän on oltava kokonaisluku (0, 1, 2…).", "Quantity must be a whole number (0, 1, 2…)."));
    return;
  }
  const savedCategory = editingInventory.item_category || activeInventoryCategory || "packing_material";
  try {
    if (editingInventoryId) {
      await updateInventoryItem(token, editingInventoryId, editingInventory);
    } else {
      await addInventoryItem(token, editingInventory);
    }
    const data = await getAdminInventory(token);
    setInventoryItems(Array.isArray(data) ? data : data?.items || []);
    setActiveInventoryCategory(savedCategory);
    if (savedCategory === "food_item") setActiveStorageZone(editingInventory.storage_zone === "freezer" ? "freezer" : "fridge");
    setEditingInventoryId(null);
    setEditingInventory(null);
      setInventoryMessage(editingInventoryId ? "Inventory item updated." : "Inventory item added.");
  } catch (error) {
    setInventoryError(error.message || "Could not update inventory item.");
  }
}

async function removeInventoryItem(item) {
  if (!window.confirm(ui(`Delete ${item.item_name_en || item.item_name || "this item"} from inventory?`))) return;
  setInventoryError("");
  setInventoryMessage("");
  try {
    await deleteInventoryItem(token, item.item_id);
    setInventoryItems((items) => items.filter((entry) => entry.item_id !== item.item_id));
    setInventoryMessage("Inventory item deleted.");
  } catch (error) {
    setInventoryError(error.message || "Could not delete inventory item.");
  }
}


  const token =
    sessionStorage.getItem("desiDawatAdminToken") || "";

  useEffect(() => {
    if (location.pathname !== "/admin/time") return;

    let cancelled = false;

    async function loadHours() {
      setHoursLoading(true);
      setHoursError("");
      setHoursMessage("");

      try {
        const data = await getOpeningHours();

        if (!cancelled) {
          const hours = Array.isArray(data)
            ? data
            : data?.hours || [];

          setOpeningHours(
            hours.map((day) => ({
              ...day,
              morning_open: String(
                day.morning_open ?? ""
              ).slice(0, 5),
              morning_close: String(
                day.morning_close ?? ""
              ).slice(0, 5),
              morning_closed: Boolean(day.morning_closed),
              evening_open: String(
                day.evening_open ?? ""
              ).slice(0, 5),
              evening_close: String(
                day.evening_close ?? ""
              ).slice(0, 5),
              evening_closed: Boolean(day.evening_closed),
            }))
          );

          setHoursChanged(false);
        }
      } catch (error) {
        if (!cancelled) {
          setHoursError(
            error.message || "Could not load opening hours."
          );
        }
      } finally {
        if (!cancelled) {
          setHoursLoading(false);
        }
      }
    }

    async function loadHolidaySettings() {
      setHolidayLoading(true);
      setHolidayError("");
      setHolidayMessage("");
      try {
        const data = await getHolidaySettings();
        if (!cancelled) {
          setHolidaySettings(normalizeHolidaySettings(data?.holiday || data));
        }
      } catch (error) {
        if (!cancelled) {
          setHolidayError(error.message || "Could not load holiday settings.");
        }
      } finally {
        if (!cancelled) {
          setHolidayLoading(false);
        }
      }
    }

    loadHours();
    loadHolidaySettings();

    return () => {
      cancelled = true;
    };
  }, [location.pathname]);
  
useEffect(() => {
  if (location.pathname !== "/admin/inventory") return;

  let cancelled = false;

  async function loadInventory() {
    setInventoryLoading(true);
    setInventoryError("");
    setInventoryMessage("");

    try {
      const data = await getAdminInventory(token);

      if (!cancelled) {
        setInventoryItems(
  Array.isArray(data) ? data : data?.items || []
);
      }
    } catch (error) {
      if (!cancelled) {
        setInventoryError(
          error.message || "Could not load inventory."
        );
      }
    } finally {
      if (!cancelled) {
        setInventoryLoading(false);
      }
    }
  }

  loadInventory();

  return () => {
    cancelled = true;
  };
}, [location.pathname, token]);


  async function handleSaveOpeningHours(event) {
    event.preventDefault();

    if (!token) {
      setHoursError(
        "Your admin session has expired. Please sign in again."
      );
      return;
    }

    if (openingHours.length !== 4) {
      setHoursError(
        "Expected four opening-hours entries. Please reload the page."
      );
      return;
    }

    setHoursSaving(true);
    setHoursError("");
    setHoursMessage("");

    try {
      await saveOpeningHours(token, openingHours);

      setHoursMessage("Opening hours saved successfully.");
      setHoursChanged(false);
    } catch (error) {
      setHoursError(
        error.message || "Could not save opening hours."
      );
    } finally {
      setHoursSaving(false);
    }
  }

  function updateOpeningHour(dayKey, field, value) {
    setOpeningHours((current) =>
      current.map((day) =>
        day.day_key === dayKey
          ? { ...day, [field]: value }
          : day
      )
    );

    setHoursChanged(true);
    setHoursMessage("");
    setHoursError("");
  }

  const inventoryCategoryItems = activeInventoryCategory
    ? inventoryItems.filter((item) => (item.item_category || "packing_material") === activeInventoryCategory && (activeInventoryCategory !== "food_item" || itemStorageZone(item) === activeStorageZone)).sort((a, b) => inventoryExpiryKey(a).localeCompare(inventoryExpiryKey(b)) || Number(a.item_id) - Number(b.item_id))
    : [];
  const inventorySearchQuery = inventorySearch.trim().toLocaleLowerCase();
  const filteredInventoryItems = inventoryCategoryItems.filter(item =>
    [item.item_name, item.item_name_en, item.item_name_fi].some(name =>
      String(name || "").toLocaleLowerCase().includes(inventorySearchQuery)));

  const packingMaterialCount = inventoryItems.filter((item) => (item.item_category || "packing_material") === "packing_material").length;
  const foodItemCount = inventoryItems.filter((item) => item.item_category === "food_item").length;
  const storageZoneCounts = countInventoryByZone(inventoryItems);
  function syncInventoryBatchesWithAvailability(current, nextBatches) {
    const prevTotal = (current.expiry_batches || []).reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
    const hasEnteredQty = nextBatches.some((b) => b.quantity !== "" && b.quantity != null);
    const nextTotal = nextBatches.reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
    let nextAvailability = current.availability;
    if (hasEnteredQty && nextTotal === 0) nextAvailability = "out_of_stock";
    else if (nextTotal > 0 && (prevTotal === 0 || current.availability === "out_of_stock")) nextAvailability = "available";
    return { ...current, expiry_batches: nextBatches, availability: nextAvailability };
  }


  async function handleSaveHolidaySettings(event) {
    event.preventDefault();
    setHolidayError("");
    setHolidayMessage("");

    const validationError = validateHolidaySettings(holidaySettings);
    if (validationError) {
      setHolidayError(validationError);
      return;
    }

    setHolidaySaving(true);
    try {
      const payload = normalizeHolidaySettings(holidaySettings);
      const result = await saveHolidaySettings(token, payload);
      const saved = normalizeHolidaySettings(result?.holiday || result || payload);
      setHolidaySettings(saved);
      setHolidayMessage("Holiday settings saved successfully.");
      try {
        window.dispatchEvent(new CustomEvent("desidawat-holiday-updated", { detail: saved }));
      } catch {
        // Ignore CustomEvent issues in restricted environments.
      }
    } catch (error) {
      setHolidayError(error.message || "Could not save holiday settings.");
    } finally {
      setHolidaySaving(false);
    }
  }

  if (!section) {
    return (
      <div className="notice">{ui("Section not found.")}{ui(" ")}
        <Link to="/admin">{ui("Return to dashboard")}</Link>
      </div>
    );
  }

  return (
      <section className={`admin-dashboard${["/admin/time", "/admin/reports", "/admin/inventory", "/admin/menu", "/admin/flyers", "/admin/rewards", "/admin/documents"].includes(location.pathname) ? " admin-dashboard-wide" : ""}${location.pathname === "/admin/inventory" ? " inventory-dashboard" : ""}`}>
      <div className="admin-dashboard-card">
        <p className="admin-back-link" style={{ marginTop: 0, marginBottom: "12px" }}>
          <Link to="/admin">
            {ui(t("← Takaisin ylläpidon etusivulle", "← Back to Admin Dashboard"))}
          </Link>
        </p>
        <h1>{ui(location.pathname === "/admin/customers" ? t("Asiakashallinta", section.title) : (location.pathname === "/admin/menu" || location.pathname === "/admin/flyers") ? t("Ruokalista ja esitteet", "Menu & Flyers") : location.pathname === "/admin/rewards" ? t("Etujen hallinta", "Rewards Management") : location.pathname === "/admin/reports" ? t("Tilausten hallinta", "Order Management") : location.pathname === "/admin/time" ? t("Päivä- ja aukioloaikojen hallinta", "Date and Time Management") : location.pathname === "/admin/flyers" ? t("Esitteiden hallinta", "Flyer Management") : section.title)}</h1>
        {section.description && <p>{ui(location.pathname === "/admin/customers" ? t("Hallitse tallennettuja asiakasprofiileja ja ostohistoriaa.", section.description) : (location.pathname === "/admin/menu" || location.pathname === "/admin/flyers") ? t("Hallitse ruokalistan annoksia, saatavuutta, esitteitä, PDF-tiedostoja ja QR-koodeja.", "Manage menu items, availability, flyers, PDFs and QR codes.") : location.pathname === "/admin/rewards" ? t("Määritä yllätysetujen kierto, ilmaiset lisäannokset ja kuponkien voimassaolo.", "Configure surprise reward cycles, free add-on choices and coupon validity.") : location.pathname === "/admin/reports" ? t("Hallitse avoimia tilauksia, tilaushistoriaa ja kuitteja.", "Manage live orders, order history and receipts.") : location.pathname === "/admin/time" ? t("Määritä jokaisen päivän aamu- ja ilta-aukioloajat sekä hallitse suunniteltuja lomasulkuja.", section.description) : location.pathname === "/admin/flyers" ? t("Luo ja tulosta päiväkohtaisia ruokalistoja ja tervetuloviestejä.", section.description) : section.description)}</p>}

        {location.pathname === "/admin/time" ? (
          <div className="time-management date-time-management-layout">
            <div className="date-time-opening-hours-panel">
            {hoursLoading && (
              <p>{ui(t("Ladataan aukioloaikoja...", "Loading opening hours..."))}</p>
            )}

            {hoursError && (
              <p className="form-error">{ui(t(({"Could not load opening hours.": "Aukioloaikoja ei voitu ladata.", "Could not save opening hours.": "Aukioloaikoja ei voitu tallentaa.", "Your admin session has expired. Please sign in again.": "Ylläpitoistunto on vanhentunut. Kirjaudu uudelleen sisään.", "Expected four opening-hours entries. Please reload the page.": "Aukioloaikatietoja tulee olla neljä. Lataa sivu uudelleen."})[hoursError] || hoursError, hoursError))}</p>
            )}

            {hoursMessage && (
              <p className="form-success">{ui(hoursMessage === "Opening hours saved successfully." ? t("Aukioloajat tallennettu.", hoursMessage) : hoursMessage)}</p>
            )}

            {!hoursLoading && openingHours.length > 0 && (
              <form onSubmit={handleSaveOpeningHours}>
                {openingHours.map((day) => (
                  <div
                    className="field-row opening-hours-day"
                    key={day.day_key}
                  >
                    <header className="opening-hours-day-heading">
                      <span aria-hidden="true">◷</span>
                      <div><strong>{ui(t(day.day_fi, day.day_en))}</strong></div>
                    </header>
                    <div className="opening-hours-periods">
                      <section className="opening-hours-period">
                        <div className="opening-hours-period-heading"><h3>{ui(t("Aamun aukioloajat", "Morning hours"))}</h3><label className="opening-hours-closed"><input type="checkbox" checked={Boolean(day.morning_closed)} onChange={(event) => updateOpeningHour(day.day_key, "morning_closed", event.target.checked)} />{ui(t("Suljettu", "Closed"))}</label></div>
                        <div className="opening-hours-time-fields">
                          <label>{ui(t("Avautuu", "Opens"))}<input type="time" value={day.morning_open || ""} disabled={Boolean(day.morning_closed)} onChange={(event) => updateOpeningHour(day.day_key, "morning_open", event.target.value)} /></label>
                          <label>{ui(t("Sulkeutuu", "Closes"))}<input type="time" value={day.morning_close || ""} disabled={Boolean(day.morning_closed)} onChange={(event) => updateOpeningHour(day.day_key, "morning_close", event.target.value)} /></label>
                        </div>
                      </section>
                      <section className="opening-hours-period opening-hours-evening">
                        <div className="opening-hours-period-heading"><h3>{ui(t("Illan aukioloajat", "Evening hours"))}</h3><label className="opening-hours-closed"><input type="checkbox" checked={Boolean(day.evening_closed)} onChange={(event) => updateOpeningHour(day.day_key, "evening_closed", event.target.checked)} />{ui(t("Suljettu", "Closed"))}</label></div>
                        <div className="opening-hours-time-fields">
                          <label>{ui(t("Avautuu", "Opens"))}<input type="time" value={day.evening_open || ""} disabled={Boolean(day.evening_closed)} onChange={(event) => updateOpeningHour(day.day_key, "evening_open", event.target.value)} /></label>
                          <label>{ui(t("Sulkeutuu", "Closes"))}<input type="time" value={day.evening_close || ""} disabled={Boolean(day.evening_closed)} onChange={(event) => updateOpeningHour(day.day_key, "evening_close", event.target.value)} /></label>
                        </div>
                      </section>
                    </div>
                  </div>
                ))}

                <button
                  type="submit"
                  disabled={hoursSaving}
                >
                  {ui(hoursSaving
                    ? t("Tallennetaan...", "Saving...")
                    : t("Tallenna aukioloajat", "Save Opening Hours"))}
                </button>
              </form>
            )}

            {!hoursLoading &&
              !hoursError &&
              openingHours.length === 0 && (
                <p>
                  {ui(t("Palvelin ei palauttanut aukioloaikoja.", "No opening hours were returned by the server."))}
                </p>
              )}
            </div>

              <section className="holiday-settings-card" aria-labelledby="holiday-settings-heading">
                <header className="holiday-settings-header">
                  <div>
                    <h2 id="holiday-settings-heading">{ui(t("Loma-asetukset", "Holiday Settings"))}</h2>
                    <p>{ui(t("Merkitse keittiö suljetuksi lomapäivien ajaksi.", "Pause ordering and show a holiday notice during vacation dates."))}</p>
                  </div>
                  <label className="holiday-mode-toggle">
                    <span className="holiday-mode-toggle-label">
                      {ui(holidaySettings.enabled ? t("Lomatila: PÄÄLLÄ", "Holiday Mode: ON") : t("Lomatila: POIS", "Holiday Mode: OFF"))}
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-checked={Boolean(holidaySettings.enabled)}
                      checked={Boolean(holidaySettings.enabled)}
                      onChange={(event) => {
                        setHolidaySettings((current) => ({ ...current, enabled: event.target.checked }));
                        setHolidayError("");
                        setHolidayMessage("");
                      }}
                    />
                    <span className="holiday-toggle-track" aria-hidden="true">
                      <span className="holiday-toggle-knob" />
                    </span>
                  </label>
                </header>

                {holidayLoading && (
                  <p>{ui(t("Ladataan loma-asetuksia...", "Loading holiday settings..."))}</p>
                )}

                {holidayError && (
                  <p className="form-error">{ui(holidayError)}</p>
                )}

                {holidayMessage && (
                  <p className="form-success">{ui(holidayMessage === "Holiday settings saved successfully." ? t("Loma-asetukset tallennettu.", holidayMessage) : holidayMessage)}</p>
                )}

                {!holidayLoading && (
                  <form className="holiday-settings-form" onSubmit={handleSaveHolidaySettings}>
                    <div className="holiday-date-grid">
                      <label className="holiday-field">
                        <span>{ui(t("Alkamispäivä", "From Date"))}</span>
                        <input
                          type="date"
                          value={holidaySettings.from_date || ""}
                          onChange={(event) => {
                            setHolidaySettings((current) => ({ ...current, from_date: event.target.value }));
                            setHolidayError("");
                            setHolidayMessage("");
                          }}
                          required={Boolean(holidaySettings.enabled)}
                        />
                      </label>
                      <label className="holiday-field">
                        <span>{ui(t("Päättymispäivä", "To Date"))}</span>
                        <input
                          type="date"
                          min={holidaySettings.from_date || undefined}
                          value={holidaySettings.to_date || ""}
                          onChange={(event) => {
                            setHolidaySettings((current) => ({ ...current, to_date: event.target.value }));
                            setHolidayError("");
                            setHolidayMessage("");
                          }}
                          required={Boolean(holidaySettings.enabled)}
                        />
                      </label>
                    </div>

                    <div className="holiday-cue-grid">
                      <label className="holiday-field">
                        <span>{ui(t("Lomateksti (englanti)", "Vacation Label (English)"))}</span>
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="Vacation"
                          value={holidaySettings.cue_en ?? "Vacation"}
                          onChange={(event) => {
                            setHolidaySettings((current) => ({ ...current, cue_en: event.target.value }));
                            setHolidayError("");
                            setHolidayMessage("");
                          }}
                        />
                      </label>
                      <label className="holiday-field">
                        <span>{ui(t("Lomateksti (suomi)", "Vacation Label (Finnish)"))}</span>
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="Loma"
                          value={holidaySettings.cue_fi ?? "Loma"}
                          onChange={(event) => {
                            setHolidaySettings((current) => ({ ...current, cue_fi: event.target.value }));
                            setHolidayError("");
                            setHolidayMessage("");
                          }}
                        />
                      </label>
                    </div>

                    <div className="holiday-greeting-grid">
                      <label className="holiday-field">
                        <span>{ui(t("Tervehdysviesti (englanti)", "Greeting Message (English)"))}</span>
                        <textarea
                          rows={2}
                          maxLength={250}
                          placeholder="e.g. Wishing you a Merry Christmas and Happy New Year!"
                          value={holidaySettings.greeting_en ?? ""}
                          onChange={(event) => {
                            setHolidaySettings((current) => ({ ...current, greeting_en: event.target.value }));
                            setHolidayError("");
                            setHolidayMessage("");
                          }}
                        />
                      </label>
                      <label className="holiday-field">
                        <span>{ui(t("Tervehdysviesti (suomi)", "Greeting Message (Finnish)"))}</span>
                        <textarea
                          rows={2}
                          maxLength={250}
                          placeholder="esim. Hyvää joulua ja onnellista uutta vuotta!"
                          value={holidaySettings.greeting_fi ?? ""}
                          onChange={(event) => {
                            setHolidaySettings((current) => ({ ...current, greeting_fi: event.target.value }));
                            setHolidayError("");
                            setHolidayMessage("");
                          }}
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      className="holiday-save-button"
                      disabled={holidaySaving}
                    >
                      {ui(holidaySaving
                        ? t("Tallennetaan...", "Saving...")
                        : t("Tallenna loma-asetukset", "Save Holiday Settings"))}
                    </button>
                  </form>
                )}
              </section>
          </div>
        ) : (
          <>
            {/* Flyer section: render the standalone flyer manager instead of the empty placeholder. */}
{ui(location.pathname === "/admin/inventory" ? (
  <div className="time-management">
    <div className="inventory-category-picker inventory-category-picker-with-racks" role="group" aria-label={ui("Choose inventory category")}>
      <button type="button" className={`inventory-category-card${activeInventoryCategory === "packing_material" ? " is-active" : ""}`} aria-pressed={activeInventoryCategory === "packing_material"} onClick={() => { setShowRackManagement(false); setActiveInventoryCategory("packing_material"); setInventoryMessage(""); setInventoryError(""); }}>
        <span className="inventory-category-icon" aria-hidden="true">▤</span>
        <span className="inventory-category-copy"><strong>{ui("Packing Material")}</strong><small>{ui("Boxes, containers and packaging supplies")}</small></span>
        <span className="inventory-category-count">{ui(packingMaterialCount)}<small>{ui("items")}</small></span>
        <span className="inventory-category-arrow" aria-hidden="true">→</span>
      </button>
      <button type="button" className={`inventory-category-card${activeInventoryCategory === "food_item" ? " is-active" : ""}`} aria-pressed={activeInventoryCategory === "food_item"} onClick={() => { setShowRackManagement(false); setActiveInventoryCategory("food_item"); setInventoryMessage(""); setInventoryError(""); }}>
        <span className="inventory-category-icon" aria-hidden="true">✦</span>
        <span className="inventory-category-copy"><strong>{ui("Food Items")}</strong><small>{ui("Ingredients, spices and kitchen stock")}</small></span>
        <span className="inventory-category-count">{ui(foodItemCount)}<small>{ui("items")}</small></span>
        <span className="inventory-category-arrow" aria-hidden="true">→</span>
      </button>
      <button type="button" className={`inventory-category-card${showRackManagement ? " is-active" : ""}`} aria-pressed={showRackManagement} aria-expanded={showRackManagement} aria-controls="inventory-rack-panel" disabled={inventoryLoading} onClick={() => { setShowRackManagement(true); setActiveInventoryCategory(""); setInventoryMessage(""); setInventoryError(""); }}>
        <span className="inventory-category-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M12 3v18"/></svg></span>
        <span className="inventory-category-copy"><strong>{t("Hyllyjen hallinta", "Rack Management")}</strong><small>{t("Valitse tuotteet ja lataa ovikyltit", "Choose items and download door labels")}</small></span>
        <span className="inventory-category-count">2<small>{t("hyllyä", "racks")}</small></span>
        <span className="inventory-category-arrow" aria-hidden="true">&#8594;</span>
      </button>
    </div>
    {activeInventoryCategory && <div className="inventory-category-toolbar">
      <div><span>{ui("Selected category")}</span><strong>{activeInventoryCategory === "food_item" ? <>{ui("Food Items")} · {storageZoneLabel(activeStorageZone, t)}</> : ui("Packing Material")}</strong></div>
      <div className="inventory-category-actions">
        <button type="button" onClick={() => window.print()}>{ui("Print this list / Tulosta lista")}</button>
        <button type="button" className="button button-primary inventory-add-trigger" onClick={() => {
          setEditingInventoryId(null);
          setEditingInventory({ item_category: activeInventoryCategory, storage_zone: activeInventoryCategory === "food_item" ? activeStorageZone : null, item_name: "", item_size: "", quantity: "", expiry_batches: [{ quantity: "", expiry_date: "" }], store_name: "", rack_number: "", expiry_date: "", availability: "available", notes: "" });
        }}>{ui("+ Add")}{ui(activeInventoryCategory === "food_item" ? "food item" : "packing material")}</button>
      </div>
    </div>}
    {activeInventoryCategory === "food_item" && <div className="inventory-storage-tabs" role="group" aria-label={t("Valitse säilytystapa", "Choose storage type")}>
      {STORAGE_ZONES.map(zone => <button key={zone} type="button" className={"inventory-storage-tab" + (activeStorageZone === zone ? " is-active" : "")} aria-pressed={activeStorageZone === zone} onClick={() => { setActiveStorageZone(zone); setInventorySearch(""); setInventoryMessage(""); setInventoryError(""); }}>
        <strong>{storageZoneLabel(zone, t)}</strong>
        <small>{storageZoneCounts[zone]} {t("tuotetta", "items")}</small>
      </button>)}
    </div>}
    {editingInventory && (
      <div className="inventory-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setEditingInventoryId(null); setEditingInventory(null); } }}>
      <ModalDialog onClose={() => { setEditingInventoryId(null); setEditingInventory(null); }} as="form" aria-labelledby="inventory-dialog-title" initialFocus="input" className="inventory-inline-edit" onSubmit={saveInventoryEdit}>
        <h3 id="inventory-dialog-title">{ui(editingInventoryId ? "Edit inventory item" : "Add inventory item")}</h3>
        {inventoryError && <p className="form-error" role="alert">{ui(inventoryError)}</p>}
        <label>{ui("Item name")}<input required value={editingInventory.item_name} onChange={(event) => setEditingInventory({ ...editingInventory, item_name: event.target.value })} /></label>
        {editingInventory.item_category === "food_item" && <label>{t("Säilytys", "Storage")}<select value={STORAGE_ZONES.includes(editingInventory.storage_zone) ? editingInventory.storage_zone : "fridge"} onChange={(event) => setEditingInventory({ ...editingInventory, storage_zone: event.target.value })}>{STORAGE_ZONES.map(zone => <option key={zone} value={zone}>{storageZoneLabel(zone, t)}</option>)}</select></label>}
        <InventorySizeInput value={editingInventory.item_size} onChange={item_size => setEditingInventory({ ...editingInventory, item_size })} />
        <fieldset className="inventory-batches">
          <legend>{t("Määrät ja viimeiset käyttöpäivät", "Quantities and expiry dates")}</legend>
          {editingInventory.expiry_batches.map((batch, index) => <div key={index} className="inventory-batch-row">
            <label>{ui("Quantity")}<input required aria-label={`${ui("Quantity")} ${index + 1}`} type="number" min="0" step="1" inputMode="numeric" onKeyDown={event => { if ([".", ",", "e", "E", "+", "-"].includes(event.key)) event.preventDefault(); }} value={batch.quantity} onChange={event => { if (!/^[0-9]*$/.test(event.target.value)) return; setEditingInventory((current) => syncInventoryBatchesWithAvailability(current, current.expiry_batches.map((entry, i) => i === index ? { ...entry, quantity: event.target.value } : entry))); }} /></label>
            <label>{ui("Expiry date")}<input aria-label={`${ui("Expiry date")} ${index + 1}`} type="date" value={batch.expiry_date || ""} onChange={event => setEditingInventory({ ...editingInventory, expiry_batches: editingInventory.expiry_batches.map((entry, i) => i === index ? { ...entry, expiry_date: event.target.value } : entry) })} /></label>
            {editingInventory.expiry_batches.length > 1 && <button type="button" onClick={() => setEditingInventory((current) => syncInventoryBatchesWithAvailability(current, current.expiry_batches.filter((_, i) => i !== index)))}>{t("Poista erä", "Remove batch")}</button>}
          </div>)}
          <button type="button" disabled={editingInventory.expiry_batches.length >= 100} onClick={() => setEditingInventory({ ...editingInventory, expiry_batches: [...editingInventory.expiry_batches, { quantity: "", expiry_date: "" }] })}>{t("Lisää päiväyserä", "Add expiry batch")}</button>
          <p>{t("Kokonaismäärä", "Total quantity")}: {Math.round(editingInventory.expiry_batches.reduce((total, batch) => total + (Number(batch.quantity) || 0), 0) * 100) / 100}</p>
        </fieldset>
        <label>{ui("Availability")}<select value={editingInventory.availability} onChange={(event) => setEditingInventory({ ...editingInventory, availability: event.target.value })}><option value="available">{ui("Available")}</option><option value="low_stock">{ui("Low stock")}</option><option value="out_of_stock">{ui("Out of stock")}</option></select></label>
        <label>{ui(t("Kaupan nimi (valinnainen)", "Store name (optional)"))}<select value={editingInventory.store_name || ""} onChange={(event) => setEditingInventory({ ...editingInventory, store_name: event.target.value })}>
          <option value="">{ui(t("Valitse kauppa", "Select a store"))}</option>
          {inventoryStoreOptions.map(store => <option key={store} value={store}>{ui(inventoryStoreLabels[store] || store)}</option>)}
          {editingInventory.store_name && !inventoryStoreOptions.includes(editingInventory.store_name) && <option value={editingInventory.store_name}>{ui(editingInventory.store_name)}</option>}
        </select></label>
        <label>{ui("Notes")}<textarea value={editingInventory.notes} onChange={(event) => setEditingInventory({ ...editingInventory, notes: event.target.value })} /></label>
        <button type="submit" className="button button-primary">{ui(editingInventoryId ? "Save changes" : "Add item")}</button>
        <button type="button" onClick={() => { setEditingInventoryId(null); setEditingInventory(null); }}>{ui("Cancel")}</button>
      </ModalDialog>
      </div>
    )}

    {inventoryLoading && <p>{ui("Loading inventory...")}</p>}

    {inventoryError && (
      <p className="form-error">{ui(inventoryError)}</p>
    )}

    {inventoryMessage && (
      <p className="form-success">{ui(inventoryMessage)}</p>
    )}

    {showRackManagement && !inventoryLoading && <div id="inventory-rack-panel"><RackManagement items={inventoryItems} token={token} onUpdated={saved => setInventoryItems(current => current.map(item => saved.find(updated => updated.item_id === item.item_id) || item))} /></div>}
    {!inventoryLoading && !inventoryError && activeInventoryCategory && (
      <>
        <div className="inventory-search-bar">
          <label className="inventory-search-field">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
            <input type="search" aria-label={t("Hae varastosta nimellä", "Search inventory by name")} placeholder={t("Hae tuotteen nimellä...", "Search by item name...")} value={inventorySearch} onChange={event => setInventorySearch(event.target.value)} />
          </label>
          {inventorySearch && <button type="button" className="button button-outline inventory-search-clear" onClick={() => setInventorySearch("")}>{t("Tyhjennä", "Clear")}</button>}
          <span className="inventory-search-count" role="status"><strong>{filteredInventoryItems.length} / {inventoryCategoryItems.length}</strong> {t("tuotetta", "items")}</span>
        </div>
        <p className="inventory-category-total">{ui(inventoryCategoryItems.length)} {activeInventoryCategory === "food_item" ? (activeStorageZone === "freezer" ? t("pakastetuotetta", "freezer foods") : activeStorageZone === "normal" ? t("normaalisäilytystuotetta", "normal storage foods") : t("jääkaappituotetta", "fridge foods")) : ui("packing materials")}</p>

        <div className="inventory-report">
          <header className="inventory-report-header">
            <Letterhead />
            <h3>{ui("INVENTORY REPORT / VARASTORAPORTTI")}</h3>
            {activeInventoryCategory === "food_item" && <p className="inventory-report-zone">{storageZoneLabel(activeStorageZone, t)}</p>}
            <p>{ui("Report date:")}{ui(new Date().toLocaleDateString("fi-FI"))}</p>
          </header>

          <table>
            <thead>
              <tr>
                <th>{ui("Item")}</th>
                <th>{ui("Size")}</th>
                <th>{ui("Quantity")}</th>
                <th>{ui("Expiry date")}</th>
                <th>{ui("Availability")}</th>
                <th>{ui("Store name")}</th>
                <th>{ui("Actions")}</th>
              </tr>
            </thead>

            <tbody>
              {filteredInventoryItems.map((item) => (
                  <tr key={item.item_id}>
                  <td>
                    {ui(item.item_name_en ||
                      item.item_name ||
                      item.item_name_fi ||
                      "-")}
                  </td>
                  <td>{ui(normalizeInventorySize(item.item_size) || "-")}</td>
                  {/* Inventory report quantity: round numeric stock values to whole units and retain a dash for missing values. */}
                  <td>
                    {ui(item.quantity == null || item.quantity === ""
                      ? "-"
                      : Number(item.quantity))}
                  </td>
<td>
  {(item.expiry_batches?.length ? [...item.expiry_batches] : [{ quantity: item.quantity, expiry_date: item.expiry_date }]).sort((a, b) => String(a.expiry_date || "9999-12-31").localeCompare(String(b.expiry_date || "9999-12-31"))).map((batch, index) => <div key={index}>
    {batch.expiry_date ? new Date(batch.expiry_date).toLocaleDateString("fi-FI", { timeZone: "UTC" }) : "-"}
    {item.expiry_batches?.length > 1 && ` (${batch.quantity})`}
  </div>)}
</td>

                  <td>{ui((item.availability || "Not specified").replaceAll("_", " "))}</td>
                  <td>{ui(item.store_name || "")}</td>
                  <td className="inventory-actions-cell">
                    <div className="inventory-row-actions">
                    <button type="button" onClick={() => {
                      setEditingInventoryId(item.item_id);
                      setEditingInventory({
                        ...item,
                        item_name: item.item_name_en || item.item_name || item.item_name_fi || "",
                        item_size: normalizeInventorySize(item.item_size) || item.item_size || "",
                        quantity: item.quantity ?? "",
                        expiry_batches: (item.expiry_batches?.length ? item.expiry_batches : [{ quantity: item.quantity ?? "", expiry_date: item.expiry_date ? String(item.expiry_date).slice(0, 10) : "" }]).map(batch => ({ ...batch, quantity: batch.quantity == null || batch.quantity === "" ? "" : String(Number(batch.quantity)) })),
                        store_name: item.store_name || "",
                        storage_zone: item.item_category === "food_item" ? itemStorageZone(item) : null,
                        rack_number: item.rack_number || "",
                        expiry_date: item.expiry_date ? String(item.expiry_date).slice(0, 10) : "",
                        availability: item.availability || "Available",
                        notes: item.notes || "",
                      });
                    }}>{ui("Edit")}</button>
                    <button type="button" onClick={() => removeInventoryItem(item)}>{ui("Delete")}</button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredInventoryItems.length === 0 && (
                <tr>
                  <td colSpan={7}>{inventorySearchQuery ? t("Hakua vastaavia tuotteita ei löytynyt.", "No items match your search.") : (activeInventoryCategory === "food_item" && activeStorageZone === "freezer" ? t("Pakastetuotteita ei ole vielä lisätty. Lisää ensimmäinen painamalla + Lisää.", "No freezer foods yet. Press + Add food item to add the first one.") : activeInventoryCategory === "food_item" && activeStorageZone === "normal" ? t("Normaalisäilytystuotteita ei ole vielä lisätty. Lisää ensimmäinen painamalla + Lisää.", "No normal storage foods yet. Press + Add food item to add the first one.") : ui("No inventory items found."))}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </>
    )}
  </div>
) : location.pathname === "/admin/reports" ? (
  <ReportsManagement token={token} />
) : location.pathname === "/admin/customers" ? (
  <CustomerManagement token={token} />
) : (location.pathname === "/admin/menu" || location.pathname === "/admin/flyers") ? (
  <div className="admin-menu-flyers-combined">
    <nav className="admin-combined-tabs" aria-label={ui(t("Ruokalista ja esitteet", "Menu & Flyers"))} style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "18px", paddingBottom: "12px", borderBottom: "1px solid rgba(199, 155, 53, 0.3)" }}>
      <Link
        to="/admin/menu"
        className={location.pathname === "/admin/menu" ? "button button-primary" : "button button-outline"}
        aria-current={location.pathname === "/admin/menu" ? "page" : undefined}
      >
        {ui(t("Ruokalista", "Menu"))}
      </Link>
      <Link
        to="/admin/flyers"
        className={location.pathname === "/admin/flyers" ? "button button-primary" : "button button-outline"}
        aria-current={location.pathname === "/admin/flyers" ? "page" : undefined}
      >
        {ui(t("Esitteet ja lataukset", "Flyers & Downloads"))}
      </Link>
    </nav>
    {location.pathname === "/admin/flyers" ? (
      <FlyerManagement token={token} />
    ) : (
      <MenuManagement token={token} />
    )}
  </div>
) : location.pathname === "/admin/rewards" ? (
  <RewardsManagement token={token} />
) : location.pathname === "/admin/documents" ? (
  <DocumentsManagement token={token} />
) : (
  <p>{ui("This section is ready for its management features.")}</p>
))}
          </>
        )}
      </div>
    </section>
  );
}
