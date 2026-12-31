import React from "react";
import { TrendingUp } from "lucide-react";

export default function WinCompoundingSettings({ form, set, Field, NumberInput, Toggle }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5">
        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
        <p className="text-[11px] uppercase tracking-[0.12em] text-emerald-400 font-heading font-bold">Win Compounding</p>
      </div>
      <p className="text-[11px] text-white/70 leading-relaxed">
        After each winning trade, the next lot is multiplied. Bigger lots also mean a bigger loss when a trade fails.
      </p>
      <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
        Higher risk: one loss at a raised lot can cancel several earlier wins.
      </p>
      <Field label="Enable Win Compounding">
        <Toggle value={form.win_compounding_enabled} onChange={set("win_compounding_enabled")} />
      </Field>
      {form.win_compounding_enabled && (
        <>
          <Field label="Multiplier (×)">
            <NumberInput value={form.win_compounding_multiplier} onChange={set("win_compounding_multiplier")} min={1} step={0.1} />
          </Field>
          <Field label="Base Lot">
            <NumberInput value={form.win_compounding_base_lot} onChange={set("win_compounding_base_lot")} min={0.01} step={0.01} />
          </Field>
          <Field label="Highest lot allowed">
            <NumberInput value={form.win_compounding_max_lot} onChange={set("win_compounding_max_lot")} min={0.01} step={0.05} />
          </Field>
          <Field label="Reset on Loss">
            <Toggle value={form.win_compounding_reset_on_loss} onChange={set("win_compounding_reset_on_loss")} />
          </Field>
          <p className="text-[11px] text-white/70 leading-relaxed">
            {form.win_compounding_reset_on_loss
              ? "Any losing trade puts the lot back to the base lot."
              : "The lot stays raised after a loss, up to the max lot. This is the riskier choice."}
          </p>
        </>
      )}
    </div>
  );
}