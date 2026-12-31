import React from "react";
import { Link } from "react-router-dom";
import { BarChart3, ChevronRight } from "lucide-react";
import { signed, toneClass } from "./format";

export default function PerformanceCard({ perf }) {
  const { totalProfit, winRate, profitFactor, trades, days = [] } = perf;
  return (
    <section className="gold-card p-4 flex flex-col">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-[#F5C542]" />
        <h2 className="font-semibold text-base text-white">Closed trades</h2>
      </div>

      {trades == null ? (
        <p className="mt-3 text-sm text-white/80">Trade history has not loaded yet.</p>
      ) : trades === 0 ? (
        <p className="mt-3 text-sm text-white/80">No closed trades recorded yet. Results appear here after the first trade closes.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 gap-x-3 gap-y-3 mt-3">
            <Item label="Net P/L" value={signed(totalProfit)} tone={toneClass(totalProfit)} />
            <Item label="Trades" value={trades >= 1000 ? "Latest 1,000" : String(trades)} />
            <Item label="Win rate" value={`${winRate.toFixed(1)}%`} />
            <Item label="Profit factor" value={profitFactor >= 999 ? "No losses" : profitFactor.toFixed(2)} />
          </dl>
          {days.length > 0 && <DailyBars days={days} />}
        </>
      )}
      <Link to="/statistics" className="mt-auto pt-1 min-h-[44px] flex items-center justify-between text-sm font-semibold text-[#F5C542]">
        Open Analytics <ChevronRight className="w-4 h-4" />
      </Link>
    </section>
  );
}

function Item({ label, value, tone = "text-white" }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-white/75">{label}</dt>
      <dd className={`font-bold text-lg leading-tight tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

const short = (n) => {
  const a = Math.abs(n);
  const s = a >= 1000 ? `${(a / 1000).toFixed(1)}k` : a >= 100 ? a.toFixed(0) : a.toFixed(2);
  return `${n > 0 ? "+" : n < 0 ? "-" : ""}${s}`;
};

/** Net result per day. Gains rise above the zero line, losses drop below it. */
function DailyBars({ days }) {
  const HALF = 34;
  const max = Math.max(...days.map((d) => Math.abs(d.profit))) || 1;
  const height = (v) => (v === 0 ? 0 : Math.max(3, (Math.abs(v) / max) * HALF));
  return (
    <figure className="mt-4">
      <figcaption className="text-xs text-white/75 mb-1">
        Net P/L ($) per day, last {days.length === 1 ? "day" : `${days.length} days`} with closed trades
      </figcaption>
      <ol className="flex">
        {days.map((d) => (
          <li key={d.key} className="flex-1 min-w-0 text-center" title={`${d.label}: ${signed(d.profit)}, ${d.count} trade${d.count === 1 ? "" : "s"}`}>
            <span className="block text-[11px] leading-4 text-white/90 tabular-nums">{short(d.profit)}</span>
            <span className="block relative" style={{ height: HALF * 2 }} aria-hidden>
              <span className="absolute inset-x-0 top-1/2 h-px bg-white/30" />
              <span className="absolute left-1/2 -translate-x-1/2 w-5 max-w-[70%]"
                style={d.profit >= 0
                  ? { bottom: "50%", height: height(d.profit), background: "#2FBF63", borderRadius: "4px 4px 0 0" }
                  : { top: "50%", height: height(d.profit), background: "#E2404F", borderRadius: "0 0 4px 4px" }} />
            </span>
            <span className="block text-[11px] leading-4 text-white/75">{d.label}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
