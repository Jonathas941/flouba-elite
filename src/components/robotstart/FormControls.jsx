import React, { createContext, useContext, useId } from "react";
import { motion } from "framer-motion";
import MobileSelect from "@/components/MobileSelect";

// Lets each control pick up the label text and ids of the Field around it.
const FieldContext = createContext({ labelId: undefined, inputId: undefined, label: undefined });

export function Field({ label, children }) {
  const id = useId();
  const labelId = `${id}-label`;
  const inputId = `${id}-input`;
  return (
    <FieldContext.Provider value={{ labelId, inputId, label }}>
      <div className="flex items-center justify-between gap-3 min-h-[44px]">
        <label id={labelId} htmlFor={inputId} className="flex-1 min-w-0 text-xs font-semibold leading-snug text-white/80">
          {label}
        </label>
        {children}
      </div>
    </FieldContext.Provider>
  );
}

export function NumberInput({ value, onChange, min, max = undefined, step = 1 }) {
  const { inputId } = useContext(FieldContext);
  return (
    <input
      id={inputId}
      type="number"
      inputMode="decimal"
      value={value}
      min={min ?? 0}
      max={max}
      step={step}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className="w-24 h-11 shrink-0 text-right px-2 rounded-lg font-bold text-base text-white bg-white/5 border border-white/15 focus:border-[#F5C542]/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#F5C542]"
    />
  );
}

export function SelectInput({ value, onChange, options }) {
  const { labelId, label } = useContext(FieldContext);
  return (
    <MobileSelect
      value={value}
      onChange={onChange}
      options={options}
      label={label}
      labelledBy={labelId}
      className="w-[55%] max-w-[220px] shrink-0 h-auto min-h-[44px] px-3 py-2 text-xs"
    />
  );
}

export function Toggle({ value, onChange }) {
  const { labelId } = useContext(FieldContext);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!value}
      aria-labelledby={labelId}
      onClick={() => onChange(!value)}
      className="h-11 w-14 shrink-0 flex items-center justify-end rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542]"
    >
      <span className={`w-11 h-6 rounded-full flex items-center transition-colors ${value ? "bg-[#F5C542]" : "bg-white/20"}`}>
        <motion.span
          className="block w-5 h-5 rounded-full bg-white shadow mx-0.5"
          initial={false}
          animate={{ x: value ? 20 : 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
        />
      </span>
    </button>
  );
}
