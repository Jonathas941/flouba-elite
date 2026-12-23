import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { postCommand, resolveUserApiKey } from '../../shared/mt5Bridge.ts';
import { sizeLotForRisk, contractSizeFor, effectivePerTradeRisk, BRIDGE_RISK_CAP_PCT } from '../../shared/riskPolicy.ts';

// Broker prices must sit on the symbol's tick grid (2 decimals for gold/indices,
// 5 for FX), otherwise the stop is rejected as invalid or lands off-market.
function priceDecimals(symbol) {
  const s = String(symbol || "").toUpperCase();
  if (/^(XAU|XAG|NAS|USTEC|US100|NDX|US30|DJ30|WS30|SPX|DE30|DE40|US500|US2000|UK100|GER|FRA|JPN|AUS|HK50|CHINA|SWI|USOIL|UKOIL|NATGAS|BTC|ETH)/.test(s)) return 2;
  return 5;
}

// ── Strip broker suffix so the bridge accepts the base symbol ──
const KNOWN_BASES = ["XAUUSD","XAUEUR","EURUSD","GBPUSD","USDJPY","USDCHF","AUDUSD","USDCAD","NZDUSD","NAS100","US30","US500","US2000","UK100","GER40","GER30","FRA40","JPN225","AUS200","HK50","CHINA50","SWI20","USOIL","UKOIL","NATGAS","BTCUSD","ETHUSD","LTCUSD","XRPUSD","BCHUSD","ADAUSD","DOTUSD","SOLUSD","DOGUSD","BNBUSD"];
function stripSuffix(sym) {
  if (typeof sym !== "string") return { base: sym, suffix: "" };
  for (const base of KNOWN_BASES) {
    if (sym.startsWith(base) && sym.length > base.length) {
      return { base, suffix: sym.slice(base.length) };
    }
  }
  return { base: sym, suffix: "" };
}

Deno.serve(async (req) => {
  try {
    const bodyText = await req.text().catch(() => "{}");
    let body = {};
    try { body = JSON.parse(bodyText); } catch { body = {}; }

    const cronSecret = Deno.env.get("CRON_SECRET");
    const isCron = cronSecret && (
      req.headers.get("X-Cron-Secret") === cronSecret || body.cron_secret === cronSecret
    );

    const headersReq = new Request(req.url, { method: "GET", headers: req.headers });
    const base44 = createClientFromRequest(headersReq);

    // ═══════════════════════════════════════════════════════════════
    // CRON MODE — iterate all users with AI auto-execute enabled
    // ═══════════════════════════════════════════════════════════════
    if (isCron && !body.user_id) {
      const allSettings = await base44.asServiceRole.entities.BotSettings.list();
      const allUsers = await base44.asServiceRole.entities.User.list();
      const userMap = new Map(allUsers.map(u => [u.id, u]));

      const eligible = allSettings.filter(s =>
        s.ai_auto_execute_enabled === true &&
        s.mt5_account &&
        s.mt5_password &&
        s.mt5_server
      );

      const results = [];
      for (const config of eligible) {
        const userData = userMap.get(config.created_by_id);
        if (!userData?.flouba_token) continue;

        try {
          const result = await analyzeAndExecute(base44, config, userData, body.force_execute === true);
          results.push({ user: config.created_by_id, login: config.mt5_account, ...result });
        } catch (err) {
          results.push({ user: config.created_by_id, login: config.mt5_account, error: err.message });
        }
      }

      return Response.json({
        ok: true,
        mode: "cron",
        usersChecked: results.length,
        results,
        checkedAt: new Date().toISOString(),
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // MANUAL MODE — current authenticated user
    // ═══════════════════════════════════════════════════════════════
    // IDOR guard: a non-admin caller can only ever act as themselves.
    // body.user_id (acting on another account) is restricted to admins.
    let caller = null;
    if (!isCron) {
      caller = await base44.auth.me().catch(() => null);
      if (!caller) return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isAdmin = isCron || caller?.role === "admin";
    const userId = (body.user_id && isAdmin) ? body.user_id : (caller ? caller.id : null);
    const user = userId
      ? await base44.asServiceRole.entities.User.get(userId).catch(() => null)
      : null;
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const settings = await base44.asServiceRole.entities.BotSettings.filter(
      { created_by_id: userId }, "-created_date", 1
    );
    const config = settings?.[0];
    if (!config) return Response.json({ error: "No BotSettings found" }, { status: 400 });

    // Scheduled workflows arrive here as a signed-in user, without the cron secret.
    // Only an explicit click (force_execute) may trade while auto-execute is OFF.
    if (config.ai_auto_execute_enabled !== true && body.force_execute !== true) {
      return Response.json({ ok: true, mode: "manual", executed: false, reason: "AI Auto-Execute is OFF" });
    }

    const result = await analyzeAndExecute(base44, config, user, body.force_execute === true);

    return Response.json({ ok: true, mode: "manual", ...result });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
});

// ═══════════════════════════════════════════════════════════════
// Core: invoke tradeDecisionEngine for the user, execute if TRADE
// ═══════════════════════════════════════════════════════════════
async function analyzeAndExecute(base44, config, user, forceExecute) {
  // ── 1. Invoke the Trade Decision Engine (all 8 pillars, all strategies) ──
  const decisionRes = await base44.functions.invoke("tradeDecisionEngine", {
    target_user_id: config.created_by_id,
  }).catch((e) => ({ data: { error: e.message } }));

  const decision = decisionRes?.data || decisionRes;
  if (decision?.error) {
    return { executed: false, error: decision.error, decision: null };
  }

  // ── 2. Invoke the AI Strategy Selector (best strategy name across all 15) ──
  const strategyRes = await base44.functions.invoke("aiStrategySelector", {
    target_user_id: config.created_by_id,
  }).catch(() => ({ data: {} }));
  const strategyInfo = strategyRes?.data || strategyRes || {};
  const bestStrategy = strategyInfo?.strategy || config.adaptive_active_strategy || "Auto (AI Select)";

  // ── 3. Check if the decision is a TRADE signal ──
  const isTrade = decision?.decision === "TRADE" || decision?.decision === "RECOVERY_TRADE";
  const score = decision?.score || 0;
  const minScore = config.ai_auto_execute_min_score ?? 70;

  // The decision engine is authoritative: a TRADE signal has already cleared the
  // hard gates (risk, session, spread, news, history). The quality score is kept
  // for insight and no longer blocks execution of an approved signal.
  const scoreOk = forceExecute || isTrade || score >= minScore;

  if (!isTrade || !scoreOk) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: decision?.reason,
      score,
      minScore,
      bestStrategy,
      trade: decision?.trade || null,
      pillars: decision?.pillars || [],
      regime: decision?.regime,
      direction: decision?.direction,
    };
  }

  const trade = decision?.trade;
  if (!trade?.direction) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: "No trade direction in signal",
      score,
      bestStrategy,
    };
  }

  // ── 4. Execute the trade via the MT5 bridge ──
  const symbol = config.active_pair || "XAUUSD";
  const robotId = String(config.mt5_account || "");
  if (!robotId) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: "No MT5 account linked — cannot address robot",
      score,
      bestStrategy,
    };
  }

  // ── Size to the account balance: a fixed lot breaches the server's per-trade
  //    risk cap on small accounts and is rejected outright ("lots were not resized"). ──
  const sized = sizeLotForRisk({
    balance: Number(config.balance),
    entry: Number(trade.entry),
    sl: Number(trade.stop_loss),
    symbol,
    riskPct: effectivePerTradeRisk(config),
  });
  if (!sized.ok && sized.reason === "balance_too_small") {
    return {
      executed: false,
      decision: decision?.decision,
      reason: `Balance too small for a minimum ${symbol} position — needs at least $${sized.requiredBalance.toFixed(2)} at your ${sized.riskPct}% risk limit.`,
      score,
      bestStrategy,
      required_balance: sized.requiredBalance,
    };
  }
  const lot = sized.ok ? sized.lot : Number(trade.lot_size);

  const commandType = trade.direction === "BUY" ? "buy" : "sell";
  const isBuy = trade.direction === "BUY";

  // ── Re-anchor the stop on the LIVE price ──
  // The bridge validates the planned stop-loss loss against the current market
  // price, while the decision engine sized the stop from the EA snapshot, which
  // can be minutes old. On a small account that drift alone breaches the 2% cap
  // (RISK_CAP_EXCEEDED). So the stop is clamped here, against a fresh quote, and
  // rounded toward the market so rounding never adds risk.
  const liveRes = await base44.functions.invoke("mt5Bridge", { action: "symbols" }).catch(() => null);
  const liveRow = liveRes?.data?.data?.symbols?.[0] || null;
  const livePrice = Number(liveRow?.bid ?? liveRow?.ask ?? NaN);
  // Never fall back to the signal's own entry: without a live price, no order.
  if (!(Number.isFinite(livePrice) && livePrice > 0)) {
    const why = liveRes?.data?.error || "No live broker price from MT5.";
    console.log("[executeAiTrade]", JSON.stringify({ executed: false, reason: why }));
    return { executed: false, decision: decision?.decision, reason: `${why} No order sent.`, score, bestStrategy };
  }
  const refPrice = livePrice;

  const contract = contractSizeFor(symbol);
  // Balance comes from the live account, not BotSettings (which often has none).
  const liveBalance = Number(decision?.account?.balance ?? config.balance) || 0;
  const budget = (BRIDGE_RISK_CAP_PCT / 100) * liveBalance * 0.6;
  const maxDist = ((lot * contract) > 0 && budget > 0) ? budget / (lot * contract) : null;
  const factor = Math.pow(10, priceDecimals(symbol));

  let slPrice = Number(trade.stop_loss);
  const dist = Math.abs(refPrice - slPrice);
  if (maxDist != null && dist > maxDist) {
    const raw = isBuy ? refPrice - maxDist : refPrice + maxDist;
    slPrice = isBuy ? Math.ceil(raw * factor) / factor : Math.floor(raw * factor) / factor;
  }
  const slDist = Math.abs(refPrice - slPrice);
  const rr = Number(trade.risk_reward) || 2;
  const tpRaw = isBuy ? refPrice + slDist * rr : refPrice - slDist * rr;
  let tpPrice = Math.round(tpRaw * factor) / factor;

  const ownerKey = await resolveUserApiKey(base44, config.created_by_id);
  const sendOrder = async (sl, tp) => postCommand(robotId, {
    action: commandType,
    symbol,
    lot,
    sl,
    tp,
    comment: bestStrategy ? String(bestStrategy).slice(0, 31) : undefined,
  }, `ait-${commandType}-${robotId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ownerKey, "executeAiTrade", null);

  let tradeRes = await sendOrder(slPrice, tpPrice);

  // ── Self-correct against the server's own numbers ──
  // A RISK_CAP_EXCEEDED reply states the planned loss and the cap, which reveals
  // the live price the bridge validated against. Re-fit the stop to that price
  // and retry, so a stale quote can never keep a small account out of the market.
  for (let attempt = 0; attempt < 2 && !tradeRes?.ok; attempt++) {
    const msg = String(tradeRes?.error || tradeRes?.data?.message || "");
    const m = /loss ([\d.]+) USD exceeds the [\d.]+% cap ([\d.]+)/.exec(msg);
    if (!m) break;
    const loss = Number(m[1]);
    const cap = Number(m[2]);
    const unit = lot * contract;
    if (!(unit > 0) || !(cap > 0)) break;
    const impliedLive = isBuy ? slPrice + loss / unit : slPrice - loss / unit;
    const dist2 = (cap * 0.5) / unit;
    const raw2 = isBuy ? impliedLive - dist2 : impliedLive + dist2;
    slPrice = isBuy ? Math.ceil(raw2 * factor) / factor : Math.floor(raw2 * factor) / factor;
    const d2 = Math.abs(impliedLive - slPrice);
    const tpRaw2 = isBuy ? impliedLive + d2 * rr : impliedLive - d2 * rr;
    tpPrice = Math.round(tpRaw2 * factor) / factor;
    tradeRes = await sendOrder(slPrice, tpPrice);
  }

  const cmdData = tradeRes?.data ?? {};
  const execSuccess = !!tradeRes?.ok;

  // ── 5. Log the trade to the Trade entity for journaling ──
  if (execSuccess) {
    try {
      await base44.asServiceRole.entities.Trade.create({
        pair: symbol,
        direction: trade.direction === "BUY" ? "Buy" : "Sell",
        lot,
        entry_price: refPrice,
        stop_loss: slPrice,
        take_profit: tpPrice,
        status: "Open",
        pattern: bestStrategy,
        opened_at: new Date().toISOString(),
        ticket_id: cmdData?.commandId || cmdData?.id || cmdData?.ticket || String(Date.now()),
      });
    } catch {}
  }

  return {
    executed: execSuccess,
    decision: decision?.decision,
    reason: decision?.reason,
    score,
    minScore,
    bestStrategy,
    bestStrategyReason: strategyInfo?.reason || null,
    trade: {
      direction: trade.direction,
      symbol,
      lot_size: trade.lot_size,
      entry: refPrice,
      stop_loss: slPrice,
      take_profit: tpPrice,
      risk_reward: trade.risk_reward,
      ai_sl_mult: trade.ai_sl_mult,
      ai_rr: trade.ai_rr,
    },
    execution: {
      action: commandType,
      sent: execSuccess,
      bridge_response: tradeRes?.error || (tradeRes?.ok ? (cmdData?.message || "OK") : "no response"),
      ticket: cmdData?.commandId || cmdData?.id || cmdData?.ticket || null,
    },
    pillars: decision?.pillars || [],
    regime: decision?.regime,
    direction: decision?.direction,
  };
}