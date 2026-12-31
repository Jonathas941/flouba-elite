import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { money } from "./format";

const onOff = (v) => (v ? "On" : "Off");

function dailyGoal(s) {
  if (s.daily_profit_target_enabled === false) return "Off";
  if (s.daily_profit_target_mode === "Auto") return "Auto";
  if (Number(s.daily_profit_target_percent) > 0) return `+${s.daily_profit_target_percent}%`;
  const amount = s.daily_profit_target_amount ?? s.daily_profit_target;
  return amount != null ? `+${money(amount)}` : "--";
}

/** What the saved settings say. No status claims: a setting is not proof of protection. */
export default function RiskCard({ settings, leverage }) {
  const s = settings;
  const rows = [
    ["Auto-Execute", s ? onOff(s.ai_auto_execute_enabled === true) : "--"],
    ["Mode", s?.trading_mode || "--"],
    ["Risk per trade", s?.risk_percentage != null ? `${s.risk_percentage}%` : "--"],
    ["Daily goal", s ? dailyGoal(s) : "--"],
    ["News filter", s ? onOff(s.news_filter !== false) : "--"],
    ["Leverage", leverage ? `1:${leverage}` : "--"],
  ];
  return (
    <section className="gold-card p-4 flex flex-col">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-[#F5C542]" />
        <h2 className="font-semibold text-base text-white">Your risk settings</h2>
      </div>
      <dl className="mt-1 text-sm divide-y divide-white/[0.07]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="text-white/65">{k}</dt>
            <dd className="font-semibold text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <Link to="/risk" className="mt-auto pt-1 min-h-[44px] flex items-center justify-between text-sm font-semibold text-[#F5C542]">
        Open Risk Manager <ChevronRight className="w-4 h-4" />
      </Link>
    </section>
  );
}
