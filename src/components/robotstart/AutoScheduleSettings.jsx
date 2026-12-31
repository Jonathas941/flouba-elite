import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Calendar, Lock } from "lucide-react";

export default function AutoScheduleSettings({ form, set, Field, Toggle }) {
  return (
    <div className="rounded-2xl border border-purple-500/25 bg-purple-500/5 px-4 py-4 space-y-2.5">
      <div className="flex items-center gap-2 mb-1">
        <Calendar className="w-3.5 h-3.5 text-purple-400" />
        <p className="text-[11px] uppercase tracking-[0.12em] text-purple-400 font-heading font-bold">
          Auto Schedule
        </p>
      </div>

      {/* Auto-Start toggle */}
      <Field label="Start the robot every day">
        <Toggle value={form.auto_start_enabled} onChange={set("auto_start_enabled")} />
      </Field>

      {/* Auto-Start time picker */}
      <AnimatePresence>
        {form.auto_start_enabled && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <Field label="Start time (New York)">
              <input
                type="time"
                value={form.auto_start_time}
                onChange={(e) => set("auto_start_time")(e.target.value)}
                aria-label="Daily start time, New York time"
                className="w-32 h-11 text-right px-2 rounded-lg font-bold text-base text-white bg-white/5 border border-white/10 focus:border-purple-500/40 focus:outline-none"
              />
            </Field>
            <p className="text-[11px] text-white/70 leading-relaxed mt-1">
              The robot starts on its own at this time, New York time, if it is not already running and the market is open.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved as always ON, but the background monitor no longer stops the robot by itself */}
      <Field label="Daily limit checks (always on)">
        <div className="flex items-center gap-1.5" role="img" aria-label="Locked on">
          <Lock className="w-3 h-3 text-green-400" />
          <div className="w-11 h-6 rounded-full bg-green-500 flex items-center pointer-events-none">
            <div className="w-5 h-5 rounded-full bg-white shadow ml-[22px]" />
          </div>
        </div>
      </Field>

      <p className="text-[11px] text-white/70 leading-relaxed">
        When a daily limit is reached, the app stops opening new AI trades. It does not close trades that are already open, and
        it does not switch the robot off, unless Dynamic Daily Target is on in Bot Settings.
      </p>
    </div>
  );
}