import React, { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Labelled number input. `onChange` receives the raw input event. */
export default function NumberField({ label, unit = "", hint = "", value, onChange, ...props }) {
  const id = useId();
  return (
    <div className="min-w-0 flex flex-col">
      <Label htmlFor={id} className="text-xs font-semibold text-white/85 leading-snug">
        {label}{unit && <span className="font-normal text-muted-foreground"> ({unit})</span>}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        value={value ?? ""}
        onChange={onChange}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="bg-white/5 border-red-500/20 rounded-xl h-11 mt-1.5 text-base"
        {...props}
      />
      {hint && <p id={`${id}-hint`} className="mt-1 text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}
