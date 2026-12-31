import React from "react";
import GlassCard from "@/components/GlassCard";
import { Clock } from "lucide-react";

const ENTRY_WINDOWS = [
  { window: "03:00 – 06:00 ET", label: "London Pre-Open" },
  { window: "08:00 – 13:00 ET", label: "NY Session" },
];

export default function TradingHoursCard() {
  return (
    <GlassCard className="p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Clock className="w-3.5 h-3.5 text-[#F5C542]" />
        <h2 className="text-sm font-heading font-bold text-white/90">
          Suggested gold trading hours
        </h2>
      </div>
      <div className="space-y-2">
        {ENTRY_WINDOWS.map(({ window, label }) => (
          <div key={window} className="flex items-center justify-between gap-2 bg-black/30 rounded-lg p-2.5 border border-white/5">
            <span className="text-xs text-white/90 font-bold font-mono">{window}</span>
            <span className="text-xs text-right text-white/60">{label}</span>
          </div>
        ))}
      </div>
      <div className="flex items-start gap-2 bg-yellow-500/5 border border-yellow-500/20 rounded-lg p-2.5">
        <Clock className="w-3.5 h-3.5 text-yellow-400 mt-0.5 flex-shrink-0" />
        <p className="text-xs text-yellow-300">
          These hours are a guide (ET is New York time). The app does not block signals that arrive outside them.
        </p>
      </div>
    </GlassCard>
  );
}