import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { ToggleRow, SegmentRow } from "@/components/settings/SettingRow";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const { toast } = useToast();

  useEffect(() => {
    (async () => {
      const rows = await base44.entities.RedLineSettings.list("-created_date", 1);
      if (rows?.[0]) setRec(rows[0]);
      else setRec(await base44.entities.RedLineSettings.create({ ...DEFAULTS }));
    })();
  }, []);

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

  if (!rec) {
    return (
      <GlassCard>
        <div className="flex items-center justify-center py-6">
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
          <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">Red Line SMA50 M1</p>
          <p className="text-[11px] text-white/70">Primary direction filter for XAU</p>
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
        desc="XAU trades only with the last closed M1 candle against the SMA50."
        checked={rec.enabled !== false}
        onChange={(v) => set("enabled", v)}
      />

      <SegmentRow
        label="Allowed direction"
        options={["BOTH", "BUY ONLY", "SELL ONLY"]}
        value={rec.allowed_direction || "BOTH"}
        onChange={(v) => set("allowed_direction", v)}
      />

      <div className="grid grid-cols-2 gap-3 py-3">
        <div>
          <Label className="text-xs uppercase tracking-widest text-muted-foreground">SMA period</Label>
          <Input
            type="number"
            value={rec.sma_period ?? 50}
            onChange={(e) => set("sma_period", parseFloat(e.target.value) || 50)}
            className="bg-white/5 border-red-500/20 rounded-xl h-11 mt-1"
          />
        </div>
        <div>
          <Label className="text-xs uppercase tracking-widest text-muted-foreground">Timeframe / Method</Label>
          <div className="h-11 mt-1 rounded-xl bg-white/5 border border-red-500/20 flex items-center px-3">
            <span className="text-sm text-white/70">M1 · Simple</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl px-3 py-2 mb-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
        <p className="text-[11px] uppercase tracking-[0.15em] text-white/70 mb-1">Last decision</p>
        <p className="text-[11px] font-heading font-bold"
          style={{ color: rec.last_decision === "BUY" ? "#F5C542" : rec.last_decision === "SELL" ? "#FF3131" : "rgba(255,255,255,0.55)" }}>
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
        <div className="flex items-start gap-2 rounded-xl px-3 py-2 mb-3" style={{ background: "rgba(255,204,66,0.07)", border: "1px solid rgba(255,204,66,0.28)" }}>
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-amber-200/80 leading-relaxed">
            Waiting for SMA50 M1 data from EA. Until it sends them the red line filter stays inactive and the trend logic decides.
          </p>
        </div>
      )}

      <Button onClick={save} disabled={saving} className="w-full h-11 rounded-xl font-heading tracking-widest text-[11px] bg-red-600 hover:bg-red-500">
        <Save className="w-3.5 h-3.5 mr-1.5" />
        {saving ? "SAVING…" : "SAVE RED LINE"}
      </Button>
    </GlassCard>
  );
}