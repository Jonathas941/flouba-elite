import React from "react";
import { motion } from "framer-motion";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import HudPanel from "@/components/dashboard/hud/HudPanel";

/**
 * Shown when START is refused with ENTRY_SLOT_OCCUPIED.
 * Explains what is holding the slot (live positions from the bridge) and lets
 * the user re-check after clearing it in MT5. It never sends, closes or
 * reconciles anything on the broker.
 */
export default function EntrySlotLockedPanel({ positions = [], onRecheck, onDismiss }) {
  const count = positions.length;
  const rows = positions.slice(0, 3);

  return (
    <HudPanel label="Entry Slot Locked" accent="#FFCC42">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#FFCC42] shrink-0 mt-0.5" />
        <p className="text-[11px] font-mono leading-relaxed text-white/70">
          The bridge still holds an earlier entry, so START was refused. Nothing was closed or sent.
        </p>
      </div>

      <div className="mt-2.5 rounded-md px-2.5 py-2"
        style={{ background: "rgba(255,204,66,0.07)", border: "1px solid rgba(255,204,66,0.22)" }}>
        <div className="flex items-center justify-between">
          <span className="text-[8px] font-mono uppercase tracking-[0.15em] text-[#FFCC42]/60">Open positions</span>
          <span className="font-mono font-bold text-sm text-white">{count}</span>
        </div>
        {rows.map((p, i) => (
          <div key={p.ticket ?? i} className="flex items-center justify-between mt-1">
            <span className="text-[10px] font-mono text-white/60">
              {p.symbol || "--"} · {p.direction || p.type || "--"} · {p.lot ?? p.volume ?? "--"}
            </span>
            <span className={`text-[10px] font-mono ${Number(p.profit) >= 0 ? "text-[#00FF41]" : "text-[#FF3131]"}`}>
              {p.profit == null ? "--" : `${Number(p.profit) >= 0 ? "+" : ""}${Number(p.profit).toFixed(2)}`}
            </span>
          </div>
        ))}
      </div>

      <ul className="mt-2.5 space-y-1 text-[10px] font-mono text-white/45 leading-relaxed">
        <li>• If a position is open above, the basket slot is in use — close it or wait for its exit.</li>
        <li>• Delete any leftover pending order for this pair in the MT5 terminal.</li>
        <li>• If both are clear, restart the EA once so it releases the slot.</li>
      </ul>

      <div className="flex gap-2 mt-3">
        <motion.button
          onClick={onRecheck}
          whileTap={{ scale: 0.97 }}
          className="flex-1 h-9 hud-clip-sm flex items-center justify-center gap-2 font-mono font-black tracking-[0.2em] text-[10px] text-[#FFCC42]"
          style={{ background: "rgba(255,204,66,0.08)", border: "1px solid rgba(255,204,66,0.45)" }}
        >
          <RefreshCw className="w-3 h-3" />
          RE-CHECK SLOT
        </motion.button>
        <motion.button
          onClick={onDismiss}
          whileTap={{ scale: 0.97 }}
          className="h-9 px-3 hud-clip-sm flex items-center justify-center gap-1.5 font-mono font-black tracking-[0.2em] text-[10px] text-white/50"
          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.12)" }}
        >
          <X className="w-3 h-3" />
          HIDE
        </motion.button>
      </div>
    </HudPanel>
  );
}