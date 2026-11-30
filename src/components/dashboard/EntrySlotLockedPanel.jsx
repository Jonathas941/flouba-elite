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
  const flat = slot?.broker_flat === true;
  const blockers = Array.isArray(slot?.server_blockers) ? slot.server_blockers : [];
  const stale = false; // kept for the icon slot below; the lock is never "just a stale EA flag"

  const verdict = loading
    ? "Reading the bridge…"
    : !slot
      ? "Slot state unavailable — the bridge did not answer."
      : open > 0
        ? `${open} position(s) open — the slot stays in use until that basket closes.`
        : pending > 0
          ? `${pending} command(s) still queued — the EA has not consumed them yet.`
          : flat
            ? "MT5 is flat, but the bridge server still holds an unresolved earlier entry in its records."
            : "Slot state unknown — positions or queue could not be read.";

  const steps = open > 0 || pending > 0
    ? [
        "Let the open position exit (SL/TP/trailing) or close it yourself in MT5.",
        "Delete any leftover pending order for this pair in MT5.",
        "Press RE-CHECK SLOT once MT5 is clean.",
      ]
    : [
        "Restarting or re-attaching the EA does NOT release this lock — it lives in the bridge server's records.",
        "On the VPS server, an admin must: pause the slot, verify MT5 positions/orders/history, then reconcile and resume it.",
        "After the admin release, press RE-CHECK SLOT, then START.",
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
        {blockers.length > 0 && (
          <div className="mt-2 pt-2 border-t border-[#FFCC42]/15">
            <span className="text-[8px] font-mono uppercase tracking-[0.15em] text-[#FFCC42]/60">Bridge server reports</span>
            {blockers.map((b, i) => (
              <div key={i} className="text-[10px] font-mono text-white/70 leading-relaxed mt-0.5">• {b}</div>
            ))}
          </div>
        )}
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