import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { setTrailingMonitor } from '../../shared/monitorSwitch.ts';
import { resolveUserApiKey } from '../../shared/mt5Bridge.ts';
import { checkPriceFresh, receivedAtFromAge } from '../../shared/priceFreshness.ts';

// ── Flouba Lite bridge (command-queue architecture) ──────────────────────────
// (restored after the trading backend connection was re-enabled)
// Base44 authenticates to the bridge with a single shared secret (x-api-key =
// BASE44_API_KEY), not per-user tokens. Per-user identity is the robotId, which
// maps 1:1 to the user's MT5 account number (set in BotSettings.mt5_account and
// configured as the EA's Robot_Id input).
//
// The EA is the source of truth: it connects to MT5 locally, registers itself
// via /api/mt5/register, pushes account/positions/trades via sync, and polls
// /api/mt5/commands. Base44 reads synced snapshots from /api/base44/robots/:id
// and issues trade/control commands into the queue (201 = queued, not executed).

// ── Bridge API base ────────────────────────────────────────────────────
// FLOUBA_BACKEND_URL may be set with or without a trailing /api. Normalize so
// BASE always ends in /api, since the Express API sits behind that path prefix.
const BASE = (() => {
  let v = (Deno.env.get("FLOUBA_BACKEND_URL") || "").trim().replace(/\/+$/, "");
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  v = v.replace(/\/api$/i, "");
  return v + "/api";
})();

// Resolve the account API key used to call the bridge server.
// The server moved to Clerk sessions and no longer issues JWTs (/auth/token is
// gone), so Base44 now authenticates server-to-server with the account's
// X-Api-Key, which the server maps to the account slug.
// Multi-user isolation: the shared FLOUBA_ACCOUNT_API_KEY belongs to the app
// owner's MT5 account, so ONLY an admin may use it. Every other user must use
// their own key (or gets their own account provisioned) — never the owner's.
// Order: admin -> FLOUBA_ACCOUNT_API_KEY; everyone -> own mt5_api_key -> provision.
async function resolveBridgeToken(base44, user) {
  const ownerKey = user?.role === "admin" ? Deno.env.get("FLOUBA_ACCOUNT_API_KEY") : null;
  let apiKey = ownerKey || user?.mt5_api_key || null;

  if (!apiKey) {
    const provisionSecret = Deno.env.get("PROVISION_SECRET");
    if (!provisionSecret) return null;
    const pr = await fetch(`${BASE}/provision/user`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${provisionSecret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ base44_user_id: user.id, email: user.email, name: user.full_name || user.email }),
    }).catch(() => null);
    const pj = pr ? await pr.json().catch(() => ({})) : {};
    if (!pj?.success || !pj?.api_key) return null;
    apiKey = pj.api_key;
    await base44.auth.updateMe({ mt5_api_key: apiKey }).catch(() => {});
  }
  return apiKey;
}

// Per-request transport. The token is captured in a closure rather than kept in
// module scope on purpose: Deno reuses an isolate across concurrent requests, so
// a shared mutable token could leak one user's account data into another's reply.
function makeBridgeCall(apiKey) {
  return async function bridgeCall(method, path, body, extraHeaders) {
    if (!BASE) return { ok: false, status: 503, data: null, errorCode: "BACKEND_NOT_CONFIGURED", error: "Bridge server not configured" };
    const auth = {
      "Content-Type": "application/json",
      "x-request-id": crypto.randomUUID(),
      ...(apiKey ? { "X-Api-Key": apiKey } : {}),
    };
    let res = null;
    let lastErr = null;
    // Only idempotent reads are retried. A POST (trade, close, start/stop) whose
    // first attempt timed out or hit a 5xx may already have reached the server,
    // so retrying it could queue a duplicate order or a second close-all.
    const maxAttempts = method === "GET" ? 3 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        res = await fetch(`${BASE}${path}`, {
          method,
          headers: { ...auth, ...(extraHeaders || {}) },
          ...(method !== "GET" && body != null ? { body: JSON.stringify(body) } : {}),
        });
        if (res.status !== 502 && res.status !== 503 && res.status !== 504) break;
        if (attempt < maxAttempts - 1) await new Promise((r) => setTimeout(r, 400));
      } catch (e) {
        lastErr = e;
        if (attempt < maxAttempts - 1) await new Promise((r) => setTimeout(r, 400));
      }
    }
    if (!res) {
      return {
        ok: false, status: 502, data: null,
        errorCode: method === "GET" ? "BRIDGE_UNREACHABLE" : "OUTCOME_UNKNOWN",
        error: method === "GET"
          ? "Bridge unreachable"
          : "Bridge did not answer; the request may or may not have been delivered. Check MT5 before retrying.",
      };
    }
    const raw = await res.text();
    let json;
    try { json = JSON.parse(raw); } catch { json = { raw }; }
    if (!res.ok) {
      const err = json?.error?.message || json?.error || json?.message || `HTTP ${res.status}`;
      // Never logs the key — only path, status and server message.
      console.warn(`[mt5Bridge] ${method} ${path} -> ${res.status} ${json?.message || err}`);
      return { ok: false, status: res.status, data: null, error: err };
    }
    // The bridge answers with { success, message, robot, ..., data }.
    // Keep the top-level flags alongside the nested payload: reading only
    // json.data lost `success`/`robot`, so a real start reported "Start failed".
    return {
      ok: true,
      status: res.status,
      data: json?.data ?? json,
      success: json?.success === true,
      message: json?.message ?? null,
      raw: json,
    };
  };
}

// The bridge publishes indicators in snake_case; map them onto the camelCase
// names the scoring logic further down already expects, so that logic is unchanged.
function normalizeIndicators(payload) {
  const i = payload?.indicators ?? payload;
  if (!i || typeof i !== "object") return null;
  return {
    _symbol: i.symbol,
    // /indicators reports age_seconds, not a receive time.
    _receivedAt: receivedAtFromAge(payload?.age_seconds) ?? payload?.received_at ?? null,
    _ageSeconds: payload?.age_seconds ?? null,
    bid: i.bid ?? null,
    ask: i.ask ?? null,
    spread: i.spread_pips ?? i.spread ?? null,
    ema20: i.ema_20 ?? null,
    ema50: i.ema_50 ?? null,
    ema200: i.ema_200 ?? null,
    rsi: i.rsi_14 ?? i.rsi ?? null,
    adx: i.adx_14 ?? i.adx ?? null,
    atr: i.atr_14 ?? i.atr ?? null,
    emaSlope: i.ema_slope ?? null,
    // Red Line SMA50 M1 — published by the EA; null until the EA sends them.
    sma50M1: i.sma_50_m1 ?? null,
    sma50M1Now: i.sma_50_m1_now ?? null,
    m1Close: i.m1_close ?? null,
    m1BarTime: i.m1_bar_time ?? null,
  };
}

// Normalize a bridge account snapshot into the dashboard's expected shape.
function normalizeAccount(a) {
  a = a?.account ?? a;
  if (!a) return null;
  return {
    login: a.accountLogin ?? a.login,
    balance: a.balance,
    equity: a.equity,
    margin: a.margin,
    free_margin: a.freeMargin ?? a.free_margin,
    margin_level: a.marginLevel ?? a.margin_level,
    profit: a.floatingProfit ?? a.profit ?? a.dailyProfit,
    profit_today: a.dailyProfit ?? a.dailyNetProfit,
    floating_pnl: a.floatingProfit,
    daily_drawdown: a.drawdownPercent,
    currency: a.accountCurrency ?? a.currency,
    leverage: a.leverage,
    broker: a.brokerName ?? a.broker,
    server: a.brokerServer ?? a.server,
    terminal_connected: a.terminalConnected,
    broker_connected: a.brokerConnected,
    last_sync: a.lastSyncedAt,
    // Strict connection gate: only trust explicit bridge confirmation.
    // Stale balance from a previous EA sync must NOT count as "connected".
    connected: a.connected === true || a.terminalConnected === true || a.brokerConnected === true,
  };
}

// Normalize a bridge position row into the dashboard's expected shape.
function normalizePosition(p) {
  if (!p) return p;
  return {
    ...p,
    symbol: p.symbol,
    direction: p.direction,
    type: (p.direction || p.type || "").toString(),
    lot: p.volume ?? p.lotSize ?? p.lot_size ?? p.lots,
    volume: p.volume ?? p.lotSize ?? p.lot_size ?? p.lots,
    profit: p.profit ?? p.floatingProfit ?? p.unrealized_pnl,
    unrealized_pnl: p.profit ?? p.floatingProfit ?? p.unrealized_pnl,
    ticket: p.brokerTicket ?? p.ticket,
    opened_at: p.openedAt ?? p.opened_at,
    stop_loss: p.stopLoss ?? p.stop_loss,
    take_profit: p.takeProfit ?? p.take_profit,
  };
}

// Per-isolate BotSettings cache. Settings change rarely; 60 s staleness is fine
// for the fields used here (mt5_account, active_pair, strategy/session knobs).
// On a read error (e.g. 429) the last good value is reused instead of failing.
const CFG_TTL_MS = 60_000;
const _cfgCache = new Map();
const INTERNAL_READ_ACTIONS = new Set(["scanner_status", "account", "positions", "history"]);
async function loadCfg(base44, userId) {
  const hit = _cfgCache.get(userId);
  if (hit && Date.now() - hit.t < CFG_TTL_MS) return hit.v;
  try {
    const rows = await base44.entities.BotSettings.filter({ created_by_id: userId }, "-created_date", 1);
    const v = rows?.[0] || null;
    _cfgCache.set(userId, { t: Date.now(), v });
    return v;
  } catch (e) {
    console.warn(`[mt5Bridge] BotSettings read failed, using cached: ${e?.status || ""} ${e?.message || e}`);
    return hit?.v ?? null;
  }
}

Deno.serve(async (req) => {
  try {
    const bodyText = await req.text().catch(() => "{}");
    const headersReq = new Request(req.url, { method: "GET", headers: req.headers });
    const base44 = createClientFromRequest(headersReq);
    let body = {};
    try { body = JSON.parse(bodyText) || {}; } catch { body = {}; }

    let user = await base44.auth.me().catch(() => null);
    // Scheduled scans have no signed-in user. With the cron secret they may READ
    // one user's account data; every other action still needs that user signed in.
    let internal = false;
    if (!user || String(user.id).startsWith("service_")) {
      user = null;
      const cronSecret = Deno.env.get("CRON_SECRET");
      if (cronSecret && body.cron_secret === cronSecret && typeof body.target_user_id === "string"
        && INTERNAL_READ_ACTIONS.has(body.action)) {
        user = await base44.asServiceRole.entities.User.get(body.target_user_id).catch(() => null);
        internal = !!user;
      }
    }
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    // Load the user's MT5 account → robotId. There is no per-user provisioning
    // in the new bridge; the EA registers itself and Base44 addresses it by id.
    // Cached per user (see loadCfg): reading BotSettings on every call hit the
    // 140/min entity_list rate limit and turned bridge calls into HTTP 500s.
    const cfg = (await loadCfg(internal ? base44.asServiceRole : base44, user.id)) || {};

    // Per-request bridge transport (see makeBridgeCall for why this is a closure).
    // Internal reads use an existing key only; they never provision an account.
    const bridgeToken = internal
      ? await resolveUserApiKey(base44, user.id)
      : await resolveBridgeToken(base44, user);
    if (internal && !bridgeToken) return Response.json({ ok: false, status: 401, data: null, error: "No bridge key for this user" }, { status: 401 });
    const bridgeCall = makeBridgeCall(bridgeToken);

    const { action, cron_secret: _cronSecret, target_user_id: _targetUserId, ...params } = body;

    // The bridge host comes ONLY from the FLOUBA_BACKEND_URL secret. When it is
    // missing or empty we fail fast: no retry, no fallback host, no other call.
    if (!BASE) {
      return Response.json({
        ok: false,
        status: 503,
        data: null,
        errorCode: "BACKEND_NOT_CONFIGURED",
        error: "Bridge server not configured",
      });
    }

    // /status is the bridge's health endpoint.
    if (action === "status") {
      const r = await bridgeCall("GET", "/status");
      let host = null, schemeOk = false;
      try { if (BASE) { const u = new URL(BASE); host = u.host; schemeOk = u.protocol === "https:" || u.protocol === "http:"; } } catch {}
      const br = r.ok ? (r.data?.bridge || {}) : {};
      const healthy = r.ok && (br.connected === true || r.status === 200);
      return Response.json({ ok: healthy, status: r.status, data: { healthy, bridge: br }, error: r.error || null, base_set: !!BASE, base_host: host, base_valid_url: schemeOk });
    }

    let robotId = String(cfg?.mt5_account || "");

    // The bridge scopes every call to the slug inside the JWT, so there is no
    // robot segment in the path. Kept as a prefix constant to avoid touching the
    // ~20 call sites below.
    const robotPath = "";

    // ── Auto-detect: if mt5_account is empty, probe the bridge for the EA's login ──
    // This fixes the #1 cause of "no trades": the user's EA is connected and publishing
    // indicators, but mt5_account was never saved to BotSettings (e.g. they connected
    // via auto-detect in ConnectMT5 but the save didn't persist). Without this, the
    // guard below blocks ALL scanner/account/position calls and the decision engine
    // falls back to AI web-search (which scores low and never trades).
    if (!robotId) {
      const acctRes = await bridgeCall("GET", `${robotPath}/account`).catch(() => null);
      const rawAcct = acctRes?.data?.account ?? acctRes?.data ?? {};
      const login = rawAcct.login ?? rawAcct.accountLogin ?? null;
      if (login != null) {
        robotId = String(login);
        if (cfg.id) await base44.entities.BotSettings.update(cfg.id, {
          mt5_account: robotId,
          broker_name: rawAcct.brokerName ?? rawAcct.name ?? cfg?.broker_name ?? null,
          mt5_server: rawAcct.brokerServer ?? rawAcct.server ?? cfg?.mt5_server ?? null,
        }).catch(() => {});
      }
    }

    // ── detect: auto-discover the EA's account info (broker, login, server) ──
    // Works without a stored mt5_account — the JWT scopes the request to the user's EA.
    if (action === "detect") {
      const [acctRes, hbRes] = await Promise.all([
        bridgeCall("GET", `${robotPath}/account`),
        bridgeCall("GET", `${robotPath}/heartbeat`).catch(() => ({ ok: false, data: null })),
      ]);
      const rawAcct = acctRes.data?.account ?? acctRes.data ?? {};
      const acct = normalizeAccount(acctRes.data);
      // Heartbeat may carry login/broker/server that the account snapshot doesn't
      const hbArr = Array.isArray(hbRes.data) ? hbRes.data : [];
      const hb = hbArr.length > 0 ? hbArr[0] : (hbRes.data || {});
      const login = acct?.login ?? rawAcct.login ?? rawAcct.accountLogin ?? hb?.accountLogin ?? hb?.login ?? null;
      const broker = acct?.broker ?? rawAcct.name ?? rawAcct.brokerName ?? hb?.brokerName ?? hb?.broker ?? null;
      const server = acct?.server ?? rawAcct.server ?? rawAcct.brokerServer ?? hb?.brokerServer ?? hb?.server ?? null;
      return Response.json({
        ok: acctRes.ok,
        status: acctRes.status,
        data: {
          connected: acctRes.ok && (acct?.connected === true || acct?.balance != null),
          login: login != null ? String(login) : null,
          broker: broker || null,
          server: server || null,
          balance: acct?.balance ?? null,
          equity: acct?.equity ?? null,
          currency: acct?.currency ?? null,
          leverage: acct?.leverage ?? null,
        },
        error: acctRes.error || null,
      });
    }

    // ── account ── (allowed without a stored mt5_account — the X-Api-Key scopes the call)
    if (action === "account") {
      const r = await bridgeCall("GET", `${robotPath}/account`);
      return Response.json({ ok: r.ok, status: r.status, data: { account: normalizeAccount(r.data) }, error: r.error || null });
    }

    // ── positions ── (allowed without a stored mt5_account — the X-Api-Key scopes the call)
    if (action === "positions") {
      const r = await bridgeCall("GET", `${robotPath}/positions`);
      const rows = Array.isArray(r.data) ? r.data : (r.data?.positions || []);
      const positions = rows.map(normalizePosition);
      return Response.json({ ok: r.ok, status: r.status, data: { positions } });
    }

    // Every action below this point addresses a specific linked MT5 account.
    if (!robotId) {
      return Response.json({
        ok: false,
        status: 200,
        data: { account: { connected: false }, positions: [], robot: { running: false } },
        error: "MT5 account not connected — link your account and the EA will register its robot.",
      }, { status: 200 });
    }

    // ── robot_status (EA connection + trading engine state) ──
    if (action === "robot_status") {
      const r = await bridgeCall("GET", `${robotPath}/robot/status`);
      const rb = r.raw?.robot || r.data?.robot || {};
      const running = rb.running === true || r.raw?.robot_status === "Running";
      return Response.json({
        ok: r.ok,
        status: r.status,
        data: {
          robot: {
            running,
            status: running ? "ONLINE" : "OFFLINE",
            emergency_stop: null,
            last_heartbeat: rb.last_scan ?? null,
            scan_count: rb.scan_count ?? null,
            trades_queued: rb.trades_queued ?? null,
            last_error: rb.last_error ?? null,
            config: { symbol: rb.config?.symbol || cfg?.active_pair || "XAUUSD" },
          },
        },
      });
    }

    // ── connect: the EA connects to MT5 locally; Base44 just verifies the bridge sees it ──
    // EA liveness lives on /status as bridge.connected — /robot/status only reports
    // whether the autonomous robot loop is running, which is a different question.
    if (action === "connect") {
      const r = await bridgeCall("GET", `${robotPath}/status`);
      const br = r.data?.bridge || {};
      return Response.json({
        ok: r.ok,
        status: r.status,
        data: {
          connected: r.ok && br.connected === true,
          ea_version: br.ea_version ?? null,
          last_heartbeat: br.last_heartbeat ?? null,
          seconds_since_heartbeat: br.seconds_since_heartbeat ?? null,
        },
      });
    }

    // ── robot_start: POST /robot/start ──
    if (action === "robot_start") {
      const body = {};
      if (params.symbol) body.symbol = params.symbol;
      if (params.lot_size != null) body.lot_size = Number(params.lot_size);
      if (params.strategy) body.strategy = params.strategy;
      const r = await bridgeCall("POST", "/robot/start", body);
      const success = r.ok && (r.success === true || r.data?.success === true);
      const robot = r.raw?.robot || r.data?.robot || null;
      const message = r.message || r.data?.message || null;
      return Response.json({ ok: success, status: r.status, data: { success, robot, message }, error: success ? null : (r.error || message || "Start failed") });
    }

    // ── reconcile: READ-ONLY. The server has no reconcile route that an account
    //    key may call (slot release is an audited administrator action), and the
    //    old "flush" sent CLOSE_ALL, which closes EVERY open position. This now
    //    only reports the live positions so the user can reconcile manually.
    //    It never sends a trade, close or flush command. ──
    if (action === "reconcile") {
      const posRes = await bridgeCall("GET", `${robotPath}/positions`).catch(() => null);
      const rows = posRes?.ok ? (Array.isArray(posRes.data) ? posRes.data : (posRes.data?.positions || [])) : null;
      return Response.json({
        ok: false,
        status: 409,
        errorCode: "RECONCILE_MANUAL_REQUIRED",
        data: {
          success: false,
          open_positions: rows ? rows.length : null,
          positions_available: rows !== null,
          message: "Automatic slot flush is disabled. Check MT5 positions and pending orders, then release the slot through the audited admin reconciliation.",
        },
        error: "Entry slot needs manual reconciliation; no order or close was sent.",
      });
    }

    // ── slot_status: read-only verdict on what holds the entry slot. ──
    // Lets the dashboard tell the user whether a position/pending order is
    // holding the slot, or whether the EA is reporting a stale flag.
    if (action === "slot_status") {
      const [posRes, robRes, stRes, trRes] = await Promise.all([
        bridgeCall("GET", `${robotPath}/positions`).catch(() => null),
        bridgeCall("GET", `${robotPath}/robot/status`).catch(() => null),
        bridgeCall("GET", "/status").catch(() => null),
        // Read-only Base44 readiness report: lists the server's own blockers
        // (reservation, unresolved entries, admin pause, stale telemetry).
        bridgeCall("GET", "/base44/trading/status").catch(() => null),
      ]);
      const tr = trRes?.ok ? (trRes.raw?.data ?? trRes.data ?? {}) : null;
      const rawBlockers = tr ? (tr.blockers ?? tr.data?.blockers ?? []) : [];
      const serverBlockers = (Array.isArray(rawBlockers) ? rawBlockers : [rawBlockers])
        .filter((b) => b != null)
        .map((b) => typeof b === "string" ? b : (b.message || b.reason || b.code || JSON.stringify(b)))
        .map((s) => String(s).slice(0, 200))
        .slice(0, 8);
      // null = unavailable (never report a false zero).
      const rows = posRes?.ok
        ? (Array.isArray(posRes.data) ? posRes.data : (posRes.data?.positions || []))
        : null;
      const robot = robRes?.raw?.robot || robRes?.data?.robot || {};
      const q = stRes?.raw?.command_queue || stRes?.data?.command_queue || {};
      const pending = stRes?.ok ? Number(q.pending || 0) + Number(q.dispatched || 0) : null;
      return Response.json({
        ok: true,
        status: 200,
        data: {
          open_positions: rows ? rows.length : null,
          pending_commands: pending,
          robot_running: robot.running === true,
          last_gate_reason: robot.last_gate_reason ?? null,
          // The reservation lives in the bridge SERVER's database. Restarting or
          // re-attaching the EA does not release it; only the audited admin
          // reconciliation on the server does.
          server_status_available: tr !== null,
          server_blockers: serverBlockers,
          broker_flat: rows !== null && rows.length === 0 && pending === 0,
          stale_flag: false,
        },
      });
    }

    // ── force_start: removed (see below). ──
    if (action === "force_start") {
      // Disabled: this fallback turned a failed START into a live market order
      // (default BUY) with force/skip_session flags that bypass the session gate,
      // and called an unverified /trade/reconcile route. START must never place
      // an order. Explicit trades go through the validated buy/sell actions.
      return Response.json({
        ok: false,
        status: 410,
        errorCode: "FORCE_START_DISABLED",
        data: { success: false },
        error: "Direct-trade start is disabled. START never places an order; no order was sent.",
      }, { status: 410 });
    }

    // ── robot_stop: POST /robot/stop ──
    if (action === "robot_stop") {
      const r = await bridgeCall("POST", "/robot/stop", {});
      const success = r.ok && (r.success === true || r.data?.success === true);
      const robot = r.raw?.robot || r.data?.robot || null;
      const message = r.message || r.data?.message || null;
      return Response.json({ ok: success, status: r.status, data: { success, robot, message }, error: success ? null : (r.error || message || "Stop failed") });
    }

    // ── command_status: look up a queued command by id ──
    //    The bridge expires close/modify commands the EA hasn't picked up within
    //    ~2 min and marks them failed with COMMAND_EXPIRED. The first reply to a
    //    close is only "queued", so the UI polls this to tell the user when a
    //    close was NOT executed. Read-only: never re-sends anything.
    if (action === "command_status") {
      const id = String(params.command_id || params.commandId || "").trim();
      if (!id) return Response.json({ ok: false, status: 400, data: null, error: "command_id required" }, { status: 400 });
      const enc = encodeURIComponent(id);
      let r = await bridgeCall("GET", `/v1/commands/${enc}`);
      if (!r.ok && r.status === 404) r = await bridgeCall("GET", `/commands/${enc}`);
      const raw = r.data ?? null;
      const cmd = raw?.command || raw?.data || raw || {};
      const text = JSON.stringify(raw || {}).toUpperCase();
      const rawState = String(cmd.status || cmd.state || "").toLowerCase();
      let state = "pending";
      if (text.includes("COMMAND_EXPIRED") || rawState === "expired") state = "expired";
      else if (["executed", "done", "completed", "success", "succeeded", "filled", "closed"].includes(rawState)) state = "done";
      else if (["failed", "error", "rejected", "cancelled", "canceled"].includes(rawState)) state = "failed";
      else if (!r.ok) state = "unknown";
      const message = cmd.message || cmd.error || cmd.errorMessage || raw?.message || r.error || null;
      return Response.json({ ok: r.ok, status: r.status, data: { state, command_status: rawState || null, message }, error: r.ok ? null : (r.error || "Command lookup failed") });
    }

    // ── close_all: POST /trade/close-all ──
    if (action === "close_all") {
      const r = await bridgeCall("POST", "/trade/close-all", {});
      const success = r.ok && r.data?.success === true;
      return Response.json({ ok: success, status: r.status, data: { success, commandId: r.data?.commandId || null, message: r.data?.message || null }, error: success ? null : (r.error || "Close-all failed") });
    }

    // ── close single position: POST /trade/close ──
    if (action === "close") {
      const body = {};
      if (params.ticket != null) body.ticket = Number(params.ticket);
      const r = await bridgeCall("POST", "/trade/close", body);
      const success = r.ok && r.data?.success === true;
      return Response.json({ ok: success, status: r.status, data: { success, commandId: r.data?.commandId || null, message: r.data?.message || null }, error: success ? null : (r.error || "Close failed") });
    }

    // ── buy / sell: POST /trade/buy or /trade/sell ──
    //    Validates symbol, positive lot, and finite positive SL/TP before sending.
    if (action === "buy" || action === "sell") {
      const lot = params.lot_size != null ? Number(params.lot_size) : (params.volume != null ? Number(params.volume) : null);
      const sl = params.stop_loss != null ? Number(params.stop_loss) : null;
      const tp = params.take_profit != null ? Number(params.take_profit) : null;
      const sym = params.symbol || cfg?.active_pair || null;
      if (!sym || lot == null || !Number.isFinite(lot) || lot <= 0 || sl == null || !Number.isFinite(sl) || sl <= 0 || tp == null || !Number.isFinite(tp) || tp <= 0) {
        const field = !sym ? "symbol" : (lot == null || !Number.isFinite(lot) || lot <= 0) ? "lot" : (sl == null || !Number.isFinite(sl) || sl <= 0) ? "sl" : "tp";
        return Response.json({ ok: false, status: 422, errorCode: "INVALID_SIGNAL_PAYLOAD", error: `Missing or invalid ${field}; order was not submitted` }, { status: 422 });
      }
      const body = { symbol: sym, lot, sl, tp };
      if (params.comment) body.comment = String(params.comment).slice(0, 31);
      const idemKey = `fe-${crypto.randomUUID()}`;
      console.log(`[trade] mt5Bridge:buy/sell req=${idemKey} ${action} ${sym} lot=${lot} sl=${sl} tp=${tp}`);
      const r = await bridgeCall("POST", `/trade/${action}`, body, { "x-idempotency-key": idemKey });
      const success = r.ok && r.data?.success === true;
      if (success) await setTrailingMonitor(true).catch(() => null);
      return Response.json({ ok: success, status: r.status, data: { success, commandId: r.data?.commandId || null, message: r.data?.message || null }, error: success ? null : (r.error || r.data?.message || "Trade failed") });
    }

    // ── pending_order: POST /trade/pending (BUY_LIMIT, SELL_LIMIT, BUY_STOP, SELL_STOP) ──
    //    Validates symbol, positive lot, and finite positive SL/TP before sending.
    if (action === "pending_order") {
      const lot = params.lot_size != null ? Number(params.lot_size) : null;
      const sl = params.stop_loss != null ? Number(params.stop_loss) : null;
      const tp = params.take_profit != null ? Number(params.take_profit) : null;
      const sym = params.symbol || null;
      if (!sym || lot == null || !Number.isFinite(lot) || lot <= 0 || sl == null || !Number.isFinite(sl) || sl <= 0 || tp == null || !Number.isFinite(tp) || tp <= 0) {
        const field = !sym ? "symbol" : (lot == null || !Number.isFinite(lot) || lot <= 0) ? "lot" : (sl == null || !Number.isFinite(sl) || sl <= 0) ? "sl" : "tp";
        return Response.json({ ok: false, status: 422, errorCode: "INVALID_SIGNAL_PAYLOAD", error: `Missing or invalid ${field}; order was not submitted` }, { status: 422 });
      }
      const body = { symbol: sym, lot, sl, tp };
      if (params.order_type) body.order_type = params.order_type;
      if (params.entry_price != null) body.price = Number(params.entry_price);
      if (params.expiration != null) body.expiration = params.expiration;
      const r = await bridgeCall("POST", "/trade/pending", body);
      const success = r.ok && r.data?.success === true;
      return Response.json({ ok: success, status: r.status, data: { success, ticket: r.data?.ticket || r.data?.commandId || null, message: r.data?.message || null }, error: success ? null : (r.error || "Pending order failed") });
    }

    // ── rates: GET /rates (candle data for market structure analysis) ──
    if (action === "rates") {
      const sym = params.symbol || cfg?.active_pair || "XAUUSD";
      const tf = params.timeframe || "M15";
      const count = Math.min(Number(params.count) || 100, 500);
      const r = await bridgeCall("GET", `${robotPath}/rates?symbol=${encodeURIComponent(sym)}&timeframe=${tf}&count=${count}`);
      return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
    }

    // ── history (closed trades synced by the EA) ──
    if (action === "history") {
      const limit = Math.min(Number(params.limit) || 50, 200);
      const r = await bridgeCall("GET", `${robotPath}/history?limit=${limit}`);
      return Response.json({ ok: r.ok, status: r.status, data: { trades: Array.isArray(r.data) ? r.data : (r.data?.items || []) } });
    }

    // ── Heartbeat fallback: when /indicators is unreachable (Railway stale build),
    //    assemble a degraded snapshot from the latest heartbeat record. No EMA/RSI/ADX/ATR,
    //    but spread + symbol + risk flags keep the scanner informative. ──
    async function heartbeatFallback() {
      const r = await bridgeCall("GET", `${robotPath}/heartbeat`);
      if (!r.ok || !Array.isArray(r.data) || r.data.length === 0) return null;
      const hb = r.data[0];
      return {
        _symbol: hb.currentSymbol || cfg?.active_pair || "XAUUSD",
        _receivedAt: hb.receivedAt,
        spread: hb.currentSpread != null ? Number(hb.currentSpread) : null,
        bid: null, ask: null,
        ema20: null, ema50: null, ema200: null, adx: null, rsi: null, atr: null,
        _degraded: true,
        _risk: {
          session_allowed: hb.sessionAllowed,
          spread_filter_passed: hb.spreadFilterPassed,
          risk_status: hb.riskStatus,
          open_positions: hb.openPositionCount,
          floating_profit: hb.floatingProfit != null ? Number(hb.floatingProfit) : null,
          drawdown_pct: hb.drawdownPercent != null ? Number(hb.drawdownPercent) : null,
        },
      };
    }

    // ── indicators: raw diagnostic of the EA-published indicator snapshot (heartbeat fallback) ──
    if (action === "indicators") {
      const r = await bridgeCall("GET", `${robotPath}/indicators`);
      if (r.ok) return Response.json({ ok: true, status: r.status, data: normalizeIndicators(r.data), error: null });
      const hb = await heartbeatFallback();
      return Response.json({ ok: !!hb, status: hb ? 200 : r.status, data: hb, error: hb ? null : (r.error || "Indicator feed unavailable.") });
    }

    // ── symbols: live bid/ask/spread (heartbeat fallback) ──
    if (action === "symbols") {
      const indRes = await bridgeCall("GET", `${robotPath}/indicators`);
      const ind = (indRes.ok ? normalizeIndicators(indRes.data) : null) || {};
      if (ind.bid == null && ind.ask == null) {
        const hb = await heartbeatFallback();
        if (hb && hb.spread != null) {
          return Response.json({
            ok: true, status: 200,
            data: {
              degraded: true,
              symbols: [{
                symbol: hb._symbol,
                bid: null, ask: null,
                spread: hb.spread,
                time: hb._receivedAt,
              }],
            },
          });
        }
        return Response.json({ ok: false, status: 200, data: null, error: indRes.error || "No live quotes yet — waiting for EA heartbeat." });
      }
      // Order code reads this quote: never hand out an old or undated price.
      const fresh = checkPriceFresh({ bid: ind.bid, ask: ind.ask, receivedAt: ind._receivedAt });
      if (!fresh.ok) return Response.json({ ok: false, status: 200, data: null, error: fresh.reason });
      return Response.json({
        ok: true, status: 200,
        data: {
          symbols: [{
            symbol: ind._symbol || cfg?.active_pair || "XAUUSD",
            bid: ind.bid, ask: ind.ask,
            spread: ind.spread, time: ind._receivedAt,
          }],
        },
      });
    }

    // ── scanner_status: assemble a real scanner payload from EA indicators + account + positions ──
    if (action === "scanner_status") {
      const [indRes, acctRes, posRes, statusRes] = await Promise.all([
        bridgeCall("GET", `${robotPath}/indicators`),
        bridgeCall("GET", `${robotPath}/account`),
        bridgeCall("GET", `${robotPath}/positions`),
        bridgeCall("GET", `${robotPath}/robot/status`),
      ]);
      let ind = (indRes.ok ? normalizeIndicators(indRes.data) : null) || {};
      let degraded = false;
      if (ind.bid == null && ind.ema20 == null) {
        const hb = await heartbeatFallback();
        if (!hb) {
          return Response.json({ ok: false, status: 200, data: null, error: indRes.error || "Indicator feed unavailable — waiting for EA heartbeat." });
        }
        ind = hb; degraded = true;
      }
      const acct = acctRes.ok ? normalizeAccount(acctRes.data) : null;
      const posRows = posRes.ok ? (Array.isArray(posRes.data) ? posRes.data : (posRes.data?.positions || [])) : [];
      const positions = posRows.map(normalizePosition);
      const st = statusRes.ok ? (statusRes.data || {}) : {};

      const indicators = {
        ema_20: ind.ema20, ema_50: ind.ema50, ema_200: ind.ema200,
        adx: ind.adx, adx_14: ind.adx,
        rsi: ind.rsi, rsi_14: ind.rsi,
        atr: ind.atr, atr_14: ind.atr,
        spread_pips: ind.spread, spread: ind.spread,
        bid: ind.bid, ask: ind.ask,
        ema_slope: ind.emaSlope,
        // Red Line SMA50 M1 (EA push). Passed through so the decision engine and
        // the dashboard read the same values; null when the EA does not send them.
        sma_50_m1: ind.sma50M1,
        sma_50_m1_now: ind.sma50M1Now,
        m1_close: ind.m1Close,
        m1_bar_time: ind.m1BarTime,
      };

      const price = ind.bid ?? ind.ask;
      const ema20 = ind.ema20, ema50 = ind.ema50, ema200 = ind.ema200;
      const adx = ind.adx, rsi = ind.rsi, atr = ind.atr, spread = ind.spread;
      // The bridge returns `robot` next to `data`, not inside it.
      const robotRunning = (statusRes.raw?.robot || st.robot)?.running === true;

      // ── Degraded mode (no indicator feed): report live status without a confluence score ──
      if (degraded) {
        const hbRisk = ind._risk || {};
        const floatingPnl = acct ? (acct.profit ?? (acct.equity - acct.balance)) : (hbRisk.floating_profit ?? 0);
        const conditions = [
          "⚠ Indicator feed deploying — showing live heartbeat status (no confluence score).",
          `Robot ${robotRunning ? "ONLINE" : "OFFLINE"} — symbol ${ind._symbol || cfg?.active_pair || "XAUUSD"}.`,
          spread != null ? `Spread ${spread}pts.` : "Spread unavailable.",
          `Open positions: ${positions.length}.`,
          hbRisk.session_allowed != null ? `Session allowed: ${hbRisk.session_allowed ? "yes" : "no"}.` : "",
          hbRisk.spread_filter_passed != null ? `Spread filter: ${hbRisk.spread_filter_passed ? "passed" : "blocked"}.` : "",
          hbRisk.risk_status ? `Risk status: ${hbRisk.risk_status}.` : "",
        ].filter(Boolean);
        return Response.json({
          ok: true, status: 200,
          data: {
            scanner: {
              symbol: ind._symbol || cfg?.active_pair || "XAUUSD",
              strategy: cfg.adaptive_active_strategy || "auto",
              last_signal: "HOLD",
              signal_score: null,
              last_scan_time: ind._receivedAt || null,
              robot_running: robotRunning,
              open_positions_count: positions.length,
              indicators: { spread_pips: spread, spread, degraded: true },
              conditions,
              risk: {
                daily_pnl: Math.round(floatingPnl * 100) / 100,
                open_trades: positions.length,
                trading_allowed: false,
                block_reason: "Indicator feed deploying — confluence score unavailable.",
              },
              degraded: true,
              reason: `Live heartbeat mode — ${positions.length} open position(s), score pending indicator feed.`,
            },
          },
        });
      }

      // ── Lightweight confluence score + direction (heavy 8-pillar engine is tradeDecisionEngine) ──
      const conditions = [];
      let score = 0;
      let direction = "HOLD";

      if (ema20 != null && ema50 != null && price != null) {
        const bull = ema20 > ema50 && price > ema20 && price > ema50 && (ema200 == null || price > ema200);
        const bear = ema20 < ema50 && price < ema20 && price < ema50 && (ema200 == null || price < ema200);
        if (bull) { score += 25; direction = "BUY"; conditions.push("✓ EMA stack bullish (20>50, price above)"); }
        else if (bear) { score += 25; direction = "SELL"; conditions.push("✓ EMA stack bearish (20<50, price below)"); }
        else conditions.push("✗ EMA stack flat / entangled — no trend");
      } else conditions.push("✗ EMA data incomplete");

      if (adx != null) {
        if (adx >= 25) { score += 20; conditions.push(`✓ ADX ${adx.toFixed(0)} ≥ 25 — strong trend`); }
        else if (adx >= 20) { score += 12; conditions.push(`ADX ${adx.toFixed(0)} forming (20-25)`); }
        else conditions.push(`✗ ADX ${adx.toFixed(0)} < 20 — weak/no trend`);
      } else conditions.push("✗ ADX unavailable");

      if (rsi != null && direction !== "HOLD") {
        if (direction === "BUY" && rsi >= 50 && rsi <= 70) { score += 15; conditions.push(`✓ RSI ${rsi.toFixed(0)} in BUY zone (50-70)`); }
        else if (direction === "SELL" && rsi >= 30 && rsi <= 50) { score += 15; conditions.push(`✓ RSI ${rsi.toFixed(0)} in SELL zone (30-50)`); }
        else if (rsi > 70) conditions.push(`✗ RSI ${rsi.toFixed(0)} overbought — chasing`);
        else if (rsi < 30) conditions.push(`✗ RSI ${rsi.toFixed(0)} oversold — chasing`);
        else conditions.push(`RSI ${rsi.toFixed(0)} neutral for ${direction}`);
      } else if (rsi != null) conditions.push(`RSI ${rsi.toFixed(0)} — no direction yet`);

      if (atr != null && price != null && price > 0) {
        const ratio = atr / price;
        if (ratio >= 0.0004 && ratio <= 0.003) { score += 10; conditions.push(`✓ ATR ${(ratio*100).toFixed(3)}% — healthy volatility`); }
        else if (ratio < 0.0004) conditions.push(`✗ ATR ${(ratio*100).toFixed(3)}% — market too quiet`);
        else conditions.push(`✗ ATR ${(ratio*100).toFixed(2)}% — extreme volatility`);
      } else conditions.push("✗ ATR unavailable");

      const maxSpread = cfg.swing_max_spread_points ?? 30;
      if (spread != null) {
        if (spread <= maxSpread) { score += 5; conditions.push(`✓ Spread ${spread}pts ≤ ${maxSpread}`); }
        else conditions.push(`✗ Spread ${spread}pts > ${maxSpread} — too wide`);
      } else conditions.push("Spread unavailable");

      const utcMin = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
      const inLondon = utcMin >= 480 && utcMin < 720;
      const inNY = utcMin >= 720 && utcMin <= 1020;
      const inOverlap = utcMin >= 720 && utcMin <= 900;
      const inAsian = utcMin >= 1915 || utcMin <= 225;
      let sessScore = 0, sessName = "Off-Session";
      if (inOverlap) { sessScore = 5; sessName = "London/NY Overlap"; }
      else if (inNY) { sessScore = 4; sessName = "New York"; }
      else if (inLondon) { sessScore = 4; sessName = "London"; }
      else if (inAsian && cfg.asian_session !== false) { sessScore = 2; sessName = "Asian"; }
      else if (inAsian) conditions.push("✗ Asian session disabled");
      score += sessScore;
      if (sessScore > 0) conditions.push(`✓ ${sessName} session active`);
      else if (!inAsian) conditions.push("✗ Off-session — waiting for London/NY");

      score = Math.min(100, Math.round(score));
      const threshold = cfg.min_score_balanced ?? 75;
      const lastSignal = score >= threshold ? direction : "HOLD";

      const floatingPnl = acct ? (acct.profit ?? (acct.equity - acct.balance)) : 0;
      const risk = {
        daily_trades: 0,
        daily_pnl: Math.round(floatingPnl * 100) / 100,
        open_trades: positions.length,
        trading_allowed: robotRunning && score >= threshold,
        block_reason: !robotRunning ? "Robot paused" : (score < threshold ? `Score ${score} below ${threshold} threshold` : null),
      };

      return Response.json({
        ok: true,
        status: 200,
        data: {
          scanner: {
            symbol: ind._symbol || cfg?.active_pair || "XAUUSD",
            strategy: cfg.adaptive_active_strategy || "auto",
            last_signal: lastSignal,
            signal_score: score,
            last_scan_time: ind._receivedAt || null,
            data_received_at: ind._receivedAt || null,
            robot_running: robotRunning,
            open_positions_count: positions.length,
            indicators,
            conditions,
            risk,
            reason: robotRunning
              ? `Live EA scan — ${positions.length} open position(s), score ${score}/100.`
              : "Robot is paused — press START to begin live scanning.",
          },
        },
      });
    }

    // ── tv_feed: TradingView signal feed from the bridge server ──
    if (action === "tv_feed") {
      const [histRes, statusRes] = await Promise.all([
        bridgeCall("GET", "/tradingview/history?limit=50"),
        bridgeCall("GET", "/tradingview/status"),
      ]);
      const history = histRes.ok
        ? (Array.isArray(histRes.data) ? histRes.data : (histRes.data?.signals || histRes.data?.items || []))
        : [];
      const status = statusRes.ok ? (statusRes.data || {}) : {};
      const bridgeOnline = statusRes.ok && (status.connected === true || status.online === true);
      const today = new Date().toISOString().slice(0, 10);
      const todaySignals = history.filter((s) => {
        const ts = s.received_at || s.timestamp || s.time || s.created_at;
        return ts && String(ts).slice(0, 10) === today;
      });
      const todayAccepted = todaySignals.filter((s) => s.accepted !== false && s.status !== "rejected").length;
      const todayRejected = todaySignals.filter((s) => s.accepted === false || s.status === "rejected").length;
      return Response.json({
        ok: histRes.ok || statusRes.ok,
        status: histRes.status,
        data: {
          signals: history,
          bridge_online: bridgeOnline,
          today_total: todaySignals.length,
          today_accepted: todayAccepted,
          today_rejected: todayRejected,
          status,
        },
        error: (!histRes.ok && !statusRes.ok) ? (histRes.error || statusRes.error || "TradingView feed unavailable") : null,
      });
    }

    // ── risk_get: GET /risk — current risk limits ──
    if (action === "risk_get") {
      // The VPS server exposes risk config under /tradingview/risk (no root /risk route).
      let r = await bridgeCall("GET", "/risk").catch(() => ({ ok: false, status: 0 }));
      if (!r.ok && (r.status === 404 || r.status === 0)) r = await bridgeCall("GET", "/tradingview/risk");
      const data = r.data?.risk ?? r.data;
      return Response.json({ ok: r.ok, status: r.status, data, error: r.error || null });
    }

    // ── risk_set: POST /risk — update risk limits ──
    if (action === "risk_set") {
      // Mirror risk_get: the VPS server exposes risk config under /tradingview/risk
      // (no root /risk route), so fall back there when the root route is absent.
      let r = await bridgeCall("POST", "/risk", params);
      if (!r.ok && (r.status === 404 || r.status === 0)) r = await bridgeCall("POST", "/tradingview/risk", params);
      return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
    }

    // ── risk_status: GET /risk/status — today's risk status (killed / active / limits hit) ──
    if (action === "risk_status") {
      // The VPS server has no /risk/status route: once it answers 404, skip it
      // for the life of this isolate and go straight to the fallback.
      const r = (globalThis as any).__noRiskStatusRoute
        ? { ok: false, status: 404 }
        : await bridgeCall("GET", "/risk/status").catch(() => ({ ok: false, status: 0 }));
      if (r.status === 404) (globalThis as any).__noRiskStatusRoute = true;
      if (r.ok) return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
      // Fallback (VPS server has no /risk/status): build today's status from
      // account + positions + closed-trade history the EA already syncs.
      const [acctR, posR, histR] = await Promise.all([
        bridgeCall("GET", `${robotPath}/account`).catch(() => null),
        bridgeCall("GET", `${robotPath}/positions`).catch(() => null),
        bridgeCall("GET", `${robotPath}/history?limit=200`).catch(() => null),
      ]);
      if (!acctR?.ok) {
        return Response.json({ ok: false, status: acctR?.status ?? 502, data: null, error: acctR?.error || "Bridge unreachable" });
      }
      const acct = normalizeAccount(acctR.data) || {};
      const posRows = Array.isArray(posR?.data) ? posR.data : (posR?.data?.positions || []);
      const deals = Array.isArray(histR?.data) ? histR.data : (histR?.data?.items || []);
      const nyKey = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
      const toMs = (v) => { const n = Number(v); return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(v); };
      const today = nyKey(Date.now());
      const todays = deals.filter((t) => {
        const ms = toMs(t.closeTime ?? t.close_time ?? t.closed_at ?? t.time);
        return Number.isFinite(ms) && nyKey(ms) === today;
      });
      const realized = todays.reduce((s, t) => s + Number(t.profit ?? t.realized_pnl ?? 0), 0);
      const floating = Number(acct.profit ?? ((acct.equity ?? 0) - (acct.balance ?? 0))) || 0;
      return Response.json({
        ok: true,
        status: 200,
        data: {
          status: "active",
          killed: false,
          daily_pnl: Math.round((realized + floating) * 100) / 100,
          realized_today: Math.round(realized * 100) / 100,
          floating_pnl: Math.round(floating * 100) / 100,
          open_trades: posRows.length,
          trades_today: todays.length,
          source: "computed",
        },
        error: null,
      });
    }

    // ── risk_kill: POST /risk/kill — kill switch (close all positions, halt all trading) ──
    if (action === "risk_kill") {
      const r = await bridgeCall("POST", "/risk/kill", {});
      return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
    }

    // ── risk_resume: POST /risk/resume — resume trading after a kill ──
    if (action === "risk_resume") {
      const r = await bridgeCall("POST", "/risk/resume", {});
      return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
    }

    // ── telegram_set: POST /telegram — set Telegram chat id for notifications ──
    if (action === "telegram_set") {
      const chatId = String(params.chat_id || "").trim();
      if (!chatId) return Response.json({ error: "Missing chat_id" }, { status: 400 });
      const r = await bridgeCall("POST", "/telegram", { chat_id: chatId });
      if (r.ok && cfg.id) {
        await base44.entities.BotSettings.update(cfg.id, { telegram_chat_id: chatId }).catch(() => {});
      }
      return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
    }

    // ── telegram_test: POST /telegram/test — send a test message ──
    if (action === "telegram_test") {
      const r = await bridgeCall("POST", "/telegram/test", {});
      return Response.json({ ok: r.ok, status: r.status, data: r.data, error: r.error || null });
    }

    // ── reprovision: re-provision the user's bridge key (auto-recovery on 401 "Invalid X-Api-Key") ──
    if (action === "reprovision") {
      const provisionSecret = Deno.env.get("PROVISION_SECRET");
      if (!provisionSecret) return Response.json({ error: "PROVISION_SECRET not set" }, { status: 500 });
      const pr = await fetch(`${BASE}/provision/user`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${provisionSecret}`, "Content-Type": "application/json" },
        body: JSON.stringify({ base44_user_id: user.id, email: user.email, name: user.full_name || user.email }),
      }).catch(() => null);
      const pj = pr ? await pr.json().catch(() => ({})) : {};
      if (!pj?.success || !pj?.api_key) {
        return Response.json({ ok: false, error: pj?.message || pj?.error || "Re-provision failed" }, { status: 500 });
      }
      await base44.auth.updateMe({ mt5_api_key: pj.api_key }).catch(() => {});
      // Never return the account key to the browser.
      return Response.json({ ok: true, data: { slug: pj.slug ?? null } });
    }

    return Response.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    console.error(`[mt5Bridge] unhandled: ${err?.status || ""} ${err?.message || err}`);
    return Response.json({ error: err.message }, { status: 500 });
  }
});