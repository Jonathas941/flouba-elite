import React, { useEffect, useState, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Play, Square, WifiOff, Crown, Bell, Wallet, TrendingUp, Trophy, BarChart3, Settings, ShieldCheck, CheckCircle2, Globe2, Star, Flower2, Shield, Scale, Gem, Infinity as InfinityIcon } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import { logNotification } from "@/lib/notifications";
import RobotStartModal from "@/components/RobotStartModal";
import TerminalScanner from "@/components/dashboard/TerminalScanner";
import RedLinePanel from "@/components/dashboard/RedLinePanel";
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

const VIRTUES = [
  { label: "Spiritual Balance", Icon: Flower2 },
  { label: "Protection", Icon: Shield },
  { label: "Justice", Icon: Scale },
  { label: "Wisdom", Icon: Gem },
  { label: "Abundance", Icon: InfinityIcon },
];

const TIMEFRAMES = [
  { l: "M1", v: "1" }, { l: "M5", v: "5" }, { l: "M15", v: "15" }, { l: "M30", v: "30" },
  { l: "H1", v: "60" }, { l: "H4", v: "240" }, { l: "D1", v: "D" },
];

// MT5 symbol -> TradingView symbol for the embedded chart (no backend calls).
function TV_SYMBOL(sym) {
  const s = String(sym || "XAUUSD").toUpperCase().replace(/[MS]$/, "");
  if (s.startsWith("XAU")) return "OANDA:XAUUSD";
  if (s.startsWith("XAG")) return "OANDA:XAGUSD";
  if (/^(NAS|USTEC|US100|NDX)/.test(s)) return "OANDA:NAS100USD";
  if (/^(US30|DJ30|WS30)/.test(s)) return "OANDA:US30USD";
  if (/^(US500|SPX)/.test(s)) return "OANDA:SPX500USD";
  if (s.startsWith("BTC")) return "BITSTAMP:BTCUSD";
  if (s.startsWith("ETH")) return "BITSTAMP:ETHUSD";
  if (/^[A-Z]{6}$/.test(s)) return "FX:" + s;
  return "OANDA:XAUUSD";
}

function computePerf(closed) {
  if (!closed?.length) return { totalProfit: null, winRate: null, profitFactor: null, trades: 0 };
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
  const [tf, setTf] = useState("60");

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
    try { await mt5Api.robotStop(); } catch { stopOk = false; }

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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 border-2 border-[#F5C542]/25 border-t-[#F5C542] rounded-full animate-spin" style={{ boxShadow: "0 0 22px rgba(245,197,66,0.45)" }} />
          <p className="font-heading text-xs tracking-[0.4em] gold-text">FLOUBA ELITE</p>
        </div>
      </div>
    );
  }

  const active = connected && ["Running", "Scanning Market", "Entering Trade", "Managing Position", "Signal Found", "Sending Order", "Trade Opened"].includes(robotStatus);

  const money = (val) => `$${Math.abs(Number(val)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fmt = (val) => (connected && val != null ? money(val) : "--");
  const signed = (n) => `${n >= 0 ? "+" : "-"}${money(n)}`;
  const pct = (n, digits = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(digits)}%`;

  const pair = activePair || "XAUUSD";
  const pairMeta = PAIR_META[pair] || { label: pair, icon: "📊" };
  const openPnl = positions.reduce((s, p) => s + (p.profit ?? p.unrealized_pnl ?? 0), 0);
  const dangerMode = botSettings?.hft_mode_enabled === true;

  // Real daily change % from MT5 profit_today vs start-of-day balance
  const dailyPnl = account?.profit_today ?? null;
  const startOfDayBalance = dailyPnl != null && account?.balance != null ? account.balance - dailyPnl : null;
  const changePct = connected && startOfDayBalance != null && startOfDayBalance > 0 ? (dailyPnl / startOfDayBalance) * 100 : null;

  // Lifetime performance from the closed-trade journal (Trade entity)
  const balance = account?.balance != null ? Number(account.balance) : null;
  const startCapital = balance != null && perf.totalProfit != null ? balance - perf.totalProfit : null;
  const totalReturnPct = startCapital && startCapital > 0 && perf.totalProfit != null ? (perf.totalProfit / startCapital) * 100 : null;

  const statusLabel = backendNotConfigured ? "BRIDGE NOT CONFIGURED"
    : active
    ? (robotStatus === "Running" ? "ROBOT IS RUNNING" : robotStatus.toUpperCase())
    : reconnecting ? "RECONNECTING…"
    : connected ? "ROBOT IS PAUSED" : "NOT CONNECTED";
  const statusDesc = backendNotConfigured ? "Bridge server not configured"
    : active
    ? "AI system is analyzing the market..."
    : reconnecting ? "Restoring MT5 link automatically…"
    : connected ? "Press BOT to activate the robot." : "Connect your MT5 account to begin.";
  const statusColor = backendNotConfigured ? "text-[#FF4D5E]" : active ? "text-[#3BE477]" : (reconnecting || connected) ? "text-[#F5C542]" : "text-[#FF4D5E]";
  const statusDot = backendNotConfigured ? "bg-[#FF4D5E]" : active ? "bg-[#3BE477]" : (reconnecting || connected) ? "bg-[#F5C542]" : "bg-[#FF4D5E]";

  const autoMode = botSettings?.ai_auto_execute_enabled === true;
  const riskProfile = botSettings?.trading_mode || "Balanced";
  const riskPct = botSettings?.risk_percentage;
  const dailyGoal = botSettings?.daily_profit_target_percent != null
    ? `+${botSettings.daily_profit_target_percent}%`
    : botSettings?.daily_profit_target_amount != null ? `+$${botSettings.daily_profit_target_amount}`
    : botSettings?.daily_profit_target != null ? `+$${botSettings.daily_profit_target}` : "--";
  const newsOn = botSettings?.news_filter !== false;
  const tvSymbol = TV_SYMBOL(pair);

  const banners = [
    reconnecting && { key: "rc", tone: "gold", text: "RECONNECTING MT5…", icon: true },
    backendNotConfigured && { key: "bk", tone: "red", text: "BRIDGE SERVER NOT CONFIGURED", icon: true },
    dangerMode && { key: "dg", tone: "red", text: "DANGER MODE ACTIVE" },
    riskKilled && { key: "ks", tone: "red", text: "KILL SWITCH ACTIVE" },
  ].filter(Boolean);

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden px-3 sm:px-5 pt-3 pb-6 text-white"
      onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}
      style={dangerMode ? { boxShadow: "inset 0 0 0 2px rgba(255,77,94,0.45), inset 0 0 80px rgba(255,77,94,0.12)" } : undefined}
    >
      {pullY > 0 && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-50" style={{ opacity: pullY / 60 }}>
          <div className={`w-6 h-6 border-2 border-[#F5C542]/40 border-t-[#F5C542] rounded-full ${refreshing ? "animate-spin" : ""}`} />
        </div>
      )}

      {banners.length > 0 && (
        <div className="sticky top-2 z-[60] flex flex-col gap-2 mb-3">
          {banners.map((b) => (
            <motion.div key={b.key} initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
              className="rounded-xl flex items-center justify-center gap-2 py-2"
              style={b.tone === "red"
                ? { background: "rgba(179,18,31,0.25)", border: "1px solid rgba(255,77,94,0.6)", backdropFilter: "blur(12px)" }
                : { background: "rgba(245,197,66,0.15)", border: "1px solid rgba(245,197,66,0.5)", backdropFilter: "blur(12px)" }}>
              <motion.span className={`w-2 h-2 rounded-full ${b.tone === "red" ? "bg-[#FF4D5E]" : "bg-[#F5C542]"}`}
                animate={{ opacity: [1, 0.2, 1], scale: [1, 1.4, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />
              {b.icon && <WifiOff className={`w-3.5 h-3.5 ${b.tone === "red" ? "text-[#FF4D5E]" : "text-[#F5C542]"}`} />}
              <span className={`font-heading font-black text-[11px] tracking-[0.25em] ${b.tone === "red" ? "text-[#FF4D5E]" : "text-[#F5C542]"}`}>{b.text}</span>
            </motion.div>
          ))}
        </div>
      )}

      {/* ══════════ HERO — Yelahiah, Angel No. 44 ══════════ */}
      <section className="relative overflow-hidden rounded-2xl"
        style={{ border: "1.5px solid rgba(245,197,66,0.45)", boxShadow: "0 0 30px rgba(245,197,66,0.15)", background: "radial-gradient(ellipse at 50% 30%, rgba(245,140,40,0.25), transparent 60%), linear-gradient(180deg,#120406,#070304)" }}>
        <div className="grid lg:grid-cols-[1fr_minmax(0,600px)_1fr] items-stretch">
          {/* left: brand + angel */}
          <div className="order-2 lg:order-1 relative z-10 flex flex-col justify-center gap-3 px-5 py-5 lg:py-8 text-center lg:text-left">
            <div className="flex items-center justify-between lg:block">
              <div>
                <Crown className="hidden lg:block w-10 h-10 text-[#F5C542] mb-1" style={{ filter: "drop-shadow(0 0 10px rgba(245,197,66,0.7))" }} />
                <h1 className="gold-text font-heading font-black text-4xl lg:text-5xl leading-none">FLOUBA</h1>
                <p className="font-heading text-[#F5C542] tracking-[0.55em] text-lg lg:text-xl mt-1">ELITE</p>
                <p className="text-[11px] lg:text-xs tracking-[0.25em] text-white/85 mt-2 font-semibold">TRADE • PROTECT • PROSPER</p>
              </div>
              <button onClick={() => navigate("/notifications")} className="lg:hidden relative w-10 h-10 rounded-full flex items-center justify-center"
                style={{ border: "1px solid rgba(245,197,66,0.5)", background: "rgba(245,197,66,0.08)" }}>
                <Bell className="w-5 h-5 text-[#F5C542]" />
                {unreadCount > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B3121F] text-[10px] font-bold flex items-center justify-center">{unreadCount}</span>}
              </button>
            </div>
            <div className="gold-rule my-2 hidden lg:block" />
            <div>
              <h2 className="gold-text font-heading font-black text-3xl lg:text-[40px] leading-tight">YELAHIAH</h2>
              <p className="font-heading text-[#F5C542] text-lg lg:text-xl">ANGEL No. 44</p>
              <p className="text-[#F5C542] font-semibold text-sm mt-1">Courage • Justice • Protection</p>
              <p className="italic text-white/85 text-sm mt-3 leading-relaxed">“With divine guidance,<br />we trade, we grow,<br />and we win.”</p>
            </div>
          </div>

          {/* center: angel art */}
          <div className="order-1 lg:order-2 relative h-[300px] sm:h-[380px] lg:h-[460px]">
            <img src={HERO_IMG} alt="Yelahiah — Angel No. 44" className="absolute inset-0 w-full h-full object-cover object-top"
              style={{ WebkitMaskImage: "linear-gradient(180deg,#000 70%,transparent 100%), linear-gradient(90deg,transparent 0%,#000 12%,#000 88%,transparent 100%)", WebkitMaskComposite: "source-in", maskComposite: "intersect" }} />
          </div>

          {/* right: motto + virtues */}
          <div className="order-3 relative z-10 flex flex-col justify-center gap-4 px-5 pb-5 lg:py-8">
            <p className="font-script gold-text text-3xl lg:text-4xl leading-tight text-center lg:text-right">Powered by Faith<br />Driven by Vision</p>
            <ul className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-1 gap-2.5 lg:gap-3">
              {VIRTUES.map(({ label, Icon }) => (
                <li key={label} className="flex items-center gap-3 lg:pl-6">
                  <Icon className="w-7 h-7 text-[#F5C542] flex-shrink-0" style={{ filter: "drop-shadow(0 0 6px rgba(245,197,66,0.6))" }} />
                  <span className="font-semibold text-[15px] text-white/95">{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ══════════ STAT CARDS ══════════ */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
        <StatCard Icon={Wallet} label="Account Balance" value={fmt(account?.balance)}
          sub={changePct != null ? `${changePct >= 0 ? "↑" : "↓"} ${pct(changePct)}` : null} positive={changePct == null || changePct >= 0} />
        <StatCard Icon={TrendingUp} label="Total Profit"
          value={perf.totalProfit != null ? signed(perf.totalProfit) : "--"} valueTone={perf.totalProfit == null ? null : perf.totalProfit >= 0 ? "up" : "down"}
          sub={totalReturnPct != null ? `${totalReturnPct >= 0 ? "↑" : "↓"} ${pct(totalReturnPct)}` : null} positive={totalReturnPct == null || totalReturnPct >= 0} />
        <StatCard Icon={Trophy} label="Win Rate" value={perf.winRate != null ? `${perf.winRate.toFixed(2)}%` : "--"} />
        <StatCard Icon={BarChart3} label="Profit Factor" value={perf.profitFactor != null ? (perf.profitFactor >= 999 ? "∞" : perf.profitFactor.toFixed(2)) : "--"} />
      </section>

      {/* ══════════ CHART + CONTROL COLUMN ══════════ */}
      <section className="grid lg:grid-cols-[1fr_280px] gap-3 mt-3">
        <div className="gold-card p-3 sm:p-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl" aria-hidden>{pairMeta.icon}</span>
              <span className="font-bold text-lg">{pair}</span>
              <span className="text-white/70 text-sm hidden sm:inline">{pairMeta.label}</span>
            </div>
            <div className="flex gap-1">
              {TIMEFRAMES.map((t) => (
                <button key={t.v} onClick={() => setTf(t.v)}
                  className={`px-2 py-1 rounded-md text-xs font-semibold transition ${tf === t.v ? "text-[#FFE29A]" : "text-white/75 hover:text-white"}`}
                  style={tf === t.v ? { border: "1px solid rgba(245,197,66,0.85)", background: "rgba(245,197,66,0.15)", boxShadow: "0 0 10px rgba(245,197,66,0.3)" } : { border: "1px solid transparent" }}>
                  {t.l}
                </button>
              ))}
            </div>
          </div>
          <div className="relative rounded-xl overflow-hidden flex-1 min-h-[300px] lg:min-h-[360px]" style={{ border: "1px solid rgba(245,197,66,0.2)" }}>
            <iframe
              key={`${tvSymbol}-${tf}`}
              title={`${pair} chart`}
              src={`https://s.tradingview.com/widgetembed/?symbol=${encodeURIComponent(tvSymbol)}&interval=${tf}&theme=dark&style=1&hide_top_toolbar=1&hide_side_toolbar=1&saveimage=0&toolbarbg=070304&withdateranges=0&locale=en&timezone=America%2FNew_York`}
              className="absolute inset-0 w-full h-full"
              loading="lazy"
            />
          </div>
          <p className="mt-1.5 text-center text-[11px] text-white/60">
            Reference chart: {tvSymbol.split(":")[0]} via TradingView. Trades use your broker's MT5 price, which can differ.
          </p>
          <div className="flex justify-center -mb-1 mt-3">
            <div className="flex items-center gap-2 px-5 py-1.5 rounded-full" style={{ border: "1.5px solid rgba(245,197,66,0.75)", background: "linear-gradient(180deg,rgba(60,15,10,0.95),rgba(15,5,5,0.95))", boxShadow: "0 0 18px rgba(245,197,66,0.3)" }}>
              <Crown className="w-4 h-4 text-[#F5C542]" />
              <span className="gold-text font-heading font-bold tracking-wider text-sm sm:text-base">{(botSettings?.strategy || "FLOUBA GOLD SCALPER V4.6").toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {/* Trading mode + BOT switch */}
          <div className="gold-card p-4">
            <div className="flex items-center gap-3">
              <Settings className="w-9 h-9 text-[#F5C542]" style={{ filter: "drop-shadow(0 0 8px rgba(245,197,66,0.6))" }} />
              <div>
                <p className="text-xs text-white/80 font-semibold">Trading Mode</p>
                <p className="gold-text font-heading font-black text-2xl leading-tight">{autoMode ? "AUTO" : "SEMI-AUTO"}</p>
                <p className="text-[#F5C542] text-sm">{riskProfile} Risk</p>
              </div>
            </div>
            <motion.button whileTap={{ scale: 0.97 }} onClick={active ? undefined : handleStart} disabled={active}
              className="mt-3 w-full rounded-xl py-3 px-4 flex items-center gap-3 text-left disabled:cursor-default"
              style={active
                ? { background: "linear-gradient(180deg,rgba(20,90,40,0.55),rgba(5,30,12,0.9))", border: "2px solid #3BE477", boxShadow: "0 0 20px rgba(59,228,119,0.45), inset 0 0 14px rgba(59,228,119,0.2)" }
                : { background: "linear-gradient(180deg,rgba(120,80,10,0.45),rgba(30,12,4,0.9))", border: "2px solid #F5C542", boxShadow: "0 0 18px rgba(245,197,66,0.35)" }}>
              <Play className={`w-8 h-8 fill-current ${active ? "text-[#3BE477]" : "text-[#F5C542]"}`} />
              <div className="flex-1">
                <p className="font-heading font-black text-xl tracking-wide">{active ? "BOT ON" : connected ? "BOT OFF" : "CONNECT MT5"}</p>
                <p className="text-xs text-white/80">{active ? "Active & Protected" : connected ? "Tap to start the robot" : "Link your account first"}</p>
              </div>
              {active && <ShieldCheck className="w-6 h-6 text-[#3BE477]" />}
            </motion.button>
            {active && (
              <button onClick={handleStop}
                className="mt-2 w-full rounded-lg py-2 flex items-center justify-center gap-2 text-sm font-bold tracking-widest text-[#FF4D5E]"
                style={{ border: "1px solid rgba(255,77,94,0.55)", background: "rgba(179,18,31,0.12)" }}>
                <Square className="w-3.5 h-3.5 fill-current" /> STOP ROBOT
              </button>
            )}
          </div>

          {/* Risk management */}
          <div className="gold-card p-4 flex-1">
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-5 h-5 text-[#F5C542]" />
              <p className="gold-text font-bold text-base">Risk Management</p>
            </div>
            <ul className="space-y-1.5 text-sm">
              {[
                ["Capital", fmt(account?.balance)],
                ["Leverage", account?.leverage ? `1:${account.leverage}` : "--"],
                ["Mode", autoMode ? "Auto" : "Semi-Auto"],
                ["Max Risk", riskPct != null ? `${riskPct}%` : "--"],
                ["Daily Goal", dailyGoal],
                ["Open Trades", connected ? `${positions.length} (${signed(openPnl)})` : "--"],
              ].map(([k, v]) => (
                <li key={k} className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#3BE477] flex-shrink-0" />
                  <span className="text-white/85">{k}:</span>
                  <span className="font-semibold ml-auto">{v}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ══════════ NEWS · PERFORMANCE · FEATURES ══════════ */}
      <section className="grid md:grid-cols-3 gap-3 mt-3">
        <button onClick={() => navigate("/ai-analyst")} className="gold-card p-4 text-left relative overflow-hidden">
          <div className="flex items-center gap-3 mb-3">
            <Globe2 className="w-9 h-9 text-[#F5C542]" style={{ filter: "drop-shadow(0 0 8px rgba(245,197,66,0.6))" }} />
            <div>
              <p className="gold-text font-bold text-lg leading-tight">News Watch AI</p>
              <p className="text-xs text-white/80">Real-Time Market News</p>
            </div>
          </div>
          <div className="flex justify-between">
            <ul className="space-y-1.5">
              {["XAUUSD", "DXY", "FOMC", "NFP", "CPI"].map((n) => (
                <li key={n} className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className={`w-4 h-4 ${newsOn ? "text-[#3BE477]" : "text-white/35"}`} /> {n}
                </li>
              ))}
            </ul>
            <ul className="space-y-1.5 text-sm self-end">
              {[["🇺🇸", "EN"], ["🇭🇹", "Kreyòl"], ["🇫🇷", "FR"], ["🇪🇸", "ES"]].map(([f, l]) => (
                <li key={l} className="flex items-center gap-2"><span>{f}</span>{l}</li>
              ))}
            </ul>
          </div>
          <Globe2 className="absolute -right-6 top-10 w-36 h-36 text-[#F5C542]/10" />
        </button>

        <div className="gold-card p-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#F5C542]" />
            <p className="gold-text font-bold text-lg">Performance Overview</p>
          </div>
          <div className="flex items-end justify-between mt-2">
            <div className="text-center">
              <p className={`font-black text-4xl ${totalReturnPct == null ? "text-white/40" : totalReturnPct >= 0 ? "text-[#3BE477]" : "text-[#FF4D5E]"}`}
                style={totalReturnPct != null && totalReturnPct >= 0 ? { textShadow: "0 0 14px rgba(59,228,119,0.45)" } : undefined}>
                {totalReturnPct != null ? pct(totalReturnPct) : "--"}
              </p>
              <p className="text-white/90 font-semibold">Total Return</p>
            </div>
            <div className="flex items-end gap-1 h-16" aria-hidden>
              {[20, 32, 44, 58, 74, 100].map((h, i) => (
                <div key={i} className="w-3.5 rounded-sm" style={{ height: `${h}%`, background: "linear-gradient(180deg,#FFE29A,#B8860B)", boxShadow: "0 0 8px rgba(245,197,66,0.4)" }} />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 mt-4 pt-3 border-t border-[#F5C542]/25 text-center divide-x divide-[#F5C542]/25">
            {[
              ["Win Rate", perf.winRate != null ? `${perf.winRate.toFixed(2)}%` : "--"],
              ["Trades", perf.trades != null ? String(perf.trades) : "--"],
              ["Profit Factor", perf.profitFactor != null ? (perf.profitFactor >= 999 ? "∞" : perf.profitFactor.toFixed(2)) : "--"],
            ].map(([k, v]) => (
              <div key={k}>
                <p className="text-xs text-white/80">{k}</p>
                <p className="font-bold text-lg">{v}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="gold-card p-4 relative overflow-hidden">
          <div className="flex items-center gap-2 mb-2">
            <Star className="w-5 h-5 text-[#F5C542] fill-[#F5C542]" />
            <p className="gold-text font-bold text-lg">Key Features</p>
          </div>
          <div className="flex items-center gap-2">
            <ul className="space-y-1.5 text-sm flex-1">
              {["Advanced AI Engine", "Smart Risk Control", "Multi-Language Support", "Real-Time Alerts", "Secure & Reliable"].map((f) => (
                <li key={f} className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#3BE477]" />{f}</li>
              ))}
            </ul>
            <div className="flex flex-col items-center gap-1">
              <div className="w-20 h-20 rounded-full flex items-center justify-center"
                style={{ border: "2px solid rgba(245,197,66,0.8)", background: "radial-gradient(circle,rgba(60,15,10,0.95),rgba(10,3,4,1))", boxShadow: "0 0 18px rgba(245,197,66,0.35)" }}>
                <span className="gold-text font-heading font-black text-3xl">44</span>
              </div>
              <span className="font-script gold-text text-xl leading-none text-center">Built for<br />MT5</span>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════ ROBOT STATUS + RED LINE ══════════ */}
      <section className="grid lg:grid-cols-2 gap-3 mt-3">
        <div className="gold-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <span className={`w-2.5 h-2.5 rounded-full ${statusDot}`} />
            <p className="gold-text font-bold text-lg">Robot Status</p>
          </div>
          <TerminalScanner active={active} statusLabel={statusLabel} statusDesc={statusDesc}
            statusColor={statusColor} statusDot={statusDot} connected={connected} />
        </div>
        <div className="gold-card p-2">
          <RedLinePanel />
        </div>
      </section>

      {/* ══════════ PROJECT 2027 ══════════ */}
      <section className="mt-4 rounded-2xl overflow-hidden" style={{ border: "1.5px solid rgba(245,197,66,0.4)", boxShadow: "0 0 24px rgba(179,18,31,0.35)" }}>
        <img src={FOOTER_IMG} alt="Project 2027 — Discipline · Wealth · Purpose · Spiritual Growth — Believe · Focus · Achieve" className="w-full h-auto block" loading="lazy" />
      </section>

      <RobotStartModal open={showStartModal} onClose={() => setShowStartModal(false)} onStart={handleLaunchRobot} />
    </div>
  );
}

function StatCard({ Icon, label, value, sub, positive = true, valueTone = null }) {
  return (
    <div className="gold-card px-3 sm:px-4 py-3 flex items-center gap-3">
      <Icon className="w-9 h-9 sm:w-10 sm:h-10 text-[#F5C542] flex-shrink-0" style={{ filter: "drop-shadow(0 0 8px rgba(245,197,66,0.55))" }} />
      <div className="min-w-0">
        <p className="text-[11px] sm:text-xs text-white/85 font-semibold truncate">{label}</p>
        <p className={`font-bold text-lg sm:text-2xl leading-tight truncate ${valueTone === "up" ? "text-[#3BE477]" : valueTone === "down" ? "text-[#FF4D5E]" : "text-white"}`}>{value}</p>
        {sub && <p className={`text-xs font-semibold ${positive ? "text-[#3BE477]" : "text-[#FF4D5E]"}`}>{sub}</p>}
      </div>
    </div>
  );
}
