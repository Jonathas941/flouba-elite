import React, { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "@/components/ui/use-toast";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import { logNotification } from "@/lib/notifications";
import RobotStartModal from "@/components/RobotStartModal";
import TerminalScanner from "@/components/dashboard/TerminalScanner";
import RedLinePanel from "@/components/dashboard/RedLinePanel";
import HeroBanner from "@/components/home/HeroBanner";
import StatusBanners from "@/components/home/StatusBanners";
import StatusCard from "@/components/home/StatusCard";
import DecisionCard from "@/components/home/DecisionCard";
import ChartCard from "@/components/home/ChartCard";
import RiskCard from "@/components/home/RiskCard";
import PerformanceCard from "@/components/home/PerformanceCard";
import NewsCard from "@/components/home/NewsCard";
import AngelCard from "@/components/home/AngelCard";
import { getStrategyTimeframes } from "@/lib/strategyTimeframes";
import { setVisibleInterval, POLL_MS } from "@/lib/visibleInterval";
import { loadOwnTvSettings } from "@/lib/tvSettings";

const PAIR_META = {
  XAUUSD:   { label: "Gold / US Dollar",       icon: "🥇" },
  XAUUSDm:  { label: "Gold / USD (Micro)",     icon: "🥇" },
  XAUUSDs:  { label: "Gold / USD (Standard)",  icon: "🥇" },
  EURUSD:   { label: "Euro / US Dollar",       icon: "💶" },
  EURUSDm:  { label: "Euro / USD (Micro)",     icon: "💶" },
  GBPUSD:   { label: "Pound / US Dollar",      icon: "💷" },
  GBPUSDm:  { label: "Pound / USD (Micro)",    icon: "💷" },
  USDJPY:   { label: "US Dollar / Yen",        icon: "💴" },
  USDJPYm:  { label: "USD / Yen (Micro)",      icon: "💴" },
  NAS100:   { label: "Nasdaq 100 Index",       icon: "📈" },
  NAS100m:  { label: "Nasdaq 100 (Micro)",     icon: "📈" },
  US30:     { label: "Dow Jones Index",        icon: "🏦" },
  US30m:    { label: "Dow Jones (Micro)",      icon: "🏦" },
  BTCUSD:   { label: "Bitcoin / US Dollar",    icon: "₿" },
  BTCUSDm:  { label: "Bitcoin / USD (Micro)",  icon: "₿" },
};

const HERO_IMG = "https://media.base44.com/images/public/6a437ad84dc8721fedd64296/624f6ac6a2c5ec71e749be063095adfd_flouba_hero_angel.jpg";
const FOOTER_IMG = "https://media.base44.com/images/public/6a437ad84dc8721fedd64296/ddbe5f5d5b529dff30a20813c48fec88_flouba_footer_2027.jpg";

// Net result of the last 7 days that have closed trades, oldest first (device time zone).
function recentDays(closed) {
  const byDay = new Map();
  for (const t of closed) {
    const d = t.closed_at ? new Date(t.closed_at) : null;
    if (!d || Number.isNaN(d.getTime())) continue;
    const key = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const day = byDay.get(key) || { key, label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }), profit: 0, count: 0 };
    day.profit += Number(t.profit) || 0;
    day.count += 1;
    byDay.set(key, day);
  }
  return [...byDay.values()].sort((a, b) => a.key - b.key).slice(-7);
}

function computePerf(closed) {
  if (!closed?.length) return { totalProfit: null, winRate: null, profitFactor: null, trades: 0, days: [] };
  const profits = closed.map((t) => Number(t.profit) || 0);
  const wins = profits.filter((p) => p > 0);
  const losses = profits.filter((p) => p < 0);
  const grossWin = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  return {
    totalProfit: profits.reduce((a, b) => a + b, 0),
    winRate: (wins.length / closed.length) * 100,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : wins.length > 0 ? 999 : 0,
    trades: closed.length,
    days: recentDays(closed),
  };
}

function isCreditLimitError(error) {
  const message = typeof error === "string"
    ? error
    : [error?.message, error?.error, error?.data?.message, error?.data?.error, error?.code, error?.status, error?.response?.status]
      .filter(Boolean).join(" ");
  return /credit|quota|rate.?limit|too many requests|429|402|payment required|insufficient/i.test(String(message));
}

export default function Home() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [account, setAccount] = useState(null);
  const [positions, setPositions] = useState([]);
  const [positionsKnown, setPositionsKnown] = useState(false);
  const [robotStatus, setRobotStatus] = useState("Paused");
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activePair, setActivePair] = useState("XAUUSD");
  const [showStartModal, setShowStartModal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [botSettings, setBotSettings] = useState(null);
  const [riskKilled, setRiskKilled] = useState(false);
  const [backendNotConfigured, setBackendNotConfigured] = useState(false);
  const [perf, setPerf] = useState({ totalProfit: null, winRate: null, profitFactor: null, trades: null });
  // Latest answer of the decision engine, handed over by the scanner panel below.
  const [engineCheck, setEngineCheck] = useState(null);

  const pollRef = useRef(null);
  const slowPollRef = useRef(null);
  const settingsRef = useRef(null);
  const touchStartY = useRef(0);
  const [pullY, setPullY] = useState(0);

  const disconnectCountRef = useRef(0);
  const reconnectingRef = useRef(false);
  const [reconnecting, setReconnecting] = useState(false);

  // ── Auto-reconnect: re-establish the MT5 link and restart the robot loop ──
  const attemptReconnect = useCallback(async () => {
    if (reconnectingRef.current) return;
    reconnectingRef.current = true;
    setReconnecting(true);
    try {
      // Verify the link with a fresh account read (also confirms bridge liveness)
      const verify = await mt5Api.account();
      if (verify?.data?.errorCode === "BACKEND_NOT_CONFIGURED") return;
      if (verify?.ok && verify.data?.account?.connected === true) {
        // Safety: never auto-START the server robot on reconnect. A failed
        // dashboard request (e.g. rate limit) is not an MT5 disconnect, and
        // starting the robot here could open trades nobody asked for.
        disconnectCountRef.current = 0;
        setConnected(true);
        setAccount(verify.data.account);
        toast({ title: "Connection Restored", description: "MT5 link re-established.", duration: 3000 });
      }
    } catch {
      // keep the disconnect counter climbing — next poll retries
    } finally {
      reconnectingRef.current = false;
      setReconnecting(false);
    }
  }, [toast]);

  const loadFast = useCallback(async () => {
    try {
      const [acctRes, posRes, robotRes] = await Promise.all([
        mt5Api.account(),
        mt5Api.positions(),
        mt5Api.robotStatus(),
      ]);
      // The bridge host comes only from FLOUBA_BACKEND_URL. When it is missing,
      // show that state instead of retrying or reconnecting to another host.
      const notConfigured = acctRes?.data?.errorCode === "BACKEND_NOT_CONFIGURED";
      setBackendNotConfigured(notConfigured);
      if (acctRes?.ok && acctRes.data?.account) {
        const a = acctRes.data.account;
        setConnected(a.connected === true);
        setAccount(a);
        disconnectCountRef.current = 0;
      } else if (notConfigured) {
        setConnected(false);
        setAccount(null);
        disconnectCountRef.current = 0;
      } else {
        setConnected(false);
        setAccount(null);
        disconnectCountRef.current += 1;
        // Auto-reconnect after 3 consecutive failed heartbeats (~24s)
        if (disconnectCountRef.current >= 3) await attemptReconnect();
      }
      setPositionsKnown(!!(posRes?.ok && posRes.data?.positions));
      if (posRes?.ok && posRes.data?.positions) {
        setPositions(posRes.data.positions);
        if (posRes.data.positions.length > 0) setActivePair(posRes.data.positions[0].symbol || "XAUUSD");
      } else setPositions([]);
      if (robotRes?.ok && robotRes.data?.robot) {
        const r = robotRes.data.robot;
        // If the backend says the robot isn't running, but BotSettings says it
        // should be (monitoring mode from RISK_INVALID_ENTRY / ENTRY_WINDOW_CLOSED),
        // keep showing "Scanning Market" instead of resetting to "Paused".
        const settingsRobotRunning = settingsRef.current?.robot_status === "Running" || settingsRef.current?.ai_auto_execute_enabled;
        setRobotStatus(r.running ? "Scanning Market" : (settingsRobotRunning ? "Scanning Market" : "Paused"));
        if (r.config?.symbol) setActivePair(r.config.symbol);
      }
    } catch {
      setConnected(false);
      setAccount(null);
      disconnectCountRef.current += 1;
      // Network-level failure — also attempt auto-reconnect
      if (disconnectCountRef.current >= 3) await attemptReconnect();
    } finally {
      setLoading(false);
    }
  }, [attemptReconnect]);

  const loadSlow = useCallback(async () => {
    try {
      const [settingsRes] = await Promise.all([
        base44.entities.BotSettings.list('-created_date', 1).catch(() => []),
      ]);
      base44.entities.Notification.filter({ read: false }).then((u) => setUnreadCount(u?.length || 0)).catch(() => {});
      base44.functions.invoke("mt5Bridge", { action: "risk_status" }).then((r) => {
        setRiskKilled(r?.data?.ok && (r.data.data?.killed === true || r.data.data?.status === "killed"));
      }).catch(() => {});
      base44.entities.Trade.filter({ status: "Closed" }, "-closed_at", 1000)
        .then((rows) => setPerf(computePerf(rows || [])))
        .catch(() => {});
      if (settingsRes?.length > 0) {
        settingsRef.current = settingsRes[0];
        setBotSettings(settingsRes[0]);
      } else {
        settingsRef.current = null;
        setBotSettings(null);
      }
    } catch {}
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([loadFast(), loadSlow()]);
  }, [loadFast, loadSlow]);

  useEffect(() => {
    loadAll();
    const stopFast = setVisibleInterval(loadFast, POLL_MS.homeFast);
    const stopSlow = setVisibleInterval(loadSlow, 90000);
    // Hard timeout: if the bridge hangs, stop showing the spinner so the
    // dashboard renders in disconnected state instead of a black screen.
    const maxLoad = setTimeout(() => setLoading(false), 8000);
    // setVisibleInterval already refreshes both when the tab becomes visible again
    return () => {
      stopFast();
      stopSlow();
      clearTimeout(maxLoad);
    };
  }, [loadAll, loadFast, loadSlow]);

  const handleTouchStart = (e) => { touchStartY.current = e.touches[0].clientY; };
  const handleTouchMove = (e) => {
    const dy = e.touches[0].clientY - touchStartY.current;
    if (dy > 0 && window.scrollY === 0) setPullY(Math.min(dy * 0.4, 60));
  };
  const handleTouchEnd = async () => {
    if (pullY > 45) { setRefreshing(true); await loadAll(); setRefreshing(false); }
    setPullY(0);
  };

  const handleStart = async () => {
    if (!connected) { navigate("/connect-mt5"); return; }
    setShowStartModal(true);
  };

  const handleLaunchRobot = async (form) => {
    // ── Dynamic Daily Target: check lock + risk reduction before launching ──
    try {
      const ddtRes = await base44.functions.invoke("dynamicDailyTargetEngine", {});
      const ddt = ddtRes?.data;
      if (ddt?.ok && ddt?.enabled) {
        if (!ddt.trading_allowed) {
          toast({ title: "DDT Lock Active", description: ddt.lock_message || "Trading locked by Dynamic Daily Target.", variant: "destructive", duration: 5000 });
          setShowStartModal(false);
          return;
        }
        if (ddt.risk_multiplier < 1) {
          form = { ...form, lot_size: Number((form.lot_size * ddt.risk_multiplier).toFixed(2)) };
          toast({ title: "DDT Risk Reduction", description: `Lot reduced to ${form.lot_size} (${(ddt.risk_multiplier * 100).toFixed(0)}% — tier ${ddt.tier}).`, duration: 4000 });
        }
      }
    } catch {}

    let strategy = form.strategy;
    if (form.strategy === "Auto (AI Select)") {
      try {
        toast({ title: "AI Analyzing Market…", description: "Selecting optimal strategy from live data.", duration: 4000 });
        const res = await base44.functions.invoke("aiStrategySelector", {});
        if (res?.data?.ok && res.data.strategy) {
          strategy = res.data.strategy;
          toast({ title: `AI Selected: ${strategy}`, description: res.data.reason, duration: 5000 });
        } else { strategy = "Momentum Scalping"; toast({ title: "AI Unavailable", description: "Defaulting to Momentum Scalping.", duration: 3000 }); }
      } catch { strategy = "Momentum Scalping"; toast({ title: "AI Unavailable", description: "Defaulting to Momentum Scalping.", duration: 3000 }); }
    }
    const launchForm = { ...form, lot_multiplier: form.lot_multiplier ?? 1 };
    const tf = getStrategyTimeframes(strategy);
    let launchFormWithTF = {
      ...launchForm, strategy,
      strategy_timeframe: tf.main,
      strategy_htf_timeframe: tf.htf || null,
      strategy_confirm_timeframe: tf.confirm || null,
      strategy_entry_timeframe: tf.entry || null,
    };

    // ── Multi-Pair Auto-Select: AI scans all pairs and picks the best N ──
    if (form.multi_pair_enabled) {
      try {
        toast({ title: "AI Selecting Pairs…", description: `Scanning market for top ${form.multi_pair_count} pairs.`, duration: 4000 });
        const mpRes = await base44.functions.invoke("multiPairSelector", {});
        const mp = mpRes?.data;
        if (mp?.ok && mp.pairs?.length > 0) {
          launchFormWithTF = { ...launchFormWithTF, symbols: mp.pairs, symbol: mp.pairs[0] };
          toast({ title: "Multi-Pair Selected", description: `${mp.pairs.join(", ")}${mp.reasoning ? ` — ${mp.reasoning.slice(0, 80)}` : ""}`, duration: 5000 });
        } else {
          toast({ title: "Multi-Pair Unavailable", description: "Could not auto-select pairs. Using default symbol.", variant: "destructive", duration: 4000 });
        }
      } catch {
        toast({ title: "Multi-Pair Selection Failed", description: "Using default symbol.", variant: "destructive", duration: 3000 });
      }
    }

    // ── Start attempt. A locked entry slot heals itself: the app flushes the
    //    stale command and retries on its own, so START is never pressed twice. ──
    const attemptStart = async () => {
      try {
        return await mt5Api.robotStart(launchFormWithTF.symbol, launchFormWithTF);
      } catch (error) {
        return { ok: false, error: error?.message || "Robot start failed." };
      }
    };
    const errorTextOf = (r) => r?.error || r?.data?.error || r?.data?.message || "";
    const isSlotLocked = (r) => {
      const t = errorTextOf(r);
      return t.includes("ENTRY_SLOT_OCCUPIED") || t.toLowerCase().includes("reconciliation");
    };
    const creditLimitStop = () => {
      toast({ title: "Base44 Credit Limit Reached", description: "The robot cannot reach its backend until the platform credit/quota limit resets. Polling has been reduced; avoid repeated launch attempts.", variant: "destructive", duration: 7000 });
      setShowStartModal(false);
    };

    // Start through the robot endpoint first. Never spend another backend call
    // or attempt direct execution when the platform reports exhausted credits.
    let res = await attemptStart();
    if (isCreditLimitError(errorTextOf(res))) { creditLimitStop(); return; }

    // A locked entry slot is NOT flushed automatically any more: the old flush
    // sent CLOSE_ALL (closing every open position). It needs manual/admin
    // reconciliation, and a failed START never falls back to a direct order.
    const usedForceStart = false;
    const startErrorText = errorTextOf(res);
    if (isCreditLimitError(startErrorText)) {
      toast({ title: "Base44 Credit Limit Reached", description: "No direct-trade fallback was attempted, to avoid wasting more calls or placing an unintended order.", variant: "destructive", duration: 7000 });
      setShowStartModal(false);
      return;
    }

    // ── Determine start success (robot or force_start both return success) ──
    const startOk = res?.ok && res?.data?.success === true;
    const isSessionPending = !startOk && (res?.error || res?.data?.message || "").includes("ENTRY_WINDOW_CLOSED");

    if (startOk || isSessionPending) {
      const msg = res?.error || res?.data?.message || "";
      const activeSymbol = launchFormWithTF.symbol || form.symbol;
      const pairsLabel = launchFormWithTF.symbols?.length ? launchFormWithTF.symbols.join(", ") : activeSymbol;

      // ── Enable bridge signal receipt (TradingViewSettings.auto_trading_enabled) ──
      // This is the master switch that allows the webhook to accept and execute
      // signals. Without it, all incoming alerts are rejected at line 123.
      let tvEnabled = true;
      try {
        const tv = await loadOwnTvSettings();
        if (tv) {
          await base44.entities.TradingViewSettings.update(tv.id, {
            auto_trading_enabled: true,
            max_open_positions: 1,
          });
        }
      } catch (tvErr) {
        tvEnabled = false;
        toast({ title: "Signal Receipt Disabled", description: `Could not enable TradingView auto-trading: ${tvErr.message}. Robot is started but webhook signals will be rejected.`, variant: "destructive", duration: 6000 });
      }

      // ── Enable AI auto-execute in BotSettings (scheduled workflow picks it up) ──
      let botEnabled = true;
      if (botSettings?.id) {
        try {
          await base44.entities.BotSettings.update(botSettings.id, {
            ai_auto_execute_enabled: true,
            robot_status: "Running",
            max_concurrent_trades: 1,
          });
        } catch (botErr) {
          botEnabled = false;
          toast({ title: "Bot Settings Update Failed", description: `Could not enable AI auto-execute: ${botErr.message}.`, variant: "destructive", duration: 6000 });
        }
      }

      // ── Show "Running" only after BOTH succeed ──
      if (tvEnabled && botEnabled) {
        setActivePair(activeSymbol);
        setRobotStatus("Scanning Market");
        setShowStartModal(false);
        toast({
          title: "Auto-trading signals ON",
          description: isSessionPending
            ? `${pairsLabel}: outside the trading window. Signals can trade when it opens.`
            : `${pairsLabel}: signals are allowed to trade. No order has been placed yet.`,
          duration: 5000,
        });
        logNotification({
          type: "bot_action",
          title: "Robot Started",
          message: `${strategy} engine launched on ${pairsLabel}${usedForceStart ? " (direct trade mode)" : ""}. Signal receipt enabled.`,
          category: "success",
          meta: { strategy, symbol: activeSymbol, symbols: launchFormWithTF.symbols || undefined },
        });
        setUnreadCount((c) => c + 1);
      } else {
        // One or both failed — don't show Running
        setShowStartModal(false);
        toast({
          title: "Start Incomplete",
          description: `Robot started but ${!tvEnabled ? "signal receipt" : "bot settings"} could not be enabled. Check Settings.`,
          variant: "destructive",
          duration: 6000,
        });
      }
    } else {
      const msg = res?.error || res?.data?.message || res?.data?.detail || "Start failed";
      toast({ title: "Start Failed", description: msg, variant: "destructive", duration: 4000 });
    }
  };

  const handleDangerAutoStart = async () => {
    if (!connected) return;
    try {
      const pair = activePair || "XAUUSD";
      let res = await mt5Api.robotStart(pair, {
        symbol: pair,
        strategy: "HFT Scalper",
        lot_size: botSettings?.hft_base_lot ?? 0.01,
        hft_mode_enabled: true,
      });
      // Never fall back to a direct order when START fails.
      if (isCreditLimitError(res?.error || res?.data?.error || res?.data?.message || "")) {
        toast({ title: "Base44 Credit Limit Reached", description: "Danger Mode did not send a direct order because backend credits are unavailable.", variant: "destructive", duration: 7000 });
        return;
      }
      if (res?.ok && res?.data?.success === true) {
        setRobotStatus("Running");
        toast({ title: "⚠ Robot Auto-Started", description: "Danger Mode is now trading live — no waiting.", duration: 4000 });
        logNotification({ type: "bot_action", title: "Danger Mode Auto-Start", message: `Robot launched automatically on ${pair} in HFT Danger Mode.`, category: "danger", meta: { strategy: "HFT Scalper", symbol: pair } });
        setUnreadCount((c) => c + 1);
      } else {
        toast({ title: "Auto-Start Failed", description: res?.error || res?.data?.message || "Could not start robot.", variant: "destructive", duration: 4000 });
      }
    } catch (e) {
      toast({
        title: isCreditLimitError(e) ? "Base44 Credit Limit Reached" : "Auto-Start Failed",
        description: isCreditLimitError(e)
          ? "Danger Mode was not started. Restore/reset the platform quota before retrying."
          : e.message,
        variant: "destructive",
        duration: 7000,
      });
    }
  };

  const handleStop = async () => {
    // ── Stop the bridge robot loop ──
    let stopOk = true;
    try {
      const r = await mt5Api.robotStop();
      // The bridge answers "not running" with an error status: that is already stopped.
      stopOk = r?.ok === true || /not running/i.test(`${r?.error || ""} ${r?.data?.message || ""}`);
    } catch { stopOk = false; }

    // ── Disable new signal submissions (TradingViewSettings.auto_trading_enabled) ──
    // This is the master gate: when OFF, the webhook rejects ALL incoming alerts.
    // A simulated test in test mode never touches this field, so it can't
    // unexpectedly enable live trading.
    let tvDisabled = true;
    try {
      const tv = await loadOwnTvSettings();
      if (tv && tv.auto_trading_enabled) {
        await base44.entities.TradingViewSettings.update(tv.id, { auto_trading_enabled: false });
      }
    } catch { tvDisabled = false; }

    // ── Disable AI auto-execute in BotSettings ──
    let botDisabled = true;
    if (botSettings?.id) {
      try {
        await base44.entities.BotSettings.update(botSettings.id, {
          ai_auto_execute_enabled: false,
          robot_status: "Paused",
        });
        // Keep the local copy in step, or the next refresh shows the bot as on again.
        const saved = { ...(settingsRef.current || botSettings), ai_auto_execute_enabled: false, robot_status: "Paused" };
        settingsRef.current = saved;
        setBotSettings(saved);
      } catch { botDisabled = false; }
    }

    const failed = [
      !stopOk && "the robot on the bridge server",
      !tvDisabled && "signal receipt",
      !botDisabled && "auto-execute in your settings",
    ].filter(Boolean);
    if (stopOk) setRobotStatus("Paused");
    toast({
      title: failed.length ? "Stop Incomplete" : "App Bot Stopped",
      description: failed.length
        ? `Could not turn off: ${failed.join(", ")}. Try again, or turn off Algo Trading in MT5.`
        : "The app will send no new trades. Strategies running inside the MT5 EA keep trading: turn off Algo Trading in MT5 to stop those too.",
      variant: failed.length ? "destructive" : undefined,
      duration: 8000,
    });
    logNotification({
      type: "bot_action",
      title: failed.length ? "Stop Incomplete" : "App Bot Stopped",
      message: failed.length
        ? `Could not turn off: ${failed.join(", ")}.`
        : "App trading was stopped by the user. Strategies inside the MT5 EA are not affected.",
      category: failed.length ? "danger" : "info",
    });
  };

  // Keep the previous answer when a check fails, so its reason and age stay visible.
  const handleEngineCheck = useCallback((next) => {
    setEngineCheck((prev) => (next?.error ? { ...prev, error: next.error } : next));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading dashboard">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 border-2 border-[#F5C542]/25 border-t-[#F5C542] rounded-full animate-spin" style={{ boxShadow: "none" }} />
          <p className="font-display text-xs tracking-[0.4em] gold-text">FLOUBA ELITE</p>
        </div>
      </div>
    );
  }

  const active = connected && ["Running", "Scanning Market", "Entering Trade", "Managing Position", "Signal Found", "Sending Order", "Trade Opened"].includes(robotStatus);

  const pair = activePair || "XAUUSD";
  const pairMeta = PAIR_META[pair] || { label: pair, icon: "📊" };
  const openPnl = positions.reduce((s, p) => s + (p.profit ?? p.unrealized_pnl ?? 0), 0);
  const dangerMode = botSettings?.hft_mode_enabled === true;
  const autoMode = botSettings?.ai_auto_execute_enabled === true;
  // Saved settings can keep auto-trading on while this page cannot reach MT5.
  const settingsOn = autoMode || botSettings?.robot_status === "Running";
  const strategy = botSettings?.strategy || botSettings?.adaptive_active_strategy || null;

  const statusLabel = backendNotConfigured ? "Bridge not configured"
    : active ? "Bot is on"
    : reconnecting ? "Reconnecting…"
    : connected ? "Bot is off" : "Not connected";
  const statusDesc = backendNotConfigured ? "The app has no bridge server address, so it cannot reach MT5."
    : active
    ? (!botSettings ? `Status: ${robotStatus}.`
      : autoMode ? "Auto-Execute is on. The server looks for a trade about every 5 minutes."
      : "Auto-Execute is off, so the 5-minute server scan will not place trades.")
    : reconnecting ? "Trying to restore the MT5 link."
    : connected ? "Start the bot to let it look for trades." : "No live MT5 data. Connect your account, or pull down to refresh.";
  const statusColor = backendNotConfigured ? "text-[#FF7A86]" : active ? "text-[#3BE477]" : (reconnecting || connected) ? "text-[#F5C542]" : "text-[#FF7A86]";
  const statusDot = backendNotConfigured ? "bg-[#F4606F]" : active ? "bg-[#3BE477]" : (reconnecting || connected) ? "bg-[#F5C542]" : "bg-[#F4606F]";

  const banners = [
    riskKilled && { key: "ks", tone: "red", title: "Kill switch active.", text: "Open Risk Manager to review it." },
    dangerMode && { key: "dg", tone: "red", title: "Danger Mode (HFT) is on.", text: "You can turn it off in Settings." },
  ].filter(Boolean);

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden px-3 sm:px-5 pb-6 text-white"
      onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}
      style={{
        paddingTop: "calc(12px + env(safe-area-inset-top))",
        ...(dangerMode ? { boxShadow: "inset 0 0 0 2px rgba(244,96,111,0.45), inset 0 0 80px rgba(244,96,111,0.12)" } : {}),
      }}
    >
      {(pullY > 0 || refreshing) && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-30" style={{ opacity: refreshing ? 1 : pullY / 60 }}>
          <div className={`w-6 h-6 border-2 border-[#F5C542]/40 border-t-[#F5C542] rounded-full ${refreshing ? "animate-spin" : ""}`} />
        </div>
      )}

      <HeroBanner image={HERO_IMG} unreadCount={unreadCount} />
      <StatusBanners banners={banners} />

      {/* Money, bot state and controls, then why it is or is not trading */}
      <div className={`grid gap-4 mt-4 ${active ? "lg:grid-cols-2" : ""}`}>
        <StatusCard account={account} connected={connected} positions={positions} positionsKnown={positionsKnown} openPnl={openPnl}
          active={active} settingsOn={settingsOn}
          statusLabel={statusLabel} statusDesc={statusDesc} statusColor={statusColor} statusDot={statusDot}
          onStart={handleStart} onStop={handleStop} />
        {active && (
          <div className="flex flex-col gap-4 min-w-0 [&>*]:flex-1">
            <DecisionCard check={engineCheck} autoExecute={botSettings?.ai_auto_execute_enabled}
            minScore={botSettings?.ai_auto_execute_min_score ?? 70} />
            <NewsCard settings={botSettings} />
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4 mt-4">
        <ChartCard pair={pair} pairMeta={pairMeta} strategy={strategy} />
        <div className="grid md:grid-cols-2 lg:grid-cols-1 gap-4 content-start">
          <RiskCard settings={botSettings} leverage={connected ? account?.leverage : null} />
          {!active && <NewsCard settings={botSettings} />}
          <section className="min-w-0">
            <RedLinePanel />
          </section>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mt-4">
        <PerformanceCard perf={perf} />
          <section className="gold-card p-4 min-w-0">
            <h2 className="font-semibold text-base text-white mb-2">Engine details</h2>
            <TerminalScanner active={active} connected={connected} onCheck={handleEngineCheck} />
          </section>
      </div>

      <div className="mt-4"><AngelCard image={HERO_IMG} /></div>

      {/* ══════════ PROJECT 2027 ══════════ */}
      <section className="mt-4 rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(255,236,200,0.09)" }}>
        <img src={FOOTER_IMG} alt="Project 2027 — Discipline · Wealth · Purpose · Spiritual Growth — Believe · Focus · Achieve" className="w-full h-auto block" loading="lazy" />
      </section>

      <RobotStartModal open={showStartModal} onClose={() => setShowStartModal(false)} onStart={handleLaunchRobot} />
    </div>
  );
}
