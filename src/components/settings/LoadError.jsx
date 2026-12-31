import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function LoadError({ title = "Could not load", children = null, onRetry = null, busy = false }) {
  return (
    <div role="alert" className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{title}</p>
          {children && <div className="text-xs text-white/75 leading-relaxed mt-1 break-words">{children}</div>}
        </div>
      </div>
      {onRetry && (
        <Button type="button" onClick={onRetry} disabled={busy} className="w-full h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white">
          <RefreshCw className={`w-4 h-4 mr-2 ${busy ? "animate-spin" : ""}`} /> {busy ? "Trying again…" : "Try again"}
        </Button>
      )}
    </div>
  );
}
