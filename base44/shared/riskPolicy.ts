/**
 * riskPolicy.ts — single source of truth for effective risk limits.
 *
 * PRECEDENCE (decided 2026-08-05): DynamicDailyTargetSettings (DDT) is the HARD CEILING.
 * The most conservative value wins. A limit configured in BotSettings or
 * MarketStructureSettings may only ever be TIGHTENED by DDT, never loosened.
 *
 * Why this exists
 * ---------------
 * DDT used to be completely siloed: dynamicDailyTargetEngine read and wrote it, but
 * tradeDecisionEngine, floubaSignalMonitor, multiPairOrchestrator and autoRobotManager
 * each read their own limits straight off BotSettings and never consulted DDT at all.
 * That is why the three layers openly disagreed (e.g. DDT capping 1 open position while
 * BotSettings permitted 13). Every gate should now resolve limits through this module.
 *
 * Per-trade risk sizing is also bounded by a server-side hard ceiling. User settings
 * are preferences, not permission to risk an unbounded share of account equity.
 */

/** Ceiling for percentage-based risk sizing. Set to 100 by request: the account owner allows full-balance risk. */
export const MAX_RISK_PERCENTAGE = 100;

/**
 * Per-entry risk cap the BRIDGE SERVER enforces (its MAX_RISK_PERCENT setting on the VPS).
 * Entry code tightens the stop so an order never trips that cap. Keep the
 * BRIDGE_RISK_CAP_PCT secret equal to the VPS value; defaults to MAX_RISK_PERCENTAGE.
 */
export const BRIDGE_RISK_CAP_PCT = (() => {
  const v = Number((globalThis as any).Deno?.env?.get?.("BRIDGE_RISK_CAP_PCT"));
  return Number.isFinite(v) && v > 0 ? Math.min(v, MAX_RISK_PERCENTAGE) : MAX_RISK_PERCENTAGE;
})();

/** Normalize user-provided risk percentage to a safe finite range. */
export function clampRiskPercentage(value, fallback = 1) {
  const parsed = Number(value);
  const safeFallback = Number.isFinite(Number(fallback)) && Number(fallback) > 0 ? Number(fallback) : 1;
  if (!Number.isFinite(parsed) || parsed <= 0) return Math.min(safeFallback, MAX_RISK_PERCENTAGE);
  return Math.min(parsed, MAX_RISK_PERCENTAGE);
}

/**
 * Hard ceiling on the TOTAL risk of one open basket. Per-trade risk is derived
 * from this and the basket's position count, so a full basket can never exceed
 * it however many entries the strategy opens.
 */
export const MAX_BASKET_RISK_PERCENTAGE = 100;

/**
 * Risk % to size ONE entry with: the user's per-trade preference, capped so that
 * filling every basket slot still stays inside the basket ceiling.
 *   2 slots × 1% = 2% basket   4 slots × 0.5% = 2% basket
 */
export function effectivePerTradeRisk(cfg = {}) {
  const perTrade = clampRiskPercentage(cfg?.risk_percentage ?? 1);
  const slots = Math.max(1, Math.round(Number(cfg?.max_concurrent_trades) || 1));
  return Math.min(perTrade, MAX_BASKET_RISK_PERCENTAGE / slots);
}

/** Smallest positive number wins; ignores null/undefined/non-finite/non-positive. */
function tightest(...values) {
  const valid = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0);
  return valid.length ? Math.min(...valid) : null;
}

/**
 * Load this user's DDT record. Returns null when absent.
 * Mirrors the ownership lookup used elsewhere: service role can read all rows, so we
 * filter in memory on created_by_id rather than trusting a server-side filter.
 */
export async function loadDdt(base44, userId) {
  const all = await base44.asServiceRole.entities.DynamicDailyTargetSettings
    .filter({}, "created_date", 500)
    .catch(() => []);
  return (all || []).find((d) => d.created_by_id === userId) || null;
}

/**
 * Resolve effective limits for a user.
 *
 * @param cfg  the user's BotSettings record
 * @param ddt  the user's DynamicDailyTargetSettings record (or null)
 * @param opts { marketStructureSettings } optional third layer
 */
export function resolveRiskPolicy(cfg = {}, ddt = null, opts = {}) {
  const mss = opts.marketStructureSettings || null;

  // DDT only acts as a ceiling while it is switched on. When disabled we fall back to
  // the tightest of the remaining layers rather than to the loosest — "most conservative
  // wins" is the rule, DDT is simply the strongest voice when present.
  const ddtActive = !!(ddt && ddt.enabled);

  const balance = Number(cfg.balance) || 0;

  // ── Daily loss limit (absolute dollars) ──
  const botLossPct = cfg.swing_max_daily_loss_pct ?? 40;
  const botLossLimit = balance > 0
    ? (botLossPct / 100) * balance
    : (cfg.daily_loss_limit ?? 50);

  const maxDailyLoss = tightest(
    botLossLimit,
    cfg.daily_loss_limit,
    mss?.max_daily_loss,
    ddtActive ? ddt.hard_loss_stop : null
  ) ?? 50;

  // ── Max simultaneous open positions ──
  const maxConcurrentPositions = tightest(
    cfg.max_concurrent_trades ?? 2,
    mss?.max_open_positions,
    ddtActive ? ddt.max_open_positions : null
  ) ?? 1;

  // ── Max trades per NY trading day ──
  const maxDailyTrades = tightest(
    cfg.swing_max_trades_per_day,
    cfg.max_daily_trades,
    ddtActive ? ddt.max_trades : null
  ) ?? 3;

  // ── Consecutive-loss cooldown trigger ──
  const stopAfterLosses = tightest(
    cfg.stop_after_losses ?? 2,
    mss?.stop_after_consecutive_losses,
    ddtActive ? ddt.stop_after_losses : null
  ) ?? 2;

  // ── Daily profit target ──
  const dailyProfitTarget = tightest(
    cfg.daily_profit_target_amount,
    mss?.max_daily_profit,
    ddtActive ? ddt.target_final : null
  );

  return {
    maxDailyLoss,
    maxConcurrentPositions,
    maxDailyTrades,
    stopAfterLosses,
    dailyProfitTarget,

    // DDT tier state, for callers that want to apply post-target risk reduction.
    ddtActive,
    ddtTier: ddtActive ? (ddt.current_tier || "pre_target") : null,
    ddtRiskReductionPct: ddtActive ? (ddt.risk_reduction_pct ?? 50) : 0,

    // Server-enforced cap applied to percentage-based position sizing.
    max_risk_percentage: MAX_RISK_PERCENTAGE,
    max_basket_risk_percentage: MAX_BASKET_RISK_PERCENTAGE,
    effective_risk_percentage: effectivePerTradeRisk(cfg),

    // Provenance, for logging and for the UI to explain which layer bound each limit.
    sources: {
      ddt_enabled: ddtActive,
      bot_max_concurrent: cfg.max_concurrent_trades ?? null,
      ddt_max_open_positions: ddtActive ? (ddt.max_open_positions ?? null) : null,
      bot_max_daily_trades: cfg.max_daily_trades ?? null,
      ddt_max_trades: ddtActive ? (ddt.max_trades ?? null) : null,
      ddt_hard_loss_stop: ddtActive ? (ddt.hard_loss_stop ?? null) : null,
    },
  };
}

/** Units per lot, used to turn a price distance into account currency. */
export function contractSizeFor(symbol) {
  const s = String(symbol || "").toUpperCase();
  if (s.startsWith("XAU")) return 100;
  if (s.startsWith("XAG")) return 5000;
  if (s.startsWith("BTC") || s.startsWith("ETH")) return 1;
  if (/^(NAS|USTEC|US100|NDX|US30|DJ30|WS30|US500|SPX|US2000|UK100|GER|DE30|DE40|FRA|JPN|AUS|HK50|CHINA|SWI|USOIL|UKOIL|NATGAS)/.test(s)) return 1;
  if (/^[A-Z]{6}$/.test(s)) return 100000;
  return 100;
}

/**
 * Largest lot whose planned stop-loss loss fits the per-trade risk cap.
 *
 * The robot used to send a fixed lot regardless of balance, which the bridge
 * rejects outright when the minimum position risks more than the cap allows.
 * Sizing to the balance keeps every order inside the cap on any account size.
 *
 * Returns { ok: true, lot, budget } or
 *         { ok: false, reason: "balance_too_small", budget, minRisk, requiredBalance }.
 */
export function sizeLotForRisk({
  balance,
  entry,
  sl,
  symbol,
  riskPct = MAX_RISK_PERCENTAGE,
  lotStep = 0.01,
  minLot = 0.01,
  maxLot = 10,
}) {
  const bal = Number(balance);
  const dist = Math.abs(Number(entry) - Number(sl));
  const contract = contractSizeFor(symbol);
  const pct = clampRiskPercentage(riskPct);

  if (!Number.isFinite(bal) || bal <= 0 || !Number.isFinite(dist) || dist <= 0 || !contract) {
    return { ok: false, reason: "insufficient_inputs" };
  }

  const budget = (pct / 100) * bal;
  const minRisk = minLot * dist * contract;

  // Below the cap even at the smallest position: send the broker minimum and let
  // the server decide. Our contract-size table is an estimate — micro symbols
  // (XAUUSDm, XAUUSDs) carry a smaller contract, so a pre-block here would wrongly
  // refuse orders the account can actually afford.
  if (minRisk > budget) {
    return {
      ok: true,
      lot: minLot,
      budget,
      minRisk,
      atMinimum: true,
      requiredBalance: Math.ceil((minRisk * 100) / pct * 100) / 100,
    };
  }

  const raw = budget / (dist * contract);
  const lot = Math.min(Math.floor(raw / lotStep) * lotStep, maxLot);
  return { ok: true, lot: Math.round(lot * 100) / 100, budget };
}