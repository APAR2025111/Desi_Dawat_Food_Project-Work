export function normalizeInventoryBatches(batches) {
  if (!Array.isArray(batches) || !batches.length || batches.length > 100) throw new Error("Provide between 1 and 100 expiry batches.");
  const normalized = batches.map(batch => {
    const quantity = Number(batch?.quantity);
    const date = batch?.expiry_date || null;
    if (batch?.quantity === "" || batch?.quantity == null || !Number.isSafeInteger(quantity) || quantity < 0) throw new Error("Batch quantities must be non-negative whole numbers.");
    if (date && (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) throw new Error("Invalid batch expiry date.");
    return { quantity, expiry_date: date };
  });
  const quantity = Math.round(normalized.reduce((total, batch) => total + batch.quantity, 0) * 100) / 100;
  if (quantity > 99999999.99) throw new Error("Total quantity is too large.");
  const dates = normalized.map(batch => batch.expiry_date).filter(Boolean).sort();
  return { batches: normalized, quantity, expiry_date: dates[0] || null };
}
