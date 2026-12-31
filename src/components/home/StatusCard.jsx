import React from "react";
import { Play, Square, Wifi, WifiOff } from "lucide-react";
import { ago, money, signed, toMs, toneClass } from "./format";
import useNow from "./useNow";

/**
 * The first thing on the dashboard: money, connection, bot state, start/stop.
 * Stop shows whenever the bot is active, and also when saved settings still have
 * auto-trading on while MT5 is unreachable (the server scan runs without this page).
 */
export default function StatusCard({ account, connected, positions, positionsKnown, openPnl, active, settingsOn, statusLabel, statusDesc, statusColor, statusDot, onStart, onStop }) {
  const now = useNow();
  const syncedAt = toMs(account?.last_sync);
  const today = connected ? account?.profit_today : null;
  const showStop = active || settingsOn;

  return (
    <section className="hero-card p-5 h-full" aria-label="Account and bot status">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-white/70 font-medium">Account balance</p>
          <p className="font-extrabold text-[42px] sm:text-5xl leading-none tracking-tight mt-1.5 pb-1 text-white tabular-nums truncate">
            {connected && account?.balance != null ? money(account.balance) : "--"}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${connected ? "text-[#3BE477]" : "text-[#FF7A86]"}`}
            style={{ border: `1px solid ${connected ? "rgba(59,228,119,0.45)" : "rgba(244,96,111,0.55)"}` }}>
            {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {connected ? "MT5 connected" : "MT5 offline"}
          </p>
          {connected && syncedAt && <p className="text-[11px] text-white/70 mt-1">Synced {ago(syncedAt, now)}</p>}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2 mt-5 py-4 border-y border-white/10">
        <Stat label="Equity" value={connected && account?.equity != null ? money(account.equity) : "--"} />
        <Stat label="Today's P/L" value={today != null ? signed(today) : "--"} tone={toneClass(today)} />
        <Stat label="Open trades" value={connected && positionsKnown ? String(positions.length) : "--"}
          sub={connected && positions.length > 0 ? signed(openPnl) : null} tone="text-white" subTone={toneClass(openPnl)} />
      </dl>

      <div className="mt-4 flex items-start gap-2.5" role="status">
        <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${statusDot}`} aria-hidden />
        <div>
          <p className={`font-bold text-base leading-snug ${statusColor}`}>{statusLabel}</p>
          <p className="text-[13px] text-white/80 leading-snug mt-0.5">{statusDesc}</p>
        </div>
      </div>

      {settingsOn && !connected && (
        <p className="mt-2 text-[13px] leading-snug text-[#FFE29A]">
          Auto-trading was still ON when your settings were last read. You can stop it even while MT5 is offline.
        </p>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {showStop && (
          <button type="button" onClick={onStop}
            className="w-full min-h-[52px] rounded-xl flex items-center justify-center gap-2.5 font-bold text-base btn-danger">
            <Square className="w-4 h-4 fill-current" /> Stop app bot
          </button>
        )}
        {!active && (
          <button type="button" onClick={onStart}
            className="w-full min-h-[52px] rounded-xl flex items-center justify-center gap-2.5 font-bold text-base btn-gold">
            <Play className="w-4 h-4 fill-current" /> {connected ? "Start bot" : "Connect MT5"}
          </button>
        )}
      </div>
      <p className="mt-2.5 text-xs leading-relaxed text-white/60">
        These buttons control the app&apos;s own trades. Strategies running inside the MT5 EA trade separately; turn off Algo Trading in MT5 to stop them.
      </p>
    </section>
  );
}

function Stat({ label, value, sub = null, tone = "text-white", subTone = "" }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-white/75">{label}</dt>
      <dd className={`font-bold text-base sm:text-lg leading-tight tabular-nums break-words ${tone}`}>
        {value}
        {sub && <span className={`block text-xs font-semibold ${subTone}`}>{sub}</span>}
      </dd>
    </div>
  );
}
