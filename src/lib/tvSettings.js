import { base44 } from "@/api/base44Client";

/**
 * The TradingViewSettings row that belongs to the signed-in user.
 *
 * The webhook matches rows by webhook_secret and acts for the row's owner, so
 * the UI (TradingView page, Dashboard START/STOP) must edit that SAME row.
 * Older service-account rows (created_by_id "service_…") can be newer than the
 * user's row; picking list()[0] used to edit one of those, so toggles — STOP
 * included — never reached the row the webhook actually uses.
 */
export function pickOwnTvSettings(list, userId) {
  const rows = Array.isArray(list) ? list : [];
  return (
    (userId && rows.find((r) => r.created_by_id === userId)) ||
    rows.find((r) => !String(r.created_by_id || "").startsWith("service_")) ||
    rows[0] ||
    null
  );
}

export async function loadOwnTvSettings() {
  const [list, me] = await Promise.all([
    base44.entities.TradingViewSettings.list("-created_date"),
    base44.auth.me().catch(() => null),
  ]);
  return pickOwnTvSettings(list, me?.id);
}
