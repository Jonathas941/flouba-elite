import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, ShieldCheck, Save } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useToast } from "@/components/ui/use-toast";
import { STRATEGY_PRESETS, presetRows } from "@/components/strategy/presets";
import LoadError from "@/components/trade/LoadError";
import { dateTime } from "@/components/trade/format";

export default function StrategyPresetsPanel() {
  const { toast } = useToast();
  const [settingsId, setSettingsId] = useState(null);
  const [appliedKey, setAppliedKey] = useState(null);
  const [appliedAt, setAppliedAt] = useState(null);
  const [savingKey, setSavingKey] = useState(null);
  const [loading, setLoading] = useState(true);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      base44.entities.BotSettings.list("-created_date", 1).catch(() => null),
      base44.entities.AppliedStrategyPreset.list("-applied_at", 1).catch(() => []),
    ]).then(([settings, applied]) => {
      if (!alive) return;
      setSettingsFailed(settings == null);
      setSettingsId(settings?.[0]?.id || null);
      setAppliedKey(applied?.[0]?.preset_key || null);
      setAppliedAt(applied?.[0]?.applied_at || null);
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [attempt]);

  const applyPreset = async (preset) => {
    setSavingKey(preset.key);
    try {
      const patch = { ...preset.config };
      if (settingsId) {
        await base44.entities.BotSettings.update(settingsId, patch);
      } else {
        const created = await base44.entities.BotSettings.create(patch);
        setSettingsId(created?.id || null);
      }
      const appliedAtIso = new Date().toISOString();
      await base44.entities.AppliedStrategyPreset.create({
        preset_key: preset.key,
        preset_name: preset.name,
        applied_at: appliedAtIso,
        config: patch,
      });
      setAppliedKey(preset.key);
      setAppliedAt(appliedAtIso);
      toast({
        title: `${preset.name} Saved`,
        description: "Settings saved. If the robot is already running, it uses them for its next trades.",
        duration: 5000,
      });
    } catch (e) {
      toast({ title: "Save Failed", description: e.message, variant: "destructive", duration: 5000 });
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="glass rounded-2xl p-6 flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#F5C542]" />
        <span role="status" className="text-xs text-white/60">Loading presets…</span>
      </div>
    );
  }

  if (settingsFailed) {
    return (
      <LoadError
        title="Your settings could not be loaded"
        message="Presets are hidden until your settings load, so nothing is saved in the wrong place."
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="glass rounded-2xl p-4 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#F5C542] shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed text-white/80">
          Saving a preset replaces your saved lot, risk and limit settings. It does not start the robot or open a trade by itself.
          If the robot is already running, its next trades use the new settings.
        </p>
      </div>

      {STRATEGY_PRESETS.map((preset) => {
        const isApplied = appliedKey === preset.key;
        const isSaving = savingKey === preset.key;
        return (
          <motion.div
            key={preset.key}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18 }}
            className="glass rounded-2xl p-4 space-y-3"
            style={isApplied ? { borderColor: "rgba(245,197,66,0.55)", boxShadow: "0 0 22px rgba(245,197,66,0.12)" } : undefined}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-heading text-sm font-black uppercase tracking-[0.12em] text-white">{preset.name}</h3>
                <p className="font-mono text-[11px] text-white/60 mt-0.5">{preset.tagline}</p>
              </div>
              <span
                className="shrink-0 px-2 py-1 rounded-md font-mono text-[11px] font-bold tracking-[0.15em]"
                style={preset.direction === "buy"
                  ? { background: "rgba(245,197,66,0.12)", color: "#F5C542", border: "1px solid rgba(245,197,66,0.35)" }
                  : { background: "rgba(255,204,66,0.10)", color: "#FFCC42", border: "1px solid rgba(255,204,66,0.3)" }}
              >
                {preset.direction === "buy" ? "BUY" : "BUY + SELL"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {presetRows(preset).map((row) => (
                <div key={row.label} className="flex items-center justify-between border-b border-white/5 pb-1">
                  <span className="font-mono text-[11px] uppercase tracking-wide text-white/60">{row.label}</span>
                  <span className="font-mono text-[11px] text-white/85">{row.value}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              aria-label={`Save ${preset.name} preset`}
              onClick={() => applyPreset(preset)}
              disabled={!!savingKey}
              className="w-full h-11 hud-clip-sm flex items-center justify-center gap-2 font-heading text-[11px] font-black uppercase tracking-[0.2em] transition-all disabled:opacity-50"
              style={isApplied
                ? { background: "rgba(245,197,66,0.10)", color: "#F5C542", border: "1px solid rgba(245,197,66,0.45)" }
                : { background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.14)" }}
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : isApplied ? <CheckCircle2 className="w-3.5 h-3.5" />
                : <Save className="w-3.5 h-3.5" />}
              {isSaving ? "Saving…" : isApplied ? "Saved" : "Save Preset"}
            </button>

            {isApplied && appliedAt && (
              <p className="text-xs text-[#F5C542] text-center">
                Last saved {dateTime(appliedAt)}
              </p>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}