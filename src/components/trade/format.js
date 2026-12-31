// Display-only helpers shared by the trade, statistics and strategy screens.

/** Signed dollars: +$12.30, -$4.00, $0.00, or "--" when the value is missing. */
export function money(v) {
  if (v == null || v === "" || !Number.isFinite(Number(v))) return "--";
  const n = Number(v);
  const abs = Math.abs(n).toFixed(2);
  if (abs === "0.00") return "$0.00";
  return `${n > 0 ? "+" : "-"}$${abs}`;
}

/** Text colour class for a profit or loss. Zero and missing values stay neutral. */
export function pnlClass(v) {
  const n = Number(v);
  if (v == null || !Number.isFinite(n) || Math.abs(n) < 0.005) return "text-white/60";
  return n > 0 ? "text-green-400" : "text-red-400";
}

/** Gold and other large prices use 2 decimals, currency pairs use 5. */
export function price(v) {
  if (v == null || v === "" || !Number.isFinite(Number(v))) return "--";
  const n = Number(v);
  return n.toFixed(Math.abs(n) >= 100 ? 2 : 5);
}

/** "Buy", "Sell" or null. MT5 rows send 0/1, "buy" or "BUY" depending on the source. */
export function sideOf(t) {
  if (t?.type === 0) return "Buy";
  if (t?.type === 1) return "Sell";
  for (const v of [t?.type, t?.direction]) {
    const s = String(v ?? "").toLowerCase();
    if (s === "buy") return "Buy";
    if (s === "sell") return "Sell";
  }
  return null;
}

/** Date and time in the device's timezone, with the timezone shown. */
export function dateTime(ts) {
  if (!ts) return "--";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "short" });
}

/** Time only, with the timezone shown. */
export function clockTime(ts) {
  if (!ts) return "--";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZoneName: "short" });
}
