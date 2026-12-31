import React, { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { setVisibleInterval } from "@/lib/visibleInterval";
import GlassCard from "@/components/GlassCard";
import { AlertTriangle, CheckCircle, XCircle, HelpCircle } from "lucide-react";
import LoadError from "@/components/trade/LoadError";
import { dateTime } from "@/components/trade/format";
import { mapStatus, statusColor, isAcceptedToday, isRejected as isRejectedStatus } from "@/lib/tradingViewStatus";

function isToday(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function isMarketHours() {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 6=Sat
  return day >= 1 && day <= 5; // Mon–Fri
}

function StatusBadge({ status }) {
  const mapped = status === "Simulated" ? "Test only" : status === "Error" ? "Error" : mapStatus(status);
  const cls = statusColor(status);
  return <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}`}>{mapped}</span>;
}

export default function PipelineStatusCard({ onSignals }) {
  const [signals, setSignals] = useState([]);
  const [bridgeStatus, setBridgeStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const [sigList, statusRes] = await Promise.all([
        base44.entities.TradingViewSignal.list("-created_date", 20),
        base44.functions.invoke("mt5Bridge", { action: "status" }).catch(() => null),
      ]);
      setSignals(sigList || []);
      if (onSignals) onSignals(sigList || []);
      setBridgeStatus(statusRes?.data || null);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true); // tried again on the next tick
    } finally {
      setLoading(false);
    }
  }, [onSignals]);

  useEffect(() => {
    fetchStatus();
    const cleanup = setVisibleInterval(fetchStatus, 60000);
    return cleanup;
  }, [fetchStatus]);

  const lastSignal = signals[0];
  const todaySignals = signals.filter(s => isToday(s.received_at || s.created_date));
  const todayReceived = todaySignals.length;
  const todayAccepted = todaySignals.filter(s => isAcceptedToday(s.status)).length;
  const todayRejected = todaySignals.filter(s => isRejectedStatus(s.status)).length;

  const last3 = signals.slice(0, 3);
  const last3Rejected = last3.length === 3 && last3.every(s => isRejectedStatus(s.status));

  const lastSignalDate = lastSignal?.received_at || lastSignal?.created_date;
  const noSignal24h = lastSignalDate ? (Date.now() - new Date(lastSignalDate).getTime()) > 24 * 60 * 60 * 1000 : signals.length === 0;
  const showAlert = !(loadFailed && signals.length === 0) && ((noSignal24h && isMarketHours()) || last3Rejected);

  const bridgeKnown = bridgeStatus != null;
  const bridgeConnected = bridgeStatus?.connected === true || bridgeStatus?.status === "connected";
  const eaVersion = bridgeStatus?.ea_version || bridgeStatus?.data?.ea_version || "—";

  const unknown = loadFailed && signals.length === 0;

  if (loading) {
    return (
      <GlassCard className="p-4">
        <div className="w-6 h-6 border-2 border-[#FF3131]/30 border-t-[#FF3131] rounded-full animate-spin motion-reduce:animate-none mx-auto" />
      </GlassCard>
    );
  }

  return (
    <GlassCard className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-heading font-bold text-white/90">Signal status</h2>
        <span className="text-xs text-white/60">updates every minute</span>
      </div>

      {loadFailed && <LoadError title="Signals did not load" message={signals.length ? "Showing the last values received." : ""} onRetry={fetchStatus} />}

      {/* Alert Banner */}
      {showAlert && (
        <div className="bg-[#FF3131]/10 border border-[#FF3131]/30 rounded-lg p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[#FF3131] mt-0.5 flex-shrink-0" />
          <div className="text-xs text-white/90">
            {noSignal24h && isMarketHours() && (
              <p>No signal received in the last 24 hours.</p>
            )}
            {last3Rejected && <p>The last 3 signals were all rejected. Check your alert configuration.</p>}
          </div>
        </div>
      )}

      {/* Last Signal */}
      <div className="bg-black/30 rounded-lg p-3 border border-white/5 space-y-1.5">
        <p className="text-xs text-white/60">Last Signal Received</p>
        {lastSignal ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-xs text-white/80 font-bold">{lastSignal.symbol || "—"}</span>
              <StatusBadge status={lastSignal.status} />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-white/70">
              <span>{lastSignal.action || "—"}</span>
              <span>{dateTime(lastSignalDate)}</span>
            </div>
            {lastSignal.message && (
              <p className="text-xs text-white/60 break-words">{lastSignal.message}</p>
            )}
          </>
        ) : (
          <p className="text-xs text-white/60">{loadFailed ? "Unknown" : "No signals received yet."}</p>
        )}
      </div>

      {/* Today's Stats */}
      <p className="text-xs text-white/60">Today, among the latest 20 signals. Accepted does not mean a trade opened.</p>
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-black/30 rounded-lg p-2.5 border border-white/5 text-center">
          <p className="text-xs text-white/60">Received</p>
          <p className="text-lg font-bold text-white/80">{unknown ? "--" : todayReceived}</p>
        </div>
        <div className="bg-black/30 rounded-lg p-2.5 border border-white/5 text-center">
          <p className="text-xs text-white/60">Accepted</p>
          <p className="text-lg font-bold text-[#F5C542]">{unknown ? "--" : todayAccepted}</p>
        </div>
        <div className="bg-black/30 rounded-lg p-2.5 border border-white/5 text-center">
          <p className="text-xs text-white/60">Rejected</p>
          <p className="text-lg font-bold text-[#FF3131]">{unknown ? "--" : todayRejected}</p>
        </div>
      </div>

      {/* MT5 Bridge */}
      <div className="bg-black/30 rounded-lg p-3 border border-white/5 space-y-1.5">
        <p className="text-xs text-white/60">MT5 connection</p>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {!bridgeKnown ? (
              <HelpCircle className="w-4 h-4 text-white/60" />
            ) : bridgeConnected ? (
              <CheckCircle className="w-4 h-4 text-green-400" />
            ) : (
              <XCircle className="w-4 h-4 text-[#FF3131]" />
            )}
            <span className="text-xs text-white/80 font-bold">
              {!bridgeKnown ? "Unknown" : bridgeConnected ? "Connected" : "Not connected"}
            </span>
          </div>
          <div className="text-xs text-white/70">
            <span>EA version: </span>
            <span className="font-mono">{eaVersion}</span>
          </div>
        </div>
      </div>
    </GlassCard>
  );
}