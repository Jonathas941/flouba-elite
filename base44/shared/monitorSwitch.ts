// ── Trailing monitor on/off switch ──────────────────────────────────────────
// Each run of the "Gold Trailing TP Monitor" workflow costs credits, so it
// should run only while a trade is open:
//   - every successful entry order (postCommand buy/sell) turns it ON
//   - trailingTpMonitor turns it OFF when the account has no open positions
//
// Needs a Base44 personal access token in the BASE44_PAT secret (Settings →
// Account → personal access tokens). Without it this is a no-op and the
// workflow keeps whatever status it has.

const APP_ID = "6a437ad84dc8721fedd64296";
// Recreated 2026-12-12 (the old 6a72d9e3b3f32095713fd5c7 no longer existed, so the
// monitor never ran). Override with the TRAILING_WORKFLOW_ID secret if it is recreated again.
const TRAILING_WORKFLOW_ID = (Deno.env.get("TRAILING_WORKFLOW_ID") || "6b1cf48a390c2ffafee1780d").trim();

export async function setTrailingMonitor(active: boolean): Promise<{ ok: boolean; status?: string; error?: string }> {
  const token = (Deno.env.get("BASE44_PAT") || "").trim();
  if (!token) return { ok: false, error: "BASE44_PAT not set" };
  try {
    const res = await fetch(
      `https://app.base44.com/api/apps/${APP_ID}/workflows/${TRAILING_WORKFLOW_ID}/toggle-status?status=${active ? "active" : "inactive"}`,
      { method: "POST", headers: { Authorization: `Bearer ${token}` } },
    );
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: j?.error?.message || j?.detail || `HTTP ${res.status}` };
    console.log(`[monitorSwitch] trailing monitor -> ${j?.status || (active ? "active" : "inactive")}`);
    return { ok: true, status: j?.status };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
