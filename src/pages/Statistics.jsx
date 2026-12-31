import React, { useEffect, useState, useCallback, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import { watchCloseCommand, getCommandId } from "@/lib/closeWatch";
import { setVisibleInterval, POLL_MS } from "@/lib/visibleInterval";
import { useToast } from "@/components/ui/use-toast";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { WifiOff, Activity, BarChart3, Shield, RefreshCw, Stethoscope, Clock } from "lucide-react";
import PositionsTable from "@/components/trade/PositionsTable";
import TradeHistoryTable from "@/components/trade/TradeHistoryTable";
import PerformancePanel from "@/components/trade/PerformancePanel";
import PanicButton from "@/components/trade/PanicButton";
import PeriodStats from "@/components/trade/PeriodStats";
import TradingDiagnostics from "@/components/trade/TradingDiagnostics";
import LoadError from "@/components/trade/LoadError";
import { sideOf } from "@/components/trade/format";

const TABS = [
  { id: "live",    label: "Live",        icon: Activity },
  { id: "history", label: "History",     icon: Clock },
  { id: "perf",    label: "Performance", icon: BarChart3 },
  { id: "manage",  label: "Protection",  icon: Shield },
  { id: "diag",    label: "Diagnostics", icon: Stethoscope },
];

function computeStats(trades) {
  const closed = trades.filter((t) => t.status === "Closed");
  const open   = trades.filter((t) => t.status === "Open");
  const today  = new Date(); today.setHours(0, 0, 0, 0);

  const todayTrades = closed.filter((t) => t.closed_at && new Date(t.closed_at) >= today);
  const wins  = closed.filter((t) => (t.profit ?? 0) > 0);
  const losses = closed.filter((t) => (t.profit ?? 0) < 0);
  const todayProfit = todayTrades.filter((t) => (t.profit ?? 0) > 0).reduce((s, t) => s + (t.profit ?? 0), 0);
  const todayLoss   = todayTrades.filter((t) => (t.profit ?? 0) < 0).reduce((s, t) => s + (t.profit ?? 0), 0);

  const grossWin  = wins.reduce((s, t)  => s + (t.profit ?? 0), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + (t.profit ?? 0), 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : wins.length > 0 ? 999 : 0;

  return {
    win_rate:     closed.length > 0 ? (wins.length / closed.length) * 100 : null,
    profit_factor: closed.length > 0 ? profitFactor : null,
    today_profit: todayProfit,
    today_loss:   todayLoss,
    open_trades:  open.length,
    closed_trades: closed.length,
    avg_win:      wins.length > 0 ? grossWin / wins.length : null,
    avg_loss:     losses.length > 0 ? grossLoss / losses.length : null,
    largest_win:  wins.length > 0 ? Math.max(...wins.map((t) => t.profit ?? 0)) : null,
    largest_loss: losses.length > 0 ? Math.max(...losses.map((t) => Math.abs(t.profit ?? 0))) : null,
  };
}

export default function Statistics() {
  const [tab, setTab] = useState("live");
  const [settings, setSettings] = useState(null);
  const [trades, setTrades] = useState([]);
  const [stats, setStats] = useState(/** @type {any} */ ({}));
  // Display only: which parts of the last load failed, so a failure is not shown as zero.
  const [loadInfo, setLoadInfo] = useState({ loaded: false, settingsFailed: false, accountFailed: false, positionsFailed: false, closedFailed: false });
  const { toast } = useToast();
  const tickRef = useRef(null);
  const drawdownAlertedRef = useRef(false);

  const load = useCallback(async () => {
    let settingsFailed = false;
    let closedFailed = false;
    // Load account + live positions from real MT5 API
    const [acctRes, posRes, settingsList] = await Promise.all([
      mt5Api.account().catch(() => null),
      mt5Api.positions().catch(() => null),
      base44.entities.BotSettings.list().catch(() => { settingsFailed = true; return []; }),
    ]);

    const s = settingsList[0] || {};
    // Merge live account data into settings shape for display
    if (acctRes?.ok && acctRes.data?.account) {
      const a = acctRes.data.account;
      s.connection_status = a.connected ? "Connected" : "Disconnected";
      s.balance     = a.balance;
      s.equity      = a.equity;
      s.margin      = a.margin;
      s.free_margin = a.freeMargin;
    }
    setSettings(s);

    // Live open positions from MT5
    const livePositions = posRes?.ok ? (posRes.data?.positions || []) : [];
    // Normalize to Trade entity shape for display
    const normalizedOpen = livePositions.map(p => ({
      id: p.ticket ?? p.id,
      pair: p.symbol || p.pair,
      direction: sideOf(p),
      lot: p.volume ?? p.lot,
      profit: p.profit ?? p.unrealized_pnl ?? 0,
      entry_price: p.openPrice ?? p.open_price ?? p.entry_price,
      current_price: p.currentPrice ?? p.current_price,
      spread: p.spread,
      opened_at: p.openTime ?? p.open_time ?? p.opened_at,
      status: "Open",
      ticket: p.ticket ?? p.id,
      ...p,
    }));

    // Closed trades still from local entity for history
    const closedTrades = await base44.entities.Trade.filter({ status: "Closed" }, "-closed_at", 500).catch(() => { closedFailed = true; return []; });
    const allTrades = [...normalizedOpen, ...closedTrades];
    setTrades(allTrades);
    setStats(computeStats(allTrades));
    setLoadInfo({ loaded: true, settingsFailed, accountFailed: !acctRes?.ok, positionsFailed: !posRes?.ok, closedFailed });
  }, []);

  useEffect(() => {
    load();
    // Poll open trades every 5 seconds when connected
    const stop = setVisibleInterval(load, POLL_MS.statistics);
    return stop;
  }, [load]);

  // Equity Guard: hard-stop — force close all + pause robot if equity falls below % of balance
  useEffect(() => {
    if (!settings || settings.connection_status !== "Connected") return;
    if (!settings.equity_guard_enabled) return;
    if (!settings.balance || !settings.equity) return;
    const equityPct = (settings.equity / settings.balance) * 100;
    if (equityPct < (settings.equity_guard_min_equity_pct ?? 50) && settings.robot_status !== "Paused") {
      (async () => {
        const guardRes = await mt5Api.closeAll().catch(() => null);
        if (guardRes?.ok) watchCloseCommand(getCommandId(guardRes), toast, "Equity Guard close-all");
        await base44.entities.BotSettings.update(settings.id, { robot_status: "Paused" });
        setSettings((p) => ({ ...p, robot_status: "Paused" }));
        toast({ title: "🛑 Equity Guard Triggered", description: "Equity fell below threshold — close-all sent and robot paused. Watch for MT5 confirmation.", variant: "destructive" });
      })();
    }
  }, [settings]);

  // Daily Drawdown Alert: notify immediately if today's loss exceeds the configured max daily drawdown %
  useEffect(() => {
    if (!settings || settings.connection_status !== "Connected") return;
    if (!settings.max_daily_drawdown || !settings.balance) return;
    const drawdownPct = (Math.abs(stats.today_loss || 0) / settings.balance) * 100;
    if (drawdownPct >= settings.max_daily_drawdown) {
      if (!drawdownAlertedRef.current) {
        drawdownAlertedRef.current = true;
        toast({
          title: "🚨 Daily Drawdown Limit Exceeded",
          description: `Drawdown reached ${drawdownPct.toFixed(1)}% (limit ${settings.max_daily_drawdown}%)`,
          variant: "destructive",
        });
      }
    } else {
      drawdownAlertedRef.current = false;
    }
  }, [stats, settings]);

  // Note: Break Even, Trailing Stop, TP/SL, and daily target/loss auto-close are all
  // handled by the robot backend (autoRobotManager + MT5 terminal). The frontend no
  // longer modifies Trade records locally — it only reads and displays live state.

  const handlePanic = async () => {
    try {
      const res = await mt5Api.closeAll();
      if (res?.ok) {
        toast({ title: "⚠ Emergency Stop", description: "Close-all sent. Waiting for MT5 to execute." });
        watchCloseCommand(getCommandId(res), toast, "Emergency close-all");
      } else {
        toast({ title: "❌ Emergency Stop FAILED", description: `${res?.error || res?.data?.message || "The bridge did not accept the close-all command."} Your trades may still be open — close them in MT5 now.`, variant: "destructive", duration: 15000 });
      }
    } catch (e) {
      toast({ title: "❌ Emergency Stop NOT CONFIRMED", description: `${e?.message || "No reply from the server."} Your trades may still be open — check and close them in MT5 now.`, variant: "destructive", duration: 15000 });
    }
    await load();
  };

  const connected = settings?.connection_status === "Connected";
  const openTrades = trades.filter((t) => t.status === "Open");
  const { loaded, settingsFailed, accountFailed, positionsFailed, closedFailed } = loadInfo;
  const badge = !loaded
    ? { text: "Checking MT5…", cls: "bg-white/5 text-white/70 border-white/15", dot: "bg-white/50", live: false }
    : accountFailed
      ? { text: "MT5 status could not be checked", cls: "bg-[#F5C542]/10 text-[#F5C542] border-[#F5C542]/30", dot: "bg-[#F5C542]", live: false }
      : connected
        ? { text: positionsFailed ? "MT5 connected · positions not loaded" : `MT5 connected · ${openTrades.length} open`, cls: "bg-green-500/10 text-green-400 border-green-500/30", dot: "bg-green-400", live: true }
        : { text: "MT5 not connected", cls: "bg-red-500/10 text-red-400 border-red-500/30", dot: "bg-red-400", live: false };

  const closedTradesView = (children) => {
    if (!loaded) return <p role="status" className="py-10 text-center text-xs text-white/60">Loading closed trades…</p>;
    if (closedFailed) return <LoadError title="Closed trades could not be loaded" message="Results are hidden because they would be wrong without this data." onRetry={load} />;
    return children;
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-black max-w-md sm:max-w-2xl lg:max-w-4xl mx-auto">
      {/* Header */}
      <div className="px-4 pt-6 pb-3 flex items-center justify-between">
        <div>
          <h1 className="font-heading text-xl font-black text-white" style={{ textShadow: "0 0 20px rgba(220,38,38,0.6)" }}>
            STATISTICS
          </h1>
          <p className="text-xs text-white/50">Open positions, history and results</p>
        </div>
        <button type="button" onClick={load} aria-label="Refresh trades and account" className="w-11 h-11 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
          <RefreshCw className="w-4 h-4 text-white/70" aria-hidden="true" />
        </button>
      </div>

      {/* Connection badge */}
      <div className="px-4 mb-3">
        <div role="status" className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${badge.cls}`}>
          <motion.div
            className={`w-1.5 h-1.5 rounded-full ${badge.dot}`}
            animate={badge.live ? { scale: [1, 1.5, 1], opacity: [1, 0.4, 1] } : { scale: 1, opacity: 1 }}
            transition={{ duration: 1.5, repeat: badge.live ? Infinity : 0 }}
          />
          {badge.text}
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 mb-4">
        <div role="tablist" aria-label="Statistics sections" className="flex gap-1 p-1 rounded-xl overflow-x-auto no-scrollbar" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`shrink-0 flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-lg font-heading font-bold text-[11px] uppercase tracking-wider whitespace-nowrap transition-all ${
                tab === id ? "bg-red-500/20 text-red-400 border border-red-500/30" : "text-white/60"
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="px-4 pb-6 space-y-3">
        <AnimatePresence mode="wait">
          {/* LIVE TRADES */}
          {tab === "live" && (
            <motion.div key="live" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              {!loaded ? (
                <p role="status" className="py-14 text-center text-xs text-white/60">Loading open positions…</p>
              ) : positionsFailed ? (
                <LoadError
                  title="Open positions could not be loaded"
                  message="You may still have open trades. Check the MT5 app on your phone or computer."
                  onRetry={load}
                />
              ) : !connected ? (
                <div className="py-14 flex flex-col items-center gap-4 text-center rounded-2xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <WifiOff className="w-9 h-9 text-white/15" />
                  <p className="font-heading text-xs uppercase tracking-widest text-white/60">Not Connected</p>
                  <p className="text-xs text-white/50 max-w-xs">Connect your MT5 account to monitor live trades here.</p>
                </div>
              ) : openTrades.length === 0 ? (
                <div className="py-12 flex flex-col items-center gap-3 text-center rounded-2xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <Activity className="w-8 h-8 text-white/15" />
                  <p className="font-heading text-xs uppercase tracking-widest text-white/60">No Open Trades</p>
                  <p className="text-xs text-white/50">MT5 reports no open positions right now.</p>
                </div>
              ) : (
                <PositionsTable positions={openTrades} onClose={load} />
              )}
            </motion.div>
          )}

          {/* TRADE HISTORY */}
          {tab === "history" && (
            <motion.div key="history" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              {closedTradesView(<PeriodStats trades={trades} />)}
              <TradeHistoryTable />
            </motion.div>
          )}

          {/* PERFORMANCE */}
          {tab === "perf" && (
            <motion.div key="perf" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              {closedTradesView(
                <>
                  <PeriodStats trades={trades} />
                  <PerformancePanel stats={positionsFailed ? { ...stats, open_trades: null } : stats} />
                </>
              )}
            </motion.div>
          )}

          {/* DIAGNOSTICS */}
          {tab === "diag" && (
            <motion.div key="diag" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <TradingDiagnostics />
            </motion.div>
          )}

          {/* PROTECTION */}
          {tab === "manage" && (
            <motion.div key="manage" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">

              {/* Active protections */}
              <div className="space-y-2">
                <h2 className="text-[11px] uppercase tracking-widest text-white/60 font-heading">Saved protection settings</h2>
                {settingsFailed && <LoadError title="Your settings could not be loaded" message="On and Off below are not known." onRetry={load} />}
                {[
                  { label: "Break Even",    enabled: settings?.break_even,     desc: "Move the stop-loss to the entry price once in profit" },
                  { label: "Trailing Stop", enabled: settings?.trailing_stop,   desc: "Move the stop-loss behind the price" },
                  { label: "News Filter",   enabled: settings?.news_filter,     desc: "Pause during high-impact news" },
                  { label: "Daily Target",  enabled: !!settings?.daily_profit_target, desc: `$${settings?.daily_profit_target ?? "--"} profit target` },
                  { label: "Daily Loss Limit", enabled: !!settings?.daily_loss_limit, desc: `$${settings?.daily_loss_limit ?? "--"} max loss` },
                ].map(({ label, enabled, desc }) => (
                  <div key={label} className="flex items-center justify-between px-4 py-2.5 rounded-xl"
                    style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                    <div>
                      <p className="font-heading text-xs font-bold text-white/80">{label}</p>
                      <p className="text-xs text-white/50">{desc}</p>
                    </div>
                    <span className={`shrink-0 ml-3 text-xs font-bold ${loaded && !settingsFailed && enabled ? "text-green-400" : "text-white/60"}`}>
                      {!loaded || settingsFailed ? "--" : enabled ? "On" : "Off"}
                    </span>
                  </div>
                ))}
                <p className="text-xs text-white/50 pt-1">
                  This is what is saved in Settings. It does not confirm that a protection was applied to an open trade.
                  The robot works out its daily loss limit from your balance, so it can differ from the dollar amount above.
                </p>
              </div>

              {/* Panic Button */}
              <div>
                <h2 className="text-[11px] uppercase tracking-widest text-white/60 font-heading mb-2">Emergency Control</h2>
                <PanicButton onPanic={handlePanic} disabled={!connected || openTrades.length === 0} />
                {(!connected || openTrades.length === 0) && (
                  <p className="text-xs text-white/60 text-center mt-2">
                    {!loaded
                      ? "Checking for open positions…"
                      : positionsFailed
                        ? "Positions could not be loaded, so this button is off. If you have open trades, close them in MT5."
                        : !connected ? "Connect MT5 to enable emergency stop" : "No open positions to close"}
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
    </MotionConfig>
  );
}