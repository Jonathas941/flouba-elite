import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { resolveUserApiKey, postCommand } from '../../shared/mt5Bridge.ts';
import { setTrailingMonitor } from '../../shared/monitorSwitch.ts';

const BASE = (() => {
  let v = (Deno.env.get("FLOUBA_BACKEND_URL") || "").trim().replace(/\/+$/, "");
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  v = v.replace(/\/api$/i, "");
  return v + "/api";
})();

function buildHeaders(token, config) {
  const h = { "X-Api-Key": token || "" /* per-user key only (multi-user isolation) */, "Content-Type": "application/json" };
  return h;
}

// ── Compute EMA from an array of close prices ──
function computeEMA(closes, period) {
  if (closes.length < period) return null;
  const k = 2 / (period + 1);
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
  }
  return ema;
}

// ── Fetch HTF candles and determine trend direction via EMA ──
async function getTrendDirection(authHeaders, symbol, timeframe, emaPeriod) {
  const url = `${BASE}/rates?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&count=${emaPeriod + 20}`;
  const res = await fetch(url, { headers: authHeaders }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json().catch(() => ({}));
  const candles = j?.candles || j?.rates || j?.data || (Array.isArray(j) ? j : []);
  if (!Array.isArray(candles) || candles.length < emaPeriod) return null;
  const closes = candles.map(c => Number(c.close ?? c[4] ?? 0)).filter(c => c > 0);
  if (closes.length < emaPeriod) return null;
  const ema = computeEMA(closes, emaPeriod);
  const lastClose = closes[closes.length - 1];
  if (lastClose > ema) return "bullish";
  if (lastClose < ema) return "bearish";
  return null;
}

// ── Fetch current bid/ask for a symbol from the bridge ──
async function getCurrentPrice(authHeaders, symbol) {
  const res = await fetch(`${BASE}/symbols`, { headers: authHeaders }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json().catch(() => ({}));
  const symbols = j?.symbols || (Array.isArray(j) ? j : []);
  const symUpper = symbol.toUpperCase();
  const baseMatch = symUpper.replace(/[MS]$/i, "");
  const sym = symbols.find(s => {
    const name = (s.symbol || s.name || "").toUpperCase();
    return name === symUpper || name.startsWith(baseMatch);
  });
  if (!sym) return null;
  const bid = Number(sym.bid);
  const ask = Number(sym.ask);
  if (isNaN(bid) || isNaN(ask)) return null;
  return { bid, ask, mid: (bid + ask) / 2 };
}

// ── Candle trailing stop helpers ──
// Normalize /rates output (objects or [t,o,h,l,c] arrays) to oldest-first candles.
function parseCandles(j) {
  const raw = j?.candles || j?.rates || j?.data?.candles || j?.data?.rates || j?.data || (Array.isArray(j) ? j : []);
  if (!Array.isArray(raw)) return [];
  const out = raw.map(c => Array.isArray(c)
    ? { time: Number(c[0]), high: Number(c[2]), low: Number(c[3]), close: Number(c[4]) }
    : { time: Number(new Date(c.time ?? c.t ?? c.datetime ?? 0)) || Number(c.time) || 0, high: Number(c.high ?? c.h), low: Number(c.low ?? c.l), close: Number(c.close ?? c.c) })
    .filter(c => Number.isFinite(c.high) && Number.isFinite(c.low) && Number.isFinite(c.close) && c.high > 0 && c.low > 0);
  if (out.length > 1 && out[0].time && out[out.length - 1].time && out[0].time > out[out.length - 1].time) out.reverse();
  return out;
}

function computeATR(candles, period = 14) {
  if (candles.length < period + 1) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i], p = candles[i - 1];
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < trs.length; i++) atr = (atr * (period - 1) + trs[i]) / period;
  return atr;
}

function roundPrice(v, ref) {
  const d = ref >= 1000 ? 2 : ref >= 10 ? 3 : 5;
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

// ── Basket exit settings (one row per user) ──
async function loadBasketSettings(base44, userId) {
  const rows = await base44.asServiceRole.entities.BasketExitSettings
    .filter({ created_by_id: userId }, "-created_date", 1)
    .catch(() => []);
  const list = Array.isArray(rows) ? rows : (rows?.items || []);
  return list[0] || null;
}

/**
 * Basket target in USD. Auto mode derives it from the live balance so one
 * setting works on any account size; the result is held inside [min, max].
 */
function resolveBasketTarget(basket, balance) {
  if (!basket) return 0;
  if ((basket.basket_tp_mode || "Auto") === "Fixed") return Number(basket.basket_tp_usd) || 0;
  const pct = Number(basket.basket_tp_auto_percent ?? 2);
  const min = Number(basket.basket_tp_min_usd ?? 1);
  const max = Number(basket.basket_tp_max_usd ?? 200);
  const bal = Number(balance) || 0;
  if (!bal || !pct) return min;
  return Math.round(Math.min(max, Math.max(min, (bal * pct) / 100)) * 100) / 100;
}

async function getClosedCandles(authHeaders, symbol, timeframe, count) {
  const url = `${BASE}/rates?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&count=${count}`;
  const res = await fetch(url, { headers: authHeaders }).catch(() => null);
  if (!res?.ok) return { candles: [], error: res ? `rates HTTP ${res.status}` : "rates unreachable" };
  const j = await res.json().catch(() => ({}));
  const candles = parseCandles(j);
  // Drop the last candle: it is still forming, and a stop must only follow closed candles.
  return { candles: candles.slice(0, -1), error: null };
}

Deno.serve(async (req) => {
  try {
    const bodyText = await req.text().catch(() => "{}");
    let body = {};
    try { body = JSON.parse(bodyText); } catch { body = {}; }

    const cronSecret = Deno.env.get("CRON_SECRET");
    const secretMatch = cronSecret && (
      req.headers.get("X-Cron-Secret") === cronSecret || body.cron_secret === cronSecret
    );

    const headersReq = new Request(req.url, { method: "GET", headers: req.headers });
    const base44 = createClientFromRequest(headersReq);

    let userId = body.user_id || null;

    if (!secretMatch) {
      const isAuth = await base44.auth.isAuthenticated().catch(() => false);
      if (!isAuth) return Response.json({ error: "Unauthorized" }, { status: 401 });
      const user = await base44.auth.me().catch(() => null);
      // The scheduled workflow runs as the app owner (admin): with no explicit
      // user_id an admin run covers EVERY account. Anyone else only gets their own.
      if (user && !(user.role === "admin" && !body.user_id)) userId = user.id;
    }

    let targetSettings;
    if (userId) {
      targetSettings = await base44.asServiceRole.entities.BotSettings.filter({ created_by_id: userId }, "-created_date", 1);
    } else {
      targetSettings = await base44.asServiceRole.entities.BotSettings.list("-created_date", 500);
    }
    targetSettings = targetSettings?.items || targetSettings || [];
    // One settings row per user (the newest), the same row the webhook uses, so an
    // account with several old rows is never managed twice in one run.
    {
      const seen = new Set();
      targetSettings = [...targetSettings]
        .sort((a, b) => String(b.created_date || "").localeCompare(String(a.created_date || "")))
        .filter(c => (seen.has(c.created_by_id) ? false : (seen.add(c.created_by_id), true)));
    }

    const allUsers = await base44.asServiceRole.entities.User.list();
    const userMap = new Map(allUsers.map(u => [u.id, u]));

    const results = [];
    // Credit saver: count accounts whose positions were fetched and came back empty.
    let fetchedAccounts = 0;
    let flatAccounts = 0;

    for (const config of targetSettings) {
      if (!config.mt5_account || !config.mt5_password || !config.mt5_server) {
        results.push({ user: config.created_by_id, skipped: "No MT5 credentials" });
        continue;
      }

      const basket = await loadBasketSettings(base44, config.created_by_id);

      // Only process if pyramiding, trailing TP, the candle trailing stop or the basket exit is enabled
      if (!config.pyramiding_enabled && !config.trailing_tp_enabled && !config.candle_trail_enabled && !basket?.enabled) {
        results.push({ user: config.created_by_id, skipped: "Pyramiding, trailing TP, candle trailing and basket exit all disabled" });
        continue;
      }

      const userData = userMap.get(config.created_by_id);
      const jwt = await resolveUserApiKey(base44, config.created_by_id); // owner's own bridge key
      if (!jwt) {
        results.push({ user: config.created_by_id, skipped: "No bridge token" });
        continue;
      }

      const authHeaders = buildHeaders(jwt, config);
      const symbol = config.active_pair || "XAUUSD";
      const symUpper = symbol.toUpperCase();
      const baseMatch = symUpper.replace(/[MS]$/i, "");

      // Fetch positions and account
      const [posRes, acctRes] = await Promise.all([
        fetch(`${BASE}/positions`, { headers: authHeaders }).catch(() => null),
        fetch(`${BASE}/account`, { headers: authHeaders }).catch(() => null),
      ]);

      const posJson = posRes?.ok ? await posRes.json().catch(() => ({})) : {};
      const acctJson = acctRes?.ok ? await acctRes.json().catch(() => ({})) : {};

      const allPositions = posJson?.positions ?? posJson?.data?.positions ?? [];
      const balance = Number(acctJson?.balance ?? acctJson?.data?.balance ?? 0);
      const equity = Number(acctJson?.equity ?? acctJson?.data?.equity ?? 0);
      if (posRes?.ok) {
        fetchedAccounts++;
        if (Array.isArray(allPositions) && allPositions.length === 0) flatAccounts++;
      }

      // ═══════════════════════════════════════════════════════════════
      // BASKET EQUITY TAKE PROFIT — every open position closes together once the
      // basket's combined floating profit reaches the target. Runs before the
      // per-symbol work because it is an account-wide exit.
      // ═══════════════════════════════════════════════════════════════
      if (basket?.enabled && Array.isArray(allPositions) && allPositions.length > 0) {
        const summed = allPositions.reduce((sum, p) => sum + Number(p.profit ?? p.pnl ?? 0), 0);
        const basketFloating = summed !== 0 ? summed : (equity - balance);
        const basketTarget = resolveBasketTarget(basket, balance);
        if (basketTarget > 0 && basketFloating >= basketTarget) {
          const idem = `basket-${config.mt5_account}-${Date.now()}`;
          const closeRes = await postCommand(String(config.mt5_account), { action: "close_all" }, idem, jwt, "trailingTpMonitor", null);
          const closed = closeRes?.ok === true;
          await base44.asServiceRole.entities.Notification.create({
            type: "trade",
            title: closed ? "Basket Closed — Target Reached" : "Basket Close Failed",
            message: `${allPositions.length} position(s) • floating ${basketFloating >= 0 ? "+" : "-"}$${Math.abs(basketFloating).toFixed(2)} • target $${basketTarget.toFixed(2)}`,
            category: closed ? "success" : "danger",
            read: false,
            meta: {
              event_type: "basket_close",
              floating: Math.round(basketFloating * 100) / 100,
              target: basketTarget,
              positions: allPositions.length,
            },
            created_by_id: config.created_by_id,
          }).catch(() => {});
          results.push({
            user: config.created_by_id,
            login: config.mt5_account,
            positions: allPositions.length,
            basket: {
              mode: basket.basket_tp_mode || "Auto",
              floating: Math.round(basketFloating * 100) / 100,
              target: basketTarget,
              close_sent: closed,
            },
            actions: [closed
              ? `BASKET CLOSE: floating $${Math.round(basketFloating * 100) / 100} reached target $${basketTarget} — close-all sent for ${allPositions.length} position(s)`
              : `BASKET CLOSE FAILED: ${closeRes?.error || "bridge did not confirm"}`],
          });
          continue;
        }
      }

      // Filter to positions matching our symbol (XAUUSD, XAUUSDm, etc.)
      const symbolPositions = allPositions.filter(p => {
        const psym = String(p.symbol || "").toUpperCase();
        return psym === symUpper || psym.startsWith(baseMatch);
      });

      if (symbolPositions.length === 0) {
        results.push({
          user: config.created_by_id,
          login: config.mt5_account,
          symbol,
          positions: 0,
          actions: ["No open positions for symbol — nothing to pyramid or trail"],
        });
        continue;
      }

      // Determine position direction (all should be same for pyramiding)
      const firstPosType = String(symbolPositions[0].type || symbolPositions[0].direction || "").toLowerCase();
      const isBuy = firstPosType.includes("buy") || firstPosType === "0";
      const isSell = firstPosType.includes("sell") || firstPosType === "1";
      const direction = isBuy ? "buy" : (isSell ? "sell" : null);

      if (!direction) {
        results.push({ user: config.created_by_id, skipped: "Cannot determine position direction" });
        continue;
      }

      // Get current price
      const priceInfo = await getCurrentPrice(authHeaders, symbol);
      const currentPrice = priceInfo?.mid ?? Number(symbolPositions[0].current_price ?? symbolPositions[0].price_current ?? 0);

      if (!currentPrice) {
        results.push({ user: config.created_by_id, skipped: "No current price available" });
        continue;
      }

      const actions = [];
      let pyramidingAction = null;
      let trailingAction = null;

      // ═══════════════════════════════════════════════════════════════
      // PHASE II: POSITION ACCUMULATION (PYRAMIDING / SCALE-INS)
      // ═══════════════════════════════════════════════════════════════
      if (config.pyramiding_enabled) {
        const maxLayers = config.pyramiding_max_layers ?? 5;
        const stepUsd = config.pyramiding_step_usd ?? 2.0;
        const pyrLot = config.pyramiding_lot_size ?? 0.01;

        if (symbolPositions.length < maxLayers) {
          // The most recent entry is the one closest to current price in the favorable direction.
          // For BUY: highest entry price = most recent (price went up to trigger scale-in).
          // For SELL: lowest entry price = most recent (price went down to trigger scale-in).
          const lastEntryPrice = isBuy
            ? Math.max(...symbolPositions.map(p => Number(p.open_price ?? p.price_open ?? 0)))
            : Math.min(...symbolPositions.map(p => Number(p.open_price ?? p.price_open ?? 0)));

          // Measure favorable distance from last entry
          const favorableDistance = isBuy
            ? (currentPrice - lastEntryPrice)
            : (lastEntryPrice - currentPrice);

          if (favorableDistance >= stepUsd) {
            // Check HTF trend confirmation if required
            let trendValid = true;
            if (config.pyramiding_require_trend) {
              const trendTf = config.pyramiding_trend_timeframe || "H1";
              const trendEma = config.pyramiding_trend_ema_period || 200;
              const trend = await getTrendDirection(authHeaders, symbol, trendTf, trendEma);
              if (trend === null) {
                trendValid = false;
                actions.push("PYRAMID SKIPPED: could not confirm HTF trend");
              } else if (isBuy && trend !== "bullish") {
                trendValid = false;
                actions.push(`PYRAMID SKIPPED: HTF trend is ${trend}, not bullish`);
              } else if (isSell && trend !== "bearish") {
                trendValid = false;
                actions.push(`PYRAMID SKIPPED: HTF trend is ${trend}, not bearish`);
              }
            }

            if (trendValid) {
              // Execute scale-in entry — route through the shared payload builder.
              // Uses the existing position's SL and the first position's TP as
              // the strategy's actual absolute SL/TP prices.
              const tradeAction = isBuy ? "buy" : "sell";
              const firstPos = symbolPositions[0];
              const posSl = Number(firstPos?.sl ?? firstPos?.stop_loss ?? 0);
              const posTp = Number(firstPos?.tp ?? firstPos?.take_profit ?? 0);
              const pyrIdemKey = `pyr-${tradeAction}-${config.mt5_account}-${symbol}-${Date.now()}`;
              const tradeRes = await postCommand(String(config.mt5_account), {
                action: tradeAction,
                symbol,
                lot: pyrLot,
                sl: posSl,
                tp: posTp,
              }, pyrIdemKey, jwt, "trailingTpMonitor", null);

              const tradeJson = tradeRes?.data || {};
              const tradeSuccess = tradeRes?.ok === true;

              pyramidingAction = {
                action: "scale_in",
                direction: tradeAction,
                lot_size: pyrLot,
                trigger_price: currentPrice,
                last_entry: lastEntryPrice,
                favorable_distance: Math.round(favorableDistance * 100) / 100,
                layers_before: symbolPositions.length,
                layers_after: symbolPositions.length + 1,
                max_layers: maxLayers,
                sent: tradeSuccess,
                bridge_response: tradeJson?.message || tradeJson?.error || (tradeRes ? `HTTP ${tradeRes.status}` : "no response"),
              };
              actions.push(`PYRAMID: ${tradeAction} ${pyrLot} lot at ~${currentPrice} (layer ${symbolPositions.length + 1}/${maxLayers})`);
            }
          } else {
            actions.push(`PYRAMID WAIT: favorable distance $${Math.round(favorableDistance * 100) / 100} < step $${stepUsd}`);
          }
        } else {
          actions.push(`PYRAMID MAX: ${symbolPositions.length}/${maxLayers} layers reached`);
        }
      }

      // ═══════════════════════════════════════════════════════════════
      // PHASE III: DYNAMIC PROFIT SECURING (TRAILING TP)
      // ═══════════════════════════════════════════════════════════════
      // Re-fetch positions if we just pyramided (new position added)
      let activePositions = symbolPositions;
      if (pyramidingAction?.sent) {
        const newPosRes = await fetch(`${BASE}/positions`, { headers: authHeaders }).catch(() => null);
        const newPosJson = newPosRes?.ok ? await newPosRes.json().catch(() => ({})) : {};
        const newAllPositions = newPosJson?.positions ?? newPosJson?.data?.positions ?? [];
        activePositions = newAllPositions.filter(p => {
          const psym = String(p.symbol || "").toUpperCase();
          return psym === symUpper || psym.startsWith(baseMatch);
        });
      }

      // ═══════════════════════════════════════════════════════════════
      // CANDLE TRAILING STOP — once a position is in profit, its SL follows the
      // closed candles (behind the last N lows/highs plus an ATR buffer). The SL
      // only ever moves in the trade's favor. Once it locks in profit the TP can
      // be removed so the trade stays open until the trailing SL closes it.
      // ═══════════════════════════════════════════════════════════════
      let candleTrailAction = null;
      if (config.candle_trail_enabled && activePositions.length > 0) {
        const tf = config.candle_trail_timeframe || "M5";
        const lookback = Math.max(1, Math.round(config.candle_trail_lookback ?? 3));
        const atrBuffer = Math.max(0, config.candle_trail_atr_buffer ?? 0.5);
        const removeTp = config.candle_trail_remove_tp !== false;
        const { candles, error: ratesErr } = await getClosedCandles(authHeaders, symbol, tf, Math.max(40, lookback + 20));
        const atr = computeATR(candles, 14);
        const mods = [];
        if (!atr || candles.length < lookback) {
          actions.push(`CANDLE TRAIL SKIPPED: no ${tf} candle data (${ratesErr || `${candles.length} candles`}) — SL left unchanged`);
        } else {
          const recent = candles.slice(-lookback);
          const minStep = atr * 0.1;   // ignore tiny moves so the broker isn't spammed
          const minGap = atr * 0.3;    // never place the SL right on top of price
          for (const pos of activePositions) {
            const ticket = pos.ticket || pos.id;
            const entry = Number(pos.open_price ?? pos.price_open ?? 0);
            const curSL = Number(pos.sl ?? pos.stop_loss ?? 0);
            const curTP = Number(pos.tp ?? pos.take_profit ?? 0);
            const pType = String(pos.type || pos.direction || "").toLowerCase();
            const pBuy = pType.includes("buy") || pType === "0";
            if (!ticket || !entry) continue;
            // Exit-side price: BUY closes at bid, SELL closes at ask.
            const px = pBuy ? (priceInfo?.bid ?? currentPrice) : (priceInfo?.ask ?? currentPrice);
            const inProfit = pBuy ? px > entry : px < entry;
            if (!inProfit) { mods.push({ ticket, skipped: "not in profit" }); continue; }

            let candidate = pBuy
              ? Math.min(...recent.map(c => c.low)) - atrBuffer * atr
              : Math.max(...recent.map(c => c.high)) + atrBuffer * atr;
            candidate = roundPrice(candidate, entry);

            const tooClose = pBuy ? candidate > px - minGap : candidate < px + minGap;
            const improves = curSL === 0 || (pBuy ? candidate >= curSL + minStep : candidate <= curSL - minStep);
            const newSL = (!tooClose && improves) ? candidate : curSL;
            const locked = newSL !== 0 && (pBuy ? newSL >= entry : newSL <= entry);
            const newTP = (removeTp && locked) ? 0 : curTP;

            if (newSL === curSL && newTP === curTP) {
              mods.push({ ticket, skipped: tooClose ? "candle stop too close to price" : "SL already at or past candle stop", sl: curSL, candidate });
              continue;
            }

            const modRes = await fetch(`${BASE}/trade/modify`, {
              method: "POST",
              headers: authHeaders,
              body: JSON.stringify({ ticket: Number(ticket), sl: newSL, tp: newTP }),
            }).catch(() => null);
            const modJson = modRes ? await modRes.json().catch(() => ({})) : {};
            const ok = !!modRes?.ok && modJson?.success !== false;
            mods.push({ ticket, old_sl: curSL, new_sl: newSL, old_tp: curTP, new_tp: newTP, locked_profit: locked, sent: ok, error: ok ? null : (modJson?.error?.message || modJson?.error || modJson?.message || (modRes ? `HTTP ${modRes.status}` : "no response")) });
            actions.push(`CANDLE TRAIL #${ticket}: SL ${curSL} → ${newSL}${newTP !== curTP ? `, TP ${curTP} → ${newTP === 0 ? "none (let it run)" : newTP}` : ""}${ok ? "" : " — FAILED"}`);
          }
        }
        candleTrailAction = { timeframe: tf, lookback, atr_buffer: atrBuffer, atr: atr ? Math.round(atr * 100) / 100 : null, remove_tp: removeTp, positions: mods };
      }

      // The trailing TP pushes the TP ahead of price, which fights the candle
      // trailing stop (that one removes the TP), so only one of them runs.
      if (config.trailing_tp_enabled && !config.candle_trail_enabled && activePositions.length > 0) {
        const triggerUsd = config.trailing_trigger_usd ?? 2.0;
        const tpDistance = config.trailing_tp_distance_usd ?? 1.5;

        // Calculate total floating P/L from positions
        const totalFloating = activePositions.reduce((sum, p) => sum + Number(p.profit ?? p.pnl ?? 0), 0);
        // Fallback to equity - balance if position profit is unavailable
        const floatingPnl = totalFloating !== 0 ? totalFloating : (equity - balance);

        if (floatingPnl >= triggerUsd) {
          // ── PROGRESSIVE TIGHTENING: trail closer as profit grows to capture more ──
          // Distance shrinks from tpDistance (at trigger) down to minDistance as
          // profit doubles beyond the trigger, locking in more of the trend.
          let effectiveDistance = tpDistance;
          const tightenEnabled = config.trailing_tp_tighten_enabled !== false;
          if (tightenEnabled) {
            const minDistance = config.trailing_tp_min_distance_usd ?? 0.3;
            const profitBeyondTrigger = floatingPnl - triggerUsd;
            const tightenRange = triggerUsd * 2; // fully tight at 3× trigger profit
            const tightenPct = Math.min(1, Math.max(0, profitBeyondTrigger / tightenRange));
            effectiveDistance = tpDistance - (tpDistance - minDistance) * tightenPct;
          }

          // ── DYNAMIC MODE: trail TP ahead of current price ──
          const newGlobalTP = isBuy
            ? Math.round((currentPrice + effectiveDistance) * 100) / 100
            : Math.round((currentPrice - effectiveDistance) * 100) / 100;

          // Find positions whose current TP is worse than the new global TP
          const positionsToModify = activePositions.filter(p => {
            const currentTP = Number(p.tp ?? p.take_profit ?? 0);
            if (currentTP === 0) return true; // no TP set yet
            return isBuy ? (newGlobalTP > currentTP) : (newGlobalTP < currentTP);
          });

          if (positionsToModify.length > 0) {
            // Modify all positions to the new consolidated global TP
            const modifications = [];
            for (const pos of positionsToModify) {
              const ticket = pos.ticket || pos.id;
              const currentSL = Number(pos.sl ?? pos.stop_loss ?? 0);
              if (!ticket) continue;

              const modRes = await fetch(`${BASE}/trade/modify`, {
                method: "POST",
                headers: authHeaders,
                body: JSON.stringify({
                  ticket: Number(ticket),
                  sl: currentSL,
                  tp: newGlobalTP,
                }),
              }).catch(() => null);

              const modJson = modRes?.ok ? await modRes.json().catch(() => ({})) : {};
              const modSuccess = modJson?.success === true || modRes?.ok;
              modifications.push({
                ticket,
                old_tp: Number(pos.tp ?? pos.take_profit ?? 0),
                new_tp: newGlobalTP,
                sent: modSuccess,
              });
            }

            trailingAction = {
              mode: "dynamic",
              floating_pnl: Math.round(floatingPnl * 100) / 100,
              trigger: triggerUsd,
              current_price: currentPrice,
              new_global_tp: newGlobalTP,
              tp_distance: effectiveDistance,
              tp_distance_base: tpDistance,
              tighten_enabled: tightenEnabled,
              positions_modified: modifications.length,
              modifications,
            };
            actions.push(`TRAILING TP (DYNAMIC): set global TP=${newGlobalTP} on ${modifications.length} positions (floating P/L $${Math.round(floatingPnl * 100) / 100}, distance $${Math.round(effectiveDistance * 100) / 100})`);
          } else {
            actions.push(`TRAILING TP (DYNAMIC): all positions already at or beyond TP=${newGlobalTP}`);
          }
        } else {
          actions.push(`TRAILING TP (STATIC): floating P/L $${Math.round(floatingPnl * 100) / 100} < trigger $${triggerUsd}`);
        }
      }

      results.push({
        user: config.created_by_id,
        login: config.mt5_account,
        symbol,
        positions: activePositions.length,
        direction,
        current_price: currentPrice,
        pyramiding: pyramidingAction,
        trailing_tp: trailingAction,
        candle_trail: candleTrailAction,
        actions,
      });
    }

    // No open trade on any checked account (confirmed by the bridge, not just a
    // failed call) -> switch the scheduled workflow off. The next entry order
    // switches it back on (see shared/mt5Bridge.ts postCommand).
    let monitorSwitch = null;
    // Only a run that covered EVERY user may switch it off: a single-user run
    // (manual call / user_id) seeing a flat account says nothing about the others.
    if (!userId && fetchedAccounts > 0 && flatAccounts === fetchedAccounts) {
      monitorSwitch = await setTrailingMonitor(false);
    }

    console.log(`[trailingTpMonitor] scope=${userId ? "single-user" : "all"} fetched=${fetchedAccounts} flat=${flatAccounts} switch=${JSON.stringify(monitorSwitch)} results=${JSON.stringify(results.map(r => ({ skipped: r.skipped, positions: r.positions })))}`);
    return Response.json({
      ok: true,
      monitor_switch: monitorSwitch,
      usersChecked: results.length,
      results,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
});