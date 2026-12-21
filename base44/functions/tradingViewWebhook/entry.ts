import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { postCommand, getAccount, resolveUserApiKey } from '../../shared/mt5Bridge.ts';

// ═══════════════════════════════════════════════════════════════
// TradingView Webhook Receiver — 3-Trade Split Execution
// POST /api/functions/tradingViewWebhook
//
// Flow: TradingView alert → webhook → validate → calculate lot from
// balance → split into 3 legs (TP1/TP2/TP3) → execute via the bridge
// server → save → display.
//
// The EA trade manager on the VPS handles TP1/TP2 partial closes
// and trailing, so only one TP goes to MT5 per leg.
// ═══════════════════════════════════════════════════════════════

function normalizeSymbol(raw) {
  if (!raw || typeof raw !== "string") return null;
  let s = raw.trim().toUpperCase();
  const colonIdx = s.indexOf(":");
  if (colonIdx > 0 && colonIdx < 12) s = s.slice(colonIdx + 1);
  s = s.replace(/[\.\-_]$/g, "");
  return s || null;
}

function normalizeAction(raw) {
  if (!raw) return null;
  const a = String(raw).trim().toLowerCase();
  const map = {
    buy: "BUY",
    sell: "SELL",
    close: "CLOSE",
    exit: "CLOSE",
    close_buy: "CLOSE_BUY",
    close_sell: "CLOSE_SELL",
    closebuy: "CLOSE_BUY",
    closesell: "CLOSE_SELL",
  };
  return map[a] || null;
}

function num(v) { return v == null || v === "" ? null : Number(v); }

function floorLot(v) { return Math.floor(v * 100) / 100; }

// Map TradingView actions to bridge trade routes
const ROUTE_MAP = {
  BUY: "buy",
  SELL: "sell",
  CLOSE: "close-all",
  CLOSE_BUY: "close",
  CLOSE_SELL: "close",
};

export default async function(req) {
  try {
    const bodyText = await req.text().catch(() => "{}");
    let body = {};
    try { body = JSON.parse(bodyText); } catch { body = {}; }

    const base44 = createClientFromRequest(req);

    // ── Look up settings by webhook secret ──
    // Accepted in the JSON body ("secret") or in the webhook URL (?secret=...),
    // so a TradingView alert can carry it without changing the Pine script.
    let urlSecret = null;
    try { urlSecret = new URL(req.url).searchParams.get("secret"); } catch {}
    const secret = body.secret || urlSecret;
    // Must be a plain string: an object here would reach the database filter as a query operator.
    if (typeof secret !== "string" || secret.length < 8) {
      return Response.json({ success: false, status: "error", message: "Invalid or missing webhook secret" }, { status: 403 });
    }

    const settingsPage = await base44.asServiceRole.entities.TradingViewSettings.filter(
      { webhook_secret: secret }, { sort: "-created_date", limit: 1 }
    );
    const settings = settingsPage?.items?.[0] || settingsPage?.[0];
    if (!settings) {
      console.warn("[tradingViewWebhook] rejected: no TradingViewSettings matches the supplied webhook secret");
      return Response.json({ success: false, status: "error", message: "Invalid webhook secret" }, { status: 403 });
    }

    const userId = settings.created_by_id;
    // Every trade from this webhook goes ONLY to the account of the user who
    // owns the matching TradingViewSettings row (resolved lazily, cached).
    let _ownerKey;
    const ownerKey = async () => (_ownerKey !== undefined ? _ownerKey : (_ownerKey = await resolveUserApiKey(base44, userId)));

    // ── Parse fields ──
    const alertId = body.alert_id || `tv-${Date.now()}`;
    const mode = body.test === true ? "test" : (settings.trading_mode || "test");
    // FLOUBA Gold Scalper sends the entry as "entry"; other alerts use "price".
    const price = num(body.price ?? body.entry);
    const positionSize = num(body.position_size || body.strategy_position);
    const sl = num(body.sl);
    const tp1 = num(body.tp1);
    const tp2 = num(body.tp2);
    const tp3 = num(body.tp3);
    const rawPayloadBase = { ...body };
    delete rawPayloadBase.secret;

    // Persist a Rejected row, then return the error response.
    const reject = async (message, status = 400, extra = {}) => {
      await base44.asServiceRole.entities.TradingViewSignal.create({
        created_by_id: userId,
        owner_user_id: userId,
        alert_id: alertId,
        symbol: normalizeSymbol(body.symbol) || String(body.symbol || "UNKNOWN").slice(0, 32),
        action: normalizeAction(body.action) || "BUY",
        quantity: num(body.quantity),
        price,
        position_size: positionSize,
        sl, tp1, tp2, tp3,
        mode,
        status: "Rejected",
        message,
        raw_payload: rawPayloadBase,
        received_at: new Date().toISOString(),
        ...extra,
      }).catch(() => {});
      console.warn("[tradingViewWebhook] rejected", { alert_id: alertId, message });
      return Response.json({ success: false, status: "error", alert_id: alertId, message }, { status });
    };

    // ── Check auto trading ──
    if (!settings.auto_trading_enabled) {
      return await reject("Auto trading is OFF for the settings row matching this webhook secret", 403);
    }

    // ── Normalize symbol ──
    const symbol = normalizeSymbol(body.symbol);
    if (!symbol) {
      return await reject(`Invalid or missing symbol: ${body.symbol}`, 400);
    }

    // ── Check allowed symbols ──
    const allowed = (settings.allowed_symbols || "XAUUSD").split(",").map(s => s.trim().toUpperCase());
    if (!allowed.includes(symbol)) {
      return await reject(`Symbol ${symbol} not in allowed list (${allowed.join(", ")})`, 403);
    }

    // ── Normalize action ──
    const action = normalizeAction(body.action);
    if (!action) {
      return await reject(`Invalid action: ${body.action}`, 400);
    }

    // ── Check action permissions ──
    if (action === "BUY" && !settings.allow_buy) {
      return await reject("BUY action not allowed", 403);
    }
    if (action === "SELL" && !settings.allow_sell) {
      return await reject("SELL action not allowed", 403);
    }
    if (action.startsWith("CLOSE") && !settings.allow_close) {
      return await reject("CLOSE action not allowed", 403);
    }

    // ── Dedup by alert_id ──
    // Filter on owner_user_id: service-role creates store created_by_id as the
    // service account, so a created_by_id filter never matched and dedup never fired.
    // Rejected rows from earlier checks don't count, so a retry after a fix still runs.
    const existingPage = await base44.asServiceRole.entities.TradingViewSignal.filter(
      { owner_user_id: userId, alert_id: alertId, status: { $ne: "Rejected" } }, { sort: "-created_date", limit: 1 }
    );
    const existing = existingPage?.items?.[0] || existingPage?.[0];
    if (existing) {
      return Response.json({
        success: false,
        status: "duplicate",
        alert_id: alertId,
        message: "Duplicate alert — already processed",
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // CLOSE actions — no lot calculation needed
    // ═══════════════════════════════════════════════════════════════
    if (action === "CLOSE" || action === "CLOSE_BUY" || action === "CLOSE_SELL") {
      const rawPayload = { ...body };
      delete rawPayload.secret;

      const signal = await base44.asServiceRole.entities.TradingViewSignal.create({
        created_by_id: userId,
        owner_user_id: userId,
        alert_id: alertId,
        symbol,
        action,
        quantity: num(body.quantity),
        price,
        position_size: positionSize,
        sl, tp1, tp2, tp3,
        mode,
        status: "Validated",
        message: "Close signal validated",
        raw_payload: rawPayload,
        received_at: new Date().toISOString(),
      });

      if (mode === "test") {
        await base44.asServiceRole.entities.TradingViewSignal.update(signal.id, {
          status: "Simulated",
          message: "Test mode — close simulated.",
          executed_at: new Date().toISOString(),
        });
        return Response.json({ success: true, status: "simulated", alert_id: alertId, message: "Test mode — close simulated" });
      }

      // Execute close via the bridge
      const route = ROUTE_MAP[action];
      const execRes = await postCommand("", { action: route === "close-all" ? "close_all" : "close", symbol }, `tv-close-${alertId}`, await ownerKey());

      if (execRes.ok) {
        const orderId = execRes?.data?.commandId || execRes?.data?.id || `tv-close-${alertId}`;
        await base44.asServiceRole.entities.TradingViewSignal.update(signal.id, {
          status: "Executed",
          order_id: String(orderId),
          message: `Close executed — ${action}`,
          executed_at: new Date().toISOString(),
        });
        await base44.asServiceRole.entities.Notification.create({
          created_by_id: userId,
          type: "trade", title: "Position Closed (TV Signal)",
          message: `${action} ${symbol}`,
          category: "info", read: false,
          meta: { source: "tradingview_webhook", alert_id: alertId, symbol, action },
        }).catch(() => {});
        return Response.json({ success: true, status: "executed", alert_id: alertId, order_id: String(orderId), message: "Close executed" });
      }

      await base44.asServiceRole.entities.TradingViewSignal.update(signal.id, {
        status: "Error",
        message: `Close failed: ${execRes.error}`,
        executed_at: new Date().toISOString(),
      });
      return Response.json({ success: false, status: "error", alert_id: alertId, message: `Close failed: ${execRes.error}` });
    }

    // ═══════════════════════════════════════════════════════════════
    // BUY / SELL — 3-trade split execution
    // ═══════════════════════════════════════════════════════════════

    // ── Validate SL and TP fields ──
    if (sl == null) return await reject("Missing 'sl' (stop loss) in alert JSON", 400);
    if (tp1 == null) return await reject("Missing 'tp1' in alert JSON", 400);
    if (tp2 == null) return await reject("Missing 'tp2' in alert JSON", 400);
    if (tp3 == null) return await reject("Missing 'tp3' in alert JSON", 400);

    // ── Validate SL/TP are on the correct side of entry ──
    // BUY:  sl < entry < tp1 < tp2 < tp3
    // SELL: sl > entry > tp1 > tp2 > tp3
    const entry = price ?? positionSize;
    if (entry == null) return await reject("Missing 'price' (entry) in alert JSON", 400);

    if (action === "BUY") {
      if (!(sl < entry && entry < tp1 && tp1 < tp2 && tp2 < tp3)) {
        return await reject(`Invalid SL/TP order for BUY: need sl < entry < tp1 < tp2 < tp3. Got sl=${sl}, entry=${entry}, tp1=${tp1}, tp2=${tp2}, tp3=${tp3}`, 400);
      }
    } else {
      if (!(sl > entry && entry > tp1 && tp1 > tp2 && tp2 > tp3)) {
        return await reject(`Invalid SL/TP order for SELL: need sl > entry > tp1 > tp2 > tp3. Got sl=${sl}, entry=${entry}, tp1=${tp1}, tp2=${tp2}, tp3=${tp3}`, 400);
      }
    }

    // ── Load BotSettings for lot calculation ──
    const botPage = await base44.asServiceRole.entities.BotSettings.filter(
      { created_by_id: userId }, { sort: "-created_date", limit: 1 }
    ).catch(() => ({}));
    const bot = botPage?.items?.[0] || botPage?.[0] || {};
    const robotId = String(bot.mt5_account || "");

    if (!robotId && mode === "live") {
      return await reject("No MT5 account linked — cannot execute live trade", 403);
    }

    const riskPercent = bot.tv_risk_percent ?? 1.0;
    const maxTotalLot = bot.tv_max_total_lot ?? 1.0;
    const contractSize = bot.tv_contract_size ?? 100;
    const tpSplit1 = bot.tv_tp_split_1 ?? 40;
    const tpSplit2 = bot.tv_tp_split_2 ?? 30;
    const tpSplit3 = bot.tv_tp_split_3 ?? 30;
    const maxOpenGroups = bot.tv_max_open_signal_groups ?? 1;

    // ── Get live balance from the bridge server ──
    const acctRes = await getAccount(robotId, await ownerKey());
    const balance = acctRes?.balance;
    if (!acctRes?.ok || balance == null || balance <= 0) {
      return await reject(`Cannot get live account balance: ${acctRes?.error || "balance unavailable"}`, 503);
    }

    // ── Calculate total_lot ──
    const slDistance = Math.abs(entry - sl);
    if (slDistance <= 0) return await reject("SL distance is zero — cannot calculate lot size", 400);

    const riskAmount = balance * (riskPercent / 100);
    let totalLot = riskAmount / (slDistance * contractSize);
    totalLot = Math.floor(totalLot * 100) / 100; // round DOWN to 0.01
    if (totalLot > maxTotalLot) totalLot = maxTotalLot;
    if (totalLot < 0.01) totalLot = 0.01; // minimum, but see small-account logic below

    // ── Split into 3 legs ──
    let leg1Lot = Math.floor((totalLot * tpSplit1 / 100) * 100) / 100;
    let leg2Lot = Math.floor((totalLot * tpSplit2 / 100) * 100) / 100;
    let leg3Lot = Math.floor((totalLot * tpSplit3 / 100) * 100) / 100;

    // ── Small account: only open legs that reach 0.01 ──
    const legs = [
      { lot: leg1Lot, tp: tp1, label: "TP1" },
      { lot: leg2Lot, tp: tp2, label: "TP2" },
      { lot: leg3Lot, tp: tp3, label: "TP3" },
    ].filter(l => l.lot >= 0.01);

    // If no legs reach 0.01, try opening ONE trade of 0.01 with tp = tp2
    if (legs.length === 0) {
      // Check if real risk with 0.01 lot is within risk_percent × 1.5
      const realRisk = 0.01 * slDistance * contractSize;
      if (realRisk <= riskAmount * 1.5) {
        legs.length = 0;
        legs.push({ lot: 0.01, tp: tp2, label: "TP2" });
      } else {
        return await reject(
          `lot below minimum — calculated total_lot ${totalLot.toFixed(2)} would risk $${realRisk.toFixed(2)} (limit $${(riskAmount * 1.5).toFixed(2)})`,
          400
        );
      }
    }

    // ── Check max open signal groups ──
    const openSignalsPage = await base44.asServiceRole.entities.TradingViewSignal.filter(
      { owner_user_id: userId, status: { $in: ["Executed", "Partial"] } }, { sort: "-created_date", limit: 50 }
    ).catch(() => ({}));
    const openSignals = openSignalsPage?.items || openSignalsPage || [];

    // Count distinct alert_ids that have executed legs (each alert = 1 group)
    const openGroups = new Set();
    for (const s of openSignals) {
      const sLegs = s.legs;
      if (Array.isArray(sLegs) && sLegs.some(l => l.status === "opened")) {
        openGroups.add(s.alert_id);
      }
    }
    if (openGroups.size >= maxOpenGroups) {
      return await reject(
        `Max ${maxOpenGroups} open signal group(s) reached — ${openGroups.size} currently active`,
        403
      );
    }

    // ── Save validated signal ──
    const rawPayload = { ...body };
    delete rawPayload.secret;

    const signal = await base44.asServiceRole.entities.TradingViewSignal.create({
      created_by_id: userId,
      owner_user_id: userId,
      alert_id: alertId,
      symbol,
      action,
      quantity: num(body.quantity),
      price,
      position_size: positionSize,
      sl, tp1, tp2, tp3,
      total_lot: totalLot,
      mode,
      status: "Validated",
      message: `Validated — ${legs.length} leg(s), total ${legs.reduce((s, l) => s + l.lot, 0).toFixed(2)} lot`,
      raw_payload: rawPayload,
      received_at: new Date().toISOString(),
    });

    // ── TEST MODE: simulate ──
    if (mode === "test") {
      const simLegs = legs.map(l => ({ ...l, status: "simulated", order_id: null, error: null }));
      await base44.asServiceRole.entities.TradingViewSignal.update(signal.id, {
        status: "Simulated",
        legs: simLegs,
        message: `Test mode — ${simLegs.length} leg(s) simulated. Balance $${balance.toFixed(2)}, total_lot ${totalLot.toFixed(2)}.`,
        executed_at: new Date().toISOString(),
      });
      return Response.json({
        success: true,
        status: "simulated",
        alert_id: alertId,
        symbol, action,
        total_lot: totalLot,
        legs: simLegs,
        balance,
        message: "Test mode — order simulated",
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // LIVE MODE — Submit ONE single-leg order via the bridge server
    // execution_target = "auto" always routes through the bridge
    // (postCommand → POST /api/trade/buy|sell). The autonomous robot
    // route (/robot/start) is not used here — it was rejected by the
    // backend with BASE44_ONLY. This is the only execution path.
    // ═══════════════════════════════════════════════════════════════
    const route = ROUTE_MAP[action]; // "buy" or "sell"
    const shortId = alertId.slice(-8);
    const selectedTp = tp2; // middle TP as the single-leg take-profit
    const idemKey = `tv-${route}-${robotId}-${symbol}-${alertId}`;
    // Tag MT5 orders by the TradingView script that sent them: OBA = FLOUBA Gold OB A+,
    // GNS = 1:1 Gens, GTB = FLOUBA Gold Trend Breakout, ORB = FLOUBA ORB MGC,
    // FGS = FLOUBA Gold Scalper V4 (default)
    const TAGS = { ob_aplus: "OBA", gens: "GNS", gtb: "GTB", orb: "ORB" };
    const tag = TAGS[body.type] || "FGS";
    const comment = `${tag}|${shortId}`.slice(0, 31);

    const command = {
      action: route,
      symbol,
      lot: totalLot,
      sl: Number(sl),
      tp: Number(selectedTp),
      comment,
    };

    const execRes = await postCommand(robotId, command, idemKey, await ownerKey(), "tradingViewWebhook", signal.id);

    // ── Distinguish "Submitted" (queued, no MT5 ticket) from "Executed"
    //    (confirmed EA execution with an MT5 ticket). The bridge server
    //    returns 201 with a commandId when the order is queued — that is
    //    NOT execution. The EA polls the command queue and executes
    //    asynchronously, reporting back the MT5 ticket via sync.
    //    Until an MT5 ticket is confirmed, the status is "Submitted". ──
    const mt5Ticket = execRes?.data?.ticket || execRes?.data?.mt5_ticket || execRes?.data?.brokerTicket || null;
    const orderId = execRes?.data?.commandId || execRes?.data?.id || (execRes.ok ? idemKey : null);

    // "Executed" only when we have a real MT5 ticket; otherwise "Submitted"
    const finalStatus = !execRes.ok ? "Rejected" : (mt5Ticket ? "Executed" : "Submitted");
    const legStatus = !execRes.ok ? "failed" : (mt5Ticket ? "opened" : "submitted");

    await base44.asServiceRole.entities.TradingViewSignal.update(signal.id, {
      status: finalStatus,
      legs: [{ lot: totalLot, tp: selectedTp, label: "TP2", status: legStatus, order_id: orderId ? String(orderId) : null, error: execRes.ok ? null : (execRes.error || "Unknown error") }],
      rejection_reason: execRes.ok ? null : (execRes.error || "Execution failed"),
      message: execRes.ok
        ? (mt5Ticket
            ? `1 leg executed — ${totalLot.toFixed(2)} lot, SL ${sl}, TP ${selectedTp}, MT5 ticket ${mt5Ticket}`
            : `1 leg submitted to bridge — ${totalLot.toFixed(2)} lot, SL ${sl}, TP ${selectedTp}. Awaiting EA execution (no MT5 ticket yet).`)
        : `Order rejected: ${execRes.error || execRes.errorCode || "Unknown error"}`,
      order_id: orderId ? String(orderId) : null,
      executed_at: mt5Ticket ? new Date().toISOString() : (execRes.ok ? null : new Date().toISOString()),
    });

    const notifCategory = execRes.ok ? (mt5Ticket ? "success" : "info") : "danger";
    const notifTitle = !execRes.ok
      ? "Trade Rejected (TV Signal)"
      : mt5Ticket
        ? "Trade Executed (TV Signal)"
        : "Trade Submitted (TV Signal)";

    await base44.asServiceRole.entities.Notification.create({
      created_by_id: userId,
      type: "trade",
      title: notifTitle,
      message: `${action} ${symbol} • ${totalLot.toFixed(2)} lot${execRes.ok ? (mt5Ticket ? ` — ticket ${mt5Ticket}` : " — awaiting EA execution") : ` — ${execRes.error || execRes.errorCode || "rejected"}`}`,
      category: notifCategory,
      read: false,
      meta: {
        source: "tradingview_webhook",
        alert_id: alertId,
        symbol, action,
        total_lot: totalLot,
        sl, tp: selectedTp,
        mt5_ticket: mt5Ticket || undefined,
      },
    }).catch(() => {});

    return Response.json({
      success: execRes.ok,
      status: finalStatus.toLowerCase(),
      alert_id: alertId,
      symbol, action,
      total_lot: totalLot,
      sl, tp: selectedTp,
      order_id: orderId,
      mt5_ticket: mt5Ticket,
      balance,
      message: execRes.ok
        ? (mt5Ticket ? "Order executed — MT5 ticket confirmed" : "Order submitted to bridge — awaiting EA execution")
        : `Order rejected: ${execRes.error || execRes.errorCode || "Unknown error"}`,
    });
  } catch (err) {
    return Response.json({ success: false, status: "error", message: err.message }, { status: 500 });
  }
}