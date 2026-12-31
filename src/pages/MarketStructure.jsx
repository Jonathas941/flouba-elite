import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Check, X, Activity, Zap } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import useTradeConfirm from "@/components/trade/useTradeConfirm";
import { base44 } from "@/api/base44Client";
import { mt5Api } from "@/lib/mt5Api";
import HudPanel from "@/components/dashboard/hud/HudPanel";
import MarketStructureSettingsEditor from "@/components/scanner/MarketStructureSettingsEditor";
import MarketStructurePresetsBar from "@/components/scanner/MarketStructurePresetsBar";
import { setVisibleInterval, POLL_MS } from "@/lib/visibleInterval";
import MobileHeader from "@/components/MobileHeader";
import LoadError from "@/components/trade/LoadError";
import { dateTime, price } from "@/components/trade/format";

const STATUS_COLORS = {
  "Scanning": "text-cyan-400",
  "Signal Found": "text-[#F5C542]",
  "Waiting Approval": "text-amber-400",
  "Pending Order Placed": "text-blue-400",
  "Activated": "text-[#F5C542]",
  "Canceled": "text-red-400",
  "Expired": "text-white/40",
  "Rejected": "text-red-400",
  "Closed": "text-white/60",
};

export default function MarketStructure() {
  const { toast } = useToast();
  const [confirmTrade, confirmDialog] = useTradeConfirm();
  const [settings, setSettings] = useState(null);
  const [setups, setSetups] = useState([]);
  const [activity, setActivity] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [connected, setConnected] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadData = useCallback(async () => {
    try {
      const [settingsRes, setupsRes, activityRes] = await Promise.all([
        base44.functions.invoke("marketStructureScanner", { action: "settings" }),
        base44.functions.invoke("marketStructureScanner", { action: "setups" }),
        base44.functions.invoke("marketStructureScanner", { action: "activity" }),
      ]);
      if (settingsRes?.data?.settings) setSettings(settingsRes.data.settings);
      if (setupsRes?.data?.setups) setSetups(setupsRes.data.setups);
      if (activityRes?.data?.activity) setActivity(activityRes.data.activity);
      const missing = [!settingsRes?.data?.settings && "settings", !setupsRes?.data?.setups && "setups", !activityRes?.data?.activity && "activity"].filter(Boolean);
      setLoadError(missing.length ? `Missing: ${missing.join(", ")}.` : "");
    } catch (e) {
      setLoadError(e.message || "The scanner did not answer.");
      toast({ title: "Load failed", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const checkConnection = useCallback(async () => {
    try {
      const res = await mt5Api.account();
      setConnected(res?.ok && res?.data?.account?.balance != null);
    } catch {
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    checkConnection();
    const stop = setVisibleInterval(() => { loadData(); checkConnection(); }, POLL_MS.marketStructure);
    return stop;
  }, [loadData, checkConnection]);

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await base44.functions.invoke("marketStructureScanner", { action: "scan" });
      const r = res?.data;
      if (r?.ok) {
        setScanResult(r);
        if (r.results) {
          const found = r.results.filter(s => s.found);
          if (found.length > 0) {
            toast({ title: `${found.length} Setup(s) Found`, description: found.map(s => s.reason).join("\n"), duration: 5000 });
          } else {
            toast({ title: "Scan Complete", description: "No setup found.", duration: 3000 });
          }
        }
      } else {
        toast({ title: "Scan did not complete", description: r?.error || r?.message || "The scanner gave no result.", variant: "destructive" });
      }
      await loadData();
    } catch (e) {
      toast({ title: "Scan failed", description: e.message, variant: "destructive" });
    } finally {
      setScanning(false);
    }
  };

  const handleApprove = async (s) => {
    const setupId = s.setup_id;
    const sure = await confirmTrade({
      title: "Send this real order?",
      description: `${s.direction || ""} ${s.symbol}, ${s.lot_size ?? "--"} lot, entry ${price(s.entry_price)}, stop loss ${price(s.stop_loss)}, take profit ${price(s.take_profit)}. This uses real money.`.trim(),
      confirmLabel: "Send order",
    });
    if (!sure) return;
    try {
      const res = await base44.functions.invoke("marketStructureScanner", { action: "approve", setup_id: setupId });
      const r = res?.data;
      if (r?.ok) {
        toast({ title: "Order Placed", description: `MT5 ticket: ${r.ticket}`, duration: 4000 });
      } else {
        toast({ title: "Order Rejected", description: r?.error || "MT5 rejected the order.", variant: "destructive", duration: 5000 });
      }
      await loadData();
    } catch (e) {
      toast({ title: "Approve failed", description: e.message, variant: "destructive" });
    }
  };

  const handleReject = async (setupId) => {
    try {
      await base44.functions.invoke("marketStructureScanner", { action: "reject", setup_id: setupId });
      toast({ title: "Setup Rejected", duration: 2000 });
      await loadData();
    } catch (e) {
      toast({ title: "Reject failed", description: e.message, variant: "destructive" });
    }
  };

  const handleCancel = async (setupId) => {
    const sure = await confirmTrade({
      title: "Cancel this order?",
      description: "If it has already become an open trade in MT5, cancelling can close it at the market price.",
      confirmLabel: "Cancel order",
    });
    if (!sure) return;
    try {
      await base44.functions.invoke("marketStructureScanner", { action: "cancel", setup_id: setupId });
      toast({ title: "Order Canceled", duration: 2000 });
      await loadData();
    } catch (e) {
      toast({ title: "Cancel failed", description: e.message, variant: "destructive" });
    }
  };

  const handleToggleScanner = async () => {
    if (!settings) return;
    try {
      const res = await base44.functions.invoke("marketStructureScanner", {
        action: "settings",
        update: { scanner_active: !settings.scanner_active },
      });
      if (res?.data?.settings) setSettings(res.data.settings);
      toast({ title: settings.scanner_active ? "Scanner Stopped" : "Scanner Activated", duration: 2000 });
    } catch (e) {
      toast({ title: "Toggle failed", description: e.message, variant: "destructive" });
    }
  };

  const handleToggleAutoMode = async () => {
    if (!settings) return;
    const newAuto = !settings.auto_execution_enabled;
    if (newAuto && !(await confirmTrade({
      title: "Turn on automatic orders?",
      description: "The scanner can then send real orders without asking you each time.",
      confirmLabel: "Turn on",
    }))) return;
    try {
      const res = await base44.functions.invoke("marketStructureScanner", {
        action: "settings",
        update: { auto_execution_enabled: newAuto, execution_mode: newAuto ? "auto" : "manual" },
      });
      if (res?.data?.settings) setSettings(res.data.settings);
      toast({ title: newAuto ? "Auto Mode Enabled" : "Manual Mode Enabled", description: newAuto ? "Orders will be sent automatically when a setup is found." : "You approve every order before it's sent.", duration: 3000 });
    } catch (e) {
      toast({ title: "Toggle failed", description: e.message, variant: "destructive" });
    }
  };

  const handleSettingChange = async (key, value) => {
    if (!settings) return;
    try {
      const res = await base44.functions.invoke("marketStructureScanner", {
        action: "settings",
        update: { [key]: value },
      });
      if (res?.data?.settings) setSettings(res.data.settings);
    } catch (e) {
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div role="status" className="min-h-screen flex flex-col items-center justify-center gap-3 bg-black">
        <div className="w-8 h-8 border-2 border-[#F5C542]/30 border-t-[#F5C542] rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-white/70">Loading scanner…</p>
      </div>
    );
  }

  const cfg = settings || {};
  const known = settings != null;
  const spinner = "w-4 h-4 border-2 border-[#F5C542]/30 border-t-[#F5C542] rounded-full animate-spin motion-reduce:animate-none";

  return (
    <div className="min-h-screen bg-black max-w-md mx-auto pb-8">
      <MobileHeader title="Market Structure" subtitle="Finds gold setups from price structure">
        <button
          type="button"
          onClick={handleToggleScanner}
          disabled={!known}
          className={`min-h-11 px-4 rounded-lg text-xs font-mono font-bold whitespace-nowrap transition-all disabled:opacity-40 ${
            cfg.scanner_active
              ? "bg-[#FF3131]/10 text-[#FF6B6B] border border-[#FF3131]/40"
              : "bg-[#F5C542]/10 text-[#F5C542] border border-[#F5C542]/40"
          }`}
        >
          {cfg.scanner_active ? "Stop scanner" : "Start scanner"}
        </button>
      </MobileHeader>
      <div className="px-4 py-4 space-y-3">

      {loadError && (
        <LoadError
          title="Scanner data did not load"
          message={known ? `${loadError} What you see below may be out of date.` : loadError}
          onRetry={loadData}
        />
      )}

      {/* SAFETY NOTICE */}
      {known && (
        <div className={`p-3 rounded-xl border ${cfg.auto_execution_enabled ? "border-[#FF3131]/50 bg-[#FF3131]/10" : "border-amber-500/30 bg-amber-500/5"}`}>
          <p className={`text-xs leading-relaxed ${cfg.auto_execution_enabled ? "text-[#FF9B9B]" : "text-amber-300"}`}>
            {cfg.auto_execution_enabled
              ? "Auto mode is ON. Orders go to your MT5 account without asking you."
              : "Manual mode. Nothing is sent until you tap Approve. Approve sends the order to your MT5 account at once."}
          </p>
        </div>
      )}

      {/* A. SCANNER STATUS */}
      <HudPanel label="Scanner Status" accent={!known ? "#F5C542" : cfg.scanner_active ? "#F5C542" : "#FF3131"}>
        <div className="text-xs font-mono">
          {[
            { label: "Scanner", value: !known ? "Unknown" : cfg.scanner_active ? "Active" : "Stopped", color: !known ? "text-white/60" : cfg.scanner_active ? "text-[#F5C542]" : "text-[#FF6B6B]" },
            { label: "MT5", value: connected == null ? "Checking…" : connected ? "Connected" : "Not connected", color: connected == null ? "text-white/60" : connected ? "text-green-400" : "text-[#FF6B6B]" },
            { label: "Automatic orders", value: !known ? "Unknown" : cfg.auto_execution_enabled ? "ON" : "OFF", color: cfg.auto_execution_enabled ? "text-amber-400" : "text-white/60" },
            { label: "Last scan", value: dateTime(cfg.last_scan_time), color: "text-white/80" },
            { label: "Last signal", value: dateTime(cfg.last_signal_time), color: "text-white/80" },
          ].map(({ label, value, color }) => (
            <div key={label} className="flex justify-between items-center gap-3 py-1.5 border-b border-white/5">
              <span className="text-white/60">{label}</span>
              <span className={`font-bold text-right ${color}`}>{value}</span>
            </div>
          ))}
        </div>
      </HudPanel>

      {/* SCAN + AUTO MODE TOGGLE */}
      <div className="flex gap-3">
        <motion.button
          type="button"
          onClick={handleScan}
          disabled={scanning || !cfg.scanner_active}
          className="flex-1 h-12 rounded-xl flex items-center justify-center gap-2 font-mono font-bold text-sm disabled:opacity-40"
          style={{
            background: "rgba(245,197,66,0.07)",
            color: "#F5C542",
            border: "1.5px solid rgba(245,197,66,0.4)",
            boxShadow: "0 0 18px rgba(245,197,66,0.12)",
          }}
        >
          {scanning ? <div className={spinner} /> : <Activity className="w-4 h-4" aria-hidden="true" />}
          <span>{scanning ? "Scanning…" : "Scan now"}</span>
        </motion.button>
        <motion.button
          type="button"
          onClick={handleToggleAutoMode}
          disabled={!known}
          aria-pressed={!!cfg.auto_execution_enabled}
          aria-label="Automatic orders"
          className="h-12 px-4 rounded-xl flex items-center justify-center gap-2 font-mono font-bold text-xs transition-all disabled:opacity-40"
          style={{
            background: cfg.auto_execution_enabled ? "rgba(255,49,49,0.10)" : "rgba(255,204,66,0.06)",
            color: cfg.auto_execution_enabled ? "#FF6B6B" : "#FFCC42",
            border: `1.5px solid ${cfg.auto_execution_enabled ? "rgba(255,49,49,0.5)" : "rgba(255,204,66,0.4)"}`,
          }}
        >
          <Zap className={`w-4 h-4 ${cfg.auto_execution_enabled ? "fill-current" : ""}`} aria-hidden="true" />
          <span>{!known ? "Auto: --" : cfg.auto_execution_enabled ? "Auto: ON" : "Auto: OFF"}</span>
        </motion.button>
      </div>
      {known && !cfg.scanner_active && (
        <p className="text-xs text-white/60">Start the scanner to use Scan now.</p>
      )}

      {/* B. CURRENT SETUPS */}
      <HudPanel label="Current Setups" accent="#F5C542">
        {setups.length === 0 ? (
          <div className="py-6 text-center text-xs text-white/60">
            {loadError ? "Setups could not be loaded." : cfg.scanner_active ? "No setup right now." : "No setup. The scanner is stopped."}
          </div>
        ) : (
          <div className="space-y-3">
            {setups.map((s) => (
              <div key={s.id} className="p-3 rounded-lg border border-white/10 bg-white/[0.02]">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className={`font-mono font-bold text-sm ${s.direction === "BUY" ? "text-[#F5C542]" : "text-[#FF6B6B]"}`}>
                      {s.direction}
                    </span>
                    <span className="font-mono text-xs text-white/80">{s.symbol}</span>
                    <span className="font-mono text-xs text-white/60">{s.order_type}</span>
                  </div>
                  <span className={`font-mono text-xs font-bold text-right ${STATUS_COLORS[s.status] || "text-white/60"}`}>
                    {s.status}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
                  {[
                    ["Entry", price(s.entry_price), "text-white"],
                    ["Lot", s.lot_size ?? "--", "text-white"],
                    ["Stop loss", price(s.stop_loss), "text-[#FF6B6B]"],
                    ["Take profit", price(s.take_profit), "text-[#3BE477]"],
                    ["Score", s.signal_score ?? "--", "text-amber-400"],
                    ["Risk/reward", s.risk_reward != null ? `1:${Number(s.risk_reward).toFixed(1)}` : "--", "text-white/80"],
                  ].map(([k, v, c]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <dt className="text-white/60">{k}</dt>
                      <dd className={c}>{v}</dd>
                    </div>
                  ))}
                </dl>
                {s.zone_type && <p className="mt-1.5 text-xs text-white/60">Zone: {s.zone_type.replace(/_/g, " ")}</p>}
                {s.status === "Waiting Approval" && (
                  <div className="flex gap-3 mt-3">
                    <button
                      type="button"
                      onClick={() => handleApprove(s)}
                      className="flex-1 min-h-11 rounded-md text-xs font-mono font-bold bg-[#F5C542]/10 text-[#F5C542] border border-[#F5C542]/30 hover:bg-[#F5C542]/20 transition-all flex items-center justify-center gap-1"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" /> Approve order
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(s.setup_id)}
                      className="flex-1 min-h-11 rounded-md text-xs font-mono font-bold bg-[#FF3131]/10 text-[#FF6B6B] border border-[#FF3131]/30 hover:bg-[#FF3131]/20 transition-all flex items-center justify-center gap-1"
                    >
                      <X className="w-4 h-4" aria-hidden="true" /> Reject
                    </button>
                  </div>
                )}
                {s.status === "Pending Order Placed" && s.mt5_ticket && (
                  <div className="flex items-center justify-between gap-2 mt-3 text-xs font-mono">
                    <span className="text-blue-400">Ticket {s.mt5_ticket}</span>
                    <button
                      type="button"
                      onClick={() => handleCancel(s.setup_id)}
                      className="min-h-11 px-4 rounded-md text-xs font-bold bg-red-500/10 text-red-400 border border-red-500/30"
                    >
                      Cancel order
                    </button>
                  </div>
                )}
                {s.rejected_reason && (
                  <div className="mt-2 text-xs text-red-400 break-words">Reason: {s.rejected_reason}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </HudPanel>

      {/* C. RECENT ACTIVITY */}
      <HudPanel label="Recent Activity" accent="#FFCC42">
        {activity.length === 0 ? (
          <div className="py-4 text-center text-xs text-white/60">{loadError ? "Activity could not be loaded." : "No activity yet."}</div>
        ) : (
          <div className="max-h-72 overflow-y-auto">
            {activity.slice(0, 20).map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 py-2 text-xs font-mono border-b border-white/5">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className={`font-bold ${s.direction === "BUY" ? "text-[#F5C542]" : s.direction === "SELL" ? "text-[#FF6B6B]" : "text-white/60"}`}>
                    {s.direction || "--"}
                  </span>
                  <span className="text-white/70">{s.symbol}</span>
                  <span className={`font-bold ${STATUS_COLORS[s.status] || "text-white/60"}`}>{s.status}</span>
                </div>
                <span className="text-white/60">{s.created_date ? dateTime(s.created_date) : ""}</span>
              </div>
            ))}
          </div>
        )}
      </HudPanel>

      {confirmDialog}
      {/* D. SCANNER PRESETS */}
      <HudPanel label="Saved Presets" accent="#FFCC42">
        <MarketStructurePresetsBar settings={settings} onApplyPreset={setSettings} />
      </HudPanel>

      {/* E. SCANNER SETTINGS */}
      <HudPanel label="Scanner Settings" accent="#F5C542">
        {!known && loadError
          ? <p className="py-3 text-xs text-white/60">Settings could not be loaded.</p>
          : <MarketStructureSettingsEditor settings={settings} onUpdated={setSettings} />}
      </HudPanel>
      </div>
    </div>
  );
}
