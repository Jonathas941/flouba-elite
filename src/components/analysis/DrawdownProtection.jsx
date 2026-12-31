import React, { useState, useEffect } from "react";
import { Shield, AlertTriangle } from "lucide-react";
import { base44 } from "@/api/base44Client";
import LoadError from "@/components/trade/LoadError";

const LIMITS = [
  { key: "max_daily_drawdown",   label: "Daily limit",   placeholder: "Not set" },
  { key: "max_weekly_drawdown",  label: "Weekly limit",  placeholder: "Not set" },
  { key: "max_monthly_drawdown", label: "Monthly limit", placeholder: "Not set" },
];

export default function DrawdownProtection() {
  const [limits, setLimits]     = useState(/** @type {any} */ ({}));
  const [settingsId, setId]     = useState(null);
  const [saving, setSaving]     = useState(false);
  const [loading, setLoading]   = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveState, setSaveState] = useState(null); // { ok, text }

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const list = await base44.entities.BotSettings.list();
      if (list[0]) {
        setId(list[0].id);
        setLimits({
          max_daily_drawdown:   list[0].max_daily_drawdown   ?? "",
          max_weekly_drawdown:  list[0].max_weekly_drawdown  ?? "",
          max_monthly_drawdown: list[0].max_monthly_drawdown ?? "",
        });
      } else {
        setLoadError("No saved settings were found for this account.");
      }
    } catch (e) {
      setLoadError(e?.message || "No reply from the server.");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!settingsId) return;
    setSaving(true);
    setSaveState(null);
    try {
      await base44.entities.BotSettings.update(settingsId, {
        max_daily_drawdown:   parseFloat(limits.max_daily_drawdown)   || null,
        max_weekly_drawdown:  parseFloat(limits.max_weekly_drawdown)  || null,
        max_monthly_drawdown: parseFloat(limits.max_monthly_drawdown) || null,
      });
      setSaveState({ ok: true, text: "Saved." });
    } catch (e) {
      setSaveState({ ok: false, text: `Not saved. ${e?.message || "No reply from the server."}` });
    }
    setSaving(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Shield className="w-4 h-4 text-red-400" aria-hidden="true" />
        <h2 className="font-heading font-bold text-sm text-white uppercase tracking-wide">Drawdown limits</h2>
      </div>
      <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-[#F5C542]/10 border border-[#F5C542]/40">
        <AlertTriangle className="w-4 h-4 text-[#F5C542] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs text-white/90 leading-relaxed">
          These limits do not stop the robot. They are saved, and the daily one shows a warning while the Statistics page is open.
          The robot uses its own daily loss limit, set in Settings.
        </p>
      </div>
      {loadError && <LoadError title="Your limits could not be loaded" message={loadError} onRetry={load} busy={loading} />}

      {LIMITS.map(({ key, label, placeholder }) => (
        <div key={key} className="rounded-xl px-3 py-2.5"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <label htmlFor={`dd-${key}`} className="block text-xs text-white/70">{label} (% of balance)</label>
          <input
            id={`dd-${key}`}
            disabled={loading || !settingsId}
            type="number"
            inputMode="decimal"
            value={limits[key] ?? ""}
            onChange={(e) => setLimits((p) => ({ ...p, [key]: e.target.value }))}
            placeholder={loading ? "Loading…" : placeholder}
            className="w-full h-11 bg-transparent font-heading font-bold text-base text-white outline-none rounded focus-visible:ring-1 focus-visible:ring-[#F5C542] placeholder:text-white/50 disabled:opacity-60"
          />
        </div>
      ))}

      <button
        onClick={save}
        disabled={saving || !settingsId}
        className="w-full h-11 rounded-xl font-heading font-black text-xs tracking-widest text-white disabled:opacity-50"
        style={{ background: "rgba(220,38,38,0.8)", boxShadow: "0 0 20px rgba(220,38,38,0.2)" }}
      >
        {saving ? "SAVING…" : "SAVE LIMITS"}
      </button>
      {saveState && <p role="status" className={`text-xs text-center ${saveState.ok ? "text-green-400" : "text-red-400"}`}>{saveState.text}</p>}
    </div>
  );
}