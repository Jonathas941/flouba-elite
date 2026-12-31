import React, { useId, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";

export default function CollapsibleSection({ title, defaultOpen = false, accent = "white", badge = "", badgeTone = "neutral", children }) {
  const panelId = useId();
  const badgeClass =
    badgeTone === "danger" ? "bg-red-500/15 text-red-300 border-red-500/40"
    : badgeTone === "on" ? "bg-[#F5C542]/15 text-[#F5C542] border-[#F5C542]/40"
    : "bg-white/5 text-white/70 border-white/15";
  const [open, setOpen] = useState(defaultOpen);
  const accentClass =
    accent === "red" ? "text-red-400"
    : accent === "blue" ? "text-blue-400"
    : accent === "purple" ? "text-purple-400"
    : accent === "green" ? "text-[#F5C542]"
    : accent === "gold" ? "text-[#F5C542]"
    : "text-white/85";
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        className="w-full min-h-[48px] flex items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F5C542]"
      >
        <span className={`flex-1 min-w-0 text-xs uppercase tracking-[0.08em] font-heading font-bold ${accentClass}`}>
          {title}
        </span>
        {badge && <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>{badge}</span>}
        <motion.div animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="w-3.5 h-3.5 text-white/70" aria-hidden="true" />
        </motion.div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-1 space-y-2.5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}