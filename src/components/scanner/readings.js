// Display-only helpers: read indicator values from the scanner without inventing any.

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Every value is a number or null. Null must be shown as "No data", never as a direction or a zero. */
export function readings(scanner) {
  const ind = scanner?.indicators || {};
  const ema20 = num(ind.ema_20);
  const ema50 = num(ind.ema_50);
  const signal = scanner?.last_signal;
  return {
    ema20, ema50,
    ema200: num(ind.ema_200),
    adx: num(ind.adx_14 ?? ind.adx),
    rsi: num(ind.rsi_14 ?? ind.rsi),
    atr: num(ind.atr_14 ?? ind.atr),
    spread: num(ind.spread ?? ind.spread_pips),
    bid: num(ind.bid),
    ask: num(ind.ask),
    score: num(scanner?.signal_score),
    signal: signal === "BUY" || signal === "SELL" ? signal : null,
    emaTrend: ema20 == null || ema50 == null || ema20 === ema50 ? null : ema20 > ema50 ? "up" : "down",
  };
}

/** Backend condition lines start with a pass or fail mark, or no mark when they are only information. */
export function conditionState(label) {
  const s = String(label);
  return s.includes("✗") ? "bad" : s.includes("✓") ? "ok" : "info";
}

export const conditionText = (label) => String(label).replace(/^[✓✗]\s*/, "");
