import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { X, Play, Lock, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import RiskDisclaimer from "@/components/RiskDisclaimer";
import RiskLimitsNote from "@/components/settings/RiskLimitsNote";
import LoadError from "@/components/settings/LoadError";
import LiquiditySweepSettings from "@/components/robotstart/LiquiditySweepSettings";
import AutoScheduleSettings from "@/components/robotstart/AutoScheduleSettings";
import HedgeScalperSettings from "@/components/robotstart/HedgeScalperSettings";
import TrendFilterSettings from "@/components/robotstart/TrendFilterSettings";
import SwingPullbackSettings from "@/components/robotstart/SwingPullbackSettings";
import EmaTrendRecoverySettings from "@/components/robotstart/EmaTrendRecoverySettings";
import HybridConfluenceSettings from "@/components/robotstart/HybridConfluenceSettings";
import NqKillZoneSettings from "@/components/robotstart/NqKillZoneSettings";
import MsBosRetestSettings from "@/components/robotstart/MsBosRetestSettings";
import OrderflowOpeningRangeSettings from "@/components/robotstart/OrderflowOpeningRangeSettings";
import GoldMorningRangeSettings from "@/components/robotstart/GoldMorningRangeSettings";
import GoldDailyBreakoutSettings from "@/components/robotstart/GoldDailyBreakoutSettings";
import GoldMeanReversionSettings from "@/components/robotstart/GoldMeanReversionSettings";
import PyramidingSettings from "@/components/robotstart/PyramidingSettings";
import WinCompoundingSettings from "@/components/robotstart/WinCompoundingSettings";
import AiAutoExecuteSettings from "@/components/robotstart/AiAutoExecuteSettings";
import SignalAssistantSettings from "@/components/robotstart/SignalAssistantSettings";
import CollapsibleSection from "@/components/robotstart/CollapsibleSection";
import { Field, NumberInput, SelectInput, Toggle } from "@/components/robotstart/FormControls";
import {
  STRATEGIES, PAIRS, MODES, MENTALITIES, MODE_PRESETS, DEFAULT,
  FORM_ONLY_KEYS, LOCKED_ON, SIGNAL_ASSISTANT_DEFAULT,
} from "@/components/robotstart/constants";

const strategyFlags = (s) => ({
  isHFT: s === "HFT Scalper",
  isGrid: s === "Grid Trading",
  isLiquiditySweep: s === "Liquidity Sweep Scalping",
  isHedgeScalper: s === "Hedge Scalper",
  isSwingPullback: s === "Swing Trend Pullback Continuation 2026",
  isTpr: s === "EMA Trend Progressive Recovery",
  isHybrid: s === "Hybrid Confluence Mode",
  isNqKz: s === "NQ London Kill Zone Breakout",
  isMsBos: s === "Market Structure BOS Retest Scalper",
  isOfOr: s === "Orderflow Opening Range Breakout",
  isGmr: s === "Gold Morning Range Breakout",
  isGdb: s === "Gold Daily Breakout",
  isGmrv: s === "Gold Mean Reversion",
});

// Merge saved BotSettings record into the form default — generic loop over DEFAULT keys.
function mergeSavedSettings(prev, s) {
  const merged = { ...prev };
  for (const key of Object.keys(DEFAULT)) {
    if (FORM_ONLY_KEYS.has(key)) continue;
    if (s[key] != null) merged[key] = s[key];
  }
  // BotSettings stores the pair as active_pair; form uses symbol.
  if (s.active_pair != null) merged.symbol = s.active_pair;
  return merged;
}

// Build the BotSettings patch from the current form — generic loop with locked-field overrides.
function buildPatch(form) {
  const patch = {};
  for (const key of Object.keys(DEFAULT)) {
    if (FORM_ONLY_KEYS.has(key)) continue;
    if (key in LOCKED_ON) { patch[key] = LOCKED_ON[key]; continue; }
    // form.symbol → BotSettings.active_pair
    patch[key === "symbol" ? "active_pair" : key] = form[key];
  }
  return patch;
}

// Fields of `next` that differ from what was loaded. Saving only these means a
// window opened earlier cannot undo a change made elsewhere since (for example
// auto trading switched off). With nothing loaded, everything is saved.
function changedOnly(next, loaded) {
  if (!loaded) return next;
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(loaded[k])));
}

const MODE_HELP = {
  Conservative: "Conservative: the AI engine needs a signal score of 85 or more and aims to risk 0.5% per trade.",
  Balanced: "Balanced: the AI engine needs a signal score of 75 or more and aims to risk 1% per trade.",
  Aggressive: "Aggressive: the AI engine accepts a signal score of 70 or more and aims to risk 2% per trade.",
};

export default function RobotStartModal({ open, onClose, onStart }) {
  const [form, setForm] = useState({ ...DEFAULT });
  const [saForm, setSaForm] = useState({ ...SIGNAL_ASSISTANT_DEFAULT });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [atrPreview, setAtrPreview] = useState(null);
  const loadedRef = useRef({ bot: null, sa: null });
  const [loadState, setLoadState] = useState("loading"); // loading | ready | error
  const [loadAttempt, setLoadAttempt] = useState(0);
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const loadingRef = useRef(loading);
  useEffect(() => { onCloseRef.current = onClose; loadingRef.current = loading; });

  // Load saved BotSettings on open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadedRef.current = { bot: null, sa: null };
    setLoadState("loading");
    // Launch stays locked until both records are in, so defaults never replace saved values.
    const giveUp = setTimeout(() => { if (!cancelled) setLoadState((prev) => (prev === "loading" ? "error" : prev)); }, 20000);
    const botLoad = base44.entities.BotSettings.list().then((records) => {
      if (cancelled) return;
      if (!records?.length) return;
      loadedRef.current.bot = buildPatch(mergeSavedSettings({ ...DEFAULT }, records[0]));
      setForm((prev) => mergeSavedSettings(prev, records[0]));
    });
    // Load SignalAssistantSettings (separate entity)
    const saLoad = base44.entities.SignalAssistantSettings.list().then((records) => {
      if (cancelled || !records?.length) return;
      const saved = {};
      for (const key of Object.keys(SIGNAL_ASSISTANT_DEFAULT)) {
        if (records[0][key] != null) saved[key] = records[0][key];
      }
      loadedRef.current.sa = { ...SIGNAL_ASSISTANT_DEFAULT, ...saved };
      setSaForm((prev) => ({ ...prev, ...saved }));
    });
    Promise.all([botLoad, saLoad])
      .then(() => { if (!cancelled) setLoadState("ready"); })
      .catch(() => { if (!cancelled) setLoadState("error"); })
      .finally(() => clearTimeout(giveUp));
    return () => { cancelled = true; clearTimeout(giveUp); setLoadState("loading"); };
  }, [open, loadAttempt]);

  // Dialog behaviour: focus moves in and back out, Escape closes, Tab stays inside, page behind does not scroll
  useEffect(() => {
    if (!open) return;
    const previousFocus = /** @type {HTMLElement | null} */ (document.activeElement);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e) => {
      const dialog = dialogRef.current;
      // A picker opened on top (it lives outside this dialog) handles its own keys.
      if (!dialog || e.defaultPrevented || !dialog.contains(document.activeElement)) return;
      if (e.key === "Escape" && !loadingRef.current) { onCloseRef.current(); return; }
      if (e.key !== "Tab") return;
      const items = [...dialog.querySelectorAll("button:not([disabled]), input:not([disabled]), a[href]")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, [open]);

  // Fetch live ATR to preview the volatility-adjusted stop loss
  useEffect(() => {
    if (!open || !form.dynamic_stop_loss) { setAtrPreview(null); return; }
    mt5Api.scannerStatus().then((res) => {
      const atr = res?.ok && res?.data?.scanner?.indicators?.atr_14;
      setAtrPreview(atr || null);
    }).catch(() => setAtrPreview(null));
  }, [open, form.dynamic_stop_loss, form.symbol]);

  const dynamicSlPoints = atrPreview ? Math.round(atrPreview * form.atr_sl_multiplier * 10) : null;

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));
  const setSa = (key) => (val) => setSaForm((f) => ({ ...f, [key]: val }));

  // Aggressive/Conservative mode auto-scales lot size and max concurrent trades
  const setTradingMode = (mode) => setForm((f) => ({ ...f, trading_mode: mode, ...MODE_PRESETS[mode] }));

  const flags = strategyFlags(form.strategy);

  const handleStart = async () => {
    if (loadState !== "ready") return;
    setLoading(true);
    setSaving(true);
    setError(null);
    try {
      // If dynamic (ATR-based) SL is on, resolve the fixed pip value to send to the robot now
      // Persist common settings back to BotSettings
      const records = await base44.entities.BotSettings.list();
      const patch = buildPatch(form);
      if (records?.length) {
        const botChanges = changedOnly(patch, loadedRef.current.bot);
        if (Object.keys(botChanges).length) await base44.entities.BotSettings.update(records[0].id, botChanges);
      } else {
        await base44.entities.BotSettings.create(patch);
      }

      // Persist SignalAssistantSettings (separate entity)
      const saRecords = await base44.entities.SignalAssistantSettings.list();
      if (saRecords?.length) {
        const saChanges = changedOnly(saForm, loadedRef.current.sa);
        if (Object.keys(saChanges).length) await base44.entities.SignalAssistantSettings.update(saRecords[0].id, saChanges);
      } else {
        await base44.entities.SignalAssistantSettings.create(saForm);
      }

      // If win compounding is enabled, use the tracked compounded lot from BotSettings
      const compoundedLot = form.win_compounding_enabled && records?.[0]?.win_compounding_current_lot
        ? records[0].win_compounding_current_lot
        : null;

      const finalForm = {
        ...form,
        ...(form.dynamic_stop_loss && dynamicSlPoints ? { stop_loss: dynamicSlPoints } : {}),
        ...(compoundedLot ? { lot_size: compoundedLot } : {}),
      };

      setSaving(false);
      await onStart(finalForm);
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
    setSaving(false);
  };

  return (
    <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {open && (
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="robot-start-title"
          tabIndex={-1}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain outline-none"
          style={{ background: "#0B0809" }}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className="w-full max-w-md mx-auto min-h-full flex flex-col"
            style={{ background: "#0B0809" }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 pb-4 border-b border-white/5" style={{ paddingTop: "calc(20px + env(safe-area-inset-top))" }}>
              <div>
                <h2 id="robot-start-title" className="font-heading font-black text-white text-base uppercase tracking-widest">Start Robot</h2>
                <p className="text-[11px] text-white/70">Tap a section to change it. Settings are saved when you launch.</p>
              </div>
              <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 shrink-0 rounded-full bg-white/5 flex items-center justify-center">
                <X className="w-4 h-4 text-white/70" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              {loadState === "loading" && (
                <p role="status" className="flex items-center gap-2 text-xs text-white/80">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading your saved settings… You can launch when they are ready.
                </p>
              )}
              {loadState === "error" && (
                <LoadError title="Your saved settings did not load" onRetry={() => setLoadAttempt((n) => n + 1)}>
                  Some values below are app defaults, not yours. Launch is locked until your own settings load.
                </LoadError>
              )}

              <RiskLimitsNote />

              <CollapsibleSection title="Pair & Strategy" defaultOpen={true}>
                <div className="space-y-2.5">
                  <Field label="Let the app choose several pairs">
                    <Toggle value={form.multi_pair_enabled} onChange={set("multi_pair_enabled")} />
                  </Field>
                  {form.multi_pair_enabled ? (
                    <>
                      <Field label="Number of Pairs">
                        <NumberInput value={form.multi_pair_count} onChange={set("multi_pair_count")} min={2} max={8} />
                      </Field>
                      <p className="text-[11px] text-white/70 leading-relaxed">
                        The app picks up to {form.multi_pair_count} pairs. More pairs means more trades can be open at once.
                      </p>
                    </>
                  ) : (
                    <Field label="Symbol">
                      <SelectInput value={form.symbol} onChange={set("symbol")} options={PAIRS} />
                    </Field>
                  )}
                  <Field label="Strategy">
                    <SelectInput value={form.strategy} onChange={set("strategy")} options={STRATEGIES} />
                  </Field>
                  <Field label="Trading Mode">
                    <SelectInput value={form.trading_mode} onChange={setTradingMode} options={MODES} />
                  </Field>
                  <p className="text-[11px] text-white/70 leading-relaxed">{MODE_HELP[form.trading_mode]}</p>
                  {form.trading_mode === "Aggressive" && (
                    <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                      Higher risk: choosing Aggressive also sets Risk % to 5, stop after 5 losses, a $100 daily loss limit and up to 5 open trades. The server still refuses orders over 2%. Check these values below.
                    </p>
                  )}
                  <Field label="Bot Mentality">
                    <SelectInput value={form.bot_mentality} onChange={set("bot_mentality")} options={MENTALITIES} />
                  </Field>
                  <p className="text-[11px] text-white/70 leading-relaxed">
                    In the app's AI engine this only changes the wording of its messages, not the lot size or the risk.
                  </p>
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="Lot & Risk" defaultOpen={true}>
                <div className="space-y-2.5">
                  <Field label="Lot Size">
                    <NumberInput value={form.lot_size} onChange={set("lot_size")} min={0.01} step={0.01} />
                  </Field>
                  {form.symbol === "XAUUSD" && Number(form.lot_size) > 0 && (
                    <p className="text-[11px] text-white/70 leading-relaxed">
                      At {form.lot_size} lot, each $1 move in gold gains or loses about <span className="font-bold text-white">${(Number(form.lot_size) * 100).toFixed(2)}</span>. Smallest order: 0.01 lot.
                    </p>
                  )}
                  <Field label="Open trades at once">
                    <div className="bg-black/40 rounded-lg px-3 py-2 border border-white/10 text-right">
                      <p className="text-xs text-[#F5C542] font-bold">1 signal basket (fixed)</p>
                      <p className="text-[11px] text-white/70">App limit: {form.max_concurrent_trades}, set by Trading Mode</p>
                    </div>
                  </Field>
                  <Field label="Risk per trade (% of balance)">
                    <NumberInput value={form.risk_percentage} onChange={set("risk_percentage")} min={0.1} step={0.1} />
                  </Field>
                  <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-lg p-2.5">
                    <p className="text-[11px] text-yellow-400/80 leading-relaxed">
                      Max 2% planned risk per signal (all 3 TP orders combined). Signals above this are rejected, not resized.
                    </p>
                  </div>
                  {Number(form.risk_percentage) > 2 && (
                    <p className="text-xs text-red-300 leading-relaxed">Risk is set to {form.risk_percentage}%, above the 2% the server accepts.</p>
                  )}
                  <Field label="Lot multiplier (×)">
                    <NumberInput value={form.lot_multiplier} onChange={set("lot_multiplier")} min={1} step={0.1} />
                  </Field>
                  <Field label="Multiply only when equity is at least (× balance)">
                    <NumberInput value={form.multiplier_min_equity_ratio} onChange={set("multiplier_min_equity_ratio")} min={1} step={0.5} />
                  </Field>
                  <Field label="Also require a winning record">
                    <Toggle value={form.auto_multiplier_enabled} onChange={set("auto_multiplier_enabled")} />
                  </Field>
                  <p className="text-[11px] text-white/70 leading-relaxed">
                    {form.auto_multiplier_enabled
                      ? "The multiplier also waits for 30 closed trades, a 55% win rate and a net profit. A bigger lot loses more when a trade fails."
                      : "The multiplier applies once equity reaches this ratio. A bigger lot loses more when a trade fails."}
                  </p>
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="Stop Loss & Take Profit" defaultOpen={false}>
                <div className="space-y-2.5">
                  <Field label="Set stop loss from volatility (ATR)">
                    <Toggle value={form.dynamic_stop_loss} onChange={set("dynamic_stop_loss")} />
                  </Field>
                  {form.dynamic_stop_loss ? (
                    <Field label="ATR Multiplier">
                      <NumberInput value={form.atr_sl_multiplier} onChange={set("atr_sl_multiplier")} min={0.5} step={0.5} />
                    </Field>
                  ) : (
                    <Field label="Stop Loss (points)">
                      <NumberInput value={form.stop_loss} onChange={set("stop_loss")} min={1} />
                    </Field>
                  )}
                  <Field label="Take Profit (points)">
                    <NumberInput value={form.take_profit} onChange={set("take_profit")} min={1} />
                  </Field>
                </div>
                {form.dynamic_stop_loss && (
                  <p className="text-[11px] text-white/70 leading-relaxed mt-2">
                    {dynamicSlPoints ? `Stop loss is about ${dynamicSlPoints} points, from the live ATR.` : `Live ATR is not available yet. Until it is, the fixed stop loss of ${form.stop_loss} points is used.`}
                  </p>
                )}
              </CollapsibleSection>

              <CollapsibleSection title="Pyramiding & Trailing TP" defaultOpen={false} badge={form.pyramiding_enabled ? "Pyramiding on" : "Pyramiding off"} badgeTone={form.pyramiding_enabled ? "danger" : "neutral"}>
                <PyramidingSettings
                  form={form}
                  set={set}
                  Field={Field}
                  NumberInput={NumberInput}
                  SelectInput={SelectInput}
                  Toggle={Toggle}
                />
              </CollapsibleSection>

              <CollapsibleSection title="Win Compounding" defaultOpen={false} badge={form.win_compounding_enabled ? "On" : "Off"} badgeTone={form.win_compounding_enabled ? "danger" : "neutral"}>
                <WinCompoundingSettings
                  form={form}
                  set={set}
                  Field={Field}
                  NumberInput={NumberInput}
                  Toggle={Toggle}
                />
              </CollapsibleSection>

              <CollapsibleSection title="AI Auto-Execute" defaultOpen={false} badge={form.ai_auto_execute_enabled ? "On" : "Off"} badgeTone={form.ai_auto_execute_enabled ? "on" : "neutral"} accent="green">
                <AiAutoExecuteSettings
                  form={form}
                  set={set}
                  Field={Field}
                  NumberInput={NumberInput}
                  Toggle={Toggle}
                />
              </CollapsibleSection>

              <CollapsibleSection title="Signal Assistant" defaultOpen={false} badge={saForm.execution_mode === "full_auto" ? "Full auto" : saForm.execution_mode === "semi_auto" ? "You confirm" : "Signals only"} badgeTone={saForm.execution_mode === "full_auto" ? "danger" : "neutral"} accent="gold">
                <SignalAssistantSettings
                  saForm={saForm}
                  setSa={setSa}
                  Field={Field}
                  NumberInput={NumberInput}
                  SelectInput={SelectInput}
                  Toggle={Toggle}
                />
              </CollapsibleSection>

              <CollapsibleSection title="Daily Limits" defaultOpen={false}>
                <div className="space-y-2.5">
                  <Field label="Stop after this many losses in a row">
                    <NumberInput value={form.stop_after_losses} onChange={set("stop_after_losses")} min={1} />
                  </Field>
                  <Field label="Daily Profit Target">
                    <Toggle value={form.daily_profit_target_enabled} onChange={set("daily_profit_target_enabled")} />
                  </Field>
                  {form.daily_profit_target_enabled && (
                    <>
                      <Field label="Target Mode">
                        <SelectInput value={form.daily_profit_target_mode} onChange={set("daily_profit_target_mode")} options={["Fixed", "Auto"]} />
                      </Field>
                      {form.daily_profit_target_mode === "Fixed" ? (
                        <>
                          <Field label="Target amount ($)">
                            <NumberInput value={form.daily_profit_target_amount} onChange={set("daily_profit_target_amount")} min={0} step={10} />
                          </Field>
                          <Field label="Target (% of balance, 0 = off)">
                            <NumberInput value={form.daily_profit_target_percent} onChange={set("daily_profit_target_percent")} min={0} max={100} step={0.5} />
                          </Field>
                        </>
                      ) : (
                        <p className="text-[11px] text-white/70 leading-relaxed">
                          Bot sets the target from market conditions (regime + volatility + balance).
                        </p>
                      )}
                      <Field label="No new trades after the target">
                        <Toggle value={form.stop_trading_at_daily_target} onChange={set("stop_trading_at_daily_target")} />
                      </Field>
                      <p className="text-[11px] text-white/70 leading-relaxed">
                        {form.daily_profit_target_mode === "Auto"
                          ? "Pauses at the auto-computed session profit."
                          : `Pauses at ${form.daily_profit_target_percent > 0 ? `${form.daily_profit_target_percent}%` : `$${form.daily_profit_target_amount}`} session profit.`}
                      </p>
                      <Field label="Pause after the target (minutes)">
                        <NumberInput value={form.session_cooldown_minutes} onChange={set("session_cooldown_minutes")} min={0} step={5} />
                      </Field>
                      <p className="text-[11px] text-white/70 leading-relaxed">
                        Waits this long after hitting target before resuming.
                      </p>
                    </>
                  )}
                  <Field label="Daily loss limit ($)">
                    <NumberInput value={form.daily_loss_limit} onChange={set("daily_loss_limit")} min={0} />
                  </Field>
                  <p className="text-[11px] text-white/70 leading-relaxed">
                    These limits stop the app from opening new AI trades. Trades that are already open stay open and can still lose more.
                  </p>
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="Equity Guard" defaultOpen={false} badge="Always on" badgeTone="on" accent="red">
                <div className="space-y-2.5">
                  <Field label="Equity Guard (locked on)">
                    <div className="flex items-center gap-1.5" role="img" aria-label="Locked on">
                      <Lock className="w-3 h-3 text-green-400" />
                      <div className="w-11 h-6 rounded-full bg-green-500 flex items-center pointer-events-none">
                        <div className="w-5 h-5 rounded-full bg-white shadow ml-[22px]" />
                      </div>
                    </div>
                  </Field>
                  {form.equity_guard_enabled && (
                    <Field label="Lowest equity allowed (% of balance)">
                      <NumberInput value={form.equity_guard_min_equity_pct} onChange={set("equity_guard_min_equity_pct")} min={1} max={99} />
                    </Field>
                  )}
                  <p className="text-[11px] text-white/70 leading-relaxed">Below this level the AI engine opens no new trades. It does not close the trades you already have.</p>
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="Trend Filter" defaultOpen={false} accent="blue" badge={form.trend_filter_enabled ? "On" : "Off"} badgeTone={form.trend_filter_enabled ? "on" : "neutral"}>
                <TrendFilterSettings
                  form={form}
                  set={set}
                  Field={Field}
                  NumberInput={NumberInput}
                  SelectInput={SelectInput}
                  Toggle={Toggle}
                />
              </CollapsibleSection>

              <p className="text-xs text-white/75 leading-relaxed">
                Launching sends the server the symbol, lot size and strategy name. Other values on this screen are saved in your settings; they are not part of the start order.
              </p>

              {/* Grid Trading Settings — only shown when that strategy is selected */}
              <AnimatePresence>
                {flags.isGrid && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 px-4 py-4 space-y-2.5">
                      <p className="text-[11px] uppercase tracking-[0.12em] text-sky-400 font-heading font-bold">Grid Trading Settings</p>
                      <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                        Higher risk: a grid keeps adding orders as price moves. In a strong trend against you, they all lose together.
                      </p>
                      <Field label="Grid Distance (pips)">
                        <NumberInput value={form.grid_distance_pips} onChange={set("grid_distance_pips")} min={1} />
                      </Field>
                      <Field label="Max Grid Levels">
                        <NumberInput value={form.grid_max_levels} onChange={set("grid_max_levels")} min={1} />
                      </Field>
                      <p className="text-[11px] text-white/70 leading-relaxed">Stacks Buy/Sell orders at fixed price intervals.</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <LiquiditySweepSettings
                visible={flags.isLiquiditySweep}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                SelectInput={SelectInput}
                Toggle={Toggle}
              />

              <HedgeScalperSettings
                visible={flags.isHedgeScalper}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                SelectInput={SelectInput}
                Toggle={Toggle}
              />

              <SwingPullbackSettings
                visible={flags.isSwingPullback}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                SelectInput={SelectInput}
                Toggle={Toggle}
              />

              <EmaTrendRecoverySettings
                visible={flags.isTpr}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                Toggle={Toggle}
              />

              <HybridConfluenceSettings
                visible={flags.isHybrid}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                SelectInput={SelectInput}
                Toggle={Toggle}
              />

              <NqKillZoneSettings
                visible={flags.isNqKz}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                Toggle={Toggle}
              />

              <MsBosRetestSettings
                visible={flags.isMsBos}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                SelectInput={SelectInput}
                Toggle={Toggle}
              />

              <OrderflowOpeningRangeSettings
                visible={flags.isOfOr}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                Toggle={Toggle}
              />

              <GoldMorningRangeSettings
                visible={flags.isGmr}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                Toggle={Toggle}
              />

              <GoldDailyBreakoutSettings
                visible={flags.isGdb}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                Toggle={Toggle}
              />

              <GoldMeanReversionSettings
                visible={flags.isGmrv}
                form={form}
                set={set}
                Field={Field}
                NumberInput={NumberInput}
                Toggle={Toggle}
              />

              {/* HFT Scalper Settings — only shown when that strategy is selected */}
              <AnimatePresence>
                {flags.isHFT && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-4 space-y-4">
                      <p className="text-[11px] uppercase tracking-[0.12em] text-amber-400 font-heading font-bold">HFT Scalper Settings</p>
                      <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                        Higher risk: this strategy stacks several trades quickly. The values below apply to this screen only: they are not saved and are not sent with the start order.
                      </p>

                      {/* Multi-trade stacking */}
                      <div className="space-y-2.5">
                        <Field label="Max Stacked Trades">
                          <NumberInput value={form.hft_max_trades} onChange={set("hft_max_trades")} min={1} />
                        </Field>
                        <Field label="Burst Trigger (pts)">
                          <NumberInput value={form.hft_burst_points} onChange={set("hft_burst_points")} min={1} />
                        </Field>
                        <Field label="Basket TP (pts)">
                          <NumberInput value={form.hft_basket_tp_pts} onChange={set("hft_basket_tp_pts")} min={1} />
                        </Field>
                        <Field label="Hard SL (pts)">
                          <NumberInput value={form.hft_stop_loss_pts} onChange={set("hft_stop_loss_pts")} min={1} />
                        </Field>
                        <Field label="Max Spread (pts)">
                          <NumberInput value={form.hft_max_spread} onChange={set("hft_max_spread")} min={1} />
                        </Field>
                        <Field label="Trailing Dist (pts)">
                          <NumberInput value={form.hft_trailing_dist} onChange={set("hft_trailing_dist")} min={1} />
                        </Field>
                      </div>

                      {/* Break Even */}
                      <div className="space-y-2.5">
                        <Field label="Break Even">
                          <Toggle value={form.hft_use_break_even} onChange={set("hft_use_break_even")} />
                        </Field>
                        {form.hft_use_break_even && (
                          <>
                            <Field label="BE Trigger (pts)">
                              <NumberInput value={form.hft_be_trigger} onChange={set("hft_be_trigger")} min={1} />
                            </Field>
                            <Field label="BE Lock (pts)">
                              <NumberInput value={form.hft_be_lock} onChange={set("hft_be_lock")} min={0} />
                            </Field>
                          </>
                        )}
                      </div>

                      {/* Trend filter */}
                      <div className="space-y-2.5">
                        <Field label="EMA Period">
                          <NumberInput value={form.hft_ma_period} onChange={set("hft_ma_period")} min={5} />
                        </Field>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <CollapsibleSection title="Auto Schedule" defaultOpen={false} badge={form.auto_start_enabled ? `Daily ${form.auto_start_time}` : "Off"} badgeTone={form.auto_start_enabled ? "on" : "neutral"} accent="purple">
                <AutoScheduleSettings
                  form={form}
                  set={set}
                  Field={Field}
                  Toggle={Toggle}
                />
              </CollapsibleSection>

              <CollapsibleSection title="Risk Disclaimer" defaultOpen={false}>
                <RiskDisclaimer />
              </CollapsibleSection>

              {error && (
                <div role="alert" className="px-3 py-2 rounded-xl border border-red-500/40 bg-red-500/10">
                  <p className="text-xs text-red-300 break-words">The robot was not started: {error}</p>
                </div>
              )}
            </div>

            {/* Launch */}
            <div className="px-5 pt-3 border-t border-white/10 shrink-0 sticky bottom-0"
              style={{ background: "#0B0809", paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
            >
              <p className="mb-2 text-center text-xs text-amber-200">Real account: once started, the robot can place real trades.</p>
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={handleStart}
                disabled={loading || loadState !== "ready"}
                className="w-full h-12 rounded-2xl flex items-center justify-center gap-2 font-heading font-black text-sm tracking-widest disabled:opacity-50"
                style={{ background: "rgba(255,255,255,0.95)", color: "#16a34a" }}
              >
                {loading
                  ? <>
                      <div className="w-4 h-4 border-2 border-green-600/40 border-t-green-600 rounded-full animate-spin" />
                      <span>{saving ? "SAVING..." : "LAUNCHING..."}</span>
                    </>
                  : loadState === "loading" ? <span>LOADING SETTINGS…</span>
                  : loadState === "error" ? <span>SETTINGS NOT LOADED</span>
                  : <><Play className="w-4 h-4 fill-current" /><span>LAUNCH ROBOT</span></>}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </MotionConfig>
  );
}