// Shared formatting for the dashboard cards. "--" always means "not known".
export const money = (n) => {
  const v = Number(n);
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? "-" : ""}$${s}`;
};

export const signed = (n) => `${Number(n) > 0 ? "+" : ""}${money(n)}`;

export const toneClass = (n) =>
  n == null || Number(n) === 0 ? "text-white" : Number(n) > 0 ? "text-[#3BE477]" : "text-[#FF7A86]";

export function ago(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

// ISO text, epoch seconds or epoch milliseconds -> milliseconds (null if unusable).
export function toMs(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  const ms = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : new Date(v).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}
