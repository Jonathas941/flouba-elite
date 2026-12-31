export default function PyramidingSettings({ form, set, Field, NumberInput, SelectInput, Toggle }) {
  return (
    <div className="space-y-2.5">
      <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
        Higher risk: pyramiding opens more trades in the same direction while one is already open. If gold turns back, every layer loses at the same time.
      </p>
      <Field label="Enable Pyramiding">
        <Toggle value={form.pyramiding_enabled} onChange={set("pyramiding_enabled")} />
      </Field>
      {form.pyramiding_enabled && (
        <>
          <Field label="Add a trade every ($ of gold price move)">
            <NumberInput value={form.pyramiding_step_usd} onChange={set("pyramiding_step_usd")} min={0.1} step={0.1} />
          </Field>
          <Field label="Max trades in the same direction">
            <NumberInput value={form.pyramiding_max_layers} onChange={set("pyramiding_max_layers")} min={2} />
          </Field>
          <Field label="Lot size of each added trade">
            <NumberInput value={form.pyramiding_lot_size} onChange={set("pyramiding_lot_size")} min={0.01} step={0.01} />
          </Field>
          <Field label="Only with the higher-timeframe trend">
            <Toggle value={form.pyramiding_require_trend} onChange={set("pyramiding_require_trend")} />
          </Field>
          {form.pyramiding_require_trend && (
            <>
              <Field label="Trend Timeframe">
                <SelectInput value={form.pyramiding_trend_timeframe} onChange={set("pyramiding_trend_timeframe")} options={["M15", "H1", "H4"]} />
              </Field>
              <Field label="Trend EMA Period">
                <NumberInput value={form.pyramiding_trend_ema_period} onChange={set("pyramiding_trend_ema_period")} min={5} />
              </Field>
            </>
          )}
        </>
      )}
      <Field label="Enable Trailing TP">
        <Toggle value={form.trailing_tp_enabled} onChange={set("trailing_tp_enabled")} />
      </Field>
      {form.trailing_tp_enabled && (
        <>
          <Field label="Start trailing after ($ of price move)">
            <NumberInput value={form.trailing_trigger_usd} onChange={set("trailing_trigger_usd")} min={0.1} step={0.1} />
          </Field>
          <Field label="Trailing Distance ($)">
            <NumberInput value={form.trailing_tp_distance_usd} onChange={set("trailing_tp_distance_usd")} min={0.1} step={0.1} />
          </Field>
          <Field label="Progressive Tightening">
            <Toggle value={form.trailing_tp_tighten_enabled} onChange={set("trailing_tp_tighten_enabled")} />
          </Field>
          {form.trailing_tp_tighten_enabled && (
            <>
              <Field label="Min Trailing Distance ($)">
                <NumberInput value={form.trailing_tp_min_distance_usd} onChange={set("trailing_tp_min_distance_usd")} min={0.1} step={0.1} />
              </Field>
              <p className="text-[11px] text-white/70 leading-relaxed">
                Distance shrinks from ${form.trailing_tp_distance_usd} to ${form.trailing_tp_min_distance_usd} as profit grows.
              </p>
            </>
          )}
        </>
      )}
      <p className="text-[11px] text-white/70 leading-relaxed">
        When pyramiding is on, a trade is added each time gold moves ${form.pyramiding_step_usd} in your favour. When Trailing TP is on, the take profit follows the price after a move of ${form.trailing_trigger_usd}. Both are checked every few minutes, not on every price tick.
      </p>
    </div>
  );
}