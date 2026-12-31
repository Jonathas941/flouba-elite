import React from "react";

const HTF_OPTIONS = ["M15", "H1"];

export default function TrendFilterSettings({ form, set, Field, NumberInput, SelectInput, Toggle }) {
  return (
    <div className="space-y-2.5">
      <p className="text-[11px] uppercase tracking-[0.12em] text-blue-400 font-heading font-bold">Higher-timeframe trend</p>
      <Field label="Enable Trend Filter">
        <Toggle value={form.trend_filter_enabled} onChange={set("trend_filter_enabled")} />
      </Field>
      {form.trend_filter_enabled && (
        <>
          <Field label="HTF Chart">
            <SelectInput value={form.trend_filter_timeframe} onChange={set("trend_filter_timeframe")} options={HTF_OPTIONS} />
          </Field>
          <Field label="EMA Period">
            <NumberInput value={form.trend_filter_ema_period} onChange={set("trend_filter_ema_period")} min={50} step={10} />
          </Field>
        </>
      )}
      <p className="text-[11px] text-white/70 leading-relaxed">
        Meant to allow only Buys when price is above the {form.trend_filter_ema_period} EMA on the {form.trend_filter_timeframe} chart, and only Sells when it is below.
      </p>
    </div>
  );
}