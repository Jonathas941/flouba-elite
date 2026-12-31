import React, { useId } from "react";
import { Switch } from "@/components/ui/switch";

export function ToggleRow({ label, desc = "", checked, onChange }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3 min-h-[44px] border-b border-white/5 last:border-0">
      <div className="min-w-0">
        <p id={id} className="text-sm font-semibold text-white">{label}</p>
        {desc && <p id={`${id}-desc`} className="text-xs text-muted-foreground leading-relaxed">{desc}</p>}
      </div>
      <Switch
        checked={!!checked}
        onCheckedChange={onChange}
        aria-labelledby={id}
        aria-describedby={desc ? `${id}-desc` : undefined}
        className="relative after:absolute after:-inset-3.5 after:content-[''] "
      />
    </div>
  );
}

/** `labels` optionally maps an option value to the text shown for it. */
export function SegmentRow({ label = "", options, value, onChange, labels = null }) {
  const id = useId();
  return (
    <div className="py-3 border-b border-white/5 last:border-0" role="group" aria-labelledby={label ? id : undefined}>
      {label && <p id={id} className="text-sm font-semibold text-white mb-2">{label}</p>}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={`min-h-[44px] px-1 py-2 rounded-xl text-xs sm:text-sm font-semibold break-words transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542] ${value === o ? "bg-primary text-primary-foreground" : "bg-white/5 text-white/75"}`}
          >
            {labels?.[o] ?? o}
          </button>
        ))}
      </div>
    </div>
  );
}
