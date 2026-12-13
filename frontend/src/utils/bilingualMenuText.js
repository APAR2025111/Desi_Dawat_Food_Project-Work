const finnishClues = /[äöå]|\b(?:varasto|asiakirja|kuukausi|tunnus|nimi|toimitus|tilaus|nouto|ruokalista|valitse|tulosta|lataa|kaikki|aukiolo|kikherne|kidneypapu|pinaatti|juusto|tomaatti|peruna|kasvis|riisi|linssi|sokeriton|sokerittomat|leipi|leipä|ateria|yhdelle|kahdelle|curryateria|ja|sekä|kpl|päivän|pähkin|kuivattujen|hedelmien|valmistettu|valmistetaan|herkku|perinteinen|intialainen|kastike|mauste|tarjoillaan|keitetty|annos|ruoka|papu|mungpapu)\w*\b/i;

const isFinnishText = (text) => finnishClues.test(text);

export function isFinnishMenuText(value) {
  return isFinnishText(String(value || ""));
}

/** Return display lines as Finnish first, English second when both are present. */
export function getBilingualMenuLines(value) {
  const text = String(value || "").trim();
  if (!text) return [];

  const parts = text.split(/\s*\|\s*|\s+\/\s+|\s*\n\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 2) {
    const firstIsFinnish = isFinnishText(parts[0]);
    const secondIsFinnish = isFinnishText(parts[1]);
    if (firstIsFinnish !== secondIsFinnish) {
      return firstIsFinnish ? [parts[0], parts[1]] : [parts[1], parts[0]];
    }
    // Saved menu pairs use English first when language clues are inconclusive.
    return [parts[1], parts[0]];
  }

  const sentences = text.match(/[^.!?]+[.!?]*/g)?.map((part) => part.trim()).filter(Boolean) || [];
  const finnishSentences = sentences.filter(isFinnishText);
  const englishSentences = sentences.filter((sentence) => !isFinnishText(sentence));
  if (finnishSentences.length && englishSentences.length) {
    return [finnishSentences.join(" "), englishSentences.join(" ")];
  }

  return [text];
}

export function formatBilingualMenuText(value) {
  return getBilingualMenuLines(value).join("\n");
}

/** Select a saved translation without splitting slashes inside dish names. */
export function getLocalizedMenuLines(value, language) {
  const lines = getBilingualMenuLines(value);
  return lines.length === 2 ? [lines[language === "fi" ? 0 : 1]] : lines;
}
