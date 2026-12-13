import { useLanguage } from "../Language.jsx";
import { getLocalizedMenuLines } from "../utils/bilingualMenuText.js";
import React, { useEffect, useRef, useState } from "react";
import {
  getAdminSurpriseRewardDishes,
  getAdminSurpriseRewardSettings,
  saveAdminSurpriseRewardDishes,
  saveAdminSurpriseRewardSettings,
} from "../api.js";

const defaultCycle = [
  ...Array.from({ length: 5 }, () => ({ type: "percent", min: 1, max: 5 })),
  ...Array.from({ length: 6 }, () => ({ type: "addon" })),
  ...Array.from({ length: 3 }, () => ({ type: "percent", min: 6, max: 8 })),
  { type: "percent", min: 9, max: 10 },
];

export default function RewardsManagement({ token }) {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const pickerRef = useRef(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dishCategory, setDishCategory] = useState("");
  const [items, setItems] = useState([]);
  const [rewardDishIds, setRewardDishIds] = useState([]);
  const [cycle, setCycle] = useState(defaultCycle);
  const [validityDays, setValidityDays] = useState(15);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    if (!token) {
      setLoading(false);
      setError(t("Ylläpitoistuntosi on vanhentunut. Kirjaudu uudelleen.", "Your admin session has expired. Please sign in again."));
      return () => { active = false; };
    }
    Promise.all([getAdminSurpriseRewardSettings(token), getAdminSurpriseRewardDishes(token)])
      .then(([settings, dishData]) => {
        if (!active) return;
        setValidityDays(Number(settings.validity_days) || 15);
        setCycle(Array.isArray(settings.cycle_config) && settings.cycle_config.length === 15 ? settings.cycle_config : defaultCycle);
        const menuItems = Array.isArray(dishData?.items) ? dishData.items : [];
        setItems(menuItems);
        setRewardDishIds(menuItems.filter((item) => Boolean(Number(item.is_reward_choice))).map((item) => Number(item.item_id)));
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Could not load reward settings. Apply database migration 018, then reload this page.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!pickerOpen) return;
    function closePicker(event) {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "pointerdown" && pickerRef.current?.contains(event.target)) return;
      setPickerOpen(false);
      setDishCategory("");
    }
    document.addEventListener("pointerdown", closePicker);
    document.addEventListener("keydown", closePicker);
    return () => {
      document.removeEventListener("pointerdown", closePicker);
      document.removeEventListener("keydown", closePicker);
    };
  }, [pickerOpen]);

  function updateSlot(index, field, value) {
    setCycle((current) => current.map((slot, slotIndex) => {
      if (slotIndex !== index) return slot;
      if (field === "type") return value === "addon" ? { type: "addon" } : { type: "percent", min: 1, max: 5 };
      return { ...slot, [field]: Number(value) };
    }));
  }

  function toggleDish(itemId, checked) {
    setRewardDishIds((current) => checked
      ? [...new Set([...current, itemId])]
      : current.filter((id) => id !== itemId));
  }

  async function saveSettings(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const hasAddon = cycle.some((slot) => slot.type === "addon");
      if (hasAddon && !items.some((item) => rewardDishIds.includes(Number(item.item_id)))) throw new Error(t("Valitse vähintään yksi annos ilmaiseksi lisäannokseksi.", "Choose at least one dish for free add-on rewards."));
      await saveAdminSurpriseRewardDishes(token, rewardDishIds);
      await saveAdminSurpriseRewardSettings(token, { cycle_config: cycle, validity_days: Number(validityDays) });
      setPickerOpen(false);
      setDishCategory("");
      setMessage(t("Etukierto ja kuponkien voimassaolo tallennettu.", "Reward cycle and coupon validity saved."));
    } catch (saveError) {
      setError(saveError.message || "Could not save reward settings.");
    } finally {
      setSaving(false);
    }
  }

  const addonItems = items.filter((item) => rewardDishIds.includes(Number(item.item_id)));
  const categories = [...new Set(items.map((item) => item.main_category || "Other"))];
  const categoryName = (category) => t(({ "Breads & Rice": "Leivät ja riisi", "Combo Meals": "Ateriat", "Curries": "Curry-annokset", "Starters & Drinks": "Alkuruoat ja juomat", "Dewali Carnival Special": "Dewali-karnevaalin erikoiset", "Fermented South Delights": "Etelä-Intian hapatetut herkut", "Other": "Muut" })[category] || category, category);
  const categoryItems = items.filter((item) => (item.main_category || "Other") === dishCategory);
  const dishLabel = (item) => getLocalizedMenuLines(item.item_name, language).join(" ");

  return (
    <div className="rewards-management">
      <p className="muted">{ui(t("Määritä 15 etuun oikeuttavan tilauksen edut ja kuponkien voimassaolo. Vierastilaukset eivät edistä kiertoa.", "Set the 15 qualifying-order rewards and choose how long each coupon remains valid. Guests do not advance the cycle."))}</p>
      {loading && <p role="status">{ui(t("Ladataan etuasetuksia…", "Loading reward settings…"))}</p>}
      {error && <p className="form-error" role="alert">{ui(error)}</p>}
      {message && <p className="form-success" role="status">{ui(message)}</p>}
      {!loading && !error && (
        <form onSubmit={saveSettings}>
          <section className="panel reward-settings-panel" aria-labelledby="reward-cycle-title">
            <div className="panel-heading">
              <div>
                <h2 id="reward-cycle-title">{ui(t("Etukierto", "Reward cycle"))}</h2>
                <p className="muted">{ui(t("Jokainen etuun oikeuttava rekisteröityneen asiakkaan tilaus käyttää seuraavan paikan. Tämän jälkeen kierto alkaa alusta.", "Each qualifying registered-customer order uses the next position, then the cycle repeats."))}</p>
              </div>
              <label className="reward-validity">{ui(t("Kupongin voimassaolo (päivää)", "Coupon validity (days)"))}<input type="number" min="1" max="90" value={validityDays} onChange={(event) => setValidityDays(event.target.value)} required />
              </label>
            </div>
            <div className="reward-cycle-list">
              {cycle.map((slot, index) => (
                <div className="reward-cycle-row" key={`reward-slot-${index}`}>
                  <strong className="reward-position">{ui(index + 1)}</strong>
                  <label>{ui(t("Edun tyyppi", "Reward type"))}<select value={slot.type} onChange={(event) => updateSlot(index, "type", event.target.value)}>
                      <option value="percent">{ui(t("Yllätysalennus", "Surprise discount"))}</option>
                      <option value="addon">{ui(t("Ilmainen lisäannos", "Free add-on dish"))}</option>
                    </select>
                  </label>
                  {slot.type === "percent" ? (
                    <div className="reward-range-fields">
                      <label>{ui(t("Vähintään %", "Minimum %"))}<input type="number" min="1" max="10" value={slot.min} onChange={(event) => updateSlot(index, "min", event.target.value)} required />
                      </label>
                      <label>{ui(t("Enintään %", "Maximum %"))}<input type="number" min="1" max="10" value={slot.max} onChange={(event) => updateSlot(index, "max", event.target.value)} required />
                      </label>
                    </div>
                  ) : <span className="muted reward-pool-note">{ui(t("Satunnainen annos valitusta etuvalikoimasta", "A random dish from the selected pool"))}</span>}
                </div>
              ))}
            </div>
          </section>

          {cycle.some((slot) => slot.type === "addon") && (
            <section className="panel reward-settings-panel" aria-labelledby="reward-dishes-title">
              <div className="panel-heading"><div><h2 id="reward-dishes-title">{ui(t("Ilmaisten lisäannosten valikoima", "Free add-on dish pool"))}</h2><p className="muted">{ui(t("Valitse annokset, joita voidaan jakaa ilmaisen lisäannoksen etupaikoissa.", "Choose menu items that may be awarded in free-dish positions."))}</p></div></div>
              <div ref={pickerRef} className="reward-picker-container">
              <button type="button" className="button button-secondary" aria-expanded={pickerOpen} onClick={() => { setPickerOpen(open => !open); setDishCategory(""); }}>{ui(pickerOpen ? t("Valmis – näytä valitut annokset", "Done selecting – show selected dishes") : t("Lisää tai muuta annosvalintoja", "Add or change dish selections"))}</button>
              {pickerOpen && <div className="reward-picker-box">
              <div className="category-list" role="group" aria-label={t("Annoskategoriat", "Dish categories")}>
                {categories.map((category) => <button key={category} type="button" className={`button ${dishCategory === category ? "button-primary" : "button-secondary"}`} aria-pressed={dishCategory === category} onClick={() => setDishCategory(current => current === category ? "" : category)}>{ui(categoryName(category))} ({ui(items.filter(item => (item.main_category || "Other") === category).length)})</button>)}
              </div>
              {!dishCategory && <p className="muted">{ui(t("Valitse kategoria nähdäksesi annokset.", "Choose a category to view dishes."))}</p>}
              {dishCategory && <fieldset className="reward-category-picker">
                <legend>{ui(categoryName(dishCategory))}</legend>
                <div className="reward-dish-list">
                  {categoryItems.map(item => <label className="check-label" key={item.item_id}>
                    <input type="checkbox" checked={rewardDishIds.includes(Number(item.item_id))} onChange={event => toggleDish(Number(item.item_id), event.target.checked)} />
                    <span>{ui(dishLabel(item))}{ui(Number(item.is_available) ? "" : t(" (piilotettu ruokalistalta)", " (hidden from menu)"))}</span>
                  </label>)}
                </div>
              </fieldset>}
              </div>}
              </div>
              <div className="reward-dish-list">
                {addonItems.map((item) => <div className="panel-heading" key={item.item_id}>
                  <span>{ui(dishLabel(item))} · {ui(new Intl.NumberFormat(language === "fi" ? "fi-FI" : "en-IE", { style: "currency", currency: "EUR" }).format(Number(item.price_eur || 0)))}{ui(Number(item.is_available) ? "" : t(" (piilotettu ruokalistalta)", " (hidden from menu)"))}</span>
                  <button type="button" className="button button-outline" onClick={() => toggleDish(Number(item.item_id), false)}>{ui(t("Poista etuvalikoimasta", "Remove from reward pool"))}</button>
                </div>)}
              </div>
              {addonItems.length === 0 && <p className="muted">{ui(t("Etuvalikoimaan ei ole valittu annoksia.", "No dishes selected for the reward pool."))}</p>}

            </section>
          )}
          <div className="form-actions"><button type="submit" className="button button-primary" disabled={saving}>{ui(saving ? t("Tallennetaan…", "Saving…") : t("Tallenna etuasetukset", "Save reward settings"))}</button></div>
        </form>
      )}
    </div>
  );
}
