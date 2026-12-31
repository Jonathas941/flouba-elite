import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { clamp, num, sessionInfo } from '../../shared/tradingUtils.ts';
import { clampRiskPercentage, loadDdt, resolveRiskPolicy, contractSizeFor, BRIDGE_RISK_CAP_PCT } from '../../shared/riskPolicy.ts';
import { getTodayClosedTrades, resolveUserApiKey } from '../../shared/mt5Bridge.ts';
import { checkPriceFresh } from '../../shared/priceFreshness.ts';

function nyDateKey(value) {
  const d = new Date(value); // closed_at arrives as an ISO string
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((x) => x.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function consecutiveLossesCount(closedTrades) {
  const desc = (closedTrades || [])
    .filter((t) => t.closed_at)
    // Same-second closes: count the loss first (the stricter reading).
    .sort((a, b) => new Date(b.closed_at) - new Date(a.closed_at) || (a.profit ?? 0) - (b.profit ?? 0));
  let n = 0;
  for (const t of desc) { if ((t.profit ?? 0) < 0) n++; else break; }
  return n;
}

// ── Pillar 1: Market Structure (AI-Enhanced SMC Analysis) ─────────────────
// Combines EA-provided boolean flags with LLM-powered Smart Money Concepts
// analysis (BOS, CHOCH, liquidity sweep, FVG, market bias) for deeper accuracy.
async function checkStructure(ind, regime, dir, cfg, base44Client) {
  // EA-provided structure flags (AI SMC analysis removed — external server handles it)
  const ai = {
    bos: ind?.bos === true || ind?.break_of_structure === true,
    choch: ind?.choch === true || ind?.change_of_character === true,
    liquidity_sweep: ind?.liquidity_sweep === true || ind?.sweep === true,
    sweep_dir: ind?.sweep_dir || ind?.sweep_direction || null,
    fvg_detected: false,
    market_bias: dir === "Bullish" ? "bullish" : dir === "Bearish" ? "bearish" : "neutral",
    confidence: 50,
    key_levels: null,
    reasoning: null,
    setup_quality: "None",
  };

  const bos = ai.bos || ind?.bos === true || ind?.break_of_structure === true;
  const choch = ai.choch || ind?.choch === true || ind?.change_of_character === true;
  const sweep = ai.liquidity_sweep || ind?.liquidity_sweep === true || ind?.sweep === true;
  const bias = ai.market_bias;
  const confidence = ai.confidence ?? 50;

  // A+ or A grade setups pass with high score
  if (ai.setup_quality === "A+" || ai.setup_quality === "A") {
    let s = 90;
    if (bos && bias !== "neutral") s = 95;
    return {
      pass: true,
      score: s,
      reason: `AI SMC: ${ai.setup_quality} setup — ${bias} bias, BOS:${bos}, CHOCH:${choch}, sweep:${sweep}. ${ai.reasoning || ""}`.trim(),
      ai,
    };
  }

  if (regime === "Trending" && (bos || dir === "Bullish" || dir === "Bearish") && confidence >= 60) {
    return {
      pass: true,
      score: clamp(80 + (confidence - 60) * 0.25, 0, 95),
      reason: `AI SMC: Break of Structure — ${bias} trend confirmed (conf ${confidence}/100).`,
      ai,
    };
  }
  if (regime === "Liquidity Sweep" && (sweep || choch) && confidence >= 55) {
    return {
      pass: true,
      score: clamp(75 + (confidence - 55) * 0.25, 0, 90),
      reason: `AI SMC: Liquidity sweep + CHOCH — reversal setup forming (conf ${confidence}/100). ${ai.reasoning || ""}`.trim(),
      ai,
    };
  }
  if (regime === "Range") {
    return {
      pass: true,
      score: 25,
      reason: `AI SMC: Market in range — no clear directional structure (bias: ${bias}) (informational).`,
      ai,
    };
  }
  return {
    pass: false,
    score: 30,
    reason: `AI SMC: Market structure unclear — no confirmed BOS or CHOCH (conf ${confidence}/100).`,
    ai,
  };
}

// ── Pillar 2: Trend Alignment ─────────────────────────────────────────────
// BUY: Price above EMA 20 AND EMA 50, EMA 20 above EMA 50
// SELL: Price below EMA 20 AND EMA 50, EMA 20 below EMA 50
function checkTrend(ind, price, cfg) {
  const scalping = cfg.scalping_mode_enabled === true;
  // Scalping mode: EMA 9 + EMA 20 (fast stack)
  const emaFast = scalping
    ? num(ind?.ema_9 ?? ind?.ema_5 ?? ind?.ema_6)
    : num(ind?.ema_20 ?? ind?.ema20);
  const emaSlow = scalping
    ? num(ind?.ema_20 ?? ind?.ema20)
    : num(ind?.ema_50 ?? ind?.ema50);
  const ema200 = num(ind?.ema_200 ?? ind?.ema200);
  const vwap = scalping ? num(ind?.vwap) : null;
  const slope = num(ind?.ema_slope ?? ind?.slope);

  if (emaFast == null || emaSlow == null) {
    return { pass: false, score: 20, reason: "Trend data unavailable — cannot confirm direction.", direction: null, emaFast, emaSlow };
  }

  // Price must be above/below BOTH EMAs
  const priceAbove = price != null && price > emaFast && price > emaSlow;
  const priceBelow = price != null && price < emaFast && price < emaSlow;

  const bull = emaFast > emaSlow && priceAbove && (ema200 == null || emaFast > ema200) && (slope == null || slope > 0) && (vwap == null || price > vwap);
  const bear = emaFast < emaSlow && priceBelow && (ema200 == null || emaFast < ema200) && (slope == null || slope < 0) && (vwap == null || price < vwap);

  if (bull) {
    let s = 80;
    if (ema200 != null && emaFast > ema200) s += 10;
    if (slope != null && slope > 0) s += 5;
    if (vwap != null && price > vwap) s += 5;
    const label = scalping ? "EMA 9 > 20, price above both, VWAP confirms" : "Price above EMA 20 & 50, EMA 20 > 50";
    return { pass: true, score: clamp(s, 0, 100), reason: `Bullish trend — ${label}.`, direction: "BUY", emaFast, emaSlow };
  }
  if (bear) {
    let s = 80;
    if (ema200 != null && emaFast < ema200) s += 10;
    if (slope != null && slope < 0) s += 5;
    if (vwap != null && price < vwap) s += 5;
    const label = scalping ? "EMA 9 < 20, price below both, VWAP confirms" : "Price below EMA 20 & 50, EMA 20 < 50";
    return { pass: true, score: clamp(s, 0, 100), reason: `Bearish trend — ${label}.`, direction: "SELL", emaFast, emaSlow };
  }
  const reason = emaFast === emaSlow
    ? "EMAs flat — no trend direction."
    : (emaFast > emaSlow && !priceAbove)
      ? "EMA stack bullish but price not above both EMAs — waiting for price to reclaim."
      : (emaFast < emaSlow && !priceBelow)
        ? "EMA stack bearish but price not below both EMAs — waiting for price to break down."
        : "EMAs entangled — no sustained trend alignment.";
  return { pass: false, score: 30, reason, direction: null, emaFast, emaSlow };
}

// ── Pillar 2b: Pullback to EMA 20 / Support / Resistance ──────────────────
// BUY: Price pulls back near EMA 20 (support)
// SELL: Price pulls back near EMA 20 (resistance)
function checkPullback(ind, price, direction, cfg) {
  const scalping = cfg.scalping_mode_enabled === true;
  const emaRef = scalping
    ? num(ind?.ema_20 ?? ind?.ema20)
    : num(ind?.ema_20 ?? ind?.ema20);
  const atr = num(ind?.atr_14 ?? ind?.atr14);
  if (emaRef == null || price == null) {
    return { pass: true, score: 30, reason: "Pullback: EMA 20 or price unavailable — proximity not measured (informational)." };
  }
  const maxDistMult = cfg.trend_pullback_atr_mult ?? 0.5;
  // If ATR unavailable, use 0.1% of price as fallback distance
  const maxDist = atr != null ? atr * maxDistMult : price * 0.001;
  const distance = Math.abs(price - emaRef);
  if (distance <= maxDist) {
    return { pass: true, score: 85, reason: `Pullback to EMA 20 (${distance.toFixed(5)} ≤ ${maxDist.toFixed(5)} ATR×${maxDistMult}) — ${direction === "BUY" ? "support" : "resistance"} entry zone.` };
  }
  // Price beyond EMA in trend direction = extended (chasing), not a pullback
  const extended = direction === "BUY" ? price > emaRef + maxDist : price < emaRef - maxDist;
  if (extended) {
    return { pass: true, score: 40, reason: `Price extended ${(distance / (atr || 1)).toFixed(1)}× ATR from EMA 20 (informational — entry allowed).` };
  }
  return { pass: true, score: 55, reason: `Price ${distance.toFixed(5)} from EMA 20 — outside the pullback zone (informational).` };
}

// ── Pillar 3: Liquidity ───────────────────────────────────────────────────
function checkLiquidity(ind, regime) {
  const sweep = ind?.liquidity_sweep === true || ind?.sweep === true;
  const sweepDir = ind?.sweep_dir || ind?.sweep_direction;
  if (sweep) {
    return { pass: true, score: 85, reason: `Liquidity sweep detected (${sweepDir || "unconfirmed direction"}) — stop hunt likely complete.`, sweepDir };
  }
  if (regime === "Trending") {
    return { pass: true, score: 60, reason: "No active sweep, but trend regime — liquidity flowing in trend direction." };
  }
  return { pass: false, score: 35, reason: "No liquidity sweep detected — waiting for stop hunt before entry." };
}

// ── Pillar 4a: ADX Trend Strength (15 pts) ────────────────────────────────
// ADX ≥ 25 = strong trend (full points); 20-25 = moderate; < 20 = no trade
function checkAdxStrength(ind, cfg) {
  const adx = num(ind?.adx);
  const threshold = cfg.trend_adx_threshold ?? 25;
  if (adx == null) {
    return { pass: true, score: 50, reason: "ADX unavailable — scoring at neutral strength." };
  }
  if (adx < 20) {
    // Informational only: a weak trend lowers the score but never blocks the trade.
    return { pass: true, score: 15, reason: `ADX ${adx.toFixed(1)} < 20 — weak trend (informational, entry allowed).` };
  }
  // Score scales: 20→40, 25→75, 30→95, 35+→100
  let s;
  if (adx >= 35) s = 100;
  else if (adx >= 30) s = 95;
  else if (adx >= threshold) s = 75 + clamp((adx - threshold) * 4, 0, 20);
  else s = 40 + clamp((adx - 20) * 7, 0, 35);
  const strong = adx >= threshold;
  return { pass: true, score: Math.round(s), reason: `ADX ${adx.toFixed(0)} ${strong ? "≥" : "<"} ${threshold} — ${strong ? "trend strength confirmed." : "trend forming, not yet strong."}` };
}

// ── Pillar 4b: RSI Momentum (10 pts, direction-aware) ────────────────────
// BUY: RSI 50-70 (momentum up, not overbought)
// SELL: RSI 30-50 (momentum down, not oversold)
function checkRsiMomentum(ind, direction, cfg) {
  const rsi = num(ind?.rsi ?? ind?.rsi_14 ?? (cfg.scalping_mode_enabled ? ind?.rsi_7 : ind?.rsi_14));
  if (rsi == null) {
    return { pass: true, score: 50, reason: "RSI unavailable — neutral momentum score." };
  }
  const buyLow = cfg.trend_rsi_buy_low ?? 50;
  const buyHigh = cfg.trend_rsi_buy_high ?? 70;
  const sellLow = cfg.trend_rsi_sell_low ?? 30;
  const sellHigh = cfg.trend_rsi_sell_high ?? 50;

  if (direction === "BUY") {
    if (rsi > buyHigh) return { pass: false, score: 20, reason: `RSI ${rsi.toFixed(0)} > ${buyHigh} overbought — chasing entry. Professional waits for pullback.` };
    if (rsi < buyLow) return { pass: false, score: 35, reason: `RSI ${rsi.toFixed(0)} < ${buyLow} — momentum too weak for BUY.` };
    let s = 70 + clamp((rsi - buyLow) * 1.5, 0, 30); // 50→70, 70→100
    return { pass: true, score: Math.round(s), reason: `RSI ${rsi.toFixed(0)} in BUY momentum zone (${buyLow}-${buyHigh}).` };
  }
  if (direction === "SELL") {
    if (rsi < sellLow) return { pass: false, score: 20, reason: `RSI ${rsi.toFixed(0)} < ${sellLow} oversold — chasing entry. Professional waits for pullback.` };
    if (rsi > sellHigh) return { pass: false, score: 35, reason: `RSI ${rsi.toFixed(0)} > ${sellHigh} — momentum too weak for SELL.` };
    let s = 70 + clamp((sellHigh - rsi) * 1.5, 0, 30); // 50→70, 30→100
    return { pass: true, score: Math.round(s), reason: `RSI ${rsi.toFixed(0)} in SELL momentum zone (${sellLow}-${sellHigh}).` };
  }
  // No direction
  if (rsi > 75 || rsi < 25) return { pass: false, score: 25, reason: `RSI ${rsi.toFixed(0)} extreme — exhaustion risk.` };
  return { pass: true, score: 50, reason: `RSI ${rsi.toFixed(0)} neutral.` };
}

// ── Pillar 5: Volatility ──────────────────────────────────────────────────
function checkVolatility(ind, price, cfg) {
  const atr = num(ind?.atr_14 ?? ind?.atr14);
  if (atr == null || price == null || price <= 0) {
    return { pass: false, score: 20, reason: "ATR unavailable — cannot assess volatility." };
  }
  const ratio = atr / price;
  // Too low = dead market (no movement), too high = dangerous (SL too wide)
  if (ratio < 0.0003) {
    return { pass: false, score: 25, reason: `ATR/Price ${(ratio * 100).toFixed(3)}% — market dead. No volatility to trade.` };
  }
  if (ratio > 0.005) {
    return { pass: false, score: 30, reason: `ATR/Price ${(ratio * 100).toFixed(2)}% — extreme volatility. Risk too high.` };
  }
  let s = 70;
  if (ratio >= 0.0006 && ratio <= 0.002) s = 90; // Sweet spot
  else if (ratio >= 0.0004 && ratio <= 0.003) s = 75;
  return { pass: true, score: s, reason: `ATR healthy (${(ratio * 100).toFixed(3)}% of price) — volatility in tradeable range.`, atr };
}

// ── Pillar 6: Spread ──────────────────────────────────────────────────────
function checkSpread(spread, slPoints, cfg) {
  const maxSpread = cfg.swing_max_spread_points ?? 30;
  if (spread == null) {
    return { pass: false, score: 20, reason: "Spread data unavailable — cannot assess cost." };
  }
  if (spread > maxSpread) {
    return { pass: false, score: 15, reason: `Spread ${spread}pts exceeds max ${maxSpread}pts — entry cost too high.` };
  }
  // Spread should be small relative to SL (if SL known)
  if (slPoints != null && slPoints > 0) {
    const spreadPctOfSl = (spread / slPoints) * 100;
    const maxPct = cfg.lsr3r_max_spread_pct_of_sl ?? 12;
    if (spreadPctOfSl > maxPct) {
      return { pass: false, score: 35, reason: `Spread is ${spreadPctOfSl.toFixed(1)}% of SL — too costly relative to risk.` };
    }
  }
  let s = 60 + clamp((1 - spread / maxSpread) * 30, 0, 30);
  return { pass: true, score: s, reason: `Spread ${spread}pts within limit — entry cost acceptable.` };
}

// ── Pillar 7: Risk / Capital Protection ───────────────────────────────────
function checkRisk(args) {
  const { balance, equity, dailyPnL, consecLosses, cfg, positions, tradesToday, dailyTargetReached, globalCooldownActive } = args;
  const isBasic = (cfg.bot_mentality || "Premium") === "Basic";
  const reasons = [];

  // Effective limits, with DynamicDailyTargetSettings acting as the HARD CEILING.
  // Falls back to BotSettings-only behaviour if no policy was supplied.
  const policy = args.policy || null;

  // 7a. Equity Guard — hard stop
  if (cfg.equity_guard_enabled !== false && balance > 0) {
    const minEqPct = cfg.equity_guard_min_equity_pct ?? 50;
    const eqPct = (equity / balance) * 100;
    if (eqPct < minEqPct) {
      reasons.push(`Equity ${eqPct.toFixed(1)}% < guard ${minEqPct}% — capital protection triggered.`);
      return { pass: false, score: 0, reasons, block: true };
    }
  }

  // 7b. Daily loss limit
  const maxDailyLossPct = cfg.swing_max_daily_loss_pct ?? 40;
  const lossLimit = policy
    ? policy.maxDailyLoss
    : (balance > 0 ? (maxDailyLossPct / 100) * balance : (cfg.daily_loss_limit ?? 50));
  if (dailyPnL <= -lossLimit) {
    reasons.push(`Daily loss $${Math.abs(dailyPnL).toFixed(2)} hit limit $${lossLimit.toFixed(2)} — trading stopped for today.`);
    return { pass: false, score: 0, reasons, block: true };
  }

  // 7c. Daily drawdown %
  const maxDailyDDPct = cfg.swing_max_daily_drawdown_pct ?? 3;
  if (balance > 0 && dailyPnL <= -(maxDailyDDPct / 100) * balance) {
    reasons.push(`Daily drawdown ${maxDailyDDPct}% hit — capital protection active.`);
    return { pass: false, score: 0, reasons, block: true };
  }

  // 7d. Consecutive losses → mandatory cooldown (no revenge)
  const stopAfter = policy ? policy.stopAfterLosses : (cfg.stop_after_losses ?? 2);
  if (consecLosses >= stopAfter) {
    reasons.push(isBasic
      ? `${consecLosses} consecutive losses — cooling down. No revenge trade.`
      : `${consecLosses} losses in a row — mandatory cooldown. Lot NOT increased after loss (no martingale).`);
    return { pass: false, score: 0, reasons, block: true };
  }

  // 7e. Global cooldown
  if (globalCooldownActive) {
    reasons.push("Global cooldown active — waiting for cooldown to expire before resuming.");
    return { pass: false, score: 0, reasons, block: true };
  }

  // 7f. Daily profit target reached
  if (dailyTargetReached) {
    reasons.push(isBasic ? "Daily target reached — protecting gains." : "Session profit target hit — pausing to protect gains.");
    return { pass: false, score: 0, reasons, block: true };
  }

  // 7g. Max concurrent positions (no overtrading / no grid stacking)
  const maxConcurrent = policy ? policy.maxConcurrentPositions : (cfg.max_concurrent_trades ?? 2);
  if (positions.length >= maxConcurrent) {
    reasons.push(`${positions.length}/${maxConcurrent} positions open — max concurrent reached. No new entries (no grid stacking).`);
    return { pass: false, score: 0, reasons, block: false };
  }

  // 7h. Max trades per day (no overtrading)
  const maxDailyTrades = policy
    ? policy.maxDailyTrades
    : (cfg.swing_max_trades_per_day ?? cfg.max_daily_trades ?? 3);
  if (tradesToday >= maxDailyTrades) {
    reasons.push(`${tradesToday}/${maxDailyTrades} trades today — daily trade cap reached. No overtrading.`);
    return { pass: false, score: 0, reasons, block: false };
  }

  // 7i. Lot NEVER increases after a loss (no martingale) — enforced by design
  // The lot multiplier only activates after proven profitability (30+ trades, 55%+ win, net positive)
  // This is a policy statement, not a runtime check — the lot is always computed fresh from risk%.

  reasons.push(isBasic ? "Capital protection checks passed." : "All capital protection gates passed. No martingale, no grid, no revenge.");
  return { pass: true, score: 100, reasons, block: false };
}

// ── Pillar 8: Session ─────────────────────────────────────────────────────
function checkSession(cfg) {
  const sess = sessionInfo(cfg);
  if (!sess.open) {
    return { pass: false, score: 0, reason: `Market ${sess.name}: ${sess.reason}`, sess };
  }
  // If user disabled Asian session and we're in Asian
  if (sess.name === "Asian" && cfg.asian_session === false) {
    return { pass: false, score: 0, reason: "Asian session disabled in settings — waiting for London/NY.", sess };
  }
  let s = 70;
  if (sess.quality === "high") s = 95;
  else if (sess.quality === "medium") s = 75;
  else if (sess.quality === "low") s = 50;
  return { pass: true, score: s, reason: `${sess.name} session active — prime trading window.`, sess };
}

// ── Pillar 9: News Safety (5 pts) ─────────────────────────────────────────
// Blocks trading near high-impact news. When news data unavailable, neutral.
function checkNewsSafety(ind, cfg) {
  // If user disabled news filter, always pass (but lower score)
  if (cfg.news_filter === false) {
    return { pass: true, score: 70, reason: "News filter disabled — accepting event risk." };
  }
  const newsFlag = ind?.high_impact_news ?? ind?.news_high_impact;
  const newsMins = num(ind?.news_minutes_until ?? ind?.minutes_to_news);
  const newsBuffer = num(ind?.news_buffer_minutes) ?? (cfg.liq_news_buffer_minutes ?? 10);

  if (newsFlag === true) {
    return { pass: false, score: 0, reason: `High-impact news detected — professional traders stand aside. No entry.` };
  }
  if (newsMins != null && newsMins >= 0 && newsMins < newsBuffer) {
    return { pass: false, score: 10, reason: `High-impact news in ${Math.round(newsMins)} min (< ${newsBuffer} buffer) — waiting for news to pass.` };
  }
  if (newsMins != null && newsMins >= newsBuffer && newsMins < newsBuffer * 3) {
    return { pass: true, score: 60, reason: `News in ${Math.round(newsMins)} min — outside danger zone but caution.` };
  }
  return { pass: true, score: 90, reason: "No high-impact news — safe to trade." };
}

// ── AI Dynamic SL/TP Engine ───────────────────────────────────────────────
// Asks the LLM to analyze live market structure & liquidity to propose
// confidence-adjusted SL (ATR multiplier) and TP (risk-reward ratio).
// Returns values clamped within hard capital-protection guardrails.
async function getAiSlTp(ind, regime, regimeDir, cfg) {
  const ema20 = num(ind?.ema_20 ?? ind?.ema20);
  const ema50 = num(ind?.ema_50 ?? ind?.ema50);
  const ema200 = num(ind?.ema_200 ?? ind?.ema200);
  const atr = num(ind?.atr_14 ?? ind?.atr14);
  const adx = num(ind?.adx);
  const rsi = num(ind?.rsi ?? ind?.rsi_14);
  const macd = num(ind?.macd ?? ind?.macd_histogram);
  const slope = num(ind?.ema_slope ?? ind?.slope);
  const sweep = ind?.liquidity_sweep === true || ind?.sweep === true;
  const sweepDir = ind?.sweep_dir || ind?.sweep_direction;

  const marketContext = {
    regime, regime_dir: regimeDir,
    ema_20: ema20, ema_50: ema50, ema_200: ema200,
    ema_slope: slope,
    atr_14: atr, adx, rsi_14: rsi, macd,
    liquidity_sweep: sweep, sweep_dir: sweepDir,
    symbol: cfg.active_pair || "XAUUSD",
  };

  // Hard guardrails — AI can NEVER exceed these bounds
  const minSlMult = 1.0;
  const maxSlMult = 3.0;
  const minRr = 1.0;
  const maxRr = 4.0;
  const userDefaultSl = cfg.swing_atr_sl_multiplier ?? 1.5;
  const userDefaultRr = cfg.swing_min_rr ?? 2;

  // AI SL/TP removed — external server handles analysis. Use user-configured defaults.
  return { sl_mult: userDefaultSl, rr: userDefaultRr, reasoning: null };
}

// ── SL / TP / Lot calculation ─────────────────────────────────────────────
// Broker prices must sit on the symbol's tick grid: a gold price with five
// decimals (3617.70857) is rejected by the bridge as an invalid stop loss.
function priceDecimals(symbol) {
  const s = String(symbol || "").toUpperCase();
  if (/^(XAU|XAG|NAS|USTEC|US100|NDX|US30|DJ30|WS30|US500|SPX|US2000|UK100|GER|DE30|DE40|FRA|JPN|AUS|HK50|CHINA|SWI|USOIL|UKOIL|NATGAS|BTC|ETH)/.test(s)) return 2;
  return 5;
}

function computeTradeParams(args) {
  const { direction, price, atr, spread, balance, cfg, symbol, aiSlMult, aiRr } = args;
  if (!direction || !price || !atr || !balance) return null;

  // AI override takes priority; fallback to user-configured defaults
  const atrMult = aiSlMult ?? cfg.swing_atr_sl_multiplier ?? 1.5;
  const slDistance = atr * atrMult;
  const slPrice = direction === "BUY" ? price - slDistance : price + slDistance;

  const rr = aiRr ?? cfg.swing_min_rr ?? 2;
  const tpDistance = slDistance * rr;
  const tpPrice = direction === "BUY" ? price + tpDistance : price - tpDistance;

  // ── Lot sizing — user's configured lot is the single source of truth ──
  // Fixed mode (default): use cfg.lot_size directly so the lot the user enters
  //   in the Start modal is exactly what gets traded.
  // Auto Risk mode: compute from risk % of balance (still never increases after
  //   a loss — fresh each call), floored at the broker minimum 0.01.
  const baseLot = Number(cfg.lot_size ?? 0.01);
  const riskPct = clampRiskPercentage(cfg.risk_percentage ?? 1);
  const riskAmount = balance * (riskPct / 100);
  // Conservative symbol-family estimate. Broker tick-value metadata should replace
  // this approximation before supporting additional CFD/FX contract specifications.
  const normalizedSymbol = String(symbol || "").toUpperCase();
  const dollarsPerLotPerPrice = contractSizeFor(normalizedSymbol);
  const riskPerLot = slDistance * dollarsPerLotPerPrice;
  const maxRiskLot = riskPerLot > 0
    ? Math.floor((riskAmount / riskPerLot + 1e-9) * 100) / 100
    : 0;
  if (!Number.isFinite(baseLot) || baseLot <= 0) return null;
  // The broker minimum lot would risk more than the user's limit: no trade.
  if (maxRiskLot < 0.01) return null;
  const riskLot = maxRiskLot;

  let lot = cfg.lot_size_mode === "Auto Risk" ? riskLot : Math.min(Math.floor(baseLot * 100) / 100, riskLot);
  // Preserve the existing concurrent-position sizing guard as an additional ceiling.
  const maxLot = baseLot * Math.max(1, Number(cfg.max_concurrent_trades ?? 2));
  lot = Math.min(lot, maxLot);
  if (!Number.isFinite(lot) || lot < 0.01) return null;

  // The bridge enforces a hard 2% per-trade risk cap. On a small account the
  // ATR stop risks more than that at the broker minimum lot, and the order is
  // rejected (RISK_CAP_EXCEEDED). Tighten the stop to the cap instead of
  // dropping the signal.
  // The bridge measures that cap from the LIVE price at validation time, not from
  // the snapshot we sized against, so we only use a share of the budget: price
  // drift between our quote and the server's check can never push us over it.
  // The stop is also rounded TOWARD the market, so rounding never adds risk.
  const SERVER_RISK_CAP_PCT = BRIDGE_RISK_CAP_PCT; // was hardcoded 2 — now follows the bridge's configured cap
  const SAFETY_SHARE = 0.6;
  const serverBudget = balance * (SERVER_RISK_CAP_PCT / 100) * SAFETY_SHARE;
  const riskPerPriceUnit = lot * dollarsPerLotPerPrice;
  const maxSlDistance = riskPerPriceUnit > 0 ? serverBudget / riskPerPriceUnit : slDistance;
  const capped = maxSlDistance < slDistance - 1e-9;
  const finalSlDistance = capped ? maxSlDistance : slDistance;
  const priceFactor = Math.pow(10, priceDecimals(symbol));
  const rawSl = direction === "BUY" ? price - finalSlDistance : price + finalSlDistance;
  const finalSlPrice = direction === "BUY"
    ? Math.ceil(rawSl * priceFactor) / priceFactor
    : Math.floor(rawSl * priceFactor) / priceFactor;
  const finalSlDistanceRounded = Math.abs(price - finalSlPrice);
  const finalTpDistance = finalSlDistanceRounded * rr;
  const finalTpPrice = direction === "BUY" ? price + finalTpDistance : price - finalTpDistance;
  return {
    direction,
    entry: Math.round(price * priceFactor) / priceFactor,
    stop_loss: Math.round(finalSlPrice * priceFactor) / priceFactor,
    take_profit: Math.round(finalTpPrice * priceFactor) / priceFactor,
    sl_distance: Math.round(finalSlDistanceRounded * 100000) / 100000,
    tp_distance: Math.round(finalTpDistance * 100000) / 100000,
    sl_capped: capped,
    risk_reward: rr,
    risk_amount: Math.round(riskAmount * 100) / 100,
    lot_size: lot,
    atr: atr,
    ai_sl_mult: aiSlMult ?? null,
    ai_rr: aiRr ?? null,
  };
}

// ── AI Fallback (external server handles market analysis) ──────────────
async function aiFallbackTradeDecision(base44, cfg, account, userId, reason = null) {
  const balance = account?.balance ?? 0;
  const equity = account?.equity ?? balance;
  return {
    ok: true,
    connected: true,
    ai_fallback: true,
    decision: "NO_TRADE",
    reason: reason || "No live indicator data — EA is not publishing to the bridge. Market analysis is handled by the external server.",
    score: 0,
    min_score: cfg.ai_auto_execute_min_score ?? 70,
    account: { balance, equity },
  };
}

// ── Red Line SMA50 M1 — primary direction filter for XAU ──────────────────
// The bar-level verdict is taken ONCE per closed M1 candle (m1_bar_time is the
// key). The live price confirmation is re-checked on every evaluation, so a
// price that has crossed back over the line still blocks the trade. There is no
// EMA fallback: a missing value means NO TRADE.
const RED_LINE_DEFAULTS = {
  enabled: true,
  sma_period: 50,
  timeframe: "M1",
  method: "Simple",
  allowed_direction: "BOTH",
};

async function loadRedLineSettings(base44, userId) {
  const rows = await base44.asServiceRole.entities.RedLineSettings
    .filter({ created_by_id: userId }, "-created_date", 1)
    .catch(() => []);
  const list = Array.isArray(rows) ? rows : (rows?.items || []);
  return list[0] || null;
}

function redLineBarDecision(close, sma) {
  if (close == null || sma == null) {
    return { dir: null, reason: "Waiting for SMA50 M1 data from EA" };
  }
  if (close === sma) {
    return { dir: null, reason: "Last closed M1 candle closed exactly on the SMA50 — no trade." };
  }
  return close > sma
    ? { dir: "BUY", reason: "Last closed M1 candle closed above SMA50." }
    : { dir: "SELL", reason: "Last closed M1 candle closed below SMA50." };
}

Deno.serve(async (req) => {
  try {
    const bodyText = await req.text().catch(() => "{}");
    let body = {};
    try { body = JSON.parse(bodyText); } catch { body = {}; }

    const headersReq = new Request(req.url, { method: "GET", headers: req.headers });
    const base44 = createClientFromRequest(headersReq);
    // Resolve caller identity; only admins/cron may use target_user_id
    const cronSecret = Deno.env.get("CRON_SECRET");
    const hasCron = cronSecret && (req.headers.get("X-Cron-Secret") === cronSecret || body.cron_secret === cronSecret);
    let user = await base44.auth.me().catch(() => null);
    if (!user) {
      if (!hasCron) return Response.json({ error: "Unauthorized" }, { status: 401 });
      // Cron without a user context must specify a target
      if (!body.target_user_id) return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    let userId = user ? user.id : null;
    if (body.target_user_id && body.target_user_id !== userId) {
      // Only admins or cron may act on behalf of another user
      if (!hasCron && user?.role !== "admin") {
        return Response.json({ error: "Forbidden: cannot access another user's data" }, { status: 403 });
      }
      user = await base44.asServiceRole.entities.User.get(body.target_user_id).catch(() => null);
      if (!user) return Response.json({ error: "Target user not found" }, { status: 404 });
      userId = user.id;
    }
    if (!user || !userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

    // Load user's BotSettings (service role works for both user and cron modes)
    const settings = await base44.asServiceRole.entities.BotSettings.filter({ created_by_id: userId }, "-created_date", 1);
    const cfg = settings?.[0];
    if (!cfg?.mt5_account) {
      return Response.json({
        ok: true,
        decision: "NO_TRADE",
        reason: "MT5 account not connected — connect your account to begin.",
        connected: false,
        pillars: [],
        score: 0,
      });
    }

    // ── Bridge data via mt5Bridge (JWT auth, same path aiStrategySelector uses) ──
    // The bridge moved from shared x-api-key to JWT auth; direct fetch() calls
    // with FLOUBA_BASE44_API_KEY return 401 and the engine falls back to AI web-search
    // (which scores low). Routing through mt5Bridge gives us the same JWT-scoped
    // scanner_status payload that aiStrategySelector already uses successfully.
    const symbol = cfg.active_pair || "XAUUSD";
    // Scheduled scans have no signed-in user: pass the cron secret and the target.
    const readBridge = (params) => base44.functions.invoke("mt5Bridge",
      hasCron ? { ...params, cron_secret: cronSecret, target_user_id: userId } : params
    ).catch(() => null);
    const [scanRes, acctRes, posRes] = await Promise.all([
      readBridge({ action: "scanner_status" }),
      readBridge({ action: "account" }),
      readBridge({ action: "positions" }),
    ]);

    const scanner = scanRes?.data?.data?.scanner || scanRes?.data?.scanner || null;
    const account = acctRes?.data?.data?.account || acctRes?.data?.account || null;
    const positions = posRes?.data?.data?.positions || posRes?.data?.positions || [];
    const robotRunning = scanner?.robot_running === true;

    let ind = null, quote = null;
    if (scanner) {
      const i = scanner.indicators || {};
      ind = {
        ema_20: num(i.ema_20 ?? i.ema20),
        ema20: num(i.ema_20 ?? i.ema20),
        ema_50: num(i.ema_50 ?? i.ema50),
        ema50: num(i.ema_50 ?? i.ema50),
        ema_200: num(i.ema_200 ?? i.ema200),
        ema200: num(i.ema_200 ?? i.ema200),
        rsi: num(i.rsi ?? i.rsi_14),
        rsi_14: num(i.rsi ?? i.rsi_14),
        adx: num(i.adx ?? i.adx_14),
        plus_di: num(i.plus_di ?? i.plusDI),
        minus_di: num(i.minus_di ?? i.minusDI),
        atr_14: num(i.atr ?? i.atr_14),
        atr14: num(i.atr ?? i.atr_14),
        ema_slope: num(i.ema_slope ?? i.emaSlope),
        slope: num(i.ema_slope ?? i.emaSlope),
        liquidity_sweep: i.liquidity_sweep === true,
        sweep: i.liquidity_sweep === true,
        sweep_dir: i.sweep_dir || null,
        sweep_direction: i.sweep_dir || null,
        bos: i.bos === true,
        break_of_structure: i.bos === true,
        choch: i.choch === true,
        change_of_character: i.choch === true,
        high_impact_news: i.high_impact_news === true,
        news_high_impact: i.news_high_impact === true,
        news_minutes_until: num(i.news_minutes_until),
        minutes_to_news: num(i.news_minutes_until),
        bid: num(i.bid),
        ask: num(i.ask),
        spread_pips: num(i.spread_pips ?? i.spread),
        // Red Line SMA50 M1 — straight from the EA push, never derived here.
        sma_50_m1: num(i.sma_50_m1),
        sma_50_m1_now: num(i.sma_50_m1_now),
        m1_close: num(i.m1_close),
        m1_bar_time: i.m1_bar_time ?? null,
      };
      const bid = num(i.bid), ask = num(i.ask);
      if (bid != null) quote = { bid, ask: ask ?? bid, spread: i.spread_pips != null ? Number(i.spread_pips) : (i.spread != null ? Number(i.spread) : ((ask ?? bid) - bid)) };
    }

    const connected = account?.balance != null && ind != null && !scanner?.degraded;
    const priceCheck = checkPriceFresh({ bid: ind?.bid, ask: ind?.ask, receivedAt: scanner?.data_received_at });
    if (!connected || !priceCheck.ok) {
      // No live MT5 data, or a price too old to trade on: always NO_TRADE.
      const fallback = await aiFallbackTradeDecision(base44, cfg, account, userId,
        connected ? `${priceCheck.reason} No trade until fresh prices arrive.` : null);
      return Response.json(fallback);
    }

    const balance = account?.balance ?? 0;
    const equity = account?.equity ?? balance;
    const floatingPnl = account?.profit ?? (equity - balance);

    // ── Fetch today's closed trades ──
    // HFT mode previously returned an unconditional TRADE while bypassing all risk
    // gates and without a stop-loss. Fail closed until it is routed through the same
    // position-sizing, drawdown, session, and open-position checks as normal trades.
    if (cfg.hft_mode_enabled === true) {
      return Response.json({
        ok: true,
        connected: true,
        decision: "NO_TRADE",
        reason: "HFT mode is paused for safety: its legacy path bypassed risk limits and did not provide a validated stop-loss. Disable HFT mode to use the standard guarded strategy, or update HFT to pass through the shared risk checks.",
        score: 0,
        min_score: cfg.min_signal_score ?? 70,
        regime: "HFT Safety Hold",
        pillars: [],
        danger_mode: false,
        account: {
          balance: Math.round(balance * 100) / 100,
          equity: Math.round(equity * 100) / 100,
          floating_pnl: Math.round(floatingPnl * 100) / 100,
        },
        safety: { all_limits_bypassed: false, hft_blocked: true },
        robot_running: robotRunning,
        checked_at: new Date().toISOString(),
      });
    }

    // Closed-trade history feeds the risk gates (daily loss, consecutive-loss
    // cooldown, trades today). The Trade table alone is not reliable: it is only
    // filled by the sync workflow, and service-role rows may not carry the user's
    // created_by_id. So the bridge's list of today's closed deals is required: when
    // it can't be read, or a row has no usable profit/close time, fail closed (no new
    // trade). Trade rows only add to it.
    const toIso = (v) => {
      if (v == null || v === "") return null;
      const n = Number(v);
      const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(v);
      return isNaN(d.getTime()) ? null : d.toISOString();
    };
    // Deals sent by EA versions before 4.5.5 carry broker time (UTC+2) labelled as UTC,
    // which put evening trades on the next New York day. The last one is stamped
    // 2026-12-31T05:24:21Z; everything later is real UTC.
    const LEGACY_BROKER_TIME_UNTIL = Date.parse("2026-12-31T05:30:00Z");
    const closeIso = (v) => {
      const iso = toIso(v);
      const ms = iso ? Date.parse(iso) : NaN;
      return ms < LEGACY_BROKER_TIME_UNTIL ? new Date(ms - 2 * 3600 * 1000).toISOString() : iso;
    };
    const [closedTradesDb, bridgeToday] = await Promise.all([
      base44.asServiceRole.entities.Trade.filter(
        { created_by_id: userId, status: "Closed" }, "-closed_at", 50
      ).catch(() => []),
      resolveUserApiKey(base44, userId).then((key) => getTodayClosedTrades(cfg.mt5_account, key)),
    ]);
    const usable = (t) => t.closed_at != null && Number.isFinite(t.profit);
    const bridgeTrades = (bridgeToday || []).map((t) => ({
      ticket_id: String(t.ticket ?? ""),
      profit: t.netProfit == null ? NaN : Number(t.netProfit),
      closed_at: closeIso(t.closeTime),
    }));
    const historyAvailable = bridgeToday !== null && bridgeTrades.every(usable);
    const bridgeTickets = new Set(bridgeTrades.map((t) => t.ticket_id));
    const closedTrades = [
      ...bridgeTrades,
      ...(closedTradesDb || [])
        .filter((t) => !bridgeTickets.has(t.ticket_id))
        .map((t) => ({ ...t, profit: Number(t.profit ?? 0), closed_at: closeIso(t.closed_at) })),
    ].filter(usable);

    const todayKey = nyDateKey(new Date());
    const todayClosed = (closedTrades || []).filter((t) => t.closed_at && nyDateKey(t.closed_at) === todayKey);
    const realizedToday = todayClosed.reduce((s, t) => s + (t.profit ?? 0), 0);
    const dailyPnL = floatingPnl + realizedToday;
    // Today's trades only: the losing-streak stop clears at the next New York day.
    const consecLosses = consecutiveLossesCount(todayClosed);
    const tradesToday = todayClosed.length;

    // ── Detect regime ──
    const price = quote?.bid;

    // ── Red Line SMA50 M1 — primary direction filter for XAU ──
    // Resolved before the pillars so it can replace the EMA trend gate.
    const redLineCfg = { ...RED_LINE_DEFAULTS, ...(await loadRedLineSettings(base44, userId) || {}) };
    const isGold = String(symbol).toUpperCase().startsWith("XAU");
    const redLineEnabled = redLineCfg.enabled !== false && isGold;
    const rlClose = num(ind?.m1_close);
    const rlSma = num(ind?.sma_50_m1);
    const rlSmaNow = num(ind?.sma_50_m1_now);
    const rlBarTime = ind?.m1_bar_time ?? null;
    const rlBid = num(ind?.bid) ?? price ?? null;

    let rlDirection = null;
    let rlReason = "";
    let rlBlockedBy = null;

    if (redLineEnabled) {
      const bar = redLineBarDecision(rlClose, rlSma);
      // One decision per closed M1 candle: reuse the stored verdict for this bar.
      const sameBar = rlBarTime != null && redLineCfg.last_bar_time != null
        && String(rlBarTime) === String(redLineCfg.last_bar_time);
      const cachedDir = sameBar && (redLineCfg.last_decision === "BUY" || redLineCfg.last_decision === "SELL")
        ? redLineCfg.last_decision : null;
      rlDirection = sameBar ? cachedDir : bar.dir;
      rlReason = sameBar ? (redLineCfg.last_reason || bar.reason) : bar.reason;

      if (rlClose == null || rlSma == null || rlBarTime == null) {
        // EA does not publish the SMA50 M1 fields yet. The rule cannot decide, so
        // it stays INACTIVE (never blocks) instead of halting every XAU trade.
        rlDirection = null;
        rlReason = "Waiting for SMA50 M1 data from EA — red line inactive, trend logic decides.";
        rlBlockedBy = "no_data";
      } else if (!rlDirection) {
        rlBlockedBy = "on_line";
      } else if (rlBid == null) {
        rlDirection = null;
        rlReason = "Waiting for price from EA — red line cannot be confirmed.";
        rlBlockedBy = "no_data";
      } else if (rlDirection === "BUY" && !(rlBid > (rlSmaNow ?? rlSma))) {
        rlDirection = null;
        rlReason = "Price crossed back below the SMA50 M1 — BUY blocked.";
        rlBlockedBy = "price_crossed";
      } else if (rlDirection === "SELL" && !(rlBid < (rlSmaNow ?? rlSma))) {
        rlDirection = null;
        rlReason = "Price crossed back above the SMA50 M1 — SELL blocked.";
        rlBlockedBy = "price_crossed";
      } else if (redLineCfg.allowed_direction === "BUY ONLY" && rlDirection !== "BUY") {
        rlDirection = null;
        rlReason = "Red Line SELL signal ignored — allowed direction is BUY ONLY.";
        rlBlockedBy = "direction_filter";
      } else if (redLineCfg.allowed_direction === "SELL ONLY" && rlDirection !== "SELL") {
        rlDirection = null;
        rlReason = "Red Line BUY signal ignored — allowed direction is SELL ONLY.";
        rlBlockedBy = "direction_filter";
      } else {
        // Never trade against a position already open on this symbol.
        const rlSym = String(symbol).toUpperCase();
        const rlBase = rlSym.replace(/[MS]$/i, "");
        const openOpposite = (positions || []).filter((p) => {
          const ps = String(p.symbol || "").toUpperCase();
          if (ps !== rlSym && !ps.startsWith(rlBase)) return false;
          const t = String(p.type || p.direction || "").toLowerCase();
          const dir = (t.includes("buy") || t === "0") ? "BUY" : (t.includes("sell") || t === "1") ? "SELL" : null;
          return dir != null && dir !== rlDirection;
        });
        if (openOpposite.length > 0) {
          rlReason = `Red Line ${rlDirection} blocked — an opposite position is already open on ${symbol}.`;
          rlDirection = null;
          rlBlockedBy = "opposite_position";
        }
      }
    }

    // The rule is only ARMED once the EA actually publishes the SMA50 M1 fields.
    // Missing data means "inactive", never "no trade".
    const redLineArmed = redLineEnabled && rlClose != null && rlSma != null && rlBarTime != null;

    const ema20 = num(ind?.ema_20 ?? ind?.ema20);
    const ema50 = num(ind?.ema_50 ?? ind?.ema50);
    const ema200 = num(ind?.ema_200 ?? ind?.ema200);
    const atr = num(ind?.atr_14 ?? ind?.atr14);
    const adx = num(ind?.adx);
    const rsi = num(ind?.rsi ?? ind?.rsi_14);
    const slope = num(ind?.ema_slope ?? ind?.slope);
    const sweep = ind?.liquidity_sweep === true || ind?.sweep === true;
    const maxSpread = cfg.swing_max_spread_points ?? 30;
    const sess = sessionInfo(cfg);
    const spread = quote?.spread;

    let regime = "Range";
    let regimeDir = null;
    if (!sess.open) regime = "Session Closed";
    else if (spread != null && spread > maxSpread) regime = "High Spread";
    else {
      const atrOk = (atr == null || price == null) ? true : (atr / price) >= 0.0004;
      const adxOk = adx == null ? true : adx >= (cfg.adaptive_adx_threshold ?? 25);
      const bull = ema20 != null && ema50 != null && ema20 > ema50 && (ema200 == null || ema20 > ema200) && (slope == null || slope > 0) && atrOk && adxOk;
      const bear = ema20 != null && ema50 != null && ema20 < ema50 && (ema200 == null || ema20 < ema200) && (slope == null || slope < 0) && atrOk && adxOk;
      if (bull) { regime = "Trending"; regimeDir = "Bullish"; }
      else if (bear) { regime = "Trending"; regimeDir = "Bearish"; }
      else if (sweep && atrOk) { regime = "Liquidity Sweep"; regimeDir = ind?.sweep_dir || "Neutral"; }
    }

    // ── Evaluate pillars ──
    const p1Structure = await checkStructure(ind, regime, regimeDir, cfg, base44);
    const p2Trend = checkTrend(ind, price, cfg);
    const trendDir = p2Trend.direction;
    const p2bPullback = checkPullback(ind, price, trendDir, cfg);
    const p3Liquidity = checkLiquidity(ind, regime);
    const p4aAdx = checkAdxStrength(ind, cfg);
    const p4bRsi = checkRsiMomentum(ind, trendDir, cfg);
    const p5Volatility = checkVolatility(ind, price, cfg);

    // Preliminary SL for spread check
    const atrMult = cfg.swing_atr_sl_multiplier ?? 1.5;
    const prelimSLpoints = atr != null ? Math.round(atr * atrMult * 10) : null;
    const p6Spread = checkSpread(spread, prelimSLpoints, cfg);

    // Global cooldown check
    const globalCooldownUntil = cfg.adaptive_global_cooldown_until;
    const globalCooldownActive = globalCooldownUntil && new Date(globalCooldownUntil).getTime() > Date.now();

    // Resolve effective risk limits. DDT is the hard ceiling: the most conservative
    // value across DDT / BotSettings / MarketStructureSettings wins. Loaded here rather
    // than inside checkRisk so the resolved policy can also be surfaced in the response.
    const ddtRecord = await loadDdt(base44, userId).catch(() => null);
    const riskPolicy = resolveRiskPolicy(cfg, ddtRecord);

    const p7Risk = checkRisk({
      balance, equity, dailyPnL, consecLosses, cfg, positions, tradesToday,
      dailyTargetReached: cfg.adaptive_daily_target_reached === true,
      globalCooldownActive,
      policy: riskPolicy,
    });

    const p8Session = checkSession(cfg);
    const p9News = checkNewsSafety(ind, cfg);

    const pillars = [
      { key: "trend", label: "Trend Direction (20)", ...p2Trend, icon: "📈", weight: 20 },
      { key: "structure", label: "Market Structure (20)", ...p1Structure, icon: "🏗️", weight: 20 },
      { key: "adx", label: "ADX Trend Strength (15)", ...p4aAdx, icon: "💪", weight: 15 },
      { key: "rsi", label: "RSI Momentum (10)", ...p4bRsi, icon: "⚡", weight: 10 },
      { key: "volatility", label: "ATR Volatility (10)", ...p5Volatility, icon: "🌊", weight: 10 },
      { key: "zone", label: "S/R & Liquidity Zone (10)", ...p2bPullback, icon: "🎯", weight: 10 },
      { key: "spread", label: "Spread Filter (5)", ...p6Spread, icon: "💸", weight: 5 },
      { key: "session", label: "Session Filter (5)", ...p8Session, icon: "🕐", weight: 5 },
      { key: "news", label: "News Safety (5)", ...p9News, icon: "📰", weight: 5 },
      { key: "risk", label: "Capital Protection (Gate)", pass: p7Risk.pass, score: p7Risk.score, reason: p7Risk.reasons.join(" "), icon: "🛡️", block: p7Risk.block, weight: 0 },
    ];

    // ── Professional Trade Quality Score (0-100, weighted) ──
    // Trend 20 + Structure 20 + ADX 15 + RSI 10 + ATR 10 + S/R-Liquidity 10 + Spread 5 + Session 5 + News 5 = 100
    const weightedEntries = [
      { w: 20, s: p2Trend.score, pass: p2Trend.pass, key: "trend" },
      { w: 20, s: p1Structure.score, pass: p1Structure.pass, key: "structure" },
      { w: 15, s: p4aAdx.score, pass: p4aAdx.pass, key: "adx" },
      { w: 10, s: p4bRsi.score, pass: p4bRsi.pass, key: "rsi" },
      { w: 10, s: p5Volatility.score, pass: p5Volatility.pass, key: "volatility" },
      { w: 10, s: p2bPullback.score, pass: p2bPullback.pass, key: "zone" },
      { w: 5, s: p6Spread.score, pass: p6Spread.pass, key: "spread" },
      { w: 5, s: p8Session.score, pass: p8Session.pass, key: "session" },
      { w: 5, s: p9News.score, pass: p9News.pass, key: "news" },
    ];
    const qualityScore = Math.round(weightedEntries.reduce((sum, e) => sum + (e.s / 100) * e.w, 0));

    // ── Strategy mode thresholds ──
    // Conservative 85+, Balanced 75+, Aggressive 70+
    const mode = cfg.trading_mode || "Balanced";
    let minScore;
    let modeRiskPct;
    let modeAdxMin;
    if (mode === "Conservative") {
      minScore = cfg.min_score_conservative ?? 85;
      modeRiskPct = cfg.risk_pct_conservative ?? 0.5;
      modeAdxMin = cfg.conservative_adx_min ?? 25;
    } else if (mode === "Aggressive") {
      minScore = cfg.min_score_aggressive ?? 70;
      modeRiskPct = cfg.risk_pct_aggressive ?? 2;
      modeAdxMin = cfg.aggressive_adx_min ?? 20;
    } else {
      minScore = cfg.min_score_balanced ?? 75;
      modeRiskPct = cfg.risk_pct_balanced ?? 1;
      modeAdxMin = cfg.balanced_adx_min ?? 25;
    }

    // Conservative mode requires stronger ADX (choppy market rejection)
    const modeAdxPass = p4aAdx.score >= 0 || (num(ind?.adx) == null) ? true : (num(ind?.adx) ?? 0) >= modeAdxMin;

    // ── Hard gates: must ALL pass to even consider a trade ──
    // When the red line is ARMED on XAU it IS the direction gate; the EMA trend
    // pillar stays visible but never overrides it. When it has no data it is
    // inactive and the normal trend logic decides, so the robot keeps trading.
    const hardPass = historyAvailable && p7Risk.pass && p8Session.pass && p6Spread.pass && p9News.pass
      && (redLineArmed ? rlDirection != null : p2Trend.pass);

    const direction = redLineArmed
      ? rlDirection
      : (p2Trend.direction || (regimeDir === "Bullish" ? "BUY" : regimeDir === "Bearish" ? "SELL" : null));

    let decision = "NO_TRADE";
    let reason = "";
    let tradeParams = null;

    // Find first failed gate for a clear rejection reason
    if (redLineArmed && !rlDirection) {
      decision = "NO_TRADE";
      reason = rlReason;
    } else if (!hardPass) {
      const failedGate = pillars.find((p) => !p.pass && ["risk", "session", "spread", "news", "trend"].includes(p.key));
      decision = "NO_TRADE";
      reason = !historyAvailable
        ? "Trade history unavailable (today's closed trades could not be read from the bridge) — daily loss and losing-streak limits can't be checked, so no new trade."
        : (failedGate?.reason || "A hard gate (capital protection / session / spread / news / trend) blocked entry.");
    } else if (!direction) {
      decision = "NO_TRADE";
      reason = "Trend direction unclear — no confident BUY or SELL signal. Staying flat.";
    } else {
      // All gates pass — ask AI for dynamic SL/TP based on live market structure
      const aiSlTp = await getAiSlTp(ind, regime, regimeDir, cfg);

      // Compute trade parameters with mode-adjusted risk % and AI SL/TP
      tradeParams = computeTradeParams({
        direction,
        price,
        atr,
        spread,
        balance,
        cfg: { ...cfg, risk_percentage: modeRiskPct },
        symbol: cfg.active_pair || "XAUUSD",
        aiSlMult: aiSlTp.sl_mult,
        aiRr: aiSlTp.rr,
      });
      if (tradeParams) {
        decision = "TRADE";
        const scalpNote = cfg.scalping_mode_enabled ? " [SCALP] " : " ";
        reason = `Signal approved (${mode})${scalpNote}— ${direction} ${cfg.active_pair}. Quality ${qualityScore}/100 (informational), ADX ${adx?.toFixed(0) ?? "n/a"}, RSI ${rsi?.toFixed(0) ?? "n/a"}. SL ${aiSlTp.sl_mult}×ATR, TP 1:${aiSlTp.rr} RR, risk ${modeRiskPct}%. Lot ${tradeParams.lot_size}.`;
      } else {
        decision = "NO_TRADE";
        const minLotRisk = 0.01 * atr * aiSlTp.sl_mult * contractSizeFor(cfg.active_pair || "XAUUSD");
        const riskLimit = balance * clampRiskPercentage(modeRiskPct) / 100;
        reason = minLotRisk > riskLimit
          ? `Trade refused: the minimum 0.01 lot would risk about $${minLotRisk.toFixed(2)}, but your limit is $${riskLimit.toFixed(2)} (${modeRiskPct}% of $${Number(balance).toFixed(2)}).`
          : "Could not compute trade parameters — insufficient data for SL/TP/lot.";
      }
    }

    // ── Recovery Engine: add a confirmed-direction position while in drawdown ──
    // SAFETY (2026-11-27): Recovery used to run after the gates and overwrite the
    // decision, so it bypassed the daily loss limit, the losing-streak cooldown,
    // max positions and the session filter, and it doubled the lot (martingale).
    // Now it is opt-in, only runs when every hard gate passes, and its lot is
    // sized from risk % like a normal trade (never a multiple of the base lot).
    const recoveryEnabled = cfg.recovery_enabled === true;
    let recoveryAction = null;
    if (recoveryEnabled && hardPass && balance > 0 && equity < balance && !cfg.hft_mode_enabled) {
      const drawdownPct = ((balance - equity) / balance) * 100;
      const minDD = cfg.recovery_min_drawdown_pct ?? 1.0;
      if (drawdownPct >= minDD && positions.length > 0) {
        const posDir = (p) => {
          const t = (p.type || p.direction || "").toString().toLowerCase();
          if (t.includes("buy") || t.includes("long")) return "BUY";
          if (t.includes("sell") || t.includes("short")) return "SELL";
          return null;
        };
        const buys = positions.filter((p) => posDir(p) === "BUY");
        const sells = positions.filter((p) => posDir(p) === "SELL");
        const dominantDir = (buys.length >= sells.length && buys.length > 0) ? "BUY"
          : (sells.length > buys.length ? "SELL" : null);

        if (dominantDir) {
          const trendConfirms = (dominantDir === "BUY" && (regimeDir === "Bullish" || p2Trend.direction === "BUY")) ||
                                (dominantDir === "SELL" && (regimeDir === "Bearish" || p2Trend.direction === "SELL"));
          const requireConfirm = cfg.recovery_require_confirmation !== false;
          const recoveryMax = cfg.recovery_max_positions ?? 2;
          const maxConcurrent = cfg.max_concurrent_trades ?? 2;
          const recoveryCount = Math.max(0, positions.length - maxConcurrent);

          const recoveryParams = computeTradeParams({
            direction: dominantDir,
            price,
            atr,
            spread,
            balance,
            cfg: { ...cfg, risk_percentage: modeRiskPct },
            symbol: cfg.active_pair || "XAUUSD",
          });
          if (!recoveryParams) {
            recoveryAction = { active: false, reason: "Recovery skipped — no valid risk-sized lot / ATR stop for this account." };
          } else if (recoveryCount < recoveryMax && (trendConfirms || !requireConfirm)
            && (!redLineArmed || dominantDir === rlDirection)) {
            const recoveryLotMult = 1; // no lot multiplier: risk-sized like any other trade
            const recoveryLot = recoveryParams.lot_size;
            const slDist = recoveryParams.sl_distance;
            const tpDist = recoveryParams.tp_distance;

            recoveryAction = {
              active: true,
              drawdown_pct: Math.round(drawdownPct * 100) / 100,
              direction: dominantDir,
              lot_size: recoveryLot,
              positions_open: positions.length,
              recovery_count: recoveryCount,
              reason: `Equity ${drawdownPct.toFixed(1)}% below balance — opening ${recoveryLot} lot ${dominantDir} recovery position (${recoveryLotMult}x base). Trend confirms. Goal: pull equity >= balance.`,
            };

            decision = "RECOVERY_TRADE";
            reason = recoveryAction.reason;
            tradeParams = {
              direction: dominantDir,
              entry: price,
              lot_size: recoveryLot,
              stop_loss: recoveryParams.stop_loss,
              take_profit: recoveryParams.take_profit,
              sl_distance: slDist,
              tp_distance: tpDist,
              risk_reward: cfg.swing_min_rr ?? 2,
              recovery: true,
              recovery_lot_multiplier: recoveryLotMult,
            };
          } else if (recoveryCount >= recoveryMax) {
            recoveryAction = { active: false, reason: `Recovery limit reached (${recoveryMax} max). Waiting for positions to close.` };
          } else {
            recoveryAction = { active: false, reason: `Drawdown ${drawdownPct.toFixed(1)}% but trend does not confirm ${dominantDir}. Waiting for confirmation signal.` };
          }
        }
      }
    }

    // ── Red Line decision log — one entry per closed M1 candle ──
    let redLineLog = null;
    if (redLineEnabled) {
      const isNewBar = rlBarTime == null || redLineCfg.last_bar_time == null
        || String(rlBarTime) !== String(redLineCfg.last_bar_time);
      const entry = {
        bar_time: rlBarTime,
        m1_close: rlClose,
        sma_50_m1: rlSma,
        bid: rlBid,
        decision: rlDirection || "NO TRADE",
        reason: rlReason,
        at: new Date().toISOString(),
      };
      const prevLog = Array.isArray(redLineCfg.log) ? redLineCfg.log : [];
      // Only a real closed candle creates a log entry — no duplicates while the
      // EA has not published the SMA50 M1 fields yet.
      redLineLog = (isNewBar && rlBarTime != null) ? [entry, ...prevLog].slice(0, 50) : prevLog;
      const patch = {
        last_bar_time: rlBarTime,
        last_decision: entry.decision,
        last_reason: rlReason,
        last_m1_close: rlClose,
        last_sma_50_m1: rlSma,
        last_sma_50_m1_now: rlSmaNow,
        last_bid: rlBid,
        evaluated_at: entry.at,
        log: redLineLog,
      };
      if (redLineCfg.id) {
        await base44.asServiceRole.entities.RedLineSettings.update(redLineCfg.id, patch).catch(() => {});
      } else {
        await base44.asServiceRole.entities.RedLineSettings.create({
          ...RED_LINE_DEFAULTS, ...patch, created_by_id: userId,
        }).catch(() => {});
      }
    }

    // ── Dangerous behavior prevention summary ──
    const safety = {
      no_martingale: true,        // Lot never increases after a loss — always computed fresh from risk%
      no_grid_after_loss: consecLosses < riskPolicy.stopAfterLosses, // No new positions during cooldown
      no_revenge: consecLosses < riskPolicy.stopAfterLosses,          // Mandatory cooldown enforced
      no_overtrading: tradesToday < riskPolicy.maxDailyTrades,
      no_random_entries: decision === "TRADE" ? qualityScore >= minScore : true,
    };

    return Response.json({
      ok: true,
      connected: true,
      decision,
      reason,
      score: qualityScore,
      min_score: minScore,
      trading_mode: mode,
      regime,
      regime_dir: regimeDir,
      direction,
      pillars,
      trade: tradeParams,
      indicators: {
        ema_20: ema20, ema_50: ema50, ema_200: ema200,
        adx: adx, rsi: rsi, atr: atr, spread: spread,
        ema_direction: trendDir,
      },
      account: {
        balance: Math.round(balance * 100) / 100,
        equity: Math.round(equity * 100) / 100,
        floating_pnl: Math.round(floatingPnl * 100) / 100,
        daily_pnl: Math.round(dailyPnL * 100) / 100,
        realized_today: Math.round(realizedToday * 100) / 100,
        consec_losses: consecLosses,
        trades_today: tradesToday,
        open_positions: positions.length,
        max_concurrent: riskPolicy.maxConcurrentPositions,
        daily_loss_limit: Math.round(riskPolicy.maxDailyLoss * 100) / 100,
        daily_profit_target: riskPolicy.dailyProfitTarget ?? (cfg.daily_profit_target_amount ?? 200),
      },
      // Effective limits after applying the DDT hard ceiling, with provenance so the UI
      // can show which layer bound each number, including the server-enforced per-trade risk cap.
      risk_policy: riskPolicy,
      session: p8Session.sess,
      news_safe: p9News.pass,
      safety,
      recovery: recoveryAction,
      red_line: redLineEnabled ? {
        enabled: true,
        armed: redLineArmed,
        sma_period: redLineCfg.sma_period ?? 50,
        timeframe: redLineCfg.timeframe ?? "M1",
        method: redLineCfg.method ?? "Simple",
        allowed_direction: redLineCfg.allowed_direction ?? "BOTH",
        sma_50_m1: rlSma,
        sma_50_m1_now: rlSmaNow,
        m1_close: rlClose,
        m1_bar_time: rlBarTime,
        bid: rlBid,
        decision: rlDirection || "NO TRADE",
        reason: rlReason,
        blocked_by: rlBlockedBy,
        data_available: rlClose != null && rlSma != null && rlBarTime != null,
        log: redLineLog,
      } : {
        enabled: false,
        decision: "NO TRADE",
        reason: isGold ? "Red Line rule disabled in settings." : "Red Line rule applies to XAU symbols only.",
      },
      robot_running: robotRunning,
      checked_at: new Date().toISOString(),
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
});