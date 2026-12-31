import React, { useState, useEffect, useCallback } from "react";
import { motion, MotionConfig } from "framer-motion";
import { RefreshCw, TrendingUp, TrendingDown, Calendar, Clock } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useToast } from "@/components/ui/use-toast";
import MobileHeader from "@/components/MobileHeader";
import LoadError from "@/components/trade/LoadError";
import { dateTime, money, pnlClass } from "@/components/trade/format";

export default function TradeJournal() {
  const { toast } = useToast();
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [filter, setFilter] = useState("All");

  const load = useCallback(async () => {
    try {
      const records = await base44.entities.Trade.filter({ status: "Closed" }, "-closed_at", 200);
      setTrades(records || []);
      setLoadError("");
    } catch (e) {
      setLoadError(e?.message || "No reply from the server.");
    }
    setLoading(false);
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await base44.functions.invoke("syncTradeHistory", {});
      if (res?.data?.success !== false) {
        toast({ title: "Trades Synced", description: `${res?.data?.synced ?? 0} trades from MT5`, duration: 2500 });
        await load();
      } else {
        toast({ title: "Sync Failed", description: res?.data?.error || res?.data?.message || "MT5 history could not be synced.", variant: "destructive" });
      }
    } catch (e) {
      toast({ title: "Sync Failed", description: e.message, variant: "destructive" });
    }
    setSyncing(false);
  }, [load, toast]);

  useEffect(() => {
    load();
    // Auto-sync trade history from MT5 on page load
    sync();
  }, [load, sync]);

  const filtered = filter === "All" ? trades :
    filter === "Wins" ? trades.filter((t) => (t.profit ?? 0) > 0) :
    filter === "Losses" ? trades.filter((t) => (t.profit ?? 0) < 0) : trades;

  const wins = trades.filter((t) => (t.profit ?? 0) > 0).length;
  const losses = trades.filter((t) => (t.profit ?? 0) < 0).length;
  const netPnl = trades.reduce((s, t) => s + (t.profit ?? 0), 0);
  const winRate = trades.length > 0 ? (wins / trades.length) * 100 : 0;
  // Nothing loaded yet: show dashes, never zeros.
  const known = !loading && !(loadError && trades.length === 0);

  return (
    <MotionConfig reducedMotion="user">
    <div className="pb-4">
      <MobileHeader title="Trade Journal" subtitle="Your last 200 closed trades">
        <button type="button" onClick={sync} disabled={syncing} aria-label={syncing ? "Syncing trades from MT5" : "Sync trades from MT5"}
          className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg" style={{ background: "rgba(244,96,111,0.08)", border: "1px solid rgba(244,96,111,0.20)" }}>
          <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin motion-reduce:animate-none" : ""}`} style={{ color: "#F5C542" }} aria-hidden="true" />
        </button>
      </MobileHeader>
      <div className="space-y-4 px-4">

      {loadError && (
        <LoadError
          title={trades.length ? "Could not refresh your trades" : "Your trades could not be loaded"}
          message={trades.length ? `Showing the last list that loaded. ${loadError}` : loadError}
          onRetry={load}
        />
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <SummaryCard label="Net P&L" value={known ? money(netPnl) : "--"} className={known ? pnlClass(netPnl) : "text-white/60"} />
        <SummaryCard label="Closed trades" value={known ? trades.length : "--"} />
        <SummaryCard label="Wins" value={known ? wins : "--"} className="text-green-400" />
        <SummaryCard label="Losses" value={known ? losses : "--"} className="text-red-400" />
      </div>

      {/* Win rate bar */}
      <div className="rounded-2xl p-3" style={{ background: "#141012", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-heading font-bold tracking-wider uppercase text-white/60">Win Rate</span>
          <span className="text-sm font-mono font-bold text-[#F5C542]">{known && trades.length > 0 ? `${winRate.toFixed(1)}%` : "--"}</span>
        </div>
        <div className="h-2 rounded-full overflow-hidden flex" style={{ background: "rgba(255,255,255,0.06)" }}>
          {known && trades.length > 0 && <div style={{ width: `${winRate}%`, background: "#F5C542" }} />}
        </div>
        <p className="text-xs text-white/50 mt-2">A high win rate can still lose money. Compare it with the net P&amp;L above.</p>
      </div>

      {/* Filter chips */}
      <div className="flex items-center gap-1.5">
        {["All", "Wins", "Losses"].map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
            className="flex-1 min-h-11 px-3 rounded-lg text-xs font-heading font-bold tracking-wider transition-all"
            style={{
              background: filter === f ? "rgba(245,197,66,0.14)" : "#141012",
              color: filter === f ? "#F5C542" : "rgba(255,255,255,0.65)",
              border: filter === f ? "1px solid rgba(245,197,66,0.4)" : "1px solid rgba(255,255,255,0.06)",
            }}>
            {f.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Trade list */}
      {loading ? (
        <div role="status" aria-label="Loading trades" className="flex items-center justify-center py-12">
          <div className="w-6 h-6 border-2 border-[#F4606F]/30 border-t-[#F4606F] rounded-full animate-spin" />
        </div>
      ) : !known ? null : filtered.length === 0 ? (
        <div className="rounded-2xl p-8 text-center" style={{ background: "#141012", border: "1px solid rgba(255,255,255,0.06)" }}>
          <Calendar className="w-6 h-6 mx-auto mb-2 text-white/50" />
          <p className="text-sm text-white/70">{trades.length ? `No ${filter.toLowerCase()} in this list` : "No closed trades yet"}</p>
          {!trades.length && <p className="text-xs text-white/50 mt-1">Closed trades will appear here with their date and time.</p>}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((t, i) => {
            const profit = t.profit ?? 0;
            const isWin = profit > 0;
            const isLoss = profit < 0;
            const color = isWin ? "#3BE477" : isLoss ? "#F4606F" : "#999";

            return (
              <motion.div key={t.id || i}
                initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(i * 0.02, 0.3) }}
                className="rounded-xl p-3 flex items-center gap-3"
                style={{ background: "#141012", border: `1px solid ${color}25` }}>
                {/* Direction badge */}
                <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: `${color}12`, border: `1px solid ${color}30` }}>
                  {t.direction === "Buy"
                    ? <TrendingUp className="w-4 h-4" style={{ color }} aria-hidden="true" />
                    : <TrendingDown className="w-4 h-4" style={{ color }} aria-hidden="true" />}
                </div>

                {/* Trade details */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-0.5">
                    <span className="text-xs font-heading font-bold text-white">{t.pair || "--"}</span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded font-heading tracking-wider"
                      style={{ background: "rgba(255,255,255,0.08)", color: "#fff" }}>
                      {t.direction?.toUpperCase() || "--"}
                    </span>
                    <span className="text-[11px] text-white/60">{t.lot ? `${t.lot} lot` : ""}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-white/60">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" aria-hidden="true" />{dateTime(t.closed_at)}</span>
                    {t.close_reason && <span>· {t.close_reason}</span>}
                  </div>
                </div>

                {/* P&L */}
                <div className="text-right shrink-0">
                  <p className="text-sm font-mono font-bold" style={{ color }}>
                    {money(profit)}
                  </p>
                  <p className="text-[10px] font-heading tracking-wider uppercase" style={{ color }}>
                    {isWin ? "WIN" : isLoss ? "LOSS" : "BREAKEVEN"}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
      </div>
    </div>
    </MotionConfig>
  );
}

function SummaryCard({ label, value, className = "text-white" }) {
  return (
    <div className="rounded-xl p-3" style={{ background: "#141012", border: "1px solid rgba(255,255,255,0.06)" }}>
      <p className="text-[11px] text-white/60 mb-0.5">{label}</p>
      <p className={`text-base font-mono font-bold ${className}`}>{value}</p>
    </div>
  );
}