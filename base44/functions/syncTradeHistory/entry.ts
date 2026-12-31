import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

import { B44, bridgeHeaders, resolveUserApiKey } from '../../shared/mt5Bridge.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const BACKFILL_DAYS = 45; // first sync, while no closed trade is saved yet
const RECENT_DAYS = 4;    // later syncs

// The bridge's GET /history is a stub that always returns an empty list. Closed
// deals are stored per New York day, so read them day by day. Starts at tomorrow:
// the EA stamps broker time (ahead of UTC), so evening closes land on the next day.
// Throws when a day can't be read, so a gap is never mistaken for "no trades".
async function fetchClosedTrades(headers, days) {
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(Date.now() + DAY_MS - i * DAY_MS).toISOString().slice(0, 10));
  const byTicket = new Map();
  for (let i = 0; i < dates.length; i += 5) {
    const lists = await Promise.all(dates.slice(i, i + 5).map(async (date) => {
      const res = await fetch(`${B44}/trading/statistics/daily?date=${date}`, {
        headers, signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Bridge history for ${date}: HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json?.trades)) throw new Error(`Bridge history for ${date}: unexpected response`);
      return json.trades;
    }));
    for (const t of lists.flat()) {
      const ticket = String(t.ticket ?? "");
      if (!ticket) continue;
      // One closing order can fill as several deals: add them up.
      const prev = byTicket.get(ticket);
      byTicket.set(ticket, prev
        ? { ...prev, volume: prev.volume + t.volume, netProfit: prev.netProfit + t.netProfit }
        : t);
    }
  }
  return [...byTicket.values()];
}

const CLOSE_REASONS = {
  TAKE_PROFIT: "Take Profit", STOP_LOSS: "Stop Loss", TRAILING_STOP: "Stop Loss",
  BREAK_EVEN: "Stop Loss", DAILY_TARGET: "Daily Target", MANUAL_CLOSE: "Manual", PARTIAL_CLOSE: "Manual",
};

function formatDate(d) {
  if (!d) return null;
  const dt = new Date(d);
  return isNaN(dt) ? null : dt.toISOString();
}

Deno.serve(async (req) => {
  try {
    const bodyText = await req.text().catch(() => "{}");
    let body = {};
    try { body = JSON.parse(bodyText); } catch { body = {}; }

    const cronSecret = Deno.env.get("CRON_SECRET");
    const secretMatch = cronSecret && (
      req.headers.get("X-Cron-Secret") === cronSecret ||
      body.cron_secret === cronSecret
    );

    const headersReq = new Request(req.url, { method: "GET", headers: req.headers });
    const base44 = createClientFromRequest(headersReq);

    let targetConfigs = [];
    let useServiceRole = false;
    let currentUser = null;

    if (secretMatch) {
      // Cron-secret — sync all users
      const allSettings = await base44.asServiceRole.entities.BotSettings.list();
      targetConfigs = allSettings.filter(s => s.mt5_account && s.mt5_password && s.mt5_server);
      useServiceRole = true;
    } else {
      const isAuth = await base44.auth.isAuthenticated().catch(() => false);
      if (!isAuth) return Response.json({ error: "Unauthorized" }, { status: 403 });
      const user = await base44.auth.me().catch(() => null);
      // The scheduler has no user, or a "service_" one (same rule as tradeScannerExecutor).
      if (user && !String(user.id).startsWith("service_")) {
        currentUser = user;
        // Regular user — sync only their trades
        const settings = await base44.entities.BotSettings.filter({ created_by_id: user.id }, "-created_date", 1);
        if (settings?.[0]?.mt5_account) {
          targetConfigs = [{ ...settings[0], _userId: user.id }];
        }
      } else {
        // Internal scheduler (isAuth=true, me()=null) — sync all users
        const allSettings = await base44.asServiceRole.entities.BotSettings.list();
        targetConfigs = allSettings.filter(s => s.mt5_account && s.mt5_password && s.mt5_server);
        useServiceRole = true;
      }
    }

    if (!targetConfigs.length) return Response.json({ success: true, synced: 0, users: 0 });

    let totalSynced = 0;
    let totalProcessed = 0;
    const errors = [];
    const doneOwners = new Set(); // one bridge key per owner, however many settings rows

    for (const config of targetConfigs) {
      // Read history from this config owner's own MT5 account only, and
      // attribute/dedup trades to that same owner (userId was undefined before).
      const userId = config?.created_by_id || config?._userId;
      if (!userId || doneOwners.has(userId)) continue;
      doneOwners.add(userId);
      const ownerKey = await resolveUserApiKey(base44, userId);
      if (!ownerKey) continue;
      const authHeaders = bridgeHeaders(config?.mt5_account, ownerKey);

      // Fetch closed trade history from MT5
      let mt5Trades = [];
      try {
        const saved = await base44.asServiceRole.entities.Trade.filter({ status: "Closed" }, "-created_date", 1);
        mt5Trades = await fetchClosedTrades(authHeaders, saved.length ? RECENT_DAYS : BACKFILL_DAYS);
      } catch (e) { errors.push(e.message); continue; }

      if (!mt5Trades.length) continue;
      totalProcessed += mt5Trades.length;

      // Deduplicate by ticket whoever owns the row: rows saved by the scheduler are
      // stamped with the service account, so an owner filter would miss them and
      // save the same trade again on every run.
      const existingTrades = await base44.asServiceRole.entities.Trade.filter(
        { ticket_id: { $in: mt5Trades.map((t) => String(t.ticket)) } }, "-created_date", 500
      );
      const existingTickets = new Set(
        existingTrades.map(t => t.ticket_id).filter(Boolean)
      );

      const newTrades = [];
      for (const t of mt5Trades) {
        // Plain ticket: tradeDecisionEngine matches these rows to the bridge's by it.
        const ticket = String(t.ticket);
        if (existingTickets.has(ticket)) continue;

        // MT5 comment "[so 19.60%/...]": the broker closed it for lack of margin.
        const stopOut = /^\[so /i.test(t.strategy || "");
        const closeReason = stopOut ? null : CLOSE_REASONS[t.closeReason];
        const trade = {
          pair: t.symbol || "UNKNOWN",
          direction: t.direction === "BUY" ? "Buy" : "Sell",
          lot: Math.round(t.volume * 100) / 100,
          profit: Math.round(t.netProfit * 100) / 100,
          status: "Closed",
          opened_at: formatDate(t.openTime),
          closed_at: formatDate(t.closeTime),
          ticket_id: ticket,
          // Optional fields are left out when unknown rather than guessed.
          ...(t.entryPrice != null ? { entry_price: t.entryPrice } : {}),
          ...(t.exitPrice != null ? { current_price: t.exitPrice } : {}),
          ...(t.stopLoss != null ? { stop_loss: t.stopLoss } : {}),
          ...(t.takeProfit != null ? { take_profit: t.takeProfit } : {}),
          ...(closeReason ? { close_reason: closeReason } : {}),
          ...(stopOut ? { pattern: "Margin stop-out" } : {}),
        };
        if (!trade.opened_at) delete trade.opened_at;
        newTrades.push(trade);
      }

      if (newTrades.length) {
        try {
          if (useServiceRole) {
            await base44.asServiceRole.entities.Trade.bulkCreate(newTrades);
          } else {
            await base44.entities.Trade.bulkCreate(newTrades);
          }
          totalSynced += newTrades.length;
        } catch (e) { errors.push(`Save failed: ${e.message}`); }
      }
    }

    console.log("[syncTradeHistory]", JSON.stringify({ synced: totalSynced, processed: totalProcessed, errors }));
    return Response.json({
      success: errors.length === 0,
      synced: totalSynced,
      processed: totalProcessed,
      users: doneOwners.size,
      ...(errors.length ? { error: errors.join("; ") } : {}),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});