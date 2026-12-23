import { uiMessages } from "./uiMessages.js";
import { getLocalizedMenuLines, isFinnishMenuText } from "./bilingualMenuText.js";

const normalized = value => String(value).replace(/\s+/g, " ").trim();
const english = new Map(), finnish = new Map();
for (const [en, fi] of Object.entries(uiMessages)) {
  english.set(normalized(en).toLowerCase(), fi);
  if (!finnish.has(normalized(fi).toLowerCase())) finnish.set(normalized(fi).toLowerCase(), en);
}
const templates = [
  [/^Receipt #(\d+) updated and saved\.$/, "Kuitti #$1 päivitetty ja tallennettu."],
  [/^Receipt remark saved for #(\d+)\.$/, "Kuitin #$1 huomautus tallennettu."],
  [/^Order #(\d+) status updated\.$/, "Tilauksen #$1 tila päivitetty."],
  [/^Order #(\d+) completed\. Its receipt is available below in Receipts and orders\.$/, "Tilaus #$1 valmis. Kuitti on saatavilla kohdassa Kuitit ja tilaukset."],
  [/^First-page image downloaded for receipt #(\d+)\.$/, "Kuitin #$1 ensimmäisen sivun kuva ladattu."],
  [/^Second-page image downloaded for receipt #(\d+)\.$/, "Kuitin #$1 toisen sivun kuva ladattu."],
  [/^Delete (.+) from inventory\?$/, "Poistetaanko $1 varastosta?"],
  [/^Permanently delete order #(\d+) for (.+)\? This cannot be undone\.$/, "Poistetaanko asiakkaan $2 tilaus #$1 pysyvästi? Tätä ei voi perua."],
  [/^Paid · (.+)$/, "Maksettu · $1"],
  [/^Refunded · (.+)$/, "Hyvitetty · $1"],
  [/^Partially refunded · (.+)$/, "Osittain hyvitetty · $1"],
  [/^(\d+) documents?$/, "$1 asiakirjaa"],
  [/^(\d+) menu items · (\d+) selected$/, "$1 annosta · $2 valittu"],
];

// Translate display text only. Form values, API keys and saved content remain unchanged.
export function translateUiText(value, language) {
  if (typeof value !== "string") return value;
  const text = normalized(value);
  if (!text) return value;
  const lookup = language === "fi" ? english : finnish;
  const translated = lookup.get(text.toLowerCase());
  if (translated) return translated;
  if (language === "fi") {
    for (const [pattern, replacement] of templates) if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  if (text.includes("|") || text.includes(" / ") || /\n/.test(value)) {
    const parts = value.split(/\s*\|\s*|\s+\/\s+|\s*\n\s*/).filter(Boolean);
    if (parts.length === 2 && (text.includes("|") || parts.some(isFinnishMenuText) || parts.some(part => english.has(normalized(part).toLowerCase()) || finnish.has(normalized(part).toLowerCase())))) {
      return getLocalizedMenuLines(value, language).join(" ");
    }
  }
  if (language === "fi" && /^(Could not|Unable to|Failed to) /.test(text)) return "Toimintoa ei voitu suorittaa. Yritä uudelleen.";
  return value;
}
