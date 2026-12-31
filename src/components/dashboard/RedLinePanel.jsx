import React, { useEffect, useState } from "react";
import { mt5Api } from "@/lib/mt5Api";
import HudPanel from "@/components/dashboard/hud/HudPanel";
import { pollInterval } from "@/lib/visibleInterval";

const fmt = (v) => (v == null || Number.isNaN(Number(v)) ? "--" : Number(v).toFixed(2));

export default function RedLinePanel() {
  const [ind, setInd] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await mt5Api.scannerStatus();
        const i = res?.ok ? (res.data?.scanner?.indicators || res.data?.indicators || null) : null;
        if (alive) setInd(i || {});
      } catch {
        if (alive) setInd({});
      }
    };
    load();
    const id = pollInterval(load, 15000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const sma = ind?.sma_50_m1 ?? null;
  const smaNow = ind?.sma_50_m1_now ?? null;
  const close = ind?.m1_close ?? null;
  const bid = ind?.bid ?? null;
  const hasData = sma != null && close != null;

  let badge = {
    label: "Waiting for SMA50 M1 data from MT5",
    color: "#9ca3af",
    bg: "rgba(255,255,255,0.04)",
    border: "rgba(255,255,255,0.14)",
  };
  if (hasData) {
    if (close === sma) {
      badge = { label: "Closed exactly on the line: no direction", color: "#9ca3af", bg: "rgba(255,255,255,0.04)", border: "rgba(255,255,255,0.14)" };
    } else if (close > sma) {
      badge = { label: "M1 closed above the red line: buy side", color: "#F5C542", bg: "rgba(245,197,66,0.08)", border: "rgba(245,197,66,0.35)" };
    } else {
      badge = { label: "M1 closed below the red line: sell side", color: "#FF7A86", bg: "rgba(244,96,111,0.08)", border: "rgba(244,96,111,0.35)" };
    }
  }

  return (
    <HudPanel label="Red Line SMA50 M1" accent="#F4606F">
      <div className="grid grid-cols-3 divide-x divide-[#F4606F]/10">
        {[
          { label: "SMA50 M1", value: fmt(sma) },
          { label: "M1 CLOSE", value: fmt(close) },
          { label: "BID", value: fmt(bid) },
        ].map(({ label, value }) => (
          <div key={label} className="py-1 px-2 flex flex-col gap-0.5 items-center text-center">
            <span className="text-[11px] font-mono text-white/75">{label}</span>
            <span className={`font-mono font-bold text-sm ${value === "--" ? "text-white/60" : "text-white"}`}>{value}</span>
          </div>
        ))}
      </div>

      <div className="mt-2 rounded-xl px-3 py-2 flex items-center justify-center gap-2"
        style={{ background: badge.bg, border: `1px solid ${badge.border}` }}>
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: badge.color, boxShadow: `0 0 8px ${badge.color}` }} />
        <span className="font-bold text-[13px] leading-snug text-center" style={{ color: badge.color }}>
          {badge.label}
        </span>
      </div>

      {hasData && smaNow != null && (
        <p className="mt-1.5 text-center text-xs text-white/75">
          Current forming SMA50 M1: {fmt(smaNow)}
        </p>
      )}
    </HudPanel>
  );
}