import React, { useId, useState } from "react";
import { Drawer } from "vaul";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Mobile-first select using Vaul Drawer instead of a Popover.
 * Props: value, onChange, options (string[] | {label, value}[]), placeholder, label,
 * labelledBy (id of a visible label outside the component)
 */
export default function MobileSelect({ value, onChange, options = [], placeholder = "Select…", label, labelledBy = undefined, className = "" }) {
  const [open, setOpen] = useState(false);
  const valueId = useId();

  const normalized = options.map((o) =>
    typeof o === "string" ? { label: o, value: o } : o
  );

  const selected = normalized.find((o) => o.value === value);

  return (
    <Drawer.Root open={open} onOpenChange={setOpen}>
      <Drawer.Trigger asChild>
        <button
          type="button"
          aria-labelledby={labelledBy ? `${labelledBy} ${valueId}` : undefined}
          className={cn(
            "w-full flex items-center justify-between px-4 h-11 rounded-xl glass text-sm font-semibold text-white transition-opacity active:opacity-70",
            className
          )}
        >
          <span id={valueId} className={cn("min-w-0 text-left break-words", !selected && "text-muted-foreground")}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 ml-2" aria-hidden="true" />
        </button>
      </Drawer.Trigger>

      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/60 z-[100]" />
        <Drawer.Content
          className="fixed bottom-0 left-0 right-0 z-[101] max-w-md mx-auto outline-none"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="rounded-t-3xl overflow-hidden"
            style={{ background: "rgba(20,16,18,0.98)", border: "1px solid rgba(255,236,200,0.12)", borderBottom: "none" }}>
            {/* drag handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            <Drawer.Title className={label ? "font-heading text-xs uppercase tracking-widest text-muted-foreground text-center py-3 border-b border-white/5" : "sr-only"}>
              {label || placeholder}
            </Drawer.Title>

            <div className="py-2 max-h-[60vh] overscroll-contain overflow-y-auto">
              {normalized.map((opt) => {
                const active = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { onChange(opt.value); setOpen(false); }}
                    className={cn(
                      "w-full min-h-[48px] flex items-center justify-between gap-3 text-left px-5 py-4 text-sm font-semibold transition-colors active:bg-white/5",
                      active ? "text-primary" : "text-white/80 hover:text-white"
                    )}
                  >
                    {opt.label}
                    {active && <Check className="w-4 h-4 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="h-2" />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}