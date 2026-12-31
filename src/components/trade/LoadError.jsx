import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

/** Shown when data could not be loaded, so a failure is never mistaken for a zero. */
export default function LoadError({ title = "Could not load this data", message = "", onRetry = null, busy = false }) {
  return (
    <div role="alert" className="rounded-xl p-4 text-center" style={{ background: "rgba(245,197,66,0.06)", border: "1px solid rgba(245,197,66,0.30)" }}>
      <AlertTriangle className="w-5 h-5 mx-auto mb-2 text-[#F5C542]" aria-hidden="true" />
      <p className="text-sm font-semibold text-white">{title}</p>
      {message && <p className="text-xs text-white/60 mt-1 break-words">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={() => onRetry()}
          disabled={busy}
          className="mt-3 inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl text-xs font-heading font-bold text-[#F5C542] border border-[#F5C542]/40 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
          {busy ? "Loading…" : "Try again"}
        </button>
      )}
    </div>
  );
}
