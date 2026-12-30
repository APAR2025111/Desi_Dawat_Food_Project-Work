import React, { useEffect, useMemo, useState } from "react";
import { getMenu, resolveImageUrl } from "../api.js";
import { buildKitchenQueue, dishTickKey, localPhotoFor, normalizeName } from "./liveOrderQueueLogic.js";
import "./LiveOrderQueue.css";

const BURNER_OPTIONS = [1, 2, 3, 4, 5];
const DISH_TIME_OPTIONS = [5, 10, 15, 20, 30];
const CHIP_COLORS = ["#7b1e32", "#c2621a", "#2f6b4f", "#3b4f8a", "#7a4a8c", "#8a6d1f", "#1f6f7a", "#8a3b5c", "#4f6b1f", "#5c4a3b"];

function formatClock(ms) {
  return new Date(ms).toLocaleTimeString("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
function formatDayShort(ms) {
  return new Date(ms).toLocaleDateString("en-US", { timeZone: "Europe/Helsinki", month: "short", day: "numeric" });
}
function formatClockShort(ms) {
  return formatClock(ms).replace(/\s?[AP]M$/i, "");
}

function DishPhoto({ src, fallback, name, ready }) {
  const [stage, setStage] = useState(0);
  useEffect(() => { setStage(0); }, [src, fallback]);
  const current = stage === 0 ? src || fallback : stage === 1 ? fallback : "";
  if (!current) {
    return (
      <span className={`loq-photo loq-photo-fallback${ready ? " is-ready" : ""}`} aria-hidden="true" title={name}>
        <svg viewBox="0 0 32 32" width="26" height="26"><circle cx="16" cy="17" r="10" fill={ready ? "#e08a1e" : "#d8b98a"} /><path d="M16 7c1-3 4-4 6-3-1 3-3 4-6 3z" fill="#4f8a3a" /><ellipse cx="13" cy="14" rx="2.5" ry="1.5" fill="#fff" opacity=".45" /></svg>
      </span>
    );
  }
  return <img className="loq-photo" src={current} alt="" loading="lazy" onError={() => setStage((value) => value + 1)} />;
}

export function useQueueMenu() {
  const [menu, setMenu] = useState([]);
  useEffect(() => {
    let active = true;
    getMenu().then((rows) => { if (active) setMenu(Array.isArray(rows) ? rows : rows?.items || []); }).catch(() => null);
    return () => { active = false; };
  }, []);
  return menu;
}

export default function LiveOrderQueue({ orders = [], connection = "online", lastChecked = null, onMarkCompleted = null, updatingStatuses = {} }) {
  const [burners, setBurners] = useState(4);
  const [avgDishTime, setAvgDishTime] = useState(20);
  const [modes, setModes] = useState({});
  const [travel, setTravel] = useState({});
  const [done, setDone] = useState(() => {
    try { const saved = JSON.parse(sessionStorage.getItem("desiDawatLiveQueueDone") || "{}"); return saved && typeof saved === "object" ? saved : {}; } catch { return {}; }
  });
  const toggleDone = (key) => setDone((current) => {
    const next = { ...current };
    if (next[key]) delete next[key]; else next[key] = true;
    try { sessionStorage.setItem("desiDawatLiveQueueDone", JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const menu = useQueueMenu();

  // Re-check "today" every minute so pre-orders for a later day move into the queue on their own day.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const queue = useMemo(() => buildKitchenQueue(orders, { burners, avgDishTime, modes, travel, done, now: nowTick }), [orders, burners, avgDishTime, modes, travel, done, nowTick]);
  const futurePreOrders = queue.futurePreOrders || [];

  const photoFor = useMemo(() => {
    const byId = new Map();
    const byName = [];
    for (const item of menu) {
      const url = resolveImageUrl(item.image_url);
      if (!url) continue;
      byId.set(String(item.item_id), url);
      byName.push({ key: normalizeName(item.item_name), url });
    }
    return (component) => {
      if (component.itemId != null && byId.get(String(component.itemId))) return byId.get(String(component.itemId));
      const key = component.key || normalizeName(component.name);
      const exact = byName.find((entry) => entry.key === key);
      if (exact) return exact.url;
      const loose = byName.find((entry) => entry.key && key && (entry.key.startsWith(key) || key.startsWith(entry.key)) && Math.min(entry.key.length, key.length) >= 4);
      return loose ? loose.url : "";
    };
  }, [menu]);

  const chipColor = (index) => CHIP_COLORS[index % CHIP_COLORS.length];
  const orderIndex = new Map(queue.orders.map((order) => [order.id, order.index]));

  const photo = (component) => <DishPhoto src={photoFor(component)} fallback={localPhotoFor(component.name)} name={component.name} ready={component.ready} />;
  const slotNote = (group) => group.ready
    ? "0 min cooking · pack with order"
    : group.burner ? `Burner ${group.burner} · ${formatClockShort(group.startMs)} – ${formatClock(group.finishMs)} (${queue.avgDishTime}m)` : "";

  return (
    <section className="loq-panel" aria-labelledby="loq-heading">
      <div className="loq-header">
        <div className="loq-title-line">
          <span className={`live-orders-indicator ${connection === "online" ? "is-online" : ""}`} aria-hidden="true" />
          <h3 id="loq-heading">Live Order Queue</h3>
          <span className="loq-pill">{queue.orders.length} active order{queue.orders.length === 1 ? "" : "s"} · {queue.totalItems} item{queue.totalItems === 1 ? "" : "s"}</span>
        </div>
        <span className="loq-sync-note">Auto-updates live every 10s during operating hours{lastChecked ? ` · Last checked ${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(lastChecked)}` : ""}</span>
      </div>

      <div className="loq-controls">
        <label className="loq-control">
          <span>Burners used</span>
          <select value={burners} onChange={(event) => setBurners(Number(event.target.value))} aria-label="Burners used">
            {BURNER_OPTIONS.map((value) => <option key={value} value={value}>{value} Burner{value === 1 ? "" : "s"} (1–5)</option>)}
          </select>
        </label>
        <label className="loq-control">
          <span>Avg dish time</span>
          <select value={avgDishTime} onChange={(event) => setAvgDishTime(Number(event.target.value))} aria-label="Average dish time">
            {DISH_TIME_OPTIONS.map((value) => <option key={value} value={value}>{value} min (5·10·15·20·30)</option>)}
          </select>
        </label>
        <span className="loq-controls-note">Order cards auto-wrap into rows · 5 min start + 3 min lag + 5 min packing</span>
      </div>

      {futurePreOrders.length > 0 && (
        <div className="loq-upcoming" aria-label="Upcoming pre-orders for later days">
          <strong className="loq-upcoming-title">Upcoming pre-orders: {futurePreOrders.length}</strong>
          <div className="loq-upcoming-chips">
            {futurePreOrders.map((entry) => (
              <span className="loq-upcoming-chip" key={entry.id} title={`Kitchen start ${formatClock(entry.startMs)}`}>#{entry.label} · {formatDayShort(entry.scheduledAt)} · {formatClock(entry.scheduledAt)}</span>
            ))}
          </div>
          <small className="loq-upcoming-note">For later days · not in today's cooking queue</small>
        </div>
      )}

      {!queue.orders.length ? (
        <p className="loq-empty">No active orders in the kitchen queue right now</p>
      ) : (
        <>
          <div className="loq-section-heading">
            <h4>Expected order timings <small>(rounded to 5 min)</small></h4>
            <span>Toggle Pickup / Delivery inside each order card</span>
          </div>
          <div className="loq-timing-grid">
            {queue.orders.map((order) => (
              <article className={`loq-timing-card ${order.mode === "delivery" ? "is-delivery" : "is-pickup"}`} key={order.id}>
                <div className="loq-timing-top">
                  <div className="loq-timing-id">
                    <span className="loq-order-badge" style={{ background: chipColor(order.index) }}>Order #{order.label}</span>
                    {order.isPreOrder ? (
                      <>
                        <span className="loq-preorder-badge">Pre-order · {formatClock(order.scheduledAt)}</span>
                        <span className="loq-order-time loq-preorder-start">Start {formatClock(order.startMs)}</span>
                        <small className="loq-placed-note">Placed {formatDayShort(order.timeMs)} {formatClock(order.timeMs)}</small>
                      </>
                    ) : (
                      <span className="loq-order-time">{formatClock(order.timeMs)}</span>
                    )}
                    <small>{order.itemCount} item{order.itemCount === 1 ? "" : "s"}</small>
                  </div>
                  <div className="loq-timing-expected">
                    <small>Expected {order.mode === "delivery" ? "delivery" : "pickup"}</small>
                    <strong>{formatClock(order.expectedMs)}</strong>
                    <span className="loq-wait">{order.waitMinutes} min</span>
                  </div>
                </div>
                <div className="loq-timing-bottom">
                  <div className="loq-toggle" role="group" aria-label={`Pickup or delivery for order ${order.label}`}>
                    {["pickup", "delivery"].map((mode) => (
                      <button type="button" key={mode} className={order.mode === mode ? `is-active is-${mode}` : ""} aria-pressed={order.mode === mode}
                        onClick={() => setModes((current) => ({ ...current, [order.id]: mode }))}>
                        {mode === "pickup" ? "Pickup" : "Delivery"}
                      </button>
                    ))}
                  </div>
                  {order.mode === "delivery" && (
                    <label className="loq-travel">
                      <span>Travel:</span>
                      <input type="number" min="0" max="180" step="1" inputMode="numeric" value={travel[order.id] ?? order.travelMinutes}
                        aria-label={`Delivery travel minutes for order ${order.label}`}
                        onChange={(event) => setTravel((current) => ({ ...current, [order.id]: event.target.value }))} />
                      <span>min</span>
                    </label>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="loq-workspace">
            <div className="loq-column">
              <div className="loq-column-heading"><h4>Active order list <small>(grouped by order)</small></h4><span>Customer · Mobile · Items &amp; Photo</span></div>
              {queue.orders.map((order) => (
                <div className="loq-order-group" key={order.id}>
                  <div className="loq-order-strip">
                    <span className="loq-order-badge" style={{ background: chipColor(order.index) }}>Order #{order.label}</span>
                    <strong className="loq-customer-name">{order.name}</strong>
                    {order.phone ? <a href={`tel:${String(order.phone).replace(/[^+\d]/g, "")}`}>{order.phone}</a> : <span className="loq-muted">No phone number</span>}
                    <span className="loq-strip-actions">
                      {onMarkCompleted && (
                        <button type="button" className="loq-complete-btn" disabled={Boolean(updatingStatuses[order.source?.order_id ?? order.id])}
                          onClick={() => onMarkCompleted(order.source)}>
                          {updatingStatuses[order.source?.order_id ?? order.id] ? "Saving..." : "Mark Completed"}
                        </button>
                      )}
                      <span className="loq-strip-time">{order.isPreOrder ? `Pre-order for ${formatClock(order.scheduledAt)} · Start time ${formatClock(order.startMs)}` : `Start time ${formatClock(order.startMs)}`}</span>
                    </span>
                  </div>
                  <ul className="loq-dish-list">
                    {order.components.map((component) => (
                      <li key={component.key} className={component.done ? "is-done" : ""}>
                        <input type="checkbox" className="loq-dish-check" checked={Boolean(component.done)} onChange={() => toggleDone(dishTickKey(order.id, component.key))} aria-label={`${component.done ? "Untick" : "Tick"} ${component.name} for order ${order.label}`} title="Tick when this dish is cooked / packed" />
                        <span className="loq-dish-name">{component.name}{component.qty > 1 && <span className="loq-qty">×{component.qty}</span>}</span>
                        {photo(component)}
                      </li>
                    ))}
                    {!order.components.length && <li><span className="loq-muted">No items listed</span></li>}
                  </ul>
                </div>
              ))}
            </div>

            <div className="loq-column">
              <div className="loq-column-heading"><h4>Can be grouped together</h4><span>{queue.clubbed.length} common component{queue.clubbed.length === 1 ? "" : "s"}</span></div>
              {!queue.clubbed.length && <p className="loq-muted loq-none">No dishes are shared between active orders right now.</p>}
              {queue.clubbed.map((group) => (
                <div className={`loq-club-card${group.ready ? " is-ready" : ""}`} key={group.key}>
                  {photo(group)}
                  <div className="loq-club-body">
                    <strong>{group.name}{group.ready ? " (Ready Accompaniment)" : ""}</strong>
                    <div className="loq-chips">
                      {group.orders.map((entry) => (
                        <span className="loq-chip" key={entry.id} style={{ background: chipColor(orderIndex.get(entry.id) ?? 0) }}>Order #{entry.label} · {entry.isPreOrder ? `Pre-order ${formatClockShort(entry.scheduledAt)}` : formatClockShort(entry.timeMs)}{entry.qty > 1 ? ` · ×${entry.qty}` : ""}</span>
                      ))}
                    </div>
                    <small className="loq-slot">{slotNote(group)}</small>
                  </div>
                  <span className="loq-portions">{group.totalQty} {group.name.startsWith("Puri") ? `set${group.totalQty === 1 ? "" : "s"} (${group.totalQty * 5} pcs)` : `portion${group.totalQty === 1 ? "" : "s"}`}</span>
                </div>
              ))}

              <div className="loq-column-heading loq-separate-heading"><h4>Cook separately <small>(solo dishes)</small></h4></div>
              {!queue.separate.length && <p className="loq-muted loq-none">No solo dishes right now.</p>}
              {queue.separate.map((group) => (
                <div className={`loq-club-card loq-solo-card${group.ready ? " is-ready" : ""}`} key={group.key}>
                  {photo(group)}
                  <div className="loq-club-body">
                    <strong>{group.name}</strong>
                    <small className="loq-slot">{slotNote(group)}</small>
                  </div>
                  <span className="loq-chip" style={{ background: chipColor(orderIndex.get(group.orders[0].id) ?? 0) }}>Order #{group.orders[0].label}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
