import React from "react";
import { money, pnlClass } from "./format";

const loss = (v) => (v != null ? money(-Math.abs(v)) : "--");

const METRICS = [
  { label: "Win Rate",      key: "win_rate",       fmt: (v) => v != null ? `${v.toFixed(1)}%` : "--" },
  { label: "Profit Factor", key: "profit_factor",  fmt: (v) => v == null ? "--" : v >= 999 ? "No losses yet" : v.toFixed(2) },
  { label: "Won Today",     key: "today_profit",   fmt: money, color: pnlClass },
  { label: "Lost Today",    key: "today_loss",      fmt: money, color: pnlClass },
  { label: "Open Trades",   key: "open_trades",    fmt: (v) => v ?? "--" },
  { label: "Closed Trades", key: "closed_trades",  fmt: (v) => v ?? "--" },
  { label: "Avg Win",       key: "avg_win",        fmt: money, color: () => "text-green-400" },
  { label: "Avg Loss",      key: "avg_loss",       fmt: loss, color: () => "text-red-400" },
  { label: "Largest Win",   key: "largest_win",    fmt: money, color: () => "text-green-400" },
  { label: "Largest Loss",  key: "largest_loss",   fmt: loss, color: () => "text-red-400" },
];

export default function PerformancePanel({ stats }) {
  return (
    <div>
    <h2 className="text-[11px] uppercase tracking-widest text-white/60 font-heading mb-2">Results from your last {stats?.closed_trades >= 500 ? "500" : ""} closed trades</h2>
    <div className="grid grid-cols-2 gap-2">
      {METRICS.map(({ label, key, fmt, color }) => {
        const val = stats?.[key];
        const displayVal = fmt(val);
        const colorClass = color ? (val != null ? color(val) : "text-white/50") : (val != null ? "text-white" : "text-white/50");
        return (
          <div
            key={key}
            className="rounded-xl px-3 py-2.5 flex flex-col gap-0.5"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            <span className="text-[9px] uppercase tracking-widest text-white/60">{label}</span>
            <span className={`font-heading font-bold text-sm ${colorClass}`}>{displayVal}</span>
          </div>
        );
      })}
    </div>
    </div>
  );
}