import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion, MotionConfig } from "framer-motion";
import { useNavigate } from "react-router-dom";
import GlassCard from "@/components/GlassCard";
import TradingViewSignals from "@/components/dashboard/TradingViewSignals";
import { useToast } from "@/components/ui/use-toast";
import useTradeConfirm from "@/components/trade/useTradeConfirm";
import { base44 } from "@/api/base44Client";
import { logNotification } from "@/lib/notifications";
import LoadError from "@/components/trade/LoadError";
import { money, pnlClass, price } from "@/components/trade/format";
import {
  Zap, TrendingUp, TrendingDown, Target, Loader2,
  CheckCircle2, Send, RefreshCw, Shield, Activity, Brain, AlertCircle,
} from "lucide-react";

export default function AISignals() {
  const { toast } = useToast();
  const [confirmTrade, confirmDialog] = useTradeConfirm();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState(false);
  const [executed, setExecuted] = useState(false);
  const [connected, setConnected] = useState(false);
  const [signal, setSignal] = useState(null);
  const [autoExecEnabled, setAutoExecEnabled] = useState(false);
  const [error, setError] = useState(null);

  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  // Fetch the live AI signal from the Trade Decision Engine + Strategy Selector
  const fetchSignal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [decRes, stratRes, acctRes] = await Promise.all([
        base44.functions.invoke("tradeDecisionEngine", {}),
        base44.functions.invoke("aiStrategySelector", {}),
        base44.functions.invoke("mt5Bridge", { action: "account" }),
      ]);

      if (!mountedRef.current) return;

      const dec = decRes?.data || {};
      const strat = stratRes?.data || {};
      const acct = acctRes?.data || {};

      setConnected(acct?.ok && acct?.data?.account?.connected === true);
      setAutoExecEnabled(dec?.account ? false : false); // loaded from BotSettings separately

      setSignal({
        engineError: dec.decision ? null : (dec.error || dec.reason || "The Trade Decision Engine did not return a decision."),
        decision: dec.decision,
        reason: dec.reason,
        score: dec.score,
        minScore: dec.min_score,
        regime: dec.regime,
        regimeDir: dec.regime_dir,
        direction: dec.direction,
        pillars: dec.pillars || [],
        trade: dec.trade || null,
        account: dec.account || null,
        robotRunning: dec.robot_running,
        bestStrategy: strat.strategy || null,
        strategyReason: strat.reason,
        strategyConfidence: strat.confidence,
        marketSnapshot: strat.marketSnapshot,
        connected: dec.connected !== false,
        dangerMode: dec.danger_mode,
      });
    } catch (e) {
      if (mountedRef.current) setError(e.message || "Failed to fetch AI signal");
    }
    if (mountedRef.current) setLoading(false);
  }, []);

  useEffect(() => { fetchSignal(); }, [fetchSignal]);

  // Load auto-execute setting from BotSettings
  useEffect(() => {
    base44.entities.BotSettings.list().then((records) => {
      if (records?.[0]) setAutoExecEnabled(records[0].ai_auto_execute_enabled === true);
    }).catch(() => {});
  }, []);

  // Execute the AI signal trade
  const executeTrade = useCallback(async () => {
    if (!connected) { navigate("/connect-mt5"); return; }
    const sure = await confirmTrade({
      title: "Place a real trade?",
      description: "This uses real money. The engine checks the market again now and sends an order only if it still says TRADE. The direction and prices can differ from what you see on this page.",
      confirmLabel: "Place real trade",
    });
    if (!sure) return;
    setExecuting(true);
    try {
      const res = await base44.functions.invoke("executeAiTrade", { force_execute: true });
      const data = res?.data || {};
      if (data?.executed) {
        setExecuted(true);
        const t = data.trade;
        toast({
          title: "AI Signal Trade Placed",
          description: `${t.direction} ${t.symbol} · ${t.lot_size} lot | SL ${t.stop_loss?.toFixed(2)} · TP ${t.take_profit?.toFixed(2)}`,
          duration: 5000,
        });
        logNotification({
          type: "trade",
          title: "AI Signal Trade Executed",
          message: `${t.direction} ${t.symbol} — Lot ${t.lot_size}, SL ${t.stop_loss?.toFixed(2)}, TP ${t.take_profit?.toFixed(2)} (Score ${data.score}/${data.minScore}, Strategy: ${data.bestStrategy})`,
          category: "success",
          meta: { pair: t.symbol, direction: t.direction, lot: t.lot_size, strategy: data.bestStrategy, score: data.score },
        });
      } else {
        toast({
          title: "No Trade Executed",
          description: data?.reason || data?.error || "AI signal did not produce a trade.",
          variant: "destructive",
          duration: 5000,
        });
      }
    } catch (e) {
      toast({ title: "Execution Failed", description: e.message, variant: "destructive", duration: 4000 });
    }
    if (mountedRef.current) setExecuting(false);
  }, [connected, navigate, toast, confirmTrade]);

  const isTrade = signal?.decision === "TRADE" || signal?.decision === "RECOVERY_TRADE";
  const buy = signal?.direction === "BUY";
  const trade = signal?.trade;

  return (
    <MotionConfig reducedMotion="user">
    <div className="px-4 pt-8 pb-6 space-y-4">
      {confirmDialog}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-black text-white neon-text flex items-center gap-2">
            <Zap className="w-5 h-5 text-red-500" aria-hidden="true" /> Signals
          </h1>
          <p className="text-sm text-muted-foreground">What the Trade Decision Engine says about gold right now.</p>
        </div>
        <button
          type="button"
          onClick={fetchSignal}
          disabled={loading}
          aria-label="Check the signal again"
          className="w-11 h-11 shrink-0 rounded-xl glass flex items-center justify-center active:scale-95 transition-all"
        >
          <RefreshCw className={`w-4 h-4 text-white/70 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
        </button>
      </header>

      {/* Connection status */}
      <div className="flex flex-wrap items-center gap-2" role="status">
        {!signal ? (
          <div className="px-2.5 py-1 rounded-lg text-xs text-white/70 border border-white/15 bg-white/5">
            {loading ? "Checking MT5…" : "MT5 status unknown"}
          </div>
        ) : (
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${connected ? "text-green-400 bg-green-500/10 border-green-500/30" : "text-red-400 bg-red-500/10 border-red-500/30"}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-green-400" : "bg-red-400"}`} />
            {connected ? "MT5 connected" : "MT5 not connected"}
          </div>
        )}
        {autoExecEnabled && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-heading tracking-widest text-amber-400"
            style={{ background: "rgba(255,204,66,0.08)", border: "1px solid rgba(255,204,66,0.3)" }}>
            <Activity className="w-3 h-3" aria-hidden="true" /> AUTO-EXECUTE ON
          </div>
        )}
        {signal?.dangerMode && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-heading tracking-widest text-red-400 neon-red"
            style={{ background: "rgba(255,49,49,0.12)", border: "1px solid rgba(255,49,49,0.4)" }}>
            <AlertCircle className="w-3 h-3" /> DANGER MODE
          </div>
        )}
      </div>

      {/* Loading state */}
      {loading && !signal && (
        <GlassCard>
          <div role="status" className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="w-6 h-6 text-[#F5C542] animate-spin" aria-hidden="true" />
            <p className="text-sm text-white/60">Asking the engine for a decision…</p>
          </div>
        </GlassCard>
      )}

      {/* Error state */}
      {error && (
        <LoadError
          title={signal ? "The signal could not be refreshed" : "The signal could not be loaded"}
          message={signal ? `The decision below is from the last successful check. ${error}` : error}
          onRetry={fetchSignal}
          busy={loading}
        />
      )}
      {signal?.engineError && !loading && !error && (
        <LoadError title="No decision from the engine" message={signal.engineError} onRetry={fetchSignal} busy={loading} />
      )}

      {/* Main signal card */}
      {signal && !loading && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <GlassCard>
            {/* Decision header */}
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${isTrade ? (buy ? "bg-green-500/15" : "bg-red-500/15") : "bg-white/5"}`}>
                  {isTrade ? (
                    buy ? <TrendingUp className="w-6 h-6 text-green-400" /> : <TrendingDown className="w-6 h-6 text-red-400" />
                  ) : (
                    <Shield className="w-6 h-6 text-white/40" />
                  )}
                </div>
                <div>
                  <p className="font-heading font-black text-white text-lg">
                    {isTrade ? signal.direction : signal.engineError ? "NO ANSWER" : "NO TRADE"}
                  </p>
                  <p className={`text-xs font-semibold ${isTrade ? (buy ? "text-green-400" : "text-red-400") : "text-white/60"}`}>
                    {signal.decision === "RECOVERY_TRADE" ? "Recovery trade allowed" : isTrade ? "Engine allows a trade" : signal.engineError ? "Try again before deciding" : "Engine conditions are not met"}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center gap-1 justify-end">
                  <Target className="w-3 h-3 text-[#F5C542]" aria-hidden="true" />
                  <span className="font-heading font-black text-lg text-white">{signal.score ?? "--"}</span>
                  <span className="text-xs text-white/60">/100</span>
                </div>
                <p className="text-[11px] text-white/60 mt-0.5">Needs {signal.minScore ?? "--"}</p>
              </div>
            </div>

            {/* Reason */}
            {signal.reason && (
              <div className="mb-3 px-3 py-2.5 rounded-xl bg-white/3 border border-white/5">
                <p className="text-xs text-white/80 leading-relaxed break-words">{signal.reason}</p>
              </div>
            )}

            {/* Strategy label */}
            {signal.bestStrategy && (
            <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-xl" style={{ background: "rgba(245,197,66,0.05)", border: "1px solid rgba(245,197,66,0.15)" }}>
              <Brain className="w-3.5 h-3.5 text-[#F5C542] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[11px] text-white/60">Strategy label (fixed rules, only names the trade)</p>
                <p className="text-xs text-white/90 font-semibold break-words">{signal.bestStrategy}</p>
                {signal.strategyReason && <p className="text-[11px] text-white/60 leading-relaxed mt-0.5">{signal.strategyReason}</p>}
              </div>
            </div>
            )}

            {/* Trade params */}
            {trade && (
              <div className="grid grid-cols-2 gap-2 mb-3">
                <div className="px-3 py-2 rounded-lg bg-white/3">
                  <p className="text-[11px] text-white/60 uppercase tracking-wider">Entry</p>
                  <p className="text-sm font-bold text-white">{price(trade.entry)}</p>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white/3">
                  <p className="text-[11px] text-white/60 uppercase tracking-wider">Lot Size</p>
                  <p className="text-sm font-bold text-white">{trade.lot_size ?? "--"}</p>
                </div>
                <div className="px-3 py-2 rounded-lg bg-red-500/5 border border-red-500/15">
                  <p className="text-[11px] text-red-400/50 uppercase tracking-wider">Stop Loss</p>
                  <p className="text-sm font-bold text-red-400">{price(trade.stop_loss)}</p>
                </div>
                <div className="px-3 py-2 rounded-lg bg-green-500/5 border border-green-500/15">
                  <p className="text-[11px] text-green-400/50 uppercase tracking-wider">Take Profit</p>
                  <p className="text-sm font-bold text-green-400">{price(trade.take_profit)}</p>
                </div>
              </div>
            )}

            {/* Pillars breakdown */}
            {signal.pillars?.length > 0 && (
              <div className="space-y-1.5 mb-4">
                <h2 className="text-[11px] text-white/60 uppercase tracking-widest font-heading">Score breakdown (each part out of 100)</h2>
                {signal.pillars.map((p, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-xs" aria-hidden="true">{p.icon}</span>
                    <span className="text-xs text-white/70 flex-1 min-w-0 truncate">{p.label}</span>
                    <div className="w-16 h-1 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${p.pass ? "bg-[#F5C542]" : "bg-red-500/60"}`}
                        style={{ width: `${Math.min(100, p.score || 0)}%` }}
                      />
                    </div>
                    <span className={`text-[11px] font-heading font-bold w-6 text-right ${p.pass ? "text-[#F5C542]" : "text-red-400"}`}>
                      {p.score || 0}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Execute button */}
            <button
              onClick={executeTrade}
              disabled={executing || executed || !connected}
              className="w-full h-12 rounded-xl font-heading font-black tracking-widest text-xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              style={executed
                ? { background: "rgba(245,197,66,0.12)", border: "1px solid rgba(245,197,66,0.4)", color: "#F5C542" }
                : { background: "linear-gradient(90deg, #F5C542, #D4A017)", color: "#050505", boxShadow: "0 0 16px rgba(245,197,66,0.35)" }}
            >
              {executing ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> SENDING…</>
                : executed ? <><CheckCircle2 className="w-4 h-4" aria-hidden="true" /> TRADE PLACED</>
                : <><Send className="w-4 h-4" aria-hidden="true" /> PLACE REAL TRADE</>}
            </button>

            <p className="text-xs text-white/60 text-center mt-2">
              {!connected
                ? "Connect MT5 to use this button."
                : `This uses real money. You confirm first, then the engine checks again and sends an order only if it says TRADE at that moment.${isTrade ? "" : " Right now it does not."}`}
            </p>
          </GlassCard>
        </motion.div>
      )}

      {/* Account snapshot */}
      {signal?.account && (
        <GlassCard>
          <h2 className="text-[11px] text-white/60 uppercase tracking-widest font-heading mb-3">Account at last check</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Stat label="Balance" value={dollars(signal.account.balance)} />
            <Stat label="Equity" value={dollars(signal.account.equity)} />
            <Stat label="Floating P/L" value={money(signal.account.floating_pnl)} className={pnlClass(signal.account.floating_pnl)} />
            <Stat label="Today's P/L" value={money(signal.account.daily_pnl)} className={pnlClass(signal.account.daily_pnl)} />
            <Stat label="Open positions" value={signal.account.open_positions != null ? `${signal.account.open_positions} of ${signal.account.max_concurrent ?? "--"} allowed` : "--"} />
            <Stat label="Trades today" value={signal.account.trades_today ?? "--"} />
          </div>
        </GlassCard>
      )}

      {/* Regime + Safety */}
      {signal && (
        <div className="grid grid-cols-2 gap-3">
          <GlassCard>
            <p className="text-[11px] text-white/60 uppercase tracking-widest font-heading mb-2">Market state</p>
            <p className="text-sm font-bold text-white">{signal.regime || "--"}</p>
            {signal.regimeDir && <p className="text-[11px] text-white/40">{signal.regimeDir}</p>}
          </GlassCard>
          <GlassCard>
            <p className="text-[11px] text-white/60 uppercase tracking-widest font-heading mb-2">Robot</p>
            <p className={`text-sm font-bold ${signal.robotRunning ? "text-green-400" : "text-white/70"}`}>
              {signal.robotRunning == null ? "Unknown" : signal.robotRunning ? "Running" : "Paused"}
            </p>
          </GlassCard>
        </div>
      )}

      {/* TradingView Signal Feed */}
      <TradingViewSignals />
    </div>
    </MotionConfig>
  );
}

const dollars = (v) => (v != null && Number.isFinite(Number(v)) ? `$${Number(v).toFixed(2)}` : "--");

function Stat({ label, value, className = "text-white" }) {
  return (
    <div>
      <p className="text-[11px] text-white/60">{label}</p>
      <p className={`text-sm font-bold ${className}`}>{value}</p>
    </div>
  );
}