// Oldest broker price a trade decision or an order may use. The EA pushes
// prices to the bridge every few seconds, so anything older means a broken feed.
export const MAX_PRICE_AGE_SECONDS = 90;

// The bridge reports the age of its snapshot; turn it into an absolute time so
// a cached response keeps ageing. Returns null when the age is unknown.
export function receivedAtFromAge(ageSeconds, nowMs = Date.now()) {
  if (ageSeconds == null || ageSeconds === "") return null;
  const age = Number(ageSeconds);
  return Number.isFinite(age) && age >= 0 ? new Date(nowMs - age * 1000).toISOString() : null;
}

// Fail closed: a missing price, a missing/invalid time, a time in the future or
// an old price is never tradable.
export function checkPriceFresh({ bid, ask, receivedAt }, nowMs = Date.now()) {
  const b = Number(bid), a = Number(ask);
  if (!(b > 0) || !(a >= b)) return { ok: false, ageSeconds: null, reason: "No live broker price from MT5." };
  const t = receivedAt ? Date.parse(receivedAt) : NaN;
  if (!Number.isFinite(t)) return { ok: false, ageSeconds: null, reason: "The age of the MT5 price is unknown." };
  const ageSeconds = Math.round((nowMs - t) / 1000);
  if (ageSeconds < -5) return { ok: false, ageSeconds, reason: "The MT5 price has a time in the future." };
  if (ageSeconds > MAX_PRICE_AGE_SECONDS) {
    return { ok: false, ageSeconds, reason: `The MT5 price is ${ageSeconds}s old (limit ${MAX_PRICE_AGE_SECONDS}s).` };
  }
  return { ok: true, ageSeconds, reason: null };
}
