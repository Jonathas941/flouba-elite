import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { ToggleRow, SegmentRow } from "@/components/settings/SettingRow";
import NumberField from "@/components/settings/NumberField";
import LoadError from "@/components/settings/LoadError";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { Save, AlertTriangle } from "lucide-react";

const DEFAULTS = {
  enabled: true,
  sma_period: 50,
  timeframe: "M1",
  method: "Simple",
  allowed_direction: "BOTH",
};

export default function RedLineSettingsPanel() {
  const [rec, setRec] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { toast } = useToast();

  useEffect(() => {
    (async () => {
      setLoadError("");
      try {
      const rows = await base44.entities.RedLineSettings.list("-created_date", 1);
      if (rows?.[0]) setRec(rows[0]);
      else setRec(await base44.entities.RedLineSettings.create({ ...DEFAULTS }));
      } catch (e) {
        setLoadError(e?.message || "Unknown error");
      }
    })();
  }, [attempt]);

  const set = (k, v) => setRec((prev) => ({ ...prev, [k]: v }));

  const save = async () => {
    if (!rec?.id) return;
    setSaving(true);
    try {
      await base44.entities.RedLineSettings.update(rec.id, {
        enabled: rec.enabled !== false,
        sma_period: Number(rec.sma_period) || 50,
        timeframe: "M1",
        method: "Simple",
        allowed_direction: rec.allowed_direction || "BOTH",
      });
      toast({ title: "Red Line saved", description: "The SMA50 M1 direction filter is updated." });
    } catch (e) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    }
    setSaving(false);
  };

  if (loadError) {
    return <LoadError title="Red Line settings did not load" onRetry={() => setAttempt((n) => n + 1)}>{loadError}</LoadError>;
  }

  if (!rec) {
    return (
      <GlassCard>
        <div role="status" aria-label="Loading Red Line settings" className="flex items-center justify-center py-6">
          <div className="w-6 h-6 border-2 border-red-500/30 border-t-red-500 rounded-full animate-spin" />
        </div>
      </GlassCard>
    );
  }

  const dataMissing = rec.last_sma_50_m1 == null || rec.last_m1_close == null;

  return (
    <GlassCard>
      <div className="flex items-center justify-between mb-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Red Line (SMA50 on M1)</h3>
          <p className="text-[11px] text-white/70">Decides whether gold may be bought or sold</p>
        </div>
        <span className="text-[11px] font-heading tracking-widest px-2 py-1 rounded-full"
          style={rec.enabled !== false
            ? { color: "#F5C542", background: "rgba(245,197,66,0.1)" }
            : { color: "rgba(255,255,255,0.4)", background: "rgba(255,255,255,0.05)" }}>
          {rec.enabled !== false ? "ON" : "OFF"}
        </span>
      </div>

      <ToggleRow
        label="Enable Red Line rule"
        desc="Buy only when the last closed 1-minute candle is above the average line, sell only when it is below."
        checked={rec.enabled !== false}
        onChange={(v) => set("enabled", v)}
      />

      <SegmentRow
        label="Allowed direction"
        options={["BOTH", "BUY ONLY", "SELL ONLY"]}
        labels={{ BOTH: "Both", "BUY ONLY": "Buy only", "SELL ONLY": "Sell only" }}
        value={rec.allowed_direction || "BOTH"}
        onChange={(v) => set("allowed_direction", v)}
      />

      <div className="grid grid-cols-2 gap-3 py-3">
        <NumberField label="SMA period" unit="candles" value={rec.sma_period ?? 50} onChange={(e) => set("sma_period", parseFloat(e.target.value) || 50)} />
        <div>
          <p className="text-xs font-semibold text-white/85 leading-snug">Timeframe (fixed)</p>
          <div className="h-11 mt-1.5 rounded-xl bg-white/5 border border-red-500/20 flex items-center px-3">
            <span className="text-sm text-white/70">M1 · Simple</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl px-3 py-2 mb-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
        <p className="text-[11px] uppercase tracking-[0.15em] text-white/70 mb-1">Last decision</p>
        <p className="text-[11px] font-heading font-bold"
          style={{ color: rec.last_decision === "BUY" ? "#F5C542" : rec.last_decision === "SELL" ? "#F4606F" : "rgba(255,255,255,0.55)" }}>
          {rec.last_decision || "NO TRADE"}
        </p>
        <p className="text-[11px] text-white/70 mt-0.5 leading-relaxed">{rec.last_reason || "No decision logged yet."}</p>
        <div className="flex flex-wrap gap-3 mt-2 text-[11px] font-mono text-white/70">
          <span>M1 close: {rec.last_m1_close != null ? Number(rec.last_m1_close).toFixed(2) : "--"}</span>
          <span>SMA50: {rec.last_sma_50_m1 != null ? Number(rec.last_sma_50_m1).toFixed(2) : "--"}</span>
          <span>Bid: {rec.last_bid != null ? Number(rec.last_bid).toFixed(2) : "--"}</span>
        </div>
      </div>

      {dataMissing && (
        <div className="flex items-start gap-2 rounded-xl px-3 py-2 mb-3" style={{ background: "rgba(245,197,66,0.07)", border: "1px solid rgba(245,197,66,0.28)" }}>
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-amber-200/80 leading-relaxed">
            Waiting for SMA50 M1 data from EA. Until they arrive, this rule is not applied and the normal trend check decides.
          </p>
        </div>
      )}

      <Button onClick={save} disabled={saving} className="w-full h-11 rounded-xl font-heading tracking-widest text-xs bg-primary hover:bg-primary/90 text-primary-foreground">
        <Save className="w-3.5 h-3.5 mr-1.5" />
        {saving ? "SAVING…" : "SAVE RED LINE"}
      </Button>
    </GlassCard>
  );
}