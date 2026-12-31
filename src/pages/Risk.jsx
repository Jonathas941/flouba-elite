import React, { useState, useEffect, useCallback } from "react";
import { motion, MotionConfig } from "framer-motion";
import { Shield, Skull, Play, AlertTriangle, Save } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import GlassCard from "@/components/GlassCard";
import MobileHeader from "@/components/MobileHeader";
import NumberField from "@/components/settings/NumberField";
import RiskLimitsNote from "@/components/settings/RiskLimitsNote";
import SaveState from "@/components/settings/SaveState";
import LoadError from "@/components/settings/LoadError";
import { setVisibleInterval } from "@/lib/visibleInterval";

export default function Risk() {
  const { toast } = useToast();
  const [limits, setLimits] = useState(null);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [killing, setKilling] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [confirmKill, setConfirmKill] = useState(false);
  const [savedLimits, setSavedLimits] = useState(null); // last values known to be on the server
  const [limitsError, setLimitsError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [killError, setKillError] = useState("");
  const [retrying, setRetrying] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await base44.functions.invoke("mt5Bridge", { action: "risk_status" });
      if (res?.data?.ok) { setStatus(res.data.data); setStatusError(""); }
      else setStatusError(res?.data?.error || "The trading server did not answer.");
    } catch (e) {
      setStatusError(e?.message || "The trading server did not answer.");
    }
  }, []);

  const loadLimits = useCallback(async () => {
    try {
      const res = await base44.functions.invoke("mt5Bridge", { action: "risk_get" });
      if (res?.data?.ok) {
        setLimits(res.data.data);
        setSavedLimits(res.data.data);
        setLimitsError("");
      } else {
        setLimits(res?.data?.data || {});
        setLimitsError(res?.data?.error || "The trading server did not send the limits.");
      }
    } catch (e) {
      setLimits({});
      setLimitsError(e?.message || "The trading server did not send the limits.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLimits();
    loadStatus();
    const stopStatus = setVisibleInterval(loadStatus, 30000);
    return () => stopStatus();
  }, [loadLimits, loadStatus]);

  const retry = async () => {
    setRetrying(true);
    await Promise.all([limitsError ? loadLimits() : null, statusError ? loadStatus() : null]);
    setRetrying(false);
  };

  const killed = status?.killed === true || status?.status === "killed";

  const handleSave = async () => {
    setSaving(true);
    setSaveError("");
    setJustSaved(false);
    try {
      const res = await base44.functions.invoke("mt5Bridge", { action: "risk_set", ...limits });
      if (res?.data?.ok) {
        setSavedLimits(limits);
        setJustSaved(true);
        toast({ title: "Risk limits saved", description: "Your risk configuration has been updated." });
      } else {
        setSaveError(res?.data?.error || "The trading server refused the change.");
        toast({ title: "Save failed", description: res?.data?.error || "Unknown error", variant: "destructive" });
      }
    } catch (e) {
      setSaveError(e.message);
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleKill = async () => {
    setKilling(true);
    setKillError("");
    try {
      const res = await base44.functions.invoke("mt5Bridge", { action: "risk_kill" });
      if (res?.data?.ok) {
        toast({ title: "Kill switch accepted", description: "Open MT5 and check that every trade is really closed.", variant: "destructive", duration: 5000 });
        await loadStatus();
      } else {
        setKillError(res?.data?.error || "The trading server did not accept the command.");
        toast({ title: "Kill failed", description: res?.data?.error || "Unknown error", variant: "destructive" });
      }
    } catch (e) {
      setKillError(e.message || "The trading server did not answer.");
      toast({ title: "Kill failed", description: e.message, variant: "destructive" });
    } finally {
      setKilling(false);
      setConfirmKill(false);
    }
  };

  const handleResume = async () => {
    setResuming(true);
    try {
      const res = await base44.functions.invoke("mt5Bridge", { action: "risk_resume" });
      if (res?.data?.ok) {
        toast({ title: "Trading Resumed", description: "Risk kill switch deactivated." });
        await loadStatus();
      } else {
        toast({ title: "Resume failed", description: res?.data?.error || "Unknown error", variant: "destructive" });
      }
    } catch (e) {
      toast({ title: "Resume failed", description: e.message, variant: "destructive" });
    } finally {
      setResuming(false);
    }
  };

  if (loading) {
    return (
      <div role="status" aria-label="Loading risk limits" className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#FF3131]/30 border-t-[#FF3131] rounded-full animate-spin" />
      </div>
    );
  }

  const num = (key, label, unit, hint) => (
    <NumberField
      label={label}
      unit={unit}
      hint={hint}
      placeholder="Unknown"
      value={limits?.[key]}
      onChange={(e) => { setJustSaved(false); setLimits((prev) => ({ ...prev, [key]: parseFloat(e.target.value) || 0 })); }}
    />
  );

  const dirty = savedLimits
    ? JSON.stringify(limits) !== JSON.stringify(savedLimits)
    : Object.keys(limits || {}).length > 0;
  const saveState = saving ? "saving" : saveError ? "failed" : dirty ? "dirty" : justSaved ? "saved" : "clean";

  // The server has no kill-switch report of its own; in that case the figures are computed from the account.
  const killReported = status && status.source !== "computed";
  const pnl = status?.daily_pnl != null ? Number(status.daily_pnl) : null;
  const pnlText = pnl == null ? "--" : `${pnl < 0 ? "-" : pnl > 0 ? "+" : ""}$${Math.abs(pnl).toFixed(2)}`;

  return (
    <MotionConfig reducedMotion="user">
    <div className="space-y-4 pb-4">
      <MobileHeader title="Risk & Kill Switch" subtitle="Daily limits and emergency stop." />

      {killed && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-4 mt-2 rounded-xl p-4 flex items-center gap-3"
          style={{ background: "rgba(255,49,49,0.15)", border: "1px solid rgba(255,49,49,0.5)" }}
        >
          <Skull className="w-5 h-5 text-[#FF3131] flex-shrink-0" aria-hidden="true" />
          <div>
            <p className="font-heading font-bold text-sm text-[#FF6B6B]">TRADING HALTED</p>
            <p className="text-xs text-white/80">The kill switch is on. Press Resume Trading below to allow trades again.</p>
          </div>
        </motion.div>
      )}

      <div className="px-4 sm:px-6 lg:px-8 space-y-4">
        {(limitsError || statusError) && (
          <LoadError
            title={limitsError && statusError ? "Risk data did not load" : limitsError ? "Risk limits did not load" : "Today's status did not load"}
            onRetry={retry}
            busy={retrying}
          >
            <p>{limitsError || statusError}</p>
            {limitsError && <p className="mt-1">Empty boxes below are unknown, not zero.</p>}
          </LoadError>
        )}

        {/* Today's Status */}
        <GlassCard>
          <div className="flex items-center gap-2 mb-3">
            <Shield className="w-4 h-4 text-[#F5C542]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">Today</h2>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-white/5">
              <dt className="text-[11px] text-white/70">Kill switch</dt>
              <dd className={`text-sm font-bold ${killed ? "text-[#FF6B6B]" : killReported ? "text-[#F5C542]" : "text-white/80"}`}>
                {killed ? "On, halted" : killReported ? "Off" : "Not reported"}
              </dd>
            </div>
            <div className="p-3 rounded-lg bg-white/5">
              <dt className="text-[11px] text-white/70">Profit / loss today</dt>
              <dd className={`text-sm font-bold tabular-nums ${pnl > 0 ? "text-green-400" : pnl < 0 ? "text-[#FF6B6B]" : "text-white"}`}>{pnlText}</dd>
            </div>
            <div className="p-3 rounded-lg bg-white/5">
              <dt className="text-[11px] text-white/70">Open trades</dt>
              <dd className="text-sm font-bold text-white tabular-nums">{status?.open_trades ?? "--"}</dd>
            </div>
            <div className="p-3 rounded-lg bg-white/5">
              <dt className="text-[11px] text-white/70">Trades closed today</dt>
              <dd className="text-sm font-bold text-white tabular-nums">{status?.trades_today ?? "--"}</dd>
            </div>
          </dl>
          {status?.source === "computed" && (
            <p className="mt-3 text-[11px] text-white/70 leading-relaxed">
              Worked out from your account and today's trades (New York day), including open trades. The server does not report the kill switch.
            </p>
          )}
        </GlassCard>

        <RiskLimitsNote />

        {/* Risk Limits */}
        <GlassCard className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Limits on the trading server</h2>
            <p className="mt-1 text-xs text-white/75 leading-relaxed">
              These are separate from the limits in Bot Settings. The server may only show these values and refuse changes. If a
              save fails, the old values stay in force.
            </p>
          </div>
          <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-x-3 gap-y-4">
            {num("daily_loss_limit", "Daily loss limit", "$", "Loss in one day that should stop new trades.")}
            {num("daily_profit_target", "Daily profit target", "$", "Profit in one day that should stop new trades.")}
            {num("max_daily_drawdown", "Max daily drawdown", "%", "Biggest drop in one day, as a share of the account.")}
            {num("max_daily_trades", "Max trades per day", "", "How many trades in one day.")}
            {num("stop_after_losses", "Losses in a row", "", "Pause after this many losing trades.")}
            {num("max_concurrent_trades", "Open trades at once", "", "How many trades may be open together.")}
          </div>
          <SaveState state={saveState} detail={saveError} />
          <Button onClick={handleSave} disabled={saving} className="w-full h-12 rounded-2xl bg-[#F5C542] hover:bg-[#D4A017] text-black font-heading tracking-widest">
            <Save className="w-4 h-4 mr-2" /> {saving ? "SAVING…" : "SAVE LIMITS"}
          </Button>
        </GlassCard>

        {/* Kill Switch */}
        <GlassCard>
          <h2 className="text-sm font-semibold text-white">Emergency stop</h2>
          <p className="mt-1 mb-3 text-xs text-white/75 leading-relaxed">
            Asks the server to close every open trade and stop trading. Do not rely on this button alone: the trading server may not
            support it. If it fails, turn off Algo Trading in MT5, stop the robot from the dashboard, and close your trades in the MT5 app.
          </p>

          {killError && (
            <div role="alert" className="mb-3 flex items-start gap-2 p-3 rounded-xl bg-[#FF3131]/15 border border-[#FF3131]/60">
              <AlertTriangle className="w-4 h-4 text-[#FF6B6B] flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 text-xs text-white/90 leading-relaxed">
                <p className="font-bold text-white">The kill switch did not go through. Your trades may still be open.</p>
                <p className="mt-1">Turn off Algo Trading in MT5 (this also stops strategies inside the EA), stop the robot from the dashboard, then close your trades in the MT5 app.</p>
                <p className="mt-1 text-white/70 break-words">Reason: {killError}</p>
              </div>
            </div>
          )}

          {!confirmKill ? (
            <Button
              onClick={() => setConfirmKill(true)}
              disabled={killing || killed}
              className="w-full h-14 rounded-2xl bg-[#FF3131] hover:bg-red-600 text-white font-heading tracking-widest disabled:opacity-40"
              style={{ boxShadow: "0 0 18px rgba(255,49,49,0.3)" }}
            >
              <Skull className="w-5 h-5 mr-2" /> KILL SWITCH
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-start gap-2 p-3 rounded-xl bg-[#FF3131]/10 border border-[#FF3131]/30">
                <AlertTriangle className="w-4 h-4 text-[#FF3131] flex-shrink-0 mt-0.5" />
                <p className="text-xs text-white/80">
                  This asks the server to close ALL open trades at the current price, including losing ones, and to stop trading. Are you sure?
                </p>
              </div>
              <div className="flex gap-2">
                <Button onClick={() => setConfirmKill(false)} variant="ghost" className="flex-1 h-11">
                  Cancel
                </Button>
                <Button onClick={handleKill} disabled={killing} className="flex-1 h-11 bg-[#FF3131] hover:bg-red-600 text-white font-bold">
                  {killing ? "KILLING…" : "CONFIRM KILL"}
                </Button>
              </div>
            </div>
          )}

          {killed && (
            <Button
              onClick={handleResume}
              disabled={resuming}
              className="w-full h-12 mt-3 rounded-2xl bg-[#F5C542] hover:bg-[#D4A017] text-black font-heading tracking-widest"
            >
              <Play className="w-4 h-4 mr-2" /> {resuming ? "RESUMING…" : "RESUME TRADING"}
            </Button>
          )}
        </GlassCard>
      </div>
    </div>
    </MotionConfig>
  );
}