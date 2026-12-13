import React, { useState } from "react";
import { normalizeInventorySize } from "../utils/inventorySize.js";
import { useLanguage } from "../Language.jsx";

export default function InventorySizeInput({ value, onChange }) {
  const { t } = useLanguage();
  const normalized = normalizeInventorySize(value);
  const match = String(value || "").match(/^([0-9]+(?:\.[0-9]*)?) (gm|ml|kg|l)$/) || normalized.match(/^([0-9.]+) (gm|ml|kg|l)$/);
  const [emptyUnit, setEmptyUnit] = useState("gm");
  const amount = match?.[1] || "";
  const unit = match?.[2] || emptyUnit;
  return <div className="inventory-size-input">
    <label>{t("Koko", "Size")}<input type="number" min="0" step="any" inputMode="decimal" value={amount}
      onChange={event => { setEmptyUnit(unit); onChange(event.target.value === "" ? "" : `${event.target.value} ${unit}`); }} /></label>
    <label>{t("Yksikkö", "Unit")}<select value={unit} onChange={event => { setEmptyUnit(event.target.value); if (amount) onChange(`${amount} ${event.target.value}`); }}>
      {["gm", "ml", "kg", "l"].map(option => <option key={option} value={option}>{option}</option>)}
    </select></label>
  </div>;
}
