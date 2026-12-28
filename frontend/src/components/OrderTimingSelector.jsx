import React, { useEffect, useMemo, useState } from "react";
import ModalDialog from "./ModalDialog.jsx";
import HolidayDatePicker from "./HolidayDatePicker.jsx";
import { isDateInHolidayRange, getEarliestBookableDate } from "../utils/holidaySettings.js";

const pad = (n) => String(n).padStart(2, "0");
const hm = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
const clock = (v) => { const m = String(v ?? "").match(/^(\d{1,2}):(\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const parts = (d, o) => new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Helsinki", ...o }).formatToParts(d);
const pv = (p, t) => Number(p.find((x) => x.type === t)?.value);
const nowMin = (now) => { const p = parts(now, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }); return pv(p, "hour") * 60 + pv(p, "minute") + pv(p, "second") / 60; };
function periods(hours, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return [];
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Helsinki", weekday: "short" }).format(new Date(date + "T12:00:00Z")).toLowerCase();
  const day = (hours || []).find((d) => d.day_key === (["fri", "sat", "sun"].includes(wd) ? wd : "mon_thu"));
  if (!day) return [];
  return [[day.morning_open, day.morning_close, day.morning_closed], [day.evening_open, day.evening_close, day.evening_closed]]
    .filter(([o, c, x]) => !(x === true || Number(x) === 1) && o && c)
    .map(([o, c]) => ({ s: clock(o), e: clock(c) }))
    .filter((p) => p.s != null && p.e != null && p.e >= p.s);
}
// Same window checkout already accepts: opening until closing (+60 min after the last closing).
function slotsFor(hours, date, today, now, hol) {
  if (!date || date < today || isDateInHolidayRange(date, hol)) return [];
  const ps = periods(hours, date), last = Math.max(-1, ...ps.map((p) => p.e));
  const earliest = date === today ? Math.ceil(nowMin(now)) + 60 : -1, out = new Set();
  ps.forEach((p) => { const end = Math.min(p.e + (p.e === last ? 60 : 0), 1439); for (let m = Math.ceil(p.s / 15) * 15; m <= end; m += 15) if (m >= earliest) out.add(m); });
  return [...out].sort((a, b) => a - b).map(hm);
}
const addDays = (date, n) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayLabel = (date, today, fi) => date === today ? (fi ? "Tänään" : "Today") : new Intl.DateTimeFormat(fi ? "fi-FI" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
const svg = (d) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const Clock = () => svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
const Cal = () => svg(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>);

const CSS = `.ots{grid-column:1/-1;min-width:0}
.ots-summary{display:flex;align-items:center;gap:12px;width:100%;min-height:60px;padding:10px 14px;border:1px solid #e3d0ae;border-radius:12px;background:#fffdf8;color:#38251d;text-align:left;cursor:pointer;font:inherit;box-shadow:0 1px 2px #4b2d1612}
.ots-summary:hover{border-color:#c9a86f;box-shadow:0 4px 12px #4b2d161f}
.ots-summary:focus-visible{outline:3px solid #d8b26a;outline-offset:2px}
.ots-sum-icon{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#fff4df;color:#791d2a}
.ots-sum-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ots-sum-label{font-size:.74rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8a6a4a}
.ots-sum-value{font-size:1rem;font-weight:700;overflow-wrap:anywhere}
.ots-change{flex:none;padding:6px 14px;border:1px solid #d8c09d;border-radius:999px;background:#fff8ec;color:#6f182a;font-size:.85rem;font-weight:700}
.ots-backdrop{position:fixed;inset:0;z-index:1500;display:grid;place-items:center;overflow-y:auto;padding:16px;background:rgba(36,16,14,.58);backdrop-filter:blur(2px)}
.ots-modal{position:relative;width:min(100%,420px);border:1px solid #e3d0ae;border-radius:16px;background:#fffdf8;color:#38251d;box-shadow:0 18px 44px rgba(40,18,12,.38);text-align:left}
.ots-modal:focus{outline:none}
.ots-title{margin:0;padding:18px 20px 14px;border-bottom:1px solid #efe1c8;color:#6f182a;font:700 1.25rem/1.3 Georgia,'Times New Roman',serif;text-align:center}
.ots-body{padding:14px 18px 4px}
.ots-opt{display:block;border:1px solid #ead9bb;border-radius:12px;background:#fff;margin-bottom:12px}
.ots-opt.on{border-color:#6f182a;background:#fff8ec;box-shadow:0 0 0 1px #6f182a inset}
.ots-opt.off{opacity:.62;background:#f6f2ec}
.ots-opt-head{display:flex;align-items:center;gap:12px;padding:13px 14px;cursor:pointer}
.ots-opt.off .ots-opt-head{cursor:not-allowed}
.ots-opt-ico{flex:none;display:grid;place-items:center;width:26px;color:#791d2a}
.ots-opt-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ots-opt-text strong{font-size:1rem}
.ots-opt-text small{font-size:.8rem;color:#7d6959}
.ots-radio{flex:none;width:22px;height:22px;margin:0;accent-color:#6f182a;cursor:inherit}
.ots-fields{display:grid;gap:10px;padding:0 14px 14px}
.ots-label{display:block;margin-bottom:4px;font-size:.86rem;font-weight:700;color:#4a2d22}
.ots-date{display:flex;align-items:center;gap:8px;min-height:48px;padding:2px 12px;border:1px solid #d8c09d;border-radius:10px;background:#fffdf8;cursor:pointer}
.ots-date-ico{flex:none;display:grid;color:#791d2a}
.ots-date .hdp{flex:1}
.ots-date .hdp-pop{z-index:60}
.ots-select{display:block;width:100%;min-height:48px;padding:8px 12px;border:1px solid #d8c09d;border-radius:10px;background:#fffdf8;color:#38251d;font:650 1rem system-ui;cursor:pointer}
.ots-select:disabled{opacity:.6;cursor:not-allowed}
.ots-foot{display:flex;gap:12px;padding:12px 18px 18px}
.ots-btn{flex:1;min-height:46px;border-radius:999px;font:700 .98rem system-ui;cursor:pointer}
.ots-cancel{border:1px solid #d8c09d;background:#fffdf8;color:#4a2d22}
.ots-cancel:hover{background:#fff4df}
.ots-confirm{border:1px solid #6f182a;background:#6f182a;color:#fff8ec}
.ots-confirm:hover:not(:disabled){background:#791d2a}
.ots-confirm:disabled{opacity:.5;cursor:not-allowed}
@media (max-width:420px){.ots-body{padding:12px 12px 2px}.ots-foot{padding:10px 12px 14px}.ots-change{padding:5px 10px}}`;

export default function OrderTimingSelector({ language, preferredDate, preferredTime, openingHours, holidaySettings: hol, todayDateValue: today, now, orderType, onConfirm }) {
  const fi = language === "fi", L = (f, e) => (fi ? f : e);
  const [open, setOpen] = useState(false);
  const [asapChosen, setAsapChosen] = useState(false);
  const [mode, setMode] = useState("later");
  const [dDate, setDDate] = useState(preferredDate);
  const [dTime, setDTime] = useState(preferredTime);
  const slots = (d) => slotsFor(openingHours, d, today, now, hol);
  const todaySlots = useMemo(() => slots(today), [openingHours, today, now, hol]);
  const n = nowMin(now);
  const asapAvailable = !isDateInHolidayRange(today, hol) && periods(openingHours, today).some((p) => n >= p.s && n < p.e) && todaySlots.length > 0;
  const isAsap = asapChosen && asapAvailable && preferredDate === today;
  const draftSlots = useMemo(() => slots(dDate), [openingHours, dDate, today, now, hol]);
  useEffect(() => { if (mode === "later" && draftSlots.length && !draftSlots.includes(dTime)) setDTime(draftSlots[0]); }, [mode, draftSlots, dTime]);

  const openModal = () => {
    setMode(asapChosen && asapAvailable && preferredDate === today ? "asap" : "later");
    let d = preferredDate && preferredDate >= today && slots(preferredDate).length ? preferredDate : (getEarliestBookableDate(today, hol) || today);
    for (let i = 0; i < 60 && !slots(d).length; i += 1) { d = addDays(d, 1); while (isDateInHolidayRange(d, hol)) d = addDays(d, 1); }
    setDDate(d);
    setDTime(preferredTime || "");
    setOpen(true);
  };
  const close = () => setOpen(false);
  const confirm = () => {
    const asap = mode === "asap";
    if (asap ? !asapAvailable : !draftSlots.includes(dTime)) return;
    onConfirm(asap ? today : dDate, asap ? todaySlots[0] : dTime);
    setAsapChosen(asap);
    setOpen(false);
  };
  const pickDate = (d) => { setDDate(d); const s = slots(d); setDTime((cur) => (s.includes(cur) ? cur : s[0] || "")); };
  const summary = !preferredTime ? L("Valitse tilauksen ajankohta", "Choose order timing")
    : (isAsap ? L("Heti kun mahdollista", "ASAP") : L("Ajasta myöhemmäksi", "Schedule for later")) + " · " + dayLabel(preferredDate, today, fi) + L(" klo ", " at ") + preferredTime;
  const radios = [["asap", <Clock />, L("Heti kun mahdollista", "ASAP"), asapAvailable ? L("Aikaisintaan klo ", "Earliest at ") + todaySlots[0] : L("Vain ennakkotilaukset nyt", "Only accepting scheduled orders")],
    ["later", <Cal />, L("Ajasta myöhemmäksi", "Schedule for later"), ""]];

  return (
    <div className="ots">
      <style>{CSS}</style>
      <button type="button" className="ots-summary" onClick={openModal} aria-haspopup="dialog" aria-expanded={open}>
        <span className="ots-sum-icon"><Clock /></span>
        <span className="ots-sum-text"><span className="ots-sum-label">{L("Tilauksen ajankohta", "Order timing")}</span><span className="ots-sum-value">{summary}</span></span>
        <span className="ots-change">{L("Vaihda", "Change")}</span>
      </button>
      {open && (
        <div className="ots-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <ModalDialog onClose={close} className="ots-modal" aria-labelledby="ots-title">
            <h2 className="ots-title" id="ots-title">{L("Tilauksen ajankohta", "Order timing")}</h2>
            <div className="ots-body">
              {radios.map(([key, ico, title, hint]) => { const off = key === "asap" && !asapAvailable; return (
                <div key={key} className={"ots-opt" + (mode === key ? " on" : "") + (off ? " off" : "")}>
                  <label className="ots-opt-head">
                    <span className="ots-opt-ico">{ico}</span>
                    <span className="ots-opt-text"><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
                    <input type="radio" className="ots-radio" name="ots-mode" checked={mode === key} disabled={off} onChange={() => setMode(key)} />
                  </label>
                  {key === "later" && mode === "later" && (
                    <div className="ots-fields">
                      <div>
                        <span className="ots-label">{L("Päivä", "Date")}</span>
                        <div className="ots-date" onMouseDown={(e) => { if (!e.target.closest(".hdp-pop")) e.stopPropagation(); }} onClick={(e) => { if (e.target.closest(".hdp-pop") || e.target.closest(".hdp-trigger")) return; e.currentTarget.querySelector(".hdp-trigger")?.click(); }}>
                          <span className="ots-date-ico" aria-hidden="true"><Cal /></span>
                          <HolidayDatePicker id="ots-date" value={dDate} minDate={today} holidaySettings={hol} language={language} onChange={pickDate} />
                        </div>
                      </div>
                      <div>
                        <label className="ots-label" htmlFor="ots-time">{orderType === "delivery" ? L("Toimitusaika", "Delivery time") : L("Noutoaika", "Pickup time")}</label>
                        <select id="ots-time" className="ots-select" value={draftSlots.includes(dTime) ? dTime : ""} disabled={!draftSlots.length} onChange={(e) => setDTime(e.target.value)}>
                          {!draftSlots.length && <option value="">{L("Ei aikoja saatavilla tälle päivälle", "No times available for this day")}</option>}
                          {draftSlots.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                    </div>
                  )}
                </div>); })}
            </div>
            <div className="ots-foot">
              <button type="button" className="ots-btn ots-cancel" onClick={close}>{L("Peruuta", "Cancel")}</button>
              <button type="button" className="ots-btn ots-confirm" onClick={confirm} disabled={mode === "asap" ? !asapAvailable : !draftSlots.includes(dTime)}>{L("Vahvista", "Confirm")}</button>
            </div>
          </ModalDialog>
        </div>
      )}
    </div>
  );
}
