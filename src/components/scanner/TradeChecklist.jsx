import React from "react";
import { CheckCircle2, MinusCircle, XCircle, ShieldCheck } from "lucide-react";
import { readings } from "./readings";

/**
 * Entry checklist: compares the current MT5 scan with a few common rules.
 * It is a reading aid only. It does not decide or block orders.
 * `ok` is null when the data needed for a line is missing.
 */
export default function TradeChecklist({ scanner }) {
  if (!scanner) return null;
  const { adx, rsi, atr, score, emaTrend } = readings(scanner);

  const items = [
    {
      label: "Strong trend (ADX above 25)",
      ok: adx == null || emaTrend == null ? null : adx > 25,
    },
    {
      label: emaTrend === "up" ? "Momentum agrees with the uptrend (RSI above 55)"
        : emaTrend === "down" ? "Momentum agrees with the downtrend (RSI below 45)"
        : "Momentum agrees with the trend (RSI)",
      ok: rsi == null || emaTrend == null ? null : emaTrend === "up" ? rsi > 55 : rsi < 45,
    },
    {
      label: "Volatility reading available (ATR)",
      ok: atr == null ? null : atr > 0,
    },
    {
      label: "Scan score is 65 or more",
      ok: score == null ? null : score >= 65,
    },
  ];

  const allPass = items.every((i) => i.ok);
  const missing = items.some((i) => i.ok == null);

  return (
    <div className="rounded-2xl px-4 py-3 space-y-2"
      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck className={`w-3.5 h-3.5 ${allPass ? "text-green-400" : "text-white/50"}`} aria-hidden="true" />
        <h2 className="text-[11px] uppercase tracking-widest text-white/60 font-heading">Entry checklist</h2>
      </div>
      <div className="space-y-1.5">
        {items.map((item) => (
          <div key={item.label} className="flex items-center gap-2">
            {item.ok
              ? <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" aria-label="Yes" />
              : item.ok == null
                ? <MinusCircle className="w-4 h-4 text-white/50 shrink-0" aria-label="No data" />
                : <XCircle className="w-4 h-4 text-red-400 shrink-0" aria-label="No" />}
            <span className="text-xs text-white/70">{item.label}{item.ok == null ? " (no data)" : ""}</span>
          </div>
        ))}
      </div>
      <p className={`text-xs font-bold pt-2 border-t border-white/5 ${allPass ? "text-green-400" : "text-white/70"}`}>
        {allPass ? "All these conditions are met" : missing ? "Some data is missing" : "Not all conditions are met"}
      </p>
      <p className="text-xs text-white/50 leading-snug">A reading aid only. It does not decide orders, and a trade can still lose when everything here is met.</p>
    </div>
  );
}