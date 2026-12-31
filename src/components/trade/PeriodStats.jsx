import React from "react";
import { money, pnlClass } from "./format";

function StatBox({ label, stats }) {
  const net = stats.netProfit;
  return (
    <div
      className="rounded-xl px-3 py-3"
      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] uppercase tracking-widest text-white/70 font-heading">{label}</span>
        <span className="text-[10px] text-white/60 font-heading">{stats.trades} closed {stats.trades === 1 ? "trade" : "trades"}</span>
      </div>
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[10px] text-white/60 uppercase tracking-wider">Net P&amp;L</span>
        <span className={`font-heading font-black text-base ${pnlClass(net)}`}>{money(net)}</span>
      </div>
      <div className="grid grid-cols-3 gap-1 text-center">
        <div className="rounded-lg py-1.5" style={{ background: "rgba(34,197,94,0.06)" }}>
          <p className="text-[10px] text-green-400/80 uppercase tracking-wider">Wins</p>
          <p className="font-heading font-bold text-sm text-green-400">{stats.wins}</p>
        </div>
        <div className="rounded-lg py-1.5" style={{ background: "rgba(244,96,111,0.06)" }}>
          <p className="text-[10px] text-red-400/80 uppercase tracking-wider">Losses</p>
          <p className="font-heading font-bold text-sm text-red-400">{stats.losses}</p>
        </div>
        <div className="rounded-lg py-1.5" style={{ background: "rgba(255,255,255,0.03)" }}>
          <p className="text-[10px] text-white/60 uppercase tracking-wider">Win %</p>
          <p className="font-heading font-bold text-sm text-white">
            {stats.winRate != null ? `${stats.winRate.toFixed(0)}%` : "--"}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function PeriodStats({ trades }) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const closed = trades.filter((t) => t.status === "Closed");

  const compute = (start) => {
    const periodTrades = closed.filter((t) => t.closed_at && new Date(t.closed_at) >= start);
    const wins = periodTrades.filter((t) => (t.profit ?? 0) > 0);
    const losses = periodTrades.filter((t) => (t.profit ?? 0) < 0);
    const netProfit = periodTrades.reduce((s, t) => s + (t.profit ?? 0), 0);
    return {
      trades: periodTrades.length,
      wins: wins.length,
      losses: losses.length,
      netProfit,
      winRate: periodTrades.length > 0 ? (wins.length / periodTrades.length) * 100 : null,
    };
  };

  return (
    <div className="space-y-2">
      <div>
        <h2 className="text-[11px] uppercase tracking-widest text-white/60 font-heading">Win / Loss Summary</h2>
        <p className="text-xs text-white/50 mt-0.5">
          Days start at midnight on this device.{closed.length >= 500 ? " Only the last 500 closed trades are counted." : ""}
        </p>
      </div>
      <StatBox label="Today" stats={compute(todayStart)} />
      <StatBox label="This Month" stats={compute(monthStart)} />
      <StatBox label="This Year" stats={compute(yearStart)} />
    </div>
  );
}