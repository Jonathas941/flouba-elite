import React, { useEffect, useId, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { ToggleRow, SegmentRow } from "@/components/settings/SettingRow";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { Save, Radar, FileText, BookOpen, Download, ChevronRight, AlertTriangle, LineChart, Network, Bot, ShieldAlert } from "lucide-react";
import MobileHeader from "@/components/MobileHeader";
import AutoStartButton from "@/components/dashboard/AutoStartButton";
import HftModeButton from "@/components/dashboard/HftModeButton";
import SignalAssistantPanel from "@/components/dashboard/SignalAssistantPanel";
import DynamicDailyTargetPanel from "@/components/dashboard/DynamicDailyTargetPanel";
import EmaIndicatorPanel from "@/components/dashboard/EmaIndicatorPanel";
import StrategyControlCard from "@/components/dashboard/StrategyControlCard";
import StrategyTimeframePanel from "@/components/dashboard/StrategyTimeframePanel";
import AdaptiveStrategyPanel from "@/components/dashboard/AdaptiveStrategyPanel";
import CooldownBanner from "@/components/dashboard/CooldownBanner";
import AccountSwitcher from "@/components/dashboard/AccountSwitcher";
import TradeManagerCard from "@/components/dashboard/TradeManagerCard";
import TrailingStopSettings from "@/components/settings/TrailingStopSettings";
import NumberField from "@/components/settings/NumberField";
import RiskLimitsNote from "@/components/settings/RiskLimitsNote";
import SaveState from "@/components/settings/SaveState";
import LoadError from "@/components/settings/LoadError";
import BasketExitSettings from "@/components/settings/BasketExitSettings";
import RedLineSettingsPanel from "@/components/settings/RedLineSettingsPanel";

// Minimum score and target risk the AI engine uses for each Trading Mode.
const MODE_INFO = {
  Conservative: { score: 85, risk: 0.5 },
  Balanced: { score: 75, risk: 1 },
  Aggressive: { score: 70, risk: 2 },
};

// How the AI engine builds its 0-100 signal score.
const SCORE_WEIGHTS = [
  ["Trend", 20], ["Market structure", 20], ["Trend strength (ADX)", 15], ["Momentum (RSI)", 10], ["Volatility (ATR)", 10],
  ["Support, resistance and liquidity", 10], ["Spread", 5], ["Trading session", 5], ["News", 5],
];

const GROUPS = [
  ["trading", "Trading and risk"],
  ["robot", "Robot controls"],
  ["strategy", "Strategy and market"],
  ["tools", "Messages and tools"],
];

function GroupTitle({ id, title, children }) {
  return (
    <div id={`settings-${id}`} className="pt-4 scroll-mt-4">
      <h2 className="font-heading text-lg font-bold text-[#F5C542]">{title}</h2>
      <p className="mt-1 text-xs text-white/75 leading-relaxed">{children}</p>
    </div>
  );
}

function CardTitle({ title, children = null }) {
  return (
    <div className="mb-3">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {children && <p className="mt-1 text-xs text-white/75 leading-relaxed">{children}</p>}
    </div>
  );
}

export default function Settings() {
  const [s, setS] = useState(null);
  const [savedS, setSavedS] = useState(null); // the record as last read from or written to the database
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [balance, setBalance] = useState(null);
  const telegramId = useId();
  const [connected, setConnected] = useState(false);
  const [botSettings, setBotSettings] = useState(null);
  const [downloadingDocs, setDownloadingDocs] = useState(false);
  const [downloadingExport, setDownloadingExport] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState("");
  const [telegramSaving, setTelegramSaving] = useState(false);
  const [telegramTesting, setTelegramTesting] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleDownloadDocs = async () => {
    setDownloadingDocs(true);
    try {
      const response = await base44.functions.fetch("/generateSystemDocumentation");
      if (!response.ok) throw new Error("Generation failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "FloubaElite-System-Documentation.pdf";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "Documentation Downloaded", description: "Flouba Elite system reference PDF saved.", duration: 3000 });
    } catch (e) {
      toast({ title: "Download Failed", description: e.message || "Could not generate PDF.", variant: "destructive", duration: 4000 });
    }
    setDownloadingDocs(false);
  };

  const handleDownloadExport = async () => {
    setDownloadingExport(true);
    try {
      const response = await base44.functions.fetch("/exportCodebase");
      if (!response.ok) throw new Error("Export failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "FloubaElite-Codebase-Export.txt";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "Codebase Exported", description: "Full replication bundle downloaded.", duration: 3000 });
    } catch (e) {
      toast({ title: "Export Failed", description: e.message || "Could not generate export.", variant: "destructive", duration: 4000 });
    }
    setDownloadingExport(false);
  };

  useEffect(() => {
    (async () => {
      setLoadError("");
      try {
      const list = await base44.entities.BotSettings.list();
      const rec = list[0] || (await base44.entities.BotSettings.create({}));
      setS(rec);
      setSavedS(rec);
      setBotSettings(rec);
      setConnected(rec?.mt5_account != null);
      setTelegramChatId(rec?.telegram_chat_id || "");
      } catch (e) {
        setLoadError(e?.message || "Unknown error");
      }
    })();
  }, [loadAttempt]);

  const set = (k, v) => { setJustSaved(false); setS((prev) => ({ ...prev, [k]: v })); };

  const save = async () => {
    setSaving(true);
    setSaveError("");
    try {
      await base44.entities.BotSettings.update(s.id, s);
      setSavedS(s);
      setJustSaved(true);
      toast({ title: "Settings saved", description: "Your bot configuration has been updated." });
    } catch (e) {
      const msg = e?.message || "Unknown error";
      setSaveError(msg);
      toast({ title: "Save failed", description: msg, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const reload = useCallback(async () => {
    const id = s?.id;
    if (!id) return;
    try {
      const rec = await base44.entities.BotSettings.get(id);
      setS(rec);
      setSavedS(rec);
      setBotSettings(rec);
    } catch {}
  }, [s?.id]);

  if (!s && loadError) return (
    <div className="space-y-4 pb-4">
      <MobileHeader title="Bot Settings" />
      <div className="px-4"><LoadError title="Your settings did not load" onRetry={() => setLoadAttempt((n) => n + 1)}>{loadError}</LoadError></div>
    </div>
  );

  if (!s) return <div role="status" aria-label="Loading settings" className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-4 border-red-500/30 border-t-red-500 rounded-full animate-spin" /></div>;

  const num = (key, label, unit = "", hint = "") => (
    <NumberField label={label} unit={unit} hint={hint} value={s[key]} onChange={(e) => set(key, parseFloat(e.target.value) || 0)} />
  );

  const dirty = JSON.stringify(s) !== JSON.stringify(savedS);
  const saveState = saving ? "saving" : saveError ? "failed" : dirty ? "dirty" : justSaved ? "saved" : "clean";
  const mode = s.trading_mode || "Balanced";
  const modeInfo = MODE_INFO[mode] || MODE_INFO.Balanced;
  const autoRisk = s.lot_size_mode === "Auto Risk";
  const tpSplit = [s.tv_tp_split_1 ?? 40, s.tv_tp_split_2 ?? 30, s.tv_tp_split_3 ?? 30].reduce((sum, v) => sum + (Number(v) || 0), 0);
  // The HFT switch saves on its own; this page's Save would write the older value back.
  const hftOutOfDate = !!botSettings && (s.hft_mode_enabled === true) !== (botSettings.hft_mode_enabled === true);

  return (
    <div className="space-y-4 pb-4">
      <MobileHeader title="Bot Settings" subtitle="How the app trades and how much it may risk." />
      <div className="px-4 sm:px-6 lg:px-8 space-y-4">

        <nav aria-label="Settings sections" className="grid grid-cols-2 gap-2">
          {GROUPS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => document.getElementById(`settings-${id}`)?.scrollIntoView()}
              className="min-h-[44px] px-2 rounded-xl border border-[#F5C542]/30 bg-white/5 text-xs font-semibold text-white/90"
            >
              {label}
            </button>
          ))}
        </nav>

        <RiskLimitsNote balance={balance} riskPct={s.risk_percentage} />

        {/* ══ Group 1: everything the Save button writes ══ */}
        <GroupTitle id="trading" title="Trading and risk">Changes in this part count only after you press Save settings.</GroupTitle>

        {/* Trading Mode */}
        <GlassCard>
          <SegmentRow
            label="Trading mode"
            options={["Conservative", "Balanced", "Aggressive"]}
            value={mode}
            onChange={(v) => set("trading_mode", v)}
          />
          <p className="mt-2 text-xs text-white/75 leading-relaxed">
            <span className="text-white font-bold">{mode}</span>: the AI engine trades only when its signal score is {modeInfo.score} or
            more out of 100, and aims to risk {modeInfo.risk}% of the balance per trade. A high score does not mean the trade will win.
          </p>
          <details className="mt-2 rounded-xl bg-white/5 border border-white/10">
            <summary className="min-h-[44px] flex items-center px-3 text-xs font-semibold text-white/85 cursor-pointer">How the score is built</summary>
            <ul className="px-3 pb-3 space-y-2">
              {SCORE_WEIGHTS.map(([label, points]) => (
                <li key={label} className="flex items-center justify-between gap-3 text-xs text-white/80">
                  <span className="flex-1 min-w-0">{label}</span>
                  <span className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden" aria-hidden="true">
                    <span className="block h-full bg-[#F5C542] rounded-full" style={{ width: `${points * 5}%` }} />
                  </span>
                  <span className="font-bold text-white w-12 text-right">{points} pts</span>
                </li>
              ))}
            </ul>
          </details>
        </GlassCard>

        {/* Lot size and risk */}
        <GlassCard>
          <SegmentRow
            label="How the lot size is chosen"
            options={["Fixed", "Auto Risk"]}
            labels={{ Fixed: "Fixed lot", "Auto Risk": "Auto, from risk" }}
            value={s.lot_size_mode}
            onChange={(v) => set("lot_size_mode", v)}
          />
          <p className="mt-2 mb-4 text-xs text-white/75 leading-relaxed">
            {autoRisk
              ? "Auto: the lot is worked out from the trading mode's risk and the stop loss distance. The lot size below still sets the upper limit."
              : "Fixed: the lot size below is used, and made smaller when it would risk more than the trading mode allows."}
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {num("lot_size", "Lot size", "lots", Number(s.lot_size) > 0 ? `About $${(Number(s.lot_size) * 100).toFixed(2)} for each $1 move in gold.` : "Smallest order: 0.01.")}
            {num("risk_percentage", "Risk per trade", "% of balance", "The AI engine uses the trading mode's risk instead of this number.")}
            {num("stop_loss", "Stop loss", "points", "The AI engine sets its own stop from volatility.")}
            {num("take_profit", "Take profit", "points", "The AI engine sets its own target.")}
          </div>
        </GlassCard>

        {/* Daily limits */}
        <GlassCard>
          <CardTitle title="Daily limits">
            At a limit, the app opens no new AI trades. Trades already open are not closed and can still lose more. If Dynamic Daily
            Target is on, the stricter value counts.
          </CardTitle>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {num("daily_loss_limit", "Loss limit", "$ per day")}
            {num("stop_after_losses", "Losses in a row", "trades", "Pause after this many losing trades.")}
            {num("daily_profit_target", "Profit target", "$ per day", "Backup value. The target in Start Robot, Daily Limits, comes first.")}
          </div>
        </GlassCard>

        {/* Protection */}
        <GlassCard>
          <CardTitle title="Protection and trading hours" />
          <ToggleRow label="Break even" desc="Move the stop loss to the entry price once the trade is in profit." checked={s.break_even} onChange={(v) => set("break_even", v)} />
          <ToggleRow label="Trailing stop" desc="Let the stop loss follow the price." checked={s.trailing_stop} onChange={(v) => set("trailing_stop", v)} />
          <ToggleRow label="News filter" desc="No new AI trades close to major news. Off means trading through news." checked={s.news_filter} onChange={(v) => set("news_filter", v)} />
          <ToggleRow label="London session" desc="Allow trading during London hours." checked={s.london_session} onChange={(v) => set("london_session", v)} />
          <ToggleRow label="New York session" desc="Allow trading during New York hours." checked={s.new_york_session} onChange={(v) => set("new_york_session", v)} />
        </GlassCard>

        <TrailingStopSettings s={s} set={set} />

        {/* TradingView Signal Execution */}
        <GlassCard>
          <CardTitle title="TradingView signals">Used only for trades that come from your TradingView alerts.</CardTitle>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {num("tv_risk_percent", "Risk per signal", "% of balance", Number(s.tv_risk_percent) > 2 ? "Above the 2% the server accepts. Orders over it are refused." : "")}
            {num("tv_max_total_lot", "Highest total lot", "lots")}
            {num("tv_contract_size", "Contract size", "oz per lot", "100 for standard gold. A wrong value gives a wrong lot size.")}
            {num("tv_max_open_signal_groups", "Signals open at once")}
            {num("tv_tp_split_1", "Share closed at TP1", "%")}
            {num("tv_tp_split_2", "Share closed at TP2", "%")}
            {num("tv_tp_split_3", "Share closed at TP3", "%")}
          </div>
          <p className={`mt-3 text-xs ${tpSplit === 100 ? "text-white/75" : "text-amber-300"}`}>
            TP1, TP2 and TP3 add up to {tpSplit}%{tpSplit === 100 ? "." : ". They should add up to 100%."}
          </p>
        </GlassCard>

        {/* Save: stays in view while there is something to save */}
        <div className={`rounded-2xl border p-3 space-y-3 ${dirty || saveError ? "sticky z-20 bottom-[calc(96px+env(safe-area-inset-bottom))] lg:bottom-4 border-[#F5C542]/50 bg-[#141012]" : "border-white/10 bg-white/5"}`}>
          <SaveState state={saveState} detail={saveError} />
          {hftOutOfDate && (
            <div className="flex items-start gap-2 text-xs text-amber-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div>
                <p>HFT mode was changed on this page. Saving now would turn it back {s.hft_mode_enabled ? "ON" : "OFF"}. Load the latest settings first; this drops your unsaved changes.</p>
                <button type="button" onClick={reload} className="min-h-[44px] font-bold underline">Load latest settings</button>
              </div>
            </div>
          )}
          <Button onClick={save} disabled={saving} className="w-full h-12 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-heading tracking-widest">
            <Save className="w-4 h-4 mr-2" /> {saving ? "SAVING…" : "SAVE SETTINGS"}
          </Button>
        </div>

        {/* ══ Group 2: controls that save by themselves ══ */}
        <GroupTitle id="robot" title="Robot controls">
          These are not covered by the Save button above. Switches here work as soon as you tap them; cards with their own save
          button need that button.{dirty ? " Save your changes above first: switching account or auto-start reloads this page's values." : ""}
        </GroupTitle>

        <AccountSwitcher botSettings={botSettings} onSwitched={reload} />

        {/* Auto-Start Schedule */}
        <AutoStartButton settings={botSettings} onUpdate={(ns) => { setBotSettings(ns); setS(ns); setSavedS((prev) => ({ ...prev, auto_start_enabled: ns.auto_start_enabled, auto_start_time: ns.auto_start_time })); }} />

        {/* HFT / Danger Mode */}
        <div className="space-y-2">
          <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
            Danger: one tap below switches HFT mode, with no confirmation. When it is on, the app can start the robot by itself with
            no stop loss and no daily loss limit. The app's own HFT trading engine is retired, and AI trades pause while this is on.
            Keep it off unless you accept losing the balance.
          </p>
          <HftModeButton settings={botSettings} onUpdate={(ns) => setBotSettings(ns)} onAutoStart={async () => {
            toast({ title: "Use dashboard", description: "Start HFT mode from the dashboard.", duration: 3000 });
          }} />
        </div>

        <CooldownBanner settings={botSettings} />
        <DynamicDailyTargetPanel />
        <BasketExitSettings onBalance={setBalance} />
        <RedLineSettingsPanel />
        <SignalAssistantPanel connected={connected} />

        <GroupTitle id="strategy" title="Strategy and market">Which strategy runs, and what the robot sees now.</GroupTitle>
        <StrategyControlCard />
        <StrategyTimeframePanel settings={botSettings} />
        <AdaptiveStrategyPanel connected={connected} settings={botSettings} />
        <EmaIndicatorPanel />
        <TradeManagerCard />

        <GroupTitle id="tools" title="Messages and tools">Telegram messages, other pages and downloads.</GroupTitle>
        <GlassCard>
          <CardTitle title="Telegram messages">Get robot messages on Telegram. Save the chat ID first, then send a test.</CardTitle>
          <Label htmlFor={telegramId} className="text-xs font-semibold text-white/85">Telegram chat ID</Label>
          <Input
            id={telegramId}
            autoComplete="off"
            value={telegramChatId}
            onChange={(e) => setTelegramChatId(e.target.value)}
            placeholder="e.g. 123456789"
            className="bg-white/5 border-red-500/20 rounded-xl h-11 mt-1.5 text-base"
          />
          <div className="flex gap-2 mt-3">
            <Button
              onClick={async () => {
                if (!telegramChatId.trim()) { toast({ title: "Enter a chat ID first", variant: "destructive" }); return; }
                setTelegramSaving(true);
                try {
                  const res = await base44.functions.invoke("mt5Bridge", { action: "telegram_set", chat_id: telegramChatId.trim() });
                  if (res?.data?.ok) toast({ title: "Saved", description: "Telegram chat ID synced to the server." });
                  else toast({ title: "Save failed", description: res?.data?.error || "Unknown error", variant: "destructive" });
                } catch (e) { toast({ title: "Save failed", description: e.message, variant: "destructive" }); }
                finally { setTelegramSaving(false); }
              }}
              disabled={telegramSaving}
              className="flex-1 h-11 rounded-xl bg-[#F5C542] hover:bg-[#D4A017] text-black"
            >
              {telegramSaving ? "Saving…" : "Save chat ID"}
            </Button>
            <Button
              onClick={async () => {
                setTelegramTesting(true);
                try {
                  const res = await base44.functions.invoke("mt5Bridge", { action: "telegram_test" });
                  if (res?.data?.ok) toast({ title: "Test sent", description: "Check your Telegram for a test message." });
                  else toast({ title: "Test failed", description: res?.data?.error || "Unknown error", variant: "destructive" });
                } catch (e) { toast({ title: "Test failed", description: e.message, variant: "destructive" }); }
                finally { setTelegramTesting(false); }
              }}
              disabled={telegramTesting}
              variant="outline"
              className="flex-1 h-11 rounded-xl"
            >
              {telegramTesting ? "Sending…" : "Send test"}
            </Button>
          </div>
        </GlassCard>

        <GlassCard className="p-0 overflow-hidden">
          <button onClick={() => navigate("/tradingview")}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 flex items-center justify-center">
              <LineChart className="w-4 h-4 text-sky-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">TradingView</p>
              <p className="text-[11px] text-muted-foreground">Webhook signals & auto-execution</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={() => navigate("/market-structure")}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5">
            <div className="w-9 h-9 rounded-xl bg-violet-500/10 flex items-center justify-center">
              <Network className="w-4 h-4 text-violet-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">Market Structure</p>
              <p className="text-[11px] text-muted-foreground">BOS, CHOCH, order blocks & FVG</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={() => navigate("/ai-analyst")}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center">
              <Bot className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">AI Analyst</p>
              <p className="text-[11px] text-muted-foreground">Market and performance review</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={() => navigate("/risk")}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5">
            <div className="w-9 h-9 rounded-xl bg-red-500/10 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4 text-red-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">Risk Management</p>
              <p className="text-[11px] text-muted-foreground">Server limits and emergency stop</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={() => navigate("/lsr3r")}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center">
              <Radar className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">LSR-3R Scanner</p>
              <p className="text-[11px] text-muted-foreground">Liquidity Sweep · CHOCH · FVG</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={() => navigate("/trade-journal")}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5">
            <div className="w-9 h-9 rounded-xl bg-red-500/10 flex items-center justify-center">
              <FileText className="w-4 h-4 text-red-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">Trade Journal</p>
              <p className="text-[11px] text-muted-foreground">Closed trades with date &amp; time</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={handleDownloadDocs} disabled={downloadingDocs}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors border-b border-white/5 disabled:opacity-60">
            <div className="w-9 h-9 rounded-xl bg-green-500/10 flex items-center justify-center">
              {downloadingDocs
                ? <div className="w-4 h-4 border-2 border-green-500/30 border-t-green-500 rounded-full animate-spin" />
                : <BookOpen className="w-4 h-4 text-green-400" />}
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">System Docs</p>
              <p className="text-[11px] text-muted-foreground">{downloadingDocs ? "Generating PDF…" : "PDF reference"}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={handleDownloadExport} disabled={downloadingExport}
            className="w-full flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors disabled:opacity-60">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center">
              {downloadingExport
                ? <div className="w-4 h-4 border-2 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin" />
                : <Download className="w-4 h-4 text-cyan-400" />}
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-white">Code Export</p>
              <p className="text-[11px] text-muted-foreground">{downloadingExport ? "Generating bundle…" : "Schemas, manifest, deploy guide"}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
        </GlassCard>
      </div>
    </div>
  );
}
