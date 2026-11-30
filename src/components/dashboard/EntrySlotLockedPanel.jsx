import React from "react";
import { motion } from "framer-motion";
import { AlertTriangle, RefreshCw, X, CheckCircle2 } from "lucide-react";
import HudPanel from "@/components/dashboard/hud/HudPanel";

/**
 * Shown when START is refused with ENTRY_SLOT_OCCUPIED.
 * Reports what actually holds the slot (open positions / pending commands from
 * the bridge) and the resulting verdict. It never sends, closes or reconciles
 * anything on the broker.
 */
export default function EntrySlotLockedPanel({ slot, loading, onRecheck, onDismiss }) {
  const open = slot?.open_positions ?? null;
  const pending = slot?.pending_commands ?? null;
  const stale = slot?.stale_flag === true;

  const verdict = loading
    ? "Reading the bridge…"
    : stale
      ? "No open positions and nothing queued — the EA is holding a stale entry flag."
      : open > 0
        ? `${open} position(s) open — the entry slot stays in use until the basket closes.`
        : pending > 0
          ? `${pending} command(s) still queued — the EA has not consumed them yet.`
          : "Slot state unknown — the bridge did not answer.";

  const steps = stale
    ? [
        "Remove the robot from the MT5 chart, then re-attach the EA.",
        "Keep the Robot_Id input the same so the account re-registers.",
        "Wait for the heartbeat to come back, then press START.",
      ]
    : [
        "Close the open position, or wait for its exit to free the basket slot.",
        "Delete any leftover pending order for this pair in MT5.",
        "Press RE-CHECK SLOT once MT5 is clean.",
      ];

  return (
    <HudPanel label="Entry Slot Locked" accent="#FFCC42">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#FFCC42] shrink-0 mt-0.5" />
        <p className="text-[11px] font-mono leading-relaxed text-white/70">
          START was refused because the bridge still holds an earlier entry. Nothing was closed or sent.
        </p>
      </div>

      <div className="mt-2.5 rounded-md px-2.5 py-2"
        style={{ background: "rgba(255,204,66,0.07)", border: "1px solid rgba(255,204,66,0.22)" }}>
        <div className="flex items-center justify-between">
          <span className="text-[8px] font-mono uppercase tracking-[0.15em] text-[#FFCC42]/60">Open positions</span>
          <span className="font-mono font-bold text-sm text-white">{open ?? "--"}</span>
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className="text-[8px] font-mono uppercase tracking-[0.15em] text-[#FFCC42]/60">Queued commands</span>
          <span className="font-mono font-bold text-sm text-white">{pending ?? "--"}</span>
        </div>
        <div className="flex items-start gap-1.5 mt-2 pt-2 border-t border-[#FFCC42]/15">
          {stale ? <CheckCircle2 className="w-3 h-3 text-[#FFCC42] shrink-0 mt-0.5" /> : null}
          <span className="text-[10px] font-mono leading-relaxed text-[#FFCC42]/90">{verdict}</span>
        </div>
      </div>

      <ul className="mt-2.5 space-y-1 text-[10px] font-mono text-white/45 leading-relaxed">
        {steps.map((s, i) => <li key={i}>• {s}</li>)}
      </ul>

      <div className="flex gap-2 mt-3">
        <motion.button
          onClick={onRecheck}
          whileTap={{ scale: 0.97 }}
          disabled={loading}
          className="flex-1 h-9 hud-clip-sm flex items-center justify-center gap-2 font-mono font-black tracking-[0.2em] text-[10px] text-[#FFCC42] disabled:opacity-40"
          style={{ background: "rgba(255,204,66,0.08)", border: "1px solid rgba(255,204,66,0.45)" }}
        >
          <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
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