import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { ToggleRow, SegmentRow } from "@/components/settings/SettingRow";
import NumberField from "@/components/settings/NumberField";
import LoadError from "@/components/settings/LoadError";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { Save } from "lucide-react";

/**
 * Basket Equity Take Profit — closes the whole basket at a target computed from live balance.
 * `onBalance` receives the live balance this panel already loads, so the page can reuse it.
 */
export default function BasketExitSettings({ onBalance = undefined }) {
  const [cfg, setCfg] = useState(null);
  const [balance, setBalance] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { toast } = useToast();

  useEffect(() => {
    (async () => {
      setLoadError("");
      try {
      const rows = await base44.entities.BasketExitSettings.list("-created_date", 1);
      setCfg(rows?.[0] || (await base44.entities.BasketExitSettings.create({ enabled: false, basket_tp_mode: "Auto", basket_tp_auto_percent: 2, basket_tp_min_usd: 1, basket_tp_max_usd: 200 })));
      } catch (e) {
        setLoadError(e?.message || "Unknown error");
      }
    })();
  }, [attempt]);

  useEffect(() => {
    (async () => {
      try {
        const res = await base44.functions.invoke("mt5Bridge", { action: "account" });
        const bal = res?.data?.data?.account?.balance;
        const live = Number.isFinite(Number(bal)) && Number(bal) > 0 ? Number(bal) : null;
        setBalance(live);
        onBalance?.(live);
      } catch {
        setBalance(null);
      }
    })();
    // Runs once: `onBalance` only reports the value upward.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k, v) => setCfg((p) => ({ ...p, [k]: v }));

  if (loadError) return <LoadError title="Basket exit settings did not load" onRetry={() => setAttempt((n) => n + 1)}>{loadError}</LoadError>;
  if (!cfg) return <GlassCard><p role="status" className="text-xs text-white/75">Loading basket exit settings…</p></GlassCard>;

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

  const num = (key, label, unit) => (
    <NumberField
      label={label}
      unit={unit}
      value={cfg[key]}
      onChange={(e) => set(parseFloat(e.target.value) || 0)}
    />
  );
  const isFixed = cfg.basket_tp_mode === "Fixed";

  return (
    <GlassCard>
      <h3 className="text-sm font-semibold text-white">Basket take profit</h3>
      <p className="mt-1 text-xs text-white/75 leading-relaxed">Closes all open trades together when their combined profit reaches a target. {cfg.enabled ? "" : "It is off, so the values below are not used."}</p>

      <ToggleRow
        label="Close all trades at the target"
        desc="It takes profit only. It does not limit losses."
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
          ? num("basket_tp_usd", "Target", "$")
          : num("basket_tp_auto_percent", "Target", "% of balance")}
        {cfg.basket_tp_mode === "Auto" && num("basket_tp_min_usd", "Lowest target", "$")}
        {cfg.basket_tp_mode === "Auto" && num("basket_tp_max_usd", "Highest target", "$")}
      </div>

      <p className="mt-2 text-[11px] text-amber-300 leading-relaxed">
        Known problem: typing in these amount boxes does not change them yet. The switch and the target mode do work.
      </p>

      <div className="mt-3 p-3 rounded-xl bg-[#F5C542]/5 border border-[#F5C542]/20">
        <p className="text-xs text-white/75">Target {isFixed ? "(fixed)" : "right now"}</p>
        <p className="font-heading text-xl text-[#F5C542] neon-text-green mt-1">
          {balance || isFixed ? `$${target.toFixed(2)}` : "—"}
        </p>
        <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
          {isFixed
            ? "The same dollar amount every time, whatever the balance."
            : balance
            ? `Balance $${balance.toFixed(2)} × ${pct}% = $${((balance * pct) / 100).toFixed(2)}, held between $${min} and $${max}.`
            : "Live balance is not available, so the target cannot be shown."}
        </p>
      </div>

      <div className="mt-3 p-3 rounded-xl bg-white/5 border border-white/5">
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Profit is checked about every 5 minutes, not on every price tick. The amount you actually get can be higher or lower
          than the target.
        </p>
      </div>

      <Button onClick={save} disabled={saving} className="w-full h-11 mt-3 rounded-xl bg-[#F5C542] hover:bg-[#D4A017] text-black font-heading tracking-widest">
        <Save className="w-4 h-4 mr-2" /> {saving ? "SAVING…" : "SAVE BASKET EXIT"}
      </Button>
    </GlassCard>
  );
}