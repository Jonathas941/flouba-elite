import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

// ── Trade Decision Engine Scanner + Auto-Executor ───────────────────────────
// Polls the 8-pillar Trade Decision Engine on a schedule. When the engine
// returns a TRADE / RECOVERY_TRADE signal that passes the user's min-score
// gate AND the robot is running AND the user has AI auto-execute enabled,
// the scanner places the order through the Flouba Lite command-queue bridge
// (shared x-api-key + robotId = MT5 account), logs a Trade record, and stores
// an EXECUTED FloubaSignal. Designed to run from cron (CRON_SECRET) for all
// eligible users, or manually for the current authenticated user.

import { BRIDGE, B44, bridgeHeaders, getConnectedLogin, postCommand, resolveUserApiKey } from "../../shared/mt5Bridge.ts";
import { sizeLotForRisk, effectivePerTradeRisk } from "../../shared/riskPolicy.ts";

// One log line per check, so a skipped trade always leaves its reason. No account details.
function logOutcome(r) {
  console.log("[tradeScanner]", JSON.stringify({
    executed: r.executed === true, decision: r.decision ?? null, score: r.score ?? null,
    reason: r.reason ?? null, error: r.error ?? r.execution?.error ?? null,
  }));
}

Deno.serve(async (req) => {
  try {
    const bodyText = await req.text().catch(() => "{}");
    let body = {};
    try { body = JSON.parse(bodyText); } catch { body = {}; }

    const cronSecret = Deno.env.get("CRON_SECRET");
    const isCron = cronSecret && (req.headers.get("X-Cron-Secret") === cronSecret || body.cron_secret === cronSecret);

    const headersReq = new Request(req.url, { method: "GET", headers: req.headers });
    const base44 = createClientFromRequest(headersReq);

    // The Base44 scheduler is authenticated but has no user (same rule as syncTradeHistory).
    // It only ever acts for users who switched auto-execute on.
    const isAuth = await base44.auth.isAuthenticated().catch(() => false);
    const me = await base44.auth.me().catch(() => null);
    const isScheduler = isAuth && (!me || String(me.id).startsWith("service_"));
    if (isScheduler && !cronSecret) {
      return Response.json({ error: "CRON_SECRET is not set: scheduled scans cannot read the bridge" }, { status: 503 });
    }

    // ═══ CRON MODE — scan & execute for every eligible user ═══
    if ((isCron || isScheduler) && !body.user_id) {
      const allSettings = await base44.asServiceRole.entities.BotSettings.list("-created_date", 1000);
      // One row per user, the newest: the same row manual mode and the engine use.
      // An older row (another MT5 login) must never trade.
      const newestByUser = new Map();
      for (const s of allSettings) {
        if (s.created_by_id && !newestByUser.has(s.created_by_id)) newestByUser.set(s.created_by_id, s);
      }
      // Eligible: AI auto-execute enabled + MT5 account linked.
      const eligible = [...newestByUser.values()].filter(s =>
        s.ai_auto_execute_enabled === true &&
        s.mt5_account &&
        s.robot_status !== "Paused"
      );
      const results = [];
      for (const cfg of eligible) {
        try {
          const r = await scanAndExecute(base44, cfg, false, cronSecret);
          logOutcome(r);
          results.push({ user: cfg.created_by_id, login: cfg.mt5_account, ...r });
        } catch (err) {
          logOutcome({ error: err.message });
          results.push({ user: cfg.created_by_id, login: cfg.mt5_account, error: err.message });
        }
      }
      if (eligible.length === 0) logOutcome({ reason: "No account has AI Auto-Execute ON" });
      return Response.json({ ok: true, mode: "cron", usersChecked: results.length, results, checkedAt: new Date().toISOString() });
    }

    // ═══ MANUAL MODE — current authenticated user ═══
    let user = me;
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    let userId = user.id;
    // Only admins (or cron) may execute trades on behalf of another user
    if (body.user_id && body.user_id !== userId) {
      if (!isCron && user.role !== "admin") {
        return Response.json({ error: "Forbidden: cannot execute trades for another user" }, { status: 403 });
      }
      const target = await base44.asServiceRole.entities.User.get(body.user_id).catch(() => null);
      if (!target) return Response.json({ error: "Target user not found" }, { status: 404 });
      user = target;
      userId = target.id;
    }

    const settings = await base44.asServiceRole.entities.BotSettings.filter({ created_by_id: userId }, "-created_date", 1);
    const cfg = settings?.[0];
    if (!cfg) return Response.json({ error: "No BotSettings found" }, { status: 400 });

    // Scheduled workflows arrive here as a signed-in user, without the cron secret.
    // Only an explicit click (force_execute) may trade while auto-execute is OFF.
    if (cfg.ai_auto_execute_enabled !== true && body.force_execute !== true) {
      return Response.json({ ok: true, mode: "manual", executed: false, reason: "AI Auto-Execute is OFF" });
    }

    const result = await scanAndExecute(base44, cfg, !!body.force_execute);
    logOutcome(result);
    return Response.json({ ok: true, mode: "manual", ...result });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
});

// ═══ Core: poll the decision engine, execute if a valid signal is produced ═══
async function scanAndExecute(base44, cfg, forceExecute, cronSecret = null) {
  // ── 1. Invoke the 8-pillar Trade Decision Engine (cron-aware) ──
  const decisionRes = await base44.functions.invoke("tradeDecisionEngine", {
    target_user_id: cfg.created_by_id,
    ...(cronSecret ? { cron_secret: cronSecret } : {}),
  }).catch((e) => ({ data: { error: e.message } }));
  const decision = decisionRes?.data || decisionRes;
  if (decision?.error) return { executed: false, error: decision.error, decision: null };

  // ── 2. Gate: must be a TRADE/RECOVERY signal ──
  const isTrade = decision?.decision === "TRADE" || decision?.decision === "RECOVERY_TRADE";
  const score = decision?.score || 0;
  const minScore = forceExecute ? 0 : (cfg.ai_auto_execute_min_score ?? 70);

  if (!isTrade) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: decision?.reason || "No trade signal",
      score,
      minScore,
      robot_running: decision?.robot_running,
      regime: decision?.regime,
    };
  }
  if (!forceExecute && score < minScore) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: `Score ${score} below auto-execute minimum ${minScore}`,
      score,
      minScore,
    };
  }

  // ── 3. Gate: robot must be running (EA online) ──
  if (decision?.robot_running === false) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: "Robot is not running — press START on the dashboard to enable live execution.",
      score,
      robot_running: false,
    };
  }

  const trade = decision?.trade;
  if (!trade?.direction) return { executed: false, reason: "No trade direction in signal", score };

  const symbol = cfg.active_pair || "XAUUSD";

  // ── 4a. The terminal behind the owner's key must be on the account of these settings ──
  const robotId = String(cfg.mt5_account || "").trim();
  const ownerKey = await resolveUserApiKey(base44, cfg.created_by_id);
  const connectedLogin = await getConnectedLogin(robotId, ownerKey);
  if (!connectedLogin || connectedLogin !== robotId) {
    return {
      executed: false,
      decision: decision?.decision,
      reason: connectedLogin
        ? `MT5 is connected to account ${connectedLogin}, but these settings are for ${robotId || "no account"} — no order sent.`
        : "Could not confirm which MT5 account is connected — no order sent.",
      score,
    };
  }

  // ── 4b. Dedup: skip if a trade for this symbol+direction was queued in the last 90s ──
  // Service-role rows are stamped with the service account as created_by_id, so the
  // MT5 account is kept in ticket_id ("<account>:<commandId>"). A row without that
  // prefix has no known owner and counts as a match.
  const since = new Date(Date.now() - 90 * 1000).toISOString();
  const recent = await base44.asServiceRole.entities.Trade.filter(
    { pair: symbol, direction: trade.direction === "BUY" ? "Buy" : "Sell", opened_at: { $gte: since } },
    "-opened_at", 50
  ).catch(() => null);
  if (!recent) {
    return { executed: false, reason: "Could not check for a recent duplicate order — no order sent.", score };
  }
  if (recent.some((t) => !t.ticket_id?.includes(":") || t.ticket_id.startsWith(`${robotId}:`))) {
    return { executed: false, dedup: true, reason: `A ${trade.direction} ${symbol} order was already queued recently — skipping to avoid duplicate entry.`, score };
  }

  // ── 5. Execute via the shared bridge payload builder ──
  const action = trade.direction === "BUY" ? "buy" : "sell";
  // ── Size to the account balance so the order always fits the risk cap. ──
  const sized = sizeLotForRisk({
    balance: Number(cfg.balance),
    entry: Number(trade.entry),
    sl: Number(trade.stop_loss),
    symbol,
    riskPct: effectivePerTradeRisk(cfg),
  });
  if (!sized.ok && sized.reason === "balance_too_small") {
    return {
      executed: false,
      decision: decision?.decision,
      reason: `Balance too small for a minimum ${symbol} position — needs at least $${sized.requiredBalance.toFixed(2)} at your ${sized.riskPct}% risk limit.`,
      score,
      required_balance: sized.requiredBalance,
    };
  }
  // Never above the lot the engine approved (the user's own lot setting).
  const engineLot = Number(trade.lot_size);
  const lot = sized.ok ? (engineLot > 0 ? Math.min(sized.lot, engineLot) : sized.lot) : engineLot;

  const command = {
    action,
    symbol,
    lot,
    sl: Number(trade.stop_loss),
    tp: Number(trade.take_profit),
    comment: (cfg.adaptive_active_strategy || "Trade Decision Engine").slice(0, 31),
  };
  const idemKey = `tde-${action}-${robotId}-${symbol}-${Date.now()}`;
  // Trade goes to the settings owner's own MT5 account only (ownerKey, checked in 4a).
  const execRes = await postCommand(robotId, command, idemKey, ownerKey, "tradeScannerExecutor", null);
  const queued = execRes.ok === true;

  // ── 6. Persist: Trade (Open) + FloubaSignal (EXECUTED) ──
  let tradeId = null, signalId = null;
  if (queued) {
    try {
      const t = await base44.asServiceRole.entities.Trade.create({
        pair: symbol,
        direction: trade.direction === "BUY" ? "Buy" : "Sell",
        lot,
        entry_price: trade.entry,
        stop_loss: trade.stop_loss,
        take_profit: trade.take_profit,
        status: "Open",
        pattern: cfg.adaptive_active_strategy || "Trade Decision Engine",
        opened_at: new Date().toISOString(),
        ticket_id: `${robotId}:${execRes?.data?.commandId || execRes?.data?.id || idemKey}`,
      });
      tradeId = t?.id || null;
    } catch {}
    try {
      const sig = await base44.asServiceRole.entities.FloubaSignal.create({
        symbol,
        direction: trade.direction,
        entry_price: trade.entry,
        stop_loss: trade.stop_loss,
        take_profit: trade.take_profit,
        lot_size: lot,
        risk_percentage: cfg.risk_percentage ?? 1,
        confidence_score: score,
        signal_reason: decision?.reason || "Auto-executed by Trade Decision Engine scanner",
        market_structure_reason: decision?.regime ? `Regime: ${decision.regime}` : "Market structure analyzed",
        expiration_time: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        status: "EXECUTED",
        entry_style: "virtual_trigger",
        execution_mode: "full_auto",
        strategy_name: cfg.adaptive_active_strategy || "Auto",
        magic_number: 20260001,
        comment: "Flouba Auto-Execute",
        pillars: decision?.pillars || {},
        regime: decision?.regime || "",
        risk_reward: trade.risk_reward || 2,
        ticket_id: execRes?.data?.commandId || null,
        executed_at: new Date().toISOString(),
      });
      signalId = sig?.id || null;
    } catch {}
  }

  return {
    executed: queued,
    decision: decision?.decision,
    reason: decision?.reason,
    score,
    minScore,
    regime: decision?.regime,
    direction: trade.direction,
    trade: {
      direction: trade.direction,
      symbol,
      lot_size: trade.lot_size,
      entry: trade.entry,
      stop_loss: trade.stop_loss,
      take_profit: trade.take_profit,
      risk_reward: trade.risk_reward,
      ai_sl_mult: trade.ai_sl_mult,
      ai_rr: trade.ai_rr,
    },
    execution: {
      command: action,
      queued,
      command_id: execRes?.data?.commandId || execRes?.data?.id || null,
      error: queued ? null : (execRes?.error || `HTTP ${execRes?.status}`),
    },
    trade_id: tradeId,
    signal_id: signalId,
    robot_running: decision?.robot_running,
    checked_at: new Date().toISOString(),
  };
}