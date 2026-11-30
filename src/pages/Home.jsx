import React, { useEffect, useState, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Play, Square, WifiOff } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import { logNotification } from "@/lib/notifications";
import RobotStartModal from "@/components/RobotStartModal";
import HolographicHero from "@/components/dashboard/hud/HolographicHero";
import TerminalScanner from "@/components/dashboard/TerminalScanner";
import HudPanel from "@/components/dashboard/hud/HudPanel";
import EntrySlotLockedPanel from "@/components/dashboard/EntrySlotLockedPanel";
import { getStrategyTimeframes } from "@/lib/strategyTimeframes";
import { setVisibleInterval, POLL_MS } from "@/lib/visibleInterval";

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

const ROBOT_IMG = "https://media.base44.com/images/public/6a437ad84dc8721fedd64296/586a57cc0_generated_image.png";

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
  const [robotStatus, setRobotStatus] = useState("Paused");
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activePair, setActivePair] = useState("XAUUSD");
  const [showStartModal, setShowStartModal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [botSettings, setBotSettings] = useState(null);
  const [riskKilled, setRiskKilled] = useState(false);
  const [slotLocked, setSlotLocked] = useState(false);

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
      if (acctRes?.ok && acctRes.data?.account) {
        const a = acctRes.data.account;
        setConnected(a.connected === true);
        setAccount(a);
        disconnectCountRef.current = 0;
      } else {
        setConnected(false);
        setAccount(null);
        disconnectCountRef.current += 1;
        // Auto-reconnect after 3 consecutive failed heartbeats (~24s)
        if (disconnectCountRef.current >= 3) await attemptReconnect();
      }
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

      // ── Enable Replit signal receipt (TradingViewSettings.auto_trading_enabled) ──
      // This is the master switch that allows the webhook to accept and execute
      // signals. Without it, all incoming alerts are rejected at line 123.
      let tvEnabled = true;
      try {
        const tvList = await base44.entities.TradingViewSettings.list("-created_date");
        const tv = tvList?.[0];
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
        setSlotLocked(false);
        setShowStartModal(false);
        toast({
          title: "Robot Started",
          description: isSessionPending
            ? `${strategy} active on ${pairsLabel}. Will auto-trade when session window opens.`
            : `${strategy} active on ${pairsLabel} • Lot ${launchFormWithTF.lot_size}${usedForceStart ? ` • ${res.data.direction || ""}` : ""}`,
          duration: 3000,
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
      if (isSlotLocked(res)) {
        setSlotLocked(true);
        setShowStartModal(false);
        toast({ title: "Entry Slot Locked", description: "The bridge still holds an earlier entry. Check the panel on the dashboard — nothing was closed or sent.", variant: "destructive", duration: 9000 });
      } else {
        toast({ title: "Start Failed", description: msg, variant: "destructive", duration: 4000 });
      }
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
    // ── Stop the Replit robot loop ──
    let stopOk = true;
    try { await mt5Api.robotStop(); } catch { stopOk = false; }

    // ── Disable new signal submissions (TradingViewSettings.auto_trading_enabled) ──
    // This is the master gate: when OFF, the webhook rejects ALL incoming alerts.
    // A simulated test in test mode never touches this field, so it can't
    // unexpectedly enable live trading.
    let tvDisabled = true;
    try {
      const tvList = await base44.entities.TradingViewSettings.list("-created_date");
      const tv = tvList?.[0];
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
      } catch { botDisabled = false; }
    }

    setRobotStatus("Paused");
    toast({
      title: "Robot Paused",
      description: stopOk && tvDisabled && botDisabled
        ? "Trading stopped. New signals will be rejected."
        : `Robot stopped, but ${!tvDisabled ? "signal receipt" : "bot settings"} could not be fully disabled — verify Settings.`,
      duration: stopOk && tvDisabled && botDisabled ? 3000 : 6000,
    });
    logNotification({ type: "bot_action", title: "Robot Paused", message: "Trading robot was paused by user. Signal receipt disabled.", category: "info" });
  };

  // ── Entry-slot re-check: read live positions (uncached) and unlock START
  //    once the basket is flat again. Never closes or sends anything. ──
  const handleRecheckSlot = async () => {
    try {
      const res = await mt5Api.positionsFresh();
      const rows = res?.ok && res?.data?.positions ? res.data.positions : [];
      setPositions(rows);
      if (rows.length === 0) {
        setSlotLocked(false);
        toast({ title: "Slot Looks Clear", description: "No open positions on the bridge. Delete any leftover pending order, then press START.", duration: 5000 });
      } else {
        toast({ title: "Slot Still In Use", description: `${rows.length} position(s) still open — the entry slot stays locked until the basket closes.`, variant: "destructive", duration: 5000 });
      }
    } catch (e) {
      toast({ title: "Re-check Failed", description: e?.message || "Could not read positions from the bridge.", variant: "destructive", duration: 4000 });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-black">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-red-500/30 border-t-red-500 rounded-full animate-spin" style={{ boxShadow: "0 0 18px rgba(255,0,0,0.4)" }} />
          <p className="font-heading text-[10px] tracking-[0.3em] text-red-500/70">FLOUBA ELITE</p>
        </div>
      </div>
    );
  }

  const active = connected && ["Running", "Scanning Market", "Entering Trade", "Managing Position", "Signal Found", "Sending Order", "Trade Opened"].includes(robotStatus);

  const fmt = (val) =>
    connected && val != null ? `$${Number(val).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "--";
  const fmtProfit = (val) => {
    if (!connected || val == null) return "--";
    const n = Number(val);
    return (n >= 0 ? "+" : "-") + `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const pair = activePair || "XAUUSD";
  const pairMeta = PAIR_META[pair] || { label: pair, icon: "📊" };
  const openPnl = positions.reduce((s, p) => s + (p.profit ?? p.unrealized_pnl ?? 0), 0);
  const dangerMode = botSettings?.hft_mode_enabled === true;

  // Real daily change % from MT5 profit_today vs start-of-day balance
  const dailyPnl = account?.profit_today ?? null;
  const startOfDayBalance = dailyPnl != null && account?.balance != null ? account.balance - dailyPnl : null;
  const changePct = connected && startOfDayBalance != null && startOfDayBalance > 0 ? (dailyPnl / startOfDayBalance) * 100 : null;

  const statusLabel = active
    ? (robotStatus === "Running" ? "ROBOT IS RUNNING" : robotStatus.toUpperCase())
    : reconnecting ? "RECONNECTING…"
    : connected ? "ROBOT IS PAUSED" : "NOT CONNECTED";
  const statusDesc = active
    ? "AI system is analyzing the market..."
    : reconnecting ? "Restoring MT5 link automatically…"
    : connected ? "Press START to activate the robot." : "Connect your MT5 account to begin.";
  const statusColor = active ? "text-[#00FF41]" : (reconnecting || connected) ? "text-amber-400" : "text-[#FF3131]";
  const statusDot = active ? "bg-[#00FF41]" : (reconnecting || connected) ? "bg-amber-400" : "bg-[#FF3131]";

  return (
    <div
      className="min-h-screen bg-black flex flex-col w-full max-w-md sm:max-w-lg md:max-w-2xl lg:max-w-3xl xl:max-w-4xl mx-auto relative overflow-x-hidden transition-all"
      onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}
      style={dangerMode ? { boxShadow: "inset 0 0 0 2px rgba(255,49,49,0.45), inset 0 0 80px rgba(255,49,49,0.12)" } : undefined}
    >
      {pullY > 0 && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-50" style={{ opacity: pullY / 60 }}>
          <div className={`w-6 h-6 border-2 border-red-500/40 border-t-red-500 rounded-full ${refreshing ? "animate-spin" : ""}`} />
        </div>
      )}

      {reconnecting && (
        <motion.div
          className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-md z-[60] px-4 pt-2"
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -60, opacity: 0 }}
        >
          <div className="rounded-xl flex items-center justify-center gap-2 py-2"
            style={{ background: "rgba(255,204,66,0.15)", border: "1px solid rgba(255,204,66,0.45)", backdropFilter: "blur(12px)" }}>
            <motion.span className="w-2 h-2 rounded-full bg-amber-400"
              animate={{ opacity: [1, 0.2, 1], scale: [1, 1.4, 1] }}
              transition={{ duration: 0.8, repeat: Infinity }}
              style={{ boxShadow: "0 0 10px rgba(255,204,66,0.7)" }}
            />
            <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-heading font-black text-[11px] tracking-[0.25em] text-amber-400"
              style={{ textShadow: "0 0 12px rgba(255,204,66,0.5)" }}>
              RECONNECTING MT5…
            </span>
          </div>
        </motion.div>
      )}

      {dangerMode && (
        <motion.div
          className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-md z-[60] px-4 pt-2"
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 25 }}
        >
          <div className="rounded-xl flex items-center justify-center gap-2 py-2"
            style={{ background: "rgba(255,49,49,0.18)", border: "1px solid rgba(255,49,49,0.50)", backdropFilter: "blur(12px)" }}>
            <motion.span className="w-2 h-2 rounded-full bg-[#FF3131]"
              animate={{ opacity: [1, 0.2, 1], scale: [1, 1.4, 1] }}
              transition={{ duration: 0.9, repeat: Infinity }}
              style={{ boxShadow: "0 0 10px rgba(255,49,49,0.8)" }}
            />
            <span className="font-heading font-black text-[11px] tracking-[0.25em] text-[#FF3131]"
              style={{ textShadow: "0 0 12px rgba(255,49,49,0.6)" }}>
              DANGER MODE ACTIVE
            </span>
            <motion.span className="w-2 h-2 rounded-full bg-[#FF3131]"
              animate={{ opacity: [1, 0.2, 1], scale: [1, 1.4, 1] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: 0.45 }}
              style={{ boxShadow: "0 0 10px rgba(255,49,49,0.8)" }}
            />
          </div>
        </motion.div>
      )}

      {riskKilled && (
        <motion.div
          className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-md z-[60] px-4 pt-2"
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
        >
          <div className="rounded-xl flex items-center justify-center gap-2 py-2"
            style={{ background: "rgba(255,49,49,0.20)", border: "1px solid rgba(255,49,49,0.60)", backdropFilter: "blur(12px)" }}>
            <motion.span className="w-2 h-2 rounded-full bg-[#FF3131]"
              animate={{ opacity: [1, 0.2, 1], scale: [1, 1.4, 1] }}
              transition={{ duration: 0.8, repeat: Infinity }}
            />
            <span className="font-heading font-black text-[11px] tracking-[0.25em] text-[#FF3131]"
              style={{ textShadow: "0 0 12px rgba(255,49,49,0.6)" }}>
              KILL SWITCH ACTIVE
            </span>
          </div>
        </motion.div>
      )}

      <HolographicHero
        connected={connected}
        account={account}
        openPnl={openPnl}
        active={active}
        robotStatus={robotStatus}
        unreadCount={unreadCount}
        onNotifications={() => navigate("/notifications")}
        onConnectMT5={() => navigate("/connect-mt5")}
      />

      {/* ── CONTROLS ── */}
      <div className="relative z-10 px-4 sm:px-5 md:px-6 -mt-4 space-y-2.5 pt-2 pb-6 grid-lines"
        style={{ background: "#050505" }}>

        {/* ENTRY SLOT LOCKED — explains what holds the slot, no orders sent */}
        {slotLocked && connected && (
          <EntrySlotLockedPanel
            positions={positions}
            onRecheck={handleRecheckSlot}
            onDismiss={() => setSlotLocked(false)}
          />
        )}

        {/* START ROBOT */}
        <motion.button
          onClick={handleStart}
          disabled={connected && active}
          whileTap={{ scale: 0.97 }}
          className="w-full h-14 hud-hex flex items-center justify-center gap-3 font-mono font-black tracking-[0.25em] text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          style={{
            background: "rgba(0,255,65,0.07)",
            color: "#00FF41",
            border: "1.5px solid rgba(0,255,65,0.5)",
            boxShadow: active ? "0 0 12px rgba(0,255,65,0.12)" : "0 0 22px rgba(0,255,65,0.18), inset 0 0 12px rgba(0,255,65,0.04)",
            textShadow: "0 0 10px rgba(0,255,65,0.5)",
          }}
        >
          <Play className="w-4 h-4 fill-current" />
          <span>{active ? "ROBOT ACTIVE" : "INITIATE ROBOT"}</span>
        </motion.button>

        {/* STOP ROBOT */}
        <motion.button
          onClick={handleStop}
          disabled={!connected || !active}
          whileTap={{ scale: 0.97 }}
          className="w-full h-14 hud-hex flex items-center justify-center gap-3 font-mono font-black tracking-[0.25em] text-sm text-[#FF3131] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          style={{
            background: "rgba(255,49,49,0.04)",
            border: "1.5px solid rgba(255,49,49,0.5)",
            boxShadow: active ? "0 0 18px rgba(255,49,49,0.15)" : "none",
            textShadow: "0 0 10px rgba(255,49,49,0.4)",
          }}
        >
          <Square className="w-4 h-4 fill-current" />
          <span>TERMINATE</span>
        </motion.button>

        {/* ACCOUNT OVERVIEW */}
        <HudPanel label="Account Overview">
          <div className="grid grid-cols-3 divide-x divide-[#00FF41]/10">
            {[
              { label: "BALANCE", value: fmt(account?.balance) },
              { label: "EQUITY",  value: fmt(account?.equity) },
              { label: "PROFIT",  value: fmtProfit(connected ? (openPnl || account?.profit_today) : null), profit: true },
            ].map(({ label, value, profit }) => (
              <div key={label} className="py-1 px-2 flex flex-col gap-0.5 items-center text-center">
                <span className="text-[8px] font-mono uppercase tracking-[0.15em] text-[#00FF41]/40">{label}</span>
                <span className={`font-mono font-bold text-sm ${
                  value === "--" ? "text-white/25" :
                  profit ? (value.startsWith("+") ? "text-[#00FF41]" : "text-[#FF3131]") : "text-white"
                }`} style={profit && value !== "--" && value.startsWith("+") ? { textShadow: "0 0 6px rgba(0,255,65,0.4)" } : {}}>{value}</span>
              </div>
            ))}
          </div>
        </HudPanel>

        {/* ACTIVE PAIR */}
        <HudPanel label="Active Pair" accent="#FFCC42">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 hud-clip-sm flex items-center justify-center text-lg"
                style={{ background: "rgba(255,204,66,0.1)", border: "1px solid rgba(255,204,66,0.25)" }}>
                {pairMeta.icon}
              </div>
              <div>
                <p className="font-mono font-bold text-white text-sm tracking-[0.1em]">{pair}</p>
                <p className="text-[9px] font-mono text-white/35">{pairMeta.label}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[8px] font-mono uppercase tracking-[0.15em] text-[#00FF41]/35">CHANGE</p>
              <p className={`font-mono font-bold text-sm ${changePct == null ? "text-white/25" : changePct >= 0 ? "text-[#00FF41]" : "text-[#FF3131]"}`}
                style={changePct != null && changePct >= 0 ? { textShadow: "0 0 6px rgba(0,255,65,0.3)" } : {}}>
                {changePct == null ? "--" : `${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%`}
              </p>
            </div>
          </div>
        </HudPanel>

        {/* ROBOT STATUS — Terminal Scanner */}
        <HudPanel label="Robot Status" accent={active ? "#00FF41" : "#FF3131"}>
          <TerminalScanner
            active={active}
            statusLabel={statusLabel}
            statusDesc={statusDesc}
            statusColor={statusColor}
            statusDot={statusDot}
            connected={connected}
          />
        </HudPanel>

      </div>

      <RobotStartModal open={showStartModal} onClose={() => setShowStartModal(false)} onStart={handleLaunchRobot} />
    </div>
  );
}