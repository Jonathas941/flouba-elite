import React from "react";
import GlassCard from "@/components/GlassCard";
import { SegmentRow } from "@/components/settings/SettingRow";
import NumberField from "@/components/settings/NumberField";
import { AlertTriangle } from "lucide-react";

export default function TrailingStopSettings({ s, set }) {
  const mode = s.trail_mode || "atr";
  const num = (key, label, unit, hint) => (
    <NumberField label={label} unit={unit} hint={hint} value={s[key]} onChange={(e) => set(key, parseFloat(e.target.value) || 0)} />
  );

  return (
    <GlassCard>
      <h3 className="text-sm font-semibold text-white">Trailing stop</h3>
      <p className="mt-1 text-xs text-white/75 leading-relaxed">Moves the stop loss behind the price as a trade goes into profit.{mode === "off" ? " It is off, so the values below are not used." : ""}</p>

      <SegmentRow
        label="Distance is set by"
        options={["off", "atr", "fixed"]}
        labels={{ off: "Off", atr: "Volatility (ATR)", fixed: "Fixed" }}
        value={mode}
        onChange={(v) => set("trail_mode", v)}
      />

      <div className="mt-3">
        <SegmentRow
          label="Start trailing"
          options={["after_tp1", "immediately"]}
          labels={{ after_tp1: "After TP1", immediately: "Right away" }}
          value={s.trail_start || "after_tp1"}
          onChange={(v) => set("trail_start", v)}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <SegmentRow
            label="ATR timeframe (volatility mode only)"
            options={["M1", "M5", "M15", "M30", "H1"]}
            value={s.trail_atr_timeframe || "M5"}
            onChange={(v) => set("trail_atr_timeframe", v)}
          />
        </div>
        {num("trail_atr_multiplier", "ATR multiplier", "×", mode === "atr" ? "Higher = stop further away." : "Used in Volatility mode only.")}
        {num("trail_fixed_distance", "Fixed distance", "$ of price", mode === "fixed" ? "" : "Used in Fixed mode only.")}
        {num("trail_min_step", "Smallest move", "$ of price", "The stop moves only when it improves by this much.")}
        {num("breakeven_offset", "Break-even offset", "$ of price", "Placed this far past the entry price.")}
      </div>

      <div className="mt-3 p-3 rounded-xl bg-white/5 border border-white/5">
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          The stop only moves in your favour, never backwards. Trades 2 and 3 move to break-even when trade 1 hits TP1. In a fast
          market a trade can still close at a worse price than the stop.
        </p>
      </div>

      <div className="mt-2 flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-amber-300/90 leading-relaxed">
          Saving here does not change the FloubaTradeManager EA in MT5. Enter the same values in the EA inputs on your VPS.
        </p>
      </div>
    </GlassCard>
  );
}