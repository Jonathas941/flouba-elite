import React from "react";
import { Eye } from "lucide-react";
import LoadError from "@/components/trade/LoadError";

/** Status words for the strategy monitors. None of them means an order was sent. */
export const MODE_LABEL = { Active: "WATCHING", Waiting: "WAITING", Blocked: "CONDITIONS NOT MET" };

/** Names of the data sources that did not answer. */
export function failedParts({ acct, scan, quotes, pos, trades, settings }) {
  const parts = [];
  if (!acct?.ok) parts.push("MT5 account");
  if (!scan?.ok) parts.push("indicators");
  if (!quotes?.ok) parts.push("prices");
  if (pos !== undefined && !pos?.ok) parts.push("open positions");
  if (trades === null) parts.push("closed trades");
  if (settings === null) parts.push("settings");
  return parts;
}

/** Shown at the top of every strategy monitor card. */
export default function MonitorNotice({ failed = [], onRetry }) {
  return (
    <div className="mx-4 mt-3 space-y-2">
      <div className="flex items-start gap-2 text-white/70">
        <Eye className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs leading-relaxed">
          Monitor only, it sends no orders. The limits below are this strategy&apos;s own reference rules. The robot&apos;s engine uses its own.
        </p>
      </div>
      {failed.length > 0 && (
        <LoadError title="Some data did not load" message={`Missing: ${failed.join(", ")}. Values that depend on it are not reliable.`} onRetry={onRetry} />
      )}
    </div>
  );
}
