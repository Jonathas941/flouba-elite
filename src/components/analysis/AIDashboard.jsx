import React from "react";
import { motion } from "framer-motion";
import {
  TrendingUp, TrendingDown, Activity, Zap, Target, Radio, Brain,
} from "lucide-react";
import { price } from "@/components/trade/format";
import { conditionState, conditionText, readings } from "@/components/scanner/readings";

function Metric({ label, value, color = "text-white", small = false }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] uppercase tracking-wider text-white/60 font-heading">{label}</span>
      <span className={`font-heading font-bold ${small ? "text-[11px]" : "text-sm"} ${color} leading-tight`}>{value ?? "--"}</span>
    </div>
  );
}

const STRATEGY_META = {
  "Momentum Scalping": { color: "text-green-400",  border: "border-green-500/30",  bg: "bg-green-500/10",  icon: TrendingUp },
  "Range Breakout":    { color: "text-sky-400",    border: "border-sky-500/30",    bg: "bg-sky-500/10",    icon: Activity },
  "Volatility Spike":  { color: "text-amber-400",  border: "border-amber-500/30",  bg: "bg-amber-500/10",  icon: Zap },
  "Hybrid Manual":     { color: "text-purple-400", border: "border-purple-500/30", bg: "bg-purple-500/10", icon: Target },
  "HFT Scalper":       { color: "text-pink-400",   border: "border-pink-500/30",   bg: "bg-pink-500/10",   icon: Zap },
  "Auto":              { color: "text-white/60",   border: "border-white/15",      bg: "bg-white/5",       icon: Brain },
};

const STRATEGY_LABELS = {
  momentum_scalping: "Momentum Scalping",
  range_breakout:    "Range Breakout",
  volatility_spike:  "Volatility Spike",
  hybrid_manual:     "Hybrid Manual",
  hft_scalper:       "HFT Scalper",
  auto:              "Auto",
};

function strategyLabel(raw) {
  if (!raw) return "Auto";
  return STRATEGY_LABELS[raw] || raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * AIDashboard — renders the live AI scanner panel using REAL data
 * pulled from the MT5 backend's scanner_status endpoint (no simulated values).
 * Props: scanner — raw scanner object { strategy, symbol, signal_score, last_signal, reason, conditions, indicators, risk }
 */
export default function AIDashboard({ scanner }) {
  if (!scanner) {
    return (
      <div className="py-8 flex flex-col items-center gap-3 text-center rounded-2xl"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <Radio className="w-7 h-7 text-white/15" />
        <p className="font-heading text-xs uppercase tracking-widest text-white/60">No scan data yet</p>
      </div>
    );
  }

  const r = readings(scanner);
  const strategy = strategyLabel(scanner.strategy);
  const sm = STRATEGY_META[strategy] || STRATEGY_META["Auto"];
  const StratIcon = sm.icon;

  const score = r.score;
  const scoreColor = score == null ? "text-white/60" : score >= 85 ? "text-green-400"
    : score >= 70 ? "text-amber-400"
    : score >= 60 ? "text-orange-400" : "text-white/70";

  const direction = r.signal;

  const adxColor = r.adx == null ? "text-white/60" : r.adx > 20 ? "text-green-400" : "text-red-400";
  // The EMA 20/50 position gives the trend. No averages means no trend is shown.
  const trend = r.emaTrend === "up" ? "Up" : r.emaTrend === "down" ? "Down" : "No data";
  const trendColor = r.emaTrend === "up" ? "text-green-400" : r.emaTrend === "down" ? "text-red-400" : "text-white/60";
  const priceAboveEma200 = r.ema200 != null && r.bid != null ? r.bid > r.ema200 : null;

  // Example distances from the current ATR. The engine sets the real SL and TP.
  const slDistance = r.atr != null ? (r.atr * 1.5).toFixed(2) : "--";
  const tpDistance = r.atr != null ? (r.atr * 3.0).toFixed(2) : "--";

  return (
    <div className="space-y-2">

      {/* ── AI Strategy Banner ─────────────────────────────────────────── */}
      <div className={`flex items-center justify-between px-4 py-3 rounded-2xl border ${sm.border} ${sm.bg}`}>
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${sm.bg} border ${sm.border}`}>
            <StratIcon className={`w-4 h-4 ${sm.color}`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <Brain className="w-3 h-3 text-white/60" aria-hidden="true" />
              <span className="text-[11px] text-white/60">Strategy label</span>
            </div>
            <p className={`font-heading font-black text-sm tracking-wide ${sm.color}`}>{strategy}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-widest text-white/70 font-heading">{scanner.symbol}</p>
        </div>
      </div>

      {/* ── Trade Quality Score ────────────────────────────────────────── */}
      <div className="rounded-2xl px-4 py-4 flex items-center justify-between"
        style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div>
          <p className="text-[11px] uppercase tracking-widest text-white/60 font-heading mb-1">Scan score</p>
          <div className="flex items-end gap-1">
            <span className={`font-heading font-black text-4xl ${scoreColor}`}>{score ?? "--"}</span>
            <span className="font-heading text-sm text-white/50 mb-1">/100</span>
          </div>
          <div className="w-40 h-1.5 bg-white/5 rounded-full overflow-hidden mt-2">
            <motion.div
              className={`h-full rounded-full ${score >= 85 ? "bg-green-500" : score >= 70 ? "bg-amber-500" : score >= 60 ? "bg-orange-500" : "bg-white/15"}`}
              initial={{ width: 0 }}
              animate={{ width: `${score ?? 0}%` }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className={`px-2 py-1 rounded-lg font-heading font-black text-[11px] tracking-widest ${
            direction === "BUY"
              ? "bg-green-500/20 text-green-400 border border-green-500/40"
              : direction === "SELL"
              ? "bg-primary/20 text-primary border border-primary/40"
              : "bg-white/5 text-white/70 border border-white/15"
          }`}>
            {direction === "BUY" && <TrendingUp className="w-3 h-3 inline mr-1" aria-hidden="true" />}
            {direction === "SELL" && <TrendingDown className="w-3 h-3 inline mr-1" aria-hidden="true" />}
            {direction || "NO SIGNAL"}
          </div>
        </div>
      </div>

      {/* ── Reason (why no trade yet) ─────────────────────────────────── */}
      {scanner.reason && (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10">
          <Activity className="w-4 h-4 text-white/60 shrink-0" aria-hidden="true" />
          <p className="text-xs text-white/70">{scanner.reason}</p>
        </div>
      )}

      {/* ── Live Indicators Grid (real MT5 values) ─────────────────────── */}
      <div className="grid grid-cols-3 divide-x divide-white/5 rounded-xl overflow-hidden"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="px-3 py-2.5">
          <Metric label="Trend" value={trend} color={trendColor} small />
        </div>
        <div className="px-3 py-2.5">
          <Metric label="Bid" value={price(r.bid)} small />
        </div>
        <div className="px-3 py-2.5">
          <Metric label="Ask" value={price(r.ask)} small />
        </div>
      </div>

      <div className="grid grid-cols-4 divide-x divide-white/5 rounded-xl overflow-hidden"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="px-2 py-2.5">
          <Metric label="ADX" value={r.adx?.toFixed(1)} color={adxColor} small />
        </div>
        <div className="px-2 py-2.5">
          <Metric label="RSI" value={r.rsi?.toFixed(1)} small />
        </div>
        <div className="px-2 py-2.5">
          <Metric label="ATR" value={r.atr?.toFixed(2)} small />
        </div>
        <div className="px-2 py-2.5">
          <Metric label="Spread" value={r.spread != null ? `${r.spread} pts` : "--"} small />
        </div>
      </div>

      {/* ── Moving Averages (EMA 20/50/200) — trend confirmation & dynamic S/R ── */}
      <div className="grid grid-cols-3 divide-x divide-white/5 rounded-xl overflow-hidden"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="px-2 py-2.5">
          <Metric label="EMA 20" value={price(r.ema20)} small />
        </div>
        <div className="px-2 py-2.5">
          <Metric label="EMA 50" value={price(r.ema50)} small />
        </div>
        <div className="px-2 py-2.5">
          <Metric
            label="EMA 200"
            value={price(r.ema200)}
            color={priceAboveEma200 == null ? "text-white" : priceAboveEma200 ? "text-green-400" : "text-red-400"}
            small
          />
        </div>
      </div>

      {/* ── Live Conditions ───────────────────────────────────────────── */}
      {scanner.conditions?.length > 0 && (
        <div className="px-4 py-3 rounded-xl space-y-1"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <p className="text-[11px] uppercase tracking-widest text-white/60 font-heading mb-2">Conditions checked</p>
          {scanner.conditions.map((label, i) => {
            const state = conditionState(label);
            return (
              <div key={i} className="flex items-start gap-2">
                <span className={`w-3 shrink-0 text-xs font-bold ${state === "ok" ? "text-green-400" : state === "bad" ? "text-red-400" : "text-white/60"}`}>
                  {state === "ok" ? "✓" : state === "bad" ? "✗" : "–"}
                </span>
                <span className={`text-xs ${state === "bad" ? "text-red-300" : "text-white/70"}`}>{conditionText(label)}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* ── SL/TP (derived from real ATR) ──────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl px-3 py-2.5 flex flex-col gap-0.5"
          style={{ background: "rgba(244,96,111,0.06)", border: "1px solid rgba(244,96,111,0.15)" }}>
          <span className="text-[10px] uppercase tracking-widest text-red-400 font-heading">Example SL distance</span>
          <span className="font-heading font-bold text-sm text-red-400">{slDistance}</span>
        </div>
        <div className="rounded-xl px-3 py-2.5 flex flex-col gap-0.5"
          style={{ background: "rgba(74,222,128,0.06)", border: "1px solid rgba(74,222,128,0.15)" }}>
          <span className="text-[10px] uppercase tracking-widest text-green-400 font-heading">Example TP distance</span>
          <span className="font-heading font-bold text-sm text-green-400">{tpDistance}</span>
        </div>
      </div>
      <p className="text-xs text-white/50">
        In price units: 1.5 and 3 times the current ATR. The engine sets the real stop-loss and take-profit when it places an order.
      </p>
    </div>
  );
}