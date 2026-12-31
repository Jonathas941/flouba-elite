export default function AiAutoExecuteSettings({ form, set, Field, NumberInput, Toggle }) {
  return (
    <div className="space-y-2.5">
      <Field label="Enable AI Auto-Execute">
        <Toggle value={form.ai_auto_execute_enabled} onChange={set("ai_auto_execute_enabled")} />
      </Field>
      {form.ai_auto_execute_enabled && (
        <>
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
            The app will place real trades on its own, without asking you first.
          </p>
          <Field label="Minimum signal score (0–100)">
            <NumberInput value={form.ai_auto_execute_min_score} onChange={set("ai_auto_execute_min_score")} min={0} max={100} />
          </Field>
          <p className="text-[11px] text-white/70 leading-relaxed">
            A signal is traded when its score is {form.ai_auto_execute_min_score} or more out of 100 and the risk checks pass.
            A high score does not mean the trade will win.
          </p>
        </>
      )}
      {!form.ai_auto_execute_enabled && (
        <p className="text-[11px] text-white/70 leading-relaxed">
          Off: the app does not trade AI signals on its own. You can still open them yourself from the AI Signals page.
        </p>
      )}
    </div>
  );
}