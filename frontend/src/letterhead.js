export const LETTERHEAD = Object.freeze({
  name: "DESI DAWAT",
  finnish: "Perinteinen intialainen perhekeittiö",
  english: "Traditional Indian Family Kitchen",
  address: "Pateniementie 59, 90800 Oulu",
  phone: "+358 44 980 3211",
  email: "desidawat.food@gmail.com",
  openingHours: Object.freeze([
    { days: "Maanantai–perjantai / Monday–Friday", hours: "19:00–21:00" },
    { days: "Lauantai–sunnuntai / Saturday–Sunday", hours: "16:00–21:00" },
  ]),
  logo: "/images/LOGO.jpeg",
});

const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "\"": "&quot;",
  "'": "&#39;",
})[character]);

export function renderLetterheadHtml({ logoSrc = LETTERHEAD.logo, className = "desi-letterhead" } = {}) {
  return `<header class="${escapeHtml(className)}"><section class="desi-letterhead-hours"><h2>Aukioloajat / Opening hours</h2>${LETTERHEAD.openingHours.map(({ days, hours }) => `<p><strong>${escapeHtml(days)}:</strong> ${escapeHtml(hours)}</p>`).join("")}</section><div class="desi-letterhead-brand"><img src="${escapeHtml(logoSrc)}" alt="Desi Dawat logo" width="1254" height="1254"><div class="desi-letterhead-details"><h1>${LETTERHEAD.name}</h1><p>${LETTERHEAD.finnish}</p><p>${LETTERHEAD.english}</p><p>${LETTERHEAD.address} · Puh. / Tel. ${LETTERHEAD.phone}</p><p>Email: ${LETTERHEAD.email}</p></div></div></header>`;
}

export function letterheadStyles() {
  return `.desi-letterhead{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);align-items:stretch;gap:14px;border:2px solid #c79b35;padding:10px 12px;margin:0 0 18px;color:#35231d;background:#fffdf8;text-align:left!important}.desi-letterhead-hours{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:5px;padding:9px 12px;border:1px solid #d5b35a;border-radius:10px;background:#fff1cf}.desi-letterhead-hours h2{margin:0 0 3px;color:#791d2a;font:700 16px Georgia,serif}.desi-letterhead-hours p{margin:0;color:#572028;font:600 11px/1.35 Arial,sans-serif}.desi-letterhead-brand{display:grid;grid-template-columns:74px minmax(0,1fr);align-items:center;gap:12px;min-width:0}.desi-letterhead-brand img{display:block;width:74px;height:74px;object-fit:contain;border:2px solid #c79b35;border-radius:50%;padding:2px;background:#21130e}.desi-letterhead-details{min-width:0}.desi-letterhead h1{margin:0 0 4px;font:700 24px Georgia,serif;letter-spacing:.5px;color:#791d2a}.desi-letterhead-details p{margin:2px 0;color:#51443c;font:600 10px/1.3 Arial,sans-serif;overflow-wrap:anywhere}.desi-letterhead-details p:nth-of-type(1),.desi-letterhead-details p:nth-of-type(2){font-weight:700;color:#791d2a}@media(max-width:600px){.desi-letterhead{grid-template-columns:1fr;gap:8px}.desi-letterhead-brand{grid-template-columns:58px minmax(0,1fr);gap:9px}.desi-letterhead-brand img{width:58px;height:58px}.desi-letterhead h1{font-size:20px}}@media print{.desi-letterhead{break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}.desi-letterhead-hours{break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}.desi-letterhead-brand img{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
}
