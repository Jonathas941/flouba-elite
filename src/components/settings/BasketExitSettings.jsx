import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { ToggleRow, SegmentRow } from "@/components/settings/SettingRow";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { Save } from "lucide-react";

/** Basket Equity Take Profit — closes the whole basket at a target computed from live balance. */
export default function BasketExitSettings({ settings }) {
  const [cfg, setCfg] = useState(null);
  const [balance, setBalance] = useState(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    (async () => {
      const rows = await base44.entities.BasketExitSettings.list("-created_date", 1);
      setCfg(rows?.[0] || (await base44.entities.BasketExitSettings.create({ enabled: false, basket_tp_mode: "Auto", basket_tp_auto_percent: 2, basket_tp_min_usd: 1, basket_tp_max_usd: 200 })));
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await base44.functions.invoke("mt5Bridge", { action: "account" });
        const bal = res?.data?.data?.account?.balance;
        setBalance(Number.isFinite(Number(bal)) && Number(bal) > 0 ? Number(bal) : null);
      } catch {
        setBalance(null);
      }
    })();
  }, []);

  const set = (k, v) => setCfg((p) => ({ ...p, [k]: v }));

  if (!cfg) return null;

  const pct = Number(cfg.basket_tp_auto_percent) || 0;
  const min = Number(cfg.basket_tp_min_usd) || 0;
  const max = Number(cfg.basket_tp_max_usd) || 0;
  const target = cfg.basket_tp_mode === "Fixed"
    ? Number(cfg.basket_tp_usd) || 0
    : (balance ? Math.round(Math.min(max, Math.max(min, (balance * pct) / 100)) * 100) / 100 : min);

  const save = async () => {
    setSaving(true);
    try {
      await base44.entities.BasketExitSettings.update(cfg.id, cfg);
      toast({ title: "Basket exit saved", description: "The monitor applies it on its next run." });
    } catch (e) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    }
    setSaving(false);
  };

  const num = (key, label) => (
    <div>
      <Label className="text-xs uppercase tracking-widest text-muted-foreground">{label}</Label>
      <Input
        type="number"
        value={cfg[key] ?? ""}
        onChange={(e) => set(parseFloat(e.target.value) || 0)}
        className="bg-white/5 border-red-500/20 rounded-xl h-11 mt-1"
      />
    </div>
  );

  return (
    <GlassCard>
      <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground mb-3">Basket Equity Take Profit</p>

      <ToggleRow
        label="Basket Close"
        desc="Close every open position together at the target"
        checked={!!cfg.enabled}
        onChange={(v) => set("enabled", v)}
      />

      <div className="mt-3">
        <SegmentRow
          label="Target Mode"
          options={["Auto", "Fixed"]}
          value={cfg.basket_tp_mode || "Auto"}
          onChange={(v) => set("basket_tp_mode", v)}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {cfg.basket_tp_mode === "Fixed"
          ? num("basket_tp_usd", "Target $")
          : num("basket_tp_auto_percent", "Target % of Balance")}
        {cfg.basket_tp_mode === "Auto" && num("basket_tp_min_usd", "Min $")}
        {cfg.basket_tp_mode === "Auto" && num("basket_tp_max_usd", "Max $")}
      </div>

      <div className="mt-3 p-3 rounded-xl bg-[#F5C542]/5 border border-[#F5C542]/20">
        <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Auto Calculator</p>
        <p className="font-heading text-xl text-[#F5C542] neon-text-green mt-1">
          {balance ? `$${target.toFixed(2)}` : "—"}
        </p>
        <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
          {balance
            ? `Balance $${balance.toFixed(2)} × ${pct}% = $${((balance * pct) / 100).toFixed(2)}, held between $${min} and $${max}.`
            : "Live balance unavailable — connect the EA to calculate the target."}
        </p>
      </div>

      <div className="mt-3 p-3 rounded-xl bg-white/5 border border-white/5">
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          When the basket's combined floating profit reaches the target, every position is closed in one
          command. The target is re-read each cycle, so it follows the balance as the account grows.
        </p>
      </div>

      <Button onClick={save} disabled={saving} className="w-full h-11 mt-3 rounded-xl bg-[#F5C542] hover:bg-[#D4A017] text-black font-heading tracking-widest">
        <Save className="w-4 h-4 mr-2" /> {saving ? "SAVING…" : "SAVE BASKET EXIT"}
      </Button>
    </GlassCard>
  );
}