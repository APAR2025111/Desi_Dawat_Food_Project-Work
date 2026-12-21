import { renderLetterheadHtml, letterheadStyles, LETTERHEAD } from "../letterhead.js";

// Content transcribed from the existing Desi-Dawat Own Check Sheet.
export function currentSelfCheckMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return `${parts.find(part => part.type === "year").value}-${parts.find(part => part.type === "month").value}`;
}
export function selfCheckPlanHtml(month = currentSelfCheckMonth(), language = "en") {
  const fi = language === "fi";
  const text = (en, finnish) => fi ? finnish : en;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 1000) throw new Error("Select a valid month.");
  const [year, monthNumber] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthDate = new Date(Date.UTC(year, monthNumber - 1, 1));
  const monthLabel = new Intl.DateTimeFormat(fi ? "fi-FI" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(monthDate);
  const rows = Array.from({ length: days }, (_, index) => `<tr><td>${index + 1}.${monthNumber}.${year}</td>${"<td>&nbsp;</td>".repeat(5)}</tr>`).join("");
  return `<!doctype html><html lang="${fi ? "fi" : "en"}"><head><meta charset="utf-8"><title>Desi Dawat ${text("Self-check plan", "Omavalvontasuunnitelma")}</title><style>
    *{box-sizing:border-box}body{margin:0;background:#eee;color:#241b17;font:11pt/1.45 Arial,sans-serif}
    ${letterheadStyles()}
    .self-check-page{width:210mm;min-height:297mm;margin:8mm auto;padding:12mm;background:white}
    .desi-letterhead{display:grid!important;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr)!important;gap:12px!important}
    .desi-letterhead-brand{grid-template-columns:64px minmax(0,1fr)!important}.desi-letterhead-brand img{width:64px!important;height:64px!important}
    .desi-letterhead h1{font-size:23px!important}.desi-letterhead-hours h2{font-size:16px!important}
    h2{font:700 20pt Georgia,serif;color:#791d2a;margin:16px 0 12px}h3{font-size:13pt;color:#791d2a;margin:22px 0 6px}
    .fields{display:flex;justify-content:space-between;gap:12px;font-size:10pt;margin:14px 0 20px}
    table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8pt}th,td{border:1px solid #827363;padding:3px;overflow-wrap:anywhere;text-align:center;vertical-align:middle}th{background:#fff1cf}td{height:5mm}
    th:nth-child(1){width:14%}th:nth-child(2),th:nth-child(3){width:16%}th:nth-child(4),th:nth-child(5){width:13%}th:nth-child(6){width:28%}
    .note{font-size:9pt;margin-top:12px}tr{break-inside:avoid}
    @page{size:A4 portrait;margin:0}@media print{body{background:white}.self-check-page{margin:0;min-height:0;height:297mm;break-after:page;overflow:visible}.self-check-page:last-child{break-after:auto}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  </style></head><body>
  <section class="self-check-page">${selfCheckLetterhead(language)}
    <h2>${text("Self-check plan", "Omavalvontasuunnitelma")}</h2>
    <h3>${text("1. Own-check plan", "1. Omavalvontasuunnitelma")}</h3>
    <p>${text("Food is prepared fresh to order in the home kitchen and handed over or delivered promptly. Ingredients are stored properly in closed containers or original packaging according to storage instructions and expiry dates. Kitchen surfaces and utensils are kept clean, and good hand hygiene is maintained. Clean hair caps are worn during food preparation and handling. Food packaging materials are kept clean, dry and covered. Only fresh and safe food is served.", "Ruoka valmistetaan tuoreena tilauksesta kotikeittiössä ja luovutetaan asiakkaalle tai toimitetaan viipymättä. Raaka-aineet säilytetään asianmukaisesti suljetuissa astioissa tai alkuperäispakkauksissa säilytysohjeiden ja viimeisten käyttöpäivien mukaisesti. Keittiön pinnat ja välineet pidetään puhtaina, ja hyvästä käsihygieniasta huolehditaan. Ruoan valmistuksen ja käsittelyn aikana käytetään puhtaita hiussuojia. Elintarvikkeiden pakkausmateriaalit pidetään puhtaina, kuivina ja peitettyinä. Vain tuoretta ja turvallista ruokaa tarjoillaan.")}</p>
    <h3>${text("2. Cleaning schedule", "2. Siivoussuunnitelma")}</h3>
    <p>${text("Kitchen worktops, utensils and food preparation areas are cleaned before and after use. The kitchen floor is cleaned daily, and waste is emptied regularly. Kitchen sinks are cleaned daily and whenever necessary. The handwashing sink is kept clean at all times. The refrigerator and freezer are checked regularly and cleaned when needed. Cleaning products are stored separately from food.", "Keittiön työtasot, välineet ja ruoanvalmistusalueet puhdistetaan ennen käyttöä ja käytön jälkeen. Keittiön lattia puhdistetaan päivittäin ja jätteet tyhjennetään säännöllisesti. Keittiön pesualtaat puhdistetaan päivittäin ja aina tarvittaessa. Käsienpesuallas pidetään jatkuvasti puhtaana. Jääkaappi ja pakastin tarkastetaan säännöllisesti ja puhdistetaan tarvittaessa. Puhdistusaineet säilytetään erillään elintarvikkeista.")}</p>
    <h3>${text("3. Temperature and hygiene record", "3. Lämpötilojen ja hygienian seuranta")}</h3>
    <p>${text("Refrigerator temperature is maintained at +6°C or below, and freezer temperature at -18°C or below, following stricter requirements on food packaging where applicable. Temperatures are checked and recorded regularly on operating days. Cleaning checks and dishwasher runs are also recorded. Any problems are corrected immediately, and food that may be unsafe is not used.", "Jääkaapin lämpötila pidetään +6 °C:ssa tai sen alapuolella ja pakastimen lämpötila −18 °C:ssa tai sen alapuolella. Elintarvikepakkausten tiukempia säilytysvaatimuksia noudatetaan tarvittaessa. Lämpötilat tarkastetaan ja kirjataan säännöllisesti toimintapäivinä. Myös puhtaustarkastukset ja astianpesukoneen käyttökerrat kirjataan. Mahdolliset ongelmat korjataan välittömästi, eikä mahdollisesti vaarallisia elintarvikkeita käytetä.")}</p>
    <div class="fields"><span>${text("Reviewed by:", "Tarkastanut:")} __________________</span><span>${text("Date:", "Päivämäärä:")} __________________</span></div>
  </section>
  <section class="self-check-page">
    <h2>${text("Temperature and hygiene record", "Lämpötilojen ja hygienian seurantalomake")}</h2>
    <div class="fields"><span>${text("Month:", "Kuukausi:")} ${monthLabel}</span></div>
    <table><thead><tr><th>${text("Date", "Päivämäärä")}</th><th>${text("Fridge °C", "Jääkaappi °C")}<br>(&le; +6°C)</th><th>${text("Freezer °C", "Pakastin °C")}<br>(&le; −18°C)</th><th>${text("Cleaning OK", "Puhtaus OK")}</th><th>${text("Dishwasher run", "Astianpesukone käytetty")}</th><th>${text("Remarks / action", "Huomiot / toimenpiteet")}</th></tr></thead><tbody>${rows}</tbody></table>
  </section></body></html>`;
}

export function printSelfCheckPlan(month = currentSelfCheckMonth(), language = "en") {
  const html = selfCheckPlanHtml(month, language);
  const popup = window.open("", "_blank", "width=960,height=800");
  if (!popup) return false;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  const printWhenReady = async () => {
    await Promise.all([...popup.document.images].map(image => image.complete ? Promise.resolve() : new Promise(resolve => { image.onload = resolve; image.onerror = resolve; })));
    await popup.document.fonts.ready;
    popup.focus();
    popup.print();
  };
  if (popup.document.readyState === "complete") void printWhenReady();
  else popup.addEventListener("load", printWhenReady, { once: true });
  return true;
}

// Localize this document's shared letterhead without changing other printouts.
function selfCheckLetterhead(language) {
  const fi = language === "fi";
  let html = renderLetterheadHtml();
  html = html.replace("Aukioloajat / Opening hours", fi ? "Aukioloajat" : "Opening hours");
  for (const { days } of LETTERHEAD.openingHours) {
    const pair = days.split(" / ");
    html = html.replace(days, pair[fi ? 0 : 1] || days);
  }
  html = html.replace(`<p>${fi ? LETTERHEAD.english : LETTERHEAD.finnish}</p>`, "");
  return html.replace("Puh. / Tel.", fi ? "Puh." : "Tel.").replace("Email:", fi ? "Sähköposti:" : "Email:");
}
