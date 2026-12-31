import React, { useEffect, useRef, useState, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { pollInterval } from "@/lib/visibleInterval";

function fmtNum(v, digits = 2) {
  if (v == null || isNaN(v)) return null;
  return Number(v).toFixed(digits);
}

/**
 * Read-outs of the latest engine check. `onCheck` hands the same answer to the
 * dashboard ({ data, at } or { error }), so the page never needs a second call.
 */
export default function TerminalScanner({ active, connected, onCheck }) {
  const [engineData, setEngineData] = useState(null);
  const onCheckRef = useRef(onCheck);
  onCheckRef.current = onCheck;

  // Poll the trade decision engine for real indicator data
  const fetchEngineData = useCallback(async () => {
    if (!active || !connected) {
      setEngineData(null);
      onCheckRef.current?.(null);
      return;
    }
    try {
      const res = await base44.functions.invoke("tradeDecisionEngine", {});
      const d = res?.data;
      onCheckRef.current?.(d?.ok ? { data: d, at: Date.now() } : { error: d?.error || "No answer" });
      if (d?.ok && d.connected) {
        setEngineData(d);
      } else {
        setEngineData(null);
      }
    } catch (e) {
      onCheckRef.current?.({ error: e?.message || "Request failed" });
      setEngineData(null);
    }
  }, [active, connected]);

  // Refresh engine data every 60s while active
  useEffect(() => {
    fetchEngineData();
    if (!active || !connected) return;
    const interval = pollInterval(fetchEngineData, 60000);
    return () => clearInterval(interval);
  }, [fetchEngineData]);

  if (!active) {
    return <p className="text-sm text-white/80">Engine read-outs appear here while the bot is on.</p>;
  }
  if (!engineData) {
    return <p className="text-sm text-white/80">Waiting for an engine answer…</p>;
  }

  const ind = engineData.indicators || {};
  const pillars = Array.isArray(engineData.pillars) ? engineData.pillars : [];
  const values = [
    ["Regime", engineData.regime ? `${engineData.regime}${engineData.regime_dir ? ` (${engineData.regime_dir})` : ""}` : null],
    ["Score", pillars.length > 0 && engineData.score != null ? `${engineData.score}/100` : null],
    ["EMA 20", fmtNum(ind.ema_20)],
    ["EMA 50", fmtNum(ind.ema_50)],
    ["EMA 200", fmtNum(ind.ema_200)],
    ["RSI", fmtNum(ind.rsi, 1)],
    ["ADX", fmtNum(ind.adx, 1)],
    ["ATR", fmtNum(ind.atr)],
    ["Spread", fmtNum(ind.spread)],
  ].filter(([, v]) => v != null);

  if (values.length === 0 && pillars.length === 0) {
    return <p className="text-sm text-white/80">The last check had no live indicator values.</p>;
  }

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
        {values.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-white/75">{k}</dt>
            <dd className="text-sm font-semibold tabular-nums break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {pillars.length > 0 && (
        <ul className="border-t border-[#F5C542]/20 divide-y divide-[#F5C542]/10">
          {pillars.map((p) => (
            <li key={p.key || p.label} className="flex items-start justify-between gap-3 py-1.5 text-[13px]">
              <span className="text-white/85">{p.label}</span>
              <span className={`shrink-0 font-semibold ${p.pass ? "text-[#3BE477]" : "text-[#FFE29A]"}`}>{p.pass ? "Pass" : "Not met"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
