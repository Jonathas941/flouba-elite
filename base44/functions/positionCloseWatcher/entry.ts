import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { B44, bridgeHeaders, resolveUserApiKey } from '../../shared/mt5Bridge.ts';

// ── Position close watcher ───────────────────────────────────────────────────
// The Replit bridge exposes OPEN positions but has no closed-deal feed, so a
// trade vanishing from /positions is the only close signal available.
// Each run:
//   1. snapshots every open position (ticket + latest floating P&L)
//   2. any snapshot whose ticket is gone from /positions has closed
//   3. writes a user-scoped Notification for it, then drops the snapshot
// The last floating P&L seen is the best available result estimate.

const money = (n) => (n >= 0 ? `+$${n.toFixed(2)}` : `-$${Math.abs(n).toFixed(2)}`);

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
    const db = base44.asServiceRole.entities;

    // Which accounts to watch: the caller's, else every linked account (scheduler).
    let userIds = [];
    if (!secretMatch) {
      const user = await base44.auth.me().catch(() => null);
      if (user?.id) userIds = [user.id];
    }
    const settings = await db.BotSettings.list().catch(() => []);
    const settingsByUser = new Map(
      (settings || []).filter((s) => s?.created_by_id).map((s) => [s.created_by_id, s])
    );
    if (!userIds.length) {
      userIds = [...settingsByUser.entries()]
        .filter(([, s]) => s.mt5_account)
        .map(([id]) => id);
    }
    if (!userIds.length) return Response.json({ success: true, watched: 0, closed: 0 });

    let closedCount = 0;
    let openCount = 0;

    for (const userId of userIds) {
      const apiKey = await resolveUserApiKey(base44, userId);
      if (!apiKey) continue;
      const cfg = settingsByUser.get(userId) || {};
      const headers = bridgeHeaders(cfg.mt5_account, apiKey);

      let positions = [];
      try {
        const res = await fetch(`${B44}/positions`, { headers });
        if (!res.ok) continue;
        const json = await res.json();
        positions = Array.isArray(json) ? json : (json?.positions || json?.data?.positions || []);
      } catch { continue; }

      const snapshots = await db.PositionSnapshot.filter({ created_by_id: userId }, "-created_date", 100).catch(() => []);
      const byTicket = new Map((snapshots || []).map((s) => [String(s.ticket), s]));
      const liveTickets = new Set();

      for (const p of positions) {
        const ticket = String(p.ticket ?? p.brokerTicket ?? "");
        if (!ticket) continue;
        liveTickets.add(ticket);
        openCount++;
        const patch = {
          symbol: p.symbol ?? null,
          direction: String(p.type || p.direction || "").toUpperCase() === "BUY" ? "Buy" : "Sell",
          lot: p.volume ?? p.lot ?? null,
          open_price: p.openPrice ?? p.open_price ?? null,
          stop_loss: p.sl ?? p.stop_loss ?? null,
          take_profit: p.tp ?? p.take_profit ?? null,
          last_price: p.currentPrice ?? p.current_price ?? null,
          last_profit: p.profit ?? p.unrealized_pnl ?? null,
        };
        const existing = byTicket.get(ticket);
        if (existing) {
          await db.PositionSnapshot.update(existing.id, patch).catch(() => null);
        } else {
          await db.PositionSnapshot.create({ ...patch, ticket, created_by_id: userId }).catch(() => null);
        }
      }

      for (const s of snapshots || []) {
        if (liveTickets.has(String(s.ticket))) continue;
        const profit = Number(s.last_profit ?? 0);
        const reason = profit >= 0 ? "Take Profit" : "Stop Loss";
        await db.Notification.create({
          type: "trade",
          title: profit >= 0 ? "Position Closed — Profit" : "Position Closed — Loss",
          message: `${s.direction || ""} ${s.symbol || ""} • ${s.lot != null ? Number(s.lot).toFixed(2) : ""} lot • ${money(profit)} (${reason})`,
          category: profit >= 0 ? "success" : "warning",
          read: false,
          meta: {
            ticket: s.ticket,
            symbol: s.symbol,
            direction: s.direction,
            lot: s.lot,
            profit,
            close_reason: reason,
            event_type: "closed",
          },
          created_by_id: userId,
        }).catch(() => null);
        await db.PositionSnapshot.delete(s.id).catch(() => null);
        closedCount++;
      }
    }

    return Response.json({ success: true, watched: userIds.length, open: openCount, closed: closedCount });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});