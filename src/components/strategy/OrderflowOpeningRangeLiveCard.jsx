import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import GlassCard from "@/components/GlassCard";
import { pollInterval } from "@/lib/visibleInterval";
import { money } from "@/components/trade/format";
import MonitorNotice, { failedParts, MODE_LABEL } from "./MonitorNotice";
import {
  Activity, TrendingUp, TrendingDown, Minus, ShieldAlert, Target,
  Layers, Gauge, Lock, CheckCircle2, XCircle, Loader2, Clock, Crosshair, Box, Waves,
} from "lucide-react";

const STRATEGY_NAME = "Orderflow Opening Range Breakout";

// America/New_York time helpers (DST-aware via Intl)
function nowET() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", hour12: false,
    weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date());
  const wd = parts.find((p) => p.type === "weekday").value;
  const hh = parseInt(parts.find((p) => p.type === "hour").value, 10);
  const mm = parseInt(parts.find((p) => p.type === "minute").value, 10);
  const ss = parseInt(parts.find((p) => p.type === "second").value, 10);
  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { day: dayMap[wd] ?? 0, minutes: hh * 60 + mm, seconds: ss, hh, mm };
}

function fmtClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function minutesUntil(targetMin, now) {
  let diff = targetMin - now.minutes;
  if (diff < 0) diff += 24 * 60;
  return diff;
}

function Chip({ label, value, tone = "neutral" }) {
  const tones = {
    neutral: "text-white/70 bg-white/5 border-white/10",
    up: "text-[#FFD77A] bg-[#FFD77A]/10 border-[#FFD77A]/25",
    down: "text-[#F4606F] bg-[#F4606F]/10 border-[#F4606F]/25",
    warn: "text-amber-400 bg-amber-500/10 border-amber-500/25",
    cool: "text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/25",
  };
  return (
    <div className={`min-w-0 rounded-xl border px-2.5 py-2 ${tones[tone]}`}>
      <p className="text-[11px] opacity-90">{label}</p>
      <p className="font-heading font-bold text-[13px] mt-0.5 break-words">{value}</p>
    </div>
  );
}

function StatusRow({ icon: Icon, label, value, tone }) {
  const toneClass = tone === "up" ? "text-[#FFD77A]" : tone === "down" ? "text-[#F4606F]" : tone === "warn" ? "text-amber-400" : tone === "cool" ? "text-fuchsia-300" : "text-white/70";
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-white/5">
      <div className="flex items-center gap-2">
        <Icon className={`w-3.5 h-3.5 ${toneClass}`} />
        <span className="text-xs text-white/70">{label}</span>
      </div>
      <span className={`text-xs text-right font-heading font-bold ${toneClass}`}>{value}</span>
    </div>
  );
}

export default function OrderflowOpeningRangeLiveCard() {
  const [connected, setConnected] = useState(false);
  const [quote, setQuote] = useState(null);
  const [positions, setPositions] = useState([]);
  const [account, setAccount] = useState(null);
  const [ind, setInd] = useState(null);
  const [trades, setTrades] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState([]);
  const [now, setNow] = useState(() => nowET());

  const load = async () => {
    try {
      const [acct, scan, quotes, pos, tr, stg] = await Promise.all([
        mt5Api.account().catch(() => null),
        mt5Api.scannerStatus().catch(() => null),
        mt5Api.quotes().catch(() => null),
        mt5Api.positions().catch(() => null),
        base44.entities.Trade.list("-closed_at", 30).catch(() => null),
        base44.entities.BotSettings.list("-created_date", 1).catch(() => null),
      ]);
      const a = acct?.ok && acct.data?.account;
      setConnected(a?.connected === true);
      setAccount(a);
      setInd(scan?.ok ? scan.data?.scanner?.indicators || scan.data?.indicators || null : null);
      const syms = quotes?.ok ? (quotes.data?.symbols || []) : [];
      const pair = (stg?.[0]?.active_pair || "NAS100").toUpperCase();
      const sym = (Array.isArray(syms) ? syms : []).find((s) => (s.symbol || "").toUpperCase() === pair) ||
        (Array.isArray(syms) ? syms : []).find((s) => (s.symbol || "").toUpperCase() === "NAS100") ||
        (Array.isArray(syms) ? syms[0] : null);
      setQuote(sym && sym.bid != null ? { bid: Number(sym.bid), ask: Number(sym.ask), spread: sym.spread != null ? Number(sym.spread) : Number(sym.ask) - Number(sym.bid) } : null);
      setPositions(pos?.ok ? pos.data?.positions || [] : []);
      setTrades(Array.isArray(tr) ? tr : []);
      setSettings(stg?.[0] || null);
      setFailed(failedParts({ acct, scan, quotes, pos, trades: tr, settings: stg }));
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const id = pollInterval(load, 4000);
    const tick = setInterval(() => setNow(nowET()), 1000);
    return () => { clearInterval(id); clearInterval(tick); };
  }, []);

  const s = settings || {};
  const pair = (s.active_pair || "NAS100").toUpperCase();
  const price = quote?.bid ?? null;
  const spread = quote?.spread ?? null;
  const atr = ind?.atr_14 ?? ind?.atr14 ?? ind?.atr ?? null;

  // Opening range high/low — prefer backend-computed fields, else fall back
  const orHigh = ind?.openingrange_high ?? ind?.ofor_high ?? null;
  const orLow = ind?.openingrange_low ?? ind?.ofor_low ?? null;
  const orMid = orHigh != null && orLow != null ? (orHigh + orLow) / 2 : null;

  // Phase determination (all times ET)
  const RANGE_START = 9 * 60 + 30;   // 09:30
  const RANGE_END = 10 * 60;          // 10:00
  const ENTRY_END = 11 * 60;          // 11:00

  const isWeekend = now.day === 6 || (now.day === 0 && now.minutes < 17 * 60 + 10);
  const fridayLate = now.day === 5 && now.minutes >= 16 * 60 + 55;

  let phase = "pre";
  let phaseLabel = "Pre-open";
  if (isWeekend || fridayLate) { phase = "closed"; phaseLabel = "Market closed"; }
  else if (now.minutes >= RANGE_START && now.minutes < RANGE_END) { phase = "building"; phaseLabel = "Building range"; }
  else if (now.minutes >= RANGE_END && now.minutes < ENTRY_END) { phase = "entry"; phaseLabel = "Entry window open"; }
  else if (now.minutes >= ENTRY_END) { phase = "cutoff"; phaseLabel = "Cutoff reached"; }

  const cdToOpen = phase === "pre" ? minutesUntil(RANGE_END, now) * 60 - now.seconds : null;
  const cdToCutoff = phase === "entry" ? minutesUntil(ENTRY_END, now) * 60 - now.seconds : null;

  // trades today (this symbol)
  const todayKey = new Date().toDateString();
  const tradesToday = trades.filter((t) => (t.pair || "").toUpperCase() === pair && t.opened_at && new Date(t.opened_at).toDateString() === todayKey);
  const tradesTakenToday = tradesToday.length;

  // risk gates
  const realizedToday = trades
    .filter((t) => t.closed_at && new Date(t.closed_at).toDateString() === todayKey)
    .reduce((sum, t) => sum + (t.profit ?? 0), 0);
  const balance = account?.balance ?? s.balance ?? 0;
  const dailyLossPct = balance > 0 ? Math.min(0, realizedToday) / balance * 100 : 0;
  const dailyLossHit = dailyLossPct <= -(s.ofor_max_daily_loss_pct ?? 2);
  const equityStopLevel = balance > 0 ? balance * (1 - (s.ofor_equity_stop_pct ?? 3) / 100) : null;
  const equityStopHit = balance > 0 && (account?.equity ?? balance) <= equityStopLevel;
  const dailyTarget = s.daily_profit_target_amount ?? s.daily_profit_target ?? 100;
  const targetReached = realizedToday >= dailyTarget && (s.stop_trading_at_daily_target !== false);

  let consecLosses = 0;
  for (const t of trades) { if ((t.profit ?? 0) < 0) consecLosses++; else break; }
  const maxConsec = s.ofor_max_consecutive_losses ?? 2;
  const cooldownH = s.ofor_cooldown_hours ?? 8;
  const lastLoss = trades.find((t) => (t.profit ?? 0) < 0);
  const lastLossAt = lastLoss?.closed_at ? new Date(lastLoss.closed_at).getTime() : null;
  const cooldownEnd = consecLosses >= maxConsec && lastLossAt ? lastLossAt + cooldownH * 3600 * 1000 : null;
  const cooldownActive = cooldownEnd != null && Date.now() < cooldownEnd;

  const spreadOk = spread == null || spread <= (s.ofor_max_spread_points ?? 30);
  const rangeOk = orHigh != null && orLow != null;
  const rangeSize = rangeOk ? orHigh - orLow : null;
  const minRange = s.ofor_min_range_points ?? 20;
  const maxRange = s.ofor_max_range_points ?? 400;
  const rangeSizeOk = rangeSize != null ? rangeSize >= minRange && rangeSize <= maxRange : false;
  const atrOk = !(s.ofor_use_atr_filter !== false) || (atr != null && atr >= (s.ofor_min_atr ?? 0));
  const maxTrades = s.ofor_max_trades_per_day ?? 2;
  const capHit = tradesTakenToday >= maxTrades;

  // breakout status (price-based proxy; final confirmation requires closed M5 candle + order flow)
  let breakout = "Waiting";
  if (rangeOk && price != null) {
    if (price > orHigh) breakout = "Buy pending close";
    else if (price < orLow) breakout = "Sell pending close";
  }

  // order-flow proxy (volume expansion when available from scanner)
  const volExp = ind?.volume ?? ind?.vol ?? null;
  const volAvg = ind?.volume_avg ?? ind?.vol_avg ?? null;
  const volMult = s.ofor_volume_expansion_mult ?? 1.5;
  const useOf = s.ofor_use_orderflow_filter !== false;
  const volExpansionOk = !useOf || (volExp != null && volAvg != null && volAvg > 0 && volExp / volAvg >= volMult);
  const volUnknown = useOf && (volExp == null || volAvg == null);

  // blocked reason
  let blocked = null;
  let modeStatus = "Waiting";
  if (!connected) { modeStatus = "Blocked"; blocked = "MT5 not connected"; }
  else if (isWeekend || fridayLate) { modeStatus = "Blocked"; blocked = "Market closed / weekend"; }
  else if (phase === "pre") { modeStatus = "Waiting"; blocked = "Before 09:30 ET — range not started"; }
  else if (phase === "building") { modeStatus = "Waiting"; blocked = null; }
  else if (phase === "cutoff") { modeStatus = "Blocked"; blocked = "11:00 AM hard cutoff reached"; }
  else if (equityStopHit) { modeStatus = "Blocked"; blocked = "Equity is below this strategy's stop level"; }
  else if (dailyLossHit) { modeStatus = "Blocked"; blocked = "Daily loss limit reached"; }
  else if (targetReached) { modeStatus = "Blocked"; blocked = "Daily profit target reached"; }
  else if (cooldownActive) { modeStatus = "Blocked"; blocked = "Cooldown active after consecutive losses"; }
  else if (!spreadOk) { modeStatus = "Blocked"; blocked = "Spread too high"; }
  else if (!rangeOk) { modeStatus = "Waiting"; blocked = "No range data from MT5"; }
  else if (!rangeSizeOk) { modeStatus = "Waiting"; blocked = `Range size invalid (${rangeSize != null ? rangeSize.toFixed(1) : "--"} pts)`; }
  else if (!atrOk) { modeStatus = "Waiting"; blocked = atr == null ? "No ATR data from MT5" : "ATR volatility filter not met"; }
  else if (capHit) { modeStatus = "Blocked"; blocked = "Daily trade cap reached"; }
  else { modeStatus = "Active"; }

  // live message
  let msg = "No market data yet";
  if (connected) {
    if (phase === "building") msg = "Building Opening Range (09:30–10:00 ET).";
    else if (phase === "pre") msg = "Range starts at 09:30 AM ET.";
    else if (blocked && modeStatus === "Blocked") msg = `Blocked: ${blocked.toLowerCase()}.`;
    else if (breakout === "Buy pending close" && volUnknown) msg = "BUY breakout forming — awaiting order-flow confirmation.";
    else if (breakout === "Sell pending close" && volUnknown) msg = "SELL breakout forming — awaiting order-flow confirmation.";
    else if (breakout === "Buy pending close" && !volExpansionOk) msg = "BUY breakout forming — volume participation weak.";
    else if (breakout === "Sell pending close" && !volExpansionOk) msg = "SELL breakout forming — volume participation weak.";
    else if (breakout === "Buy pending close") msg = "Price is above the range and volume is high enough. The M5 candle has not been checked.";
    else if (breakout === "Sell pending close") msg = "Price is below the range and volume is high enough. The M5 candle has not been checked.";
    else msg = "Price is inside the opening range.";
  }

  // planned trade (illustrative based on current range + price proxy)
  let planned = null;
  const rr = s.ofor_risk_reward ?? 2;
  const slBuf = s.ofor_sl_buffer_points ?? 5;
  if (rangeOk && price != null && (breakout === "Buy pending close" || breakout === "Sell pending close")) {
    const isBuy = breakout === "Buy pending close";
    const retestRef = isBuy ? orHigh : orLow;
    const sl = isBuy ? Math.min(retestRef, price) - slBuf : Math.max(retestRef, price) + slBuf;
    const risk = Math.abs(price - sl);
    const tp = isBuy ? price + risk * rr : price - risk * rr;
    planned = { dir: isBuy ? "BUY" : "SELL", entry: price, sl, tp, risk, rr };
  }

  if (loading) { modeStatus = "Waiting"; blocked = null; msg = "Loading live data…"; }
  const closedToday = loading || failed.includes("closed trades") ? "--" : money(realizedToday);
  const fmt = (v, d = 2) => (v == null ? "--" : Number(v).toFixed(d));
  const modeTone = modeStatus === "Active" ? "up" : modeStatus === "Blocked" ? "down" : "warn";

  const etTimeStr = `${String(now.hh).padStart(2, "0")}:${String(now.mm).padStart(2, "0")}:${String(now.seconds).padStart(2, "0")}`;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <GlassCard className="p-0 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-fuchsia-500/15 flex items-center justify-center">
              <Waves className="w-5 h-5 text-fuchsia-300" />
            </div>
            <div>
              <h3 className="font-heading text-sm font-black text-white tracking-wide leading-tight">{STRATEGY_NAME}</h3>
              <p className="text-xs text-white/60">{pair} · M5 · Opening Range 09:30–10:00 ET</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-green-400" : "bg-[#F4606F]"}`} />
            <span className="text-[11px] font-heading whitespace-nowrap text-white/80">{loading ? "CHECKING" : connected ? "MT5 ON" : "NO MT5"}</span>
          </div>
        </div>

        <MonitorNotice failed={failed} onRetry={load} />

        {/* Mode status banner */}
        <div className="mx-4 mt-3 rounded-xl px-3 py-2.5 flex items-center gap-2"
          style={{ background: modeStatus === "Blocked" ? "rgba(244,96,111,0.08)" : modeStatus === "Active" ? "rgba(59,228,119,0.08)" : "rgba(217,70,239,0.07)", border: `1px solid ${modeStatus === "Blocked" ? "rgba(244,96,111,0.25)" : modeStatus === "Active" ? "rgba(59,228,119,0.25)" : "rgba(217,70,239,0.25)"}` }}>
          {loading ? <Loader2 className="w-4 h-4 text-fuchsia-300 animate-spin motion-reduce:animate-none" /> : modeStatus === "Blocked" ? <ShieldAlert className="w-4 h-4 text-[#F4606F]" /> : modeStatus === "Active" ? <CheckCircle2 className="w-4 h-4 text-[#FFD77A]" /> : <Activity className="w-4 h-4 text-fuchsia-300" />}
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-heading tracking-wide" style={{ color: modeStatus === "Blocked" ? "#ff9d9d" : modeStatus === "Active" ? "#8FEFB5" : "#e8b4f8" }}>OPENING RANGE: {MODE_LABEL[modeStatus]}</p>
            <p className="text-xs text-white/85">{msg}</p>
          </div>
        </div>

        {/* Time + phase */}
        <div className="grid grid-cols-2 gap-2 px-4 pt-3">
          <Chip label="Current ET Time" value={etTimeStr} tone="cool" />
          <Chip label="Phase" value={phaseLabel} tone={phase === "entry" ? "up" : phase === "closed" || phase === "cutoff" ? "down" : "cool"} />
        </div>

        {/* Countdowns */}
        <div className="grid grid-cols-2 gap-2 px-4 pt-2">
          <Chip label="Countdown to 10:00" value={cdToOpen != null ? fmtClock(cdToOpen) : "--"} tone={phase === "pre" || phase === "building" ? "warn" : "neutral"} />
          <Chip label="Countdown to 11:00" value={cdToCutoff != null ? fmtClock(cdToCutoff) : phase === "cutoff" ? "00:00:00" : "--"} tone={phase === "entry" ? "warn" : "neutral"} />
        </div>

        {/* Opening range levels + price */}
        <div className="grid grid-cols-3 gap-2 px-4 pt-2">
          <Chip label="Range High" value={fmt(orHigh, 1)} tone="up" />
          <Chip label="Range Mid" value={fmt(orMid, 1)} tone="neutral" />
          <Chip label="Range Low" value={fmt(orLow, 1)} tone="down" />
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 pt-2">
          <Chip label="Current Price" value={fmt(price, 1)} tone="cool" />
          <Chip label="Range size (price)" value={rangeSize != null ? rangeSize.toFixed(1) : "--"} tone={rangeSizeOk ? "up" : "warn"} />
          <Chip label="Spread (pts)" value={spread == null ? "--" : spread} tone={!spreadOk ? "down" : "neutral"} />
        </div>

        {/* Status rows */}
        <div className="px-4 pt-3 space-y-1.5">
          <StatusRow icon={Box} label="Range Building" value={phase === "building" ? "In progress" : phase === "entry" || phase === "cutoff" ? (rangeOk ? "Complete" : "No data") : "Pending"} tone={phase === "building" ? "warn" : phase === "entry" && rangeOk ? "up" : "neutral"} />
          <StatusRow icon={Clock} label="Entry Window" value={phase === "entry" ? "Open" : "Closed"} tone={phase === "entry" ? "up" : "down"} />
          <StatusRow icon={breakout.startsWith("Buy") ? TrendingUp : breakout.startsWith("Sell") ? TrendingDown : Minus} label="Breakout Status" value={breakout} tone={breakout.startsWith("Buy") ? "up" : breakout.startsWith("Sell") ? "down" : "neutral"} />
          <StatusRow icon={Waves} label="Volume" value={volUnknown ? "No data" : !useOf ? "Not used" : volExpansionOk ? "High enough" : "Too low"} tone={!useOf || volUnknown ? "neutral" : volExpansionOk ? "up" : "warn"} />
          <StatusRow icon={Layers} label="Trades Today" value={`${tradesTakenToday} / ${maxTrades}`} tone={capHit ? "down" : "neutral"} />
          <StatusRow icon={Gauge} label="ATR 14" value={fmt(atr, 2)} tone={atr == null ? "neutral" : atrOk ? "up" : "warn"} />
        </div>

        {/* Planned trade */}
        {planned && (
          <div className="mx-4 mt-3 rounded-xl px-3 py-3 space-y-1.5" style={{ background: "rgba(217,70,239,0.06)", border: "1px solid rgba(217,70,239,0.2)" }}>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-heading tracking-wider text-fuchsia-300">EXAMPLE LEVELS, NOT AN ORDER</p>
              <span className={`text-[11px] font-heading font-bold ${planned.dir === "BUY" ? "text-[#FFD77A]" : "text-[#F4606F]"}`}>{planned.dir}</span>
            </div>
            <StatusRow icon={Crosshair} label="Entry" value={fmt(planned.entry, 1)} tone="cool" />
            <StatusRow icon={Lock} label="Stop Loss" value={fmt(planned.sl, 1)} tone="down" />
            <StatusRow icon={Target} label="Take Profit" value={fmt(planned.tp, 1)} tone="up" />
            <StatusRow icon={Activity} label="Risk Distance" value={fmt(planned.risk, 1)} tone="warn" />
            <StatusRow icon={Gauge} label="Risk : Reward" value={`1 : ${planned.rr}`} tone="up" />
          </div>
        )}

        {/* Protection grid */}
        <div className="grid grid-cols-2 gap-2 px-4 pt-3">
          <Chip label="Closed P&L today" value={closedToday} tone={realizedToday > 0 ? "up" : realizedToday < 0 ? "down" : "neutral"} />
          <Chip label="Consecutive Losses" value={`${consecLosses} / ${maxConsec}`} tone={consecLosses >= maxConsec ? "down" : "neutral"} />
          <Chip label="Equity Stop" value={equityStopLevel != null ? `$${fmt(equityStopLevel, 2)}` : "--"} tone={equityStopHit ? "down" : "neutral"} />
          <Chip label="Daily Target" value={`${closedToday} / $${fmt(dailyTarget, 0)}`} tone={targetReached ? "up" : "neutral"} />
        </div>

        {/* Footer */}
        {blocked && modeStatus === "Blocked" ? (
          <div className="mx-4 mt-3 mb-4 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: "rgba(244,96,111,0.06)", border: "1px solid rgba(244,96,111,0.2)" }}>
            <XCircle className="w-3.5 h-3.5 text-[#F4606F] shrink-0" />
            <p className="text-xs text-[#ff9d9d]">{blocked}</p>
          </div>
        ) : modeStatus === "Active" ? (
          <div className="mx-4 mt-3 mb-4 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: "rgba(59,228,119,0.06)", border: "1px solid rgba(59,228,119,0.2)" }}>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#FFD77A] shrink-0" />
            <p className="text-xs text-[#8FEFB5]">The entry window is open by the clock. No order is placed by this card.</p>
          </div>
        ) : (
          <div className="mx-4 mt-3 mb-4 flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: "rgba(217,70,239,0.05)", border: "1px solid rgba(217,70,239,0.18)" }}>
            <Activity className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
            <p className="text-xs text-white/80">{blocked ? `${blocked}.` : "Building range / waiting for order-flow confirmation."}</p>
          </div>
        )}

        {/* Config summary */}
        <div className="px-4 pb-4 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
          {[
            ["Symbol", pair],
            ["Timeframe", "M5"],
            ["Lot Size", s.ofor_lot_size ?? "0.01"],
            ["Max Trades/Day", s.ofor_max_trades_per_day ?? 2],
            ["Risk Reward", `1:${s.ofor_risk_reward ?? 2}`],
            ["SL Buffer (pts)", s.ofor_sl_buffer_points ?? 5],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between border-b border-white/5 py-1">
              <span className="text-white/60">{k}</span>
              <span className="text-white/80 font-heading font-bold">{v}</span>
            </div>
          ))}
        </div>
      </GlassCard>
    </motion.div>
  );
}