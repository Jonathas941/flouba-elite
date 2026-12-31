import React from "react";
import { Clock, Info } from "lucide-react";
import { ago, toMs } from "./format";
import useNow from "./useNow";

const STALE_MS = 5 * 60 * 1000;

/**
 * Explains the engine's latest answer in its own words. `check` is the answer the
 * scanner panel already fetched on this page: { data, at, error }. Nothing is
 * fetched here, and nothing is guessed when there is no answer yet.
 */
export default function DecisionCard({ check, minScore, autoExecute }) {
  const now = useNow();
  const data = check?.data;
  const reason = data?.reason;
  const at = toMs(data?.checked_at) ?? check?.at ?? null;
  const approved = data?.decision === "TRADE" || data?.decision === "RECOVERY_TRADE";

  // Conditions the server scan applies after an approved signal.
  const blockers = approved ? [
    autoExecute === false && "Auto-Execute is OFF in your settings.",
    Number(data.score ?? 0) < minScore && `The score is ${data.score ?? 0}, below your auto-execute minimum of ${minScore}.`,
    data.robot_running === false && "The robot loop is not running on the MT5 side.",
  ].filter(Boolean) : [];

  const title = approved
    ? (blockers.length ? "Signal found, but no order will be sent" : "Signal approved at the last check")
    : "Why no trade right now";

  return (
    <section className="gold-card p-5 h-full">
      <div className="flex items-center gap-2">
        <Info className="w-5 h-5 text-[#F5C542] shrink-0" />
        <h2 className="font-semibold text-base text-white">{reason ? title : "Trade decision"}</h2>
      </div>

      {reason ? (
        <>
          <p role="status" className="mt-2 text-[15px] leading-relaxed text-white break-words">{reason}</p>
          {blockers.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-[#FFE29A] list-disc pl-5">
              {blockers.map((b) => <li key={b}>{b}</li>)}
            </ul>
          )}
          {at && (
            <p className={`mt-2.5 flex items-center gap-1.5 text-xs ${now - at > STALE_MS ? "text-[#FFE29A]" : "text-white/75"}`}>
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Checked {ago(at, now)}{now - at > STALE_MS ? ". This may be out of date." : ""}
            </p>
          )}
          {check?.error && <p className="mt-1.5 text-xs text-[#FF9AA3]">The newest check failed, so this is the previous answer.</p>}
        </>
      ) : check?.error ? (
        <p className="mt-2 text-sm text-white/85">The last check failed, so the reason is not known. It is retried about every minute.</p>
      ) : (
        <p className="mt-2 text-sm text-white/85">Waiting for the engine&apos;s first answer…</p>
      )}
    </section>
  );
}
