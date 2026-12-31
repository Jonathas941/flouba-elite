import React, { useState, useEffect, useCallback, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { pickOwnTvSettings } from "@/lib/tvSettings";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import GlassCard from "@/components/GlassCard";
import ExecutionConnectionPanel from "@/components/tradingview/ExecutionConnectionPanel";
import WebhookSetupCard from "@/components/tradingview/WebhookSetupCard";
import SetupChecklist from "@/components/tradingview/SetupChecklist";
import PipelineStatusCard from "@/components/tradingview/PipelineStatusCard";
import TestSignalButton from "@/components/tradingview/TestSignalButton";
import TradingHoursCard from "@/components/tradingview/TradingHoursCard";
import SignalDetailCard from "@/components/tradingview/SignalDetailCard";
import { Activity, Trash2, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import MobileHeader from "@/components/MobileHeader";
import LoadError from "@/components/trade/LoadError";

export default function TradingView() {
  const { toast } = useToast();
  const [settings, setSettings] = useState(null);
  const [signals, setSignals] = useState(null); // null until the first successful load
  const [loadError, setLoadError] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const [connection, setConnection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const creatingSettingsRef = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tvList, connList, me] = await Promise.all([
        base44.entities.TradingViewSettings.list("-created_date"),
        base44.entities.TradingExecutionConnection.list(),
        base44.auth.me().catch(() => null),
      ]);

      // The user's own row — the one the webhook acts on (see lib/tvSettings).
      let tv = pickOwnTvSettings(tvList, me?.id);
      if (!tv && !creatingSettingsRef.current) {
        creatingSettingsRef.current = true;
        tv = await base44.entities.TradingViewSettings.create({
          auto_trading_enabled: false,
          trading_mode: "test",
          use_alert_quantity: true,
          fixed_order_size: 0.01,
          allowed_symbols: "XAUUSD",
          max_order_size: 0.1,
          max_open_positions: 3,
          allow_buy: true,
          allow_sell: true,
          allow_close: true,
        }).finally(() => { creatingSettingsRef.current = false; });
      }

      // Disable any TradingViewSettings row created by a service account
      if (tv && String(tv.created_by_id || "").startsWith("service_") && tv.auto_trading_enabled) {
        await base44.entities.TradingViewSettings.update(tv.id, { auto_trading_enabled: false }).catch(() => {});
        tv.auto_trading_enabled = false;
      }
      setSettings(tv);
      setConnection(connList?.[0] || null);
      setLoadError("");
      setUnsaved(false);
    } catch (err) {
      setLoadError(err.message || "No answer from the server.");
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { loadData(); }, [loadData]);

  const updateField = (field, value) => {
    setSettings(prev => ({ ...prev, [field]: value }));
    setUnsaved(true);
  };

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await base44.entities.TradingViewSettings.update(settings.id, {
        auto_trading_enabled: settings.auto_trading_enabled,
        trading_mode: settings.trading_mode,
        execution_target: settings.execution_target || "auto",
        use_alert_quantity: settings.use_alert_quantity,
        fixed_order_size: Number(settings.fixed_order_size ?? settings.fixed_lot_size ?? 0.01),
        allowed_symbols: settings.allowed_symbols,
        max_order_size: Number(settings.max_order_size ?? settings.max_lot_size ?? 0.1),
        max_open_positions: 1,
        allow_buy: settings.allow_buy ?? true,
        allow_sell: settings.allow_sell ?? true,
        allow_close: settings.allow_close ?? true,
        tv_alert_expires_at: settings.tv_alert_expires_at || null,
      });
      setUnsaved(false);
      toast({ title: "Saved", description: "TradingView settings updated." });
    } catch (err) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const regenerateSecret = async () => {
    if (!settings) return;
    const newSecret = crypto.randomUUID().replace(/-/g, "");
    try {
      await base44.entities.TradingViewSettings.update(settings.id, {
        webhook_secret: newSecret,
      });
      setSettings(prev => ({ ...prev, webhook_secret: newSecret }));
      toast({
        title: "Secret Regenerated",
        description: "Update your Gold Scalper inputs and recreate the TradingView alert.",
      });
    } catch (err) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const clearLogs = async () => {
    try {
      const all = await base44.entities.TradingViewSignal.list("-created_date", 100);
      for (const s of (all || [])) {
        await base44.entities.TradingViewSignal.delete(s.id);
      }
      setSignals([]);
      toast({ title: "Cleared", description: "Signal logs cleared." });
    } catch (err) {
      toast({ title: "Clear failed", description: err.message, variant: "destructive" });
    }
  };

  if (!loading && !settings) {
    return (
      <div className="min-h-screen max-w-md mx-auto">
        <MobileHeader title="TradingView" subtitle="Alerts sent to MT5" />
        <div className="px-4">
          <LoadError title="TradingView settings did not load" message={loadError} onRetry={loadData} />
        </div>
      </div>
    );
  }

  if (loading || !settings) {
    return (
      <div role="status" className="min-h-screen flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-4 border-[#FF3131]/30 border-t-[#FF3131] rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-white/70">Loading TradingView…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-28 max-w-md mx-auto">
      <MobileHeader title="TradingView" subtitle="Alerts sent to MT5">
        <Activity className="w-5 h-5 text-[#FF3131]" aria-hidden="true" />
      </MobileHeader>
      <div className="px-4 space-y-4">
      {/* Alert Expiry Warning */}
      {settings.tv_alert_expires_at && (() => {
        const expiry = new Date(settings.tv_alert_expires_at);
        const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        if (daysLeft > 5) return null;
        return (
          <GlassCard className="p-3" >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
              <div>
                <p className="text-xs font-bold text-amber-400">{daysLeft <= 0 ? "Alert expired" : "Alert expires soon"}</p>
                <p className="text-xs text-white/70">
                  {daysLeft <= 0 ? "By the date saved here, your TradingView alert has expired. Renew it in TradingView, then update the date." : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left. Renew it in TradingView.`}
                </p>
              </div>
            </div>
          </GlassCard>
        );
      })()}

      {/* Pipeline Status (auto-refreshes every 60s) */}
      <PipelineStatusCard onSignals={setSignals} />

      {/* Recent Signals */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-heading font-bold text-white/90">Recent Signals</h2>
          {signals?.length > 0 && (
            <Button onClick={clearLogs} size="sm" variant="ghost" className="min-h-11 text-white/70 hover:text-[#FF3131] text-xs">
              <Trash2 className="w-3 h-3 mr-1" /> Delete log
            </Button>
          )}
        </div>
        {signals == null ? (
          <p className="text-xs text-white/60 text-center py-6">Signals have not loaded.</p>
        ) : signals.length === 0 ? (
          <p className="text-xs text-white/60 text-center py-6">No signals received yet.</p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto no-scrollbar">
            {signals.map((s) => (
              <SignalDetailCard key={s.id} signal={s} />
            ))}
          </div>
        )}
      </GlassCard>

      {/* Alert Expiry Date Editor */}
      <GlassCard className="p-3">
        <Label htmlFor="tv-expiry" className="text-sm text-white">Alert expiry date</Label>
        <Input
          id="tv-expiry"
          type="date"
          value={settings.tv_alert_expires_at ? settings.tv_alert_expires_at.slice(0, 10) : ""}
          onChange={(e) => updateField("tv_alert_expires_at", e.target.value ? new Date(e.target.value).toISOString() : null)}
          className="bg-white/5 border-red-500/20 rounded-xl h-11 mt-1"
        />
        <p className="text-xs text-white/60 mt-2">A reminder only. Tap Save Settings below to keep the date.</p>
      </GlassCard>

      {/* 1. Webhook Setup */}
      <WebhookSetupCard
        settings={settings}
        onUpdateField={updateField}
        onSave={saveSettings}
        saving={saving}
        unsaved={unsaved}
        onRegenerateSecret={regenerateSecret}
      />

      {/* 2. Setup Checklist */}
      <SetupChecklist />

      {/* 3. Trading Hours */}
      <TradingHoursCard />

      {/* 4. Test Signal */}
      <TestSignalButton settings={settings} />

      {/* Execution Connection */}
      <ExecutionConnectionPanel connection={connection} onSaved={loadData} />
      </div>
    </div>
  );
}