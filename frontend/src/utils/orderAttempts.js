const STORAGE_KEY = "desiDawatStripeOrderAttempt"; // Retain pending attempts from older clients.
export function createOrderAttempts(getStorage, makeKey) {
  let memory = null;
  return {
    key(order, customerScope) {
      const fingerprint = JSON.stringify({ order, customer: customerScope || "guest" });
      if (memory?.fingerprint === fingerprint) return memory.key;
      try {
        const saved = JSON.parse(getStorage().getItem(STORAGE_KEY) || "null");
        if (saved?.fingerprint === fingerprint && saved.key) { memory = saved; return saved.key; }
      } catch { /* Memory still protects retries when browser storage is blocked. */ }
      memory = { fingerprint, key: makeKey() };
      try { getStorage().setItem(STORAGE_KEY, JSON.stringify(memory)); } catch {}
      return memory.key;
    },
    complete(key) {
      if (memory?.key === key) memory = null;
      try {
        const storage = getStorage();
        const saved = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
        if (saved?.key === key) storage.removeItem(STORAGE_KEY);
      } catch {}
    }
  };
}
