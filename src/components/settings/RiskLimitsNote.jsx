import React from "react";
import { Info } from "lucide-react";

/** Hard cap enforced by the trading server on every order sent by the app. */
const SERVER_CAP_PCT = 2;

/**
 * Plain-language explanation of what limits a trade.
 * Pass `balance` (and optionally `riskPct`) only when the page already has a live value.
 */
export default function RiskLimitsNote({ balance = null, riskPct = null, className = "" }) {
  const bal = Number(balance) > 0 ? Number(balance) : null;
  const pct = Number(riskPct) > 0 ? Number(riskPct) : null;
  const money = (p) => `$${((bal * p) / 100).toFixed(2)}`;

  return (
    <section className={`rounded-2xl border border-[#F5C542]/20 bg-[#F5C542]/[0.04] p-4 ${className}`} aria-label="How trade risk is limited">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#F5C542]">
        <Info className="w-4 h-4 shrink-0" aria-hidden="true" /> What limits every trade
      </p>
      <ul className="mt-2 space-y-2 text-xs leading-relaxed text-white/80 list-disc pl-4">
        <li>
          The trading server refuses any order from this app that would risk more than {SERVER_CAP_PCT}% of your balance,
          whatever is set here.
        </li>
        <li>
          On gold with this standard account, the smallest order is 0.01 lot. It gains or loses $1 for each $1 the gold
          price moves.
        </li>
        <li>
          With a small balance, even 0.01 lot can be above the limit. Then no order is placed. That is the limit doing its
          job, not a fault.
        </li>
      </ul>
      {bal && (
        <div className="mt-3 rounded-xl bg-black/30 border border-white/10 p-3 text-xs text-white/80 space-y-1">
          <p>Balance <span className="font-bold text-white">${bal.toFixed(2)}</span></p>
          <p>
            Server limit per order: {SERVER_CAP_PCT}% = <span className="font-bold text-white">{money(SERVER_CAP_PCT)}</span>
          </p>
          {pct && (
            <p>
              Your Risk % setting: {pct}% = <span className="font-bold text-white">{money(pct)}</span>
            </p>
          )}
        </div>
      )}
      {pct > SERVER_CAP_PCT && (
        <p className="mt-3 text-xs leading-relaxed text-amber-300">
          Your Risk % setting is {pct}%, above the server limit. Orders over {SERVER_CAP_PCT}% are refused.
        </p>
      )}
    </section>
  );
}
