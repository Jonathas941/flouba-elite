import React from "react";

export default function HudPanel({ label, accent = "#F5C542", children, className = "", bodyClassName = "" }) {
  return (
    <div className={`gold-card ${className}`}>
      {label && (
        <div className="px-4 pt-4 pb-2 flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: accent }} aria-hidden />
          <span className="text-sm font-semibold text-white">{label}</span>
        </div>
      )}
      <div className={label ? `px-4 pb-4 ${bodyClassName}` : `p-4 ${bodyClassName}`}>{children}</div>
    </div>
  );
}
