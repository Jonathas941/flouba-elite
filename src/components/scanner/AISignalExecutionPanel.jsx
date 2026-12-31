import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Zap, Check, X, TrendingUp, TrendingDown, RefreshCw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useToast } from "@/components/ui/use-toast";
import useTradeConfirm from "@/components/trade/useTradeConfirm";
import LoadError from "@/components/trade/LoadError";
import { price } from "@/components/trade/format";

const STATUS_LABELS = {
  WAITING_FOR_ENTRY: "Waiting for your decision",
  CONFIRMED: "Order confirmed",
  EXECUTED: "Executed",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

const STATUS_COLORS = {
  WAITING_FOR_ENTRY: "text-amber-400",
  CONFIRMED: "text-blue-400",
  EXECUTED: "text-[#F5C542]",
  EXPIRED: "text-white/40",
  CANCELLED: "text-red-400",
};

export default function AISignalExecutionPanel() {
  const { toast } = useToast();
  const [confirmTrade, confirmDialog] = useTradeConfirm();
  const [signals, setSignals] = useState([]);
  const [saSettings, setSaSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sigRes, saRes] = await Promise.all([
        base44.entities.FloubaSignal.filter(
          { status: { $in: ["WAITING_FOR_ENTRY", "CONFIRMED"] } },
          "-created_date", 20
        ),
        base44.entities.SignalAssistantSettings.filter({}, "-created_date", 1),
      ]);
      setSignals(sigRes || []);
      setSaSettings(saRes?.[0] || null);
      setLoadError("");
    } catch (e) {
      setLoadError(e?.message || "No reply from the server.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const poll = setInterval(load, 60000);
    return () => clearInterval(poll);
  }, [load]);

  const handleExecute = async (s) => {
    const signalId = s.id;
    const sure = await confirmTrade({
      title: "Send this real order?",
      description: `${s.direction} ${s.symbol}, ${s.lot_size ?? "--"} lot, stop loss ${price(s.stop_loss)}, take profit ${price(s.take_profit)}. This uses real money.`,
      confirmLabel: "Send order",
    });
    if (!sure) return;
    setActing(true);
    try {
      const res = await base44.functions.invoke("floubaSignalExecute", {
        signal_id: signalId,
        action: "execute",
      });
      const r = res?.data;
      if (r?.ok) {
        toast({ title: "Trade Executed", description: `Ticket: ${r.ticket}`, duration: 4000 });
      } else {
        toast({ title: "Execution Failed", description: r?.error || "MT5 rejected the order.", variant: "destructive", duration: 5000 });
      }
      await load();
    } catch (e) {
      toast({ title: "Execute failed", description: e.message, variant: "destructive" });
    }
    setActing(false);
  };

  const handleCancel = async (signalId, ticket = null) => {
    if (ticket && !(await confirmTrade({
      title: "Cancel this signal in the app only?",
      description: `Ticket ${ticket} was already sent to MT5. This marks the signal as cancelled here, but the order or trade stays in MT5. Remove or close it in MT5 yourself.`,
      confirmLabel: "Mark as cancelled",
    }))) return;
    setActing(true);
    try {
      await base44.functions.invoke("floubaSignalExecute", {
        signal_id: signalId,
        action: "cancel",
      });
      toast({ title: "Signal Cancelled", duration: 2000 });
      await load();
    } catch (e) {
      toast({ title: "Cancel failed", description: e.message, variant: "destructive" });
    }
    setActing(false);
  };

  const handleToggleAuto = async () => {
    if (!saSettings) return;
    const newAuto = !saSettings.auto_trading_enabled;
    const newMode = newAuto ? "full_auto" : "signal_only";
    if (newAuto && !(await confirmTrade({
      title: "Turn on automatic orders?",
      description: "Signals that reach your score limit can then open real trades without asking you.",
      confirmLabel: "Turn on",
    }))) return;
    try {
      const updated = await base44.entities.SignalAssistantSettings.update(saSettings.id, {
        auto_trading_enabled: newAuto,
        execution_mode: newMode,
      });
      setSaSettings(updated);
      toast({
        title: newAuto ? "Auto Mode Enabled" : "Manual Mode Enabled",
        description: newAuto ? "AI signals will auto-execute when score meets threshold." : "You approve each trade before it's sent.",
        duration: 3000,
      });
    } catch (e) {
      toast({ title: "Toggle failed", description: e.message, variant: "destructive" });
    }
  };

  const autoEnabled = saSettings?.auto_trading_enabled;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-6">
        <div className="w-5 h-5 border-2 border-primary/25 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {confirmDialog}
      {/* Header + Auto toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="text-xs font-heading font-bold tracking-wider text-white uppercase">Signals to approve</h2>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!!autoEnabled}
          aria-label="Send signal trades automatically"
          disabled={!saSettings}
          onClick={handleToggleAuto}
          className="shrink-0 min-h-11 px-3 rounded-lg text-[11px] disabled:opacity-50 font-mono font-bold tracking-wider transition-all"
          style={{
            background: autoEnabled ? "rgba(244,96,111,0.10)" : "rgba(245,197,66,0.06)",
            color: autoEnabled ? "#F4606F" : "#F5C542",
            border: `1.5px solid ${autoEnabled ? "rgba(244,96,111,0.5)" : "rgba(245,197,66,0.4)"}`,
          }}
        >
          <Zap className={`w-3 h-3 inline mr-1 ${autoEnabled ? "fill-current" : ""}`} />
          {!saSettings ? "MODE UNKNOWN" : autoEnabled ? "AUTO IS ON" : "AUTO IS OFF"}
        </button>
      </div>

      {/* Status bar */}
      <div className="rounded-xl p-2.5 flex items-center justify-between"
        style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${!saSettings ? "bg-white/30" : autoEnabled ? "bg-[#F4606F] animate-pulse motion-reduce:animate-none" : "bg-amber-400"}`} />
          <span className="text-xs text-white/70">
            {!saSettings
              ? "Signal settings are not loaded, so the mode is not known."
              : autoEnabled ? "Signals can send real orders without asking you." : "You approve each signal before an order is sent."}
          </span>
        </div>
        <button type="button" onClick={load} aria-label="Refresh signals" className="w-11 h-11 -my-2.5 -mr-2.5 shrink-0 flex items-center justify-center">
          <RefreshCw className="w-4 h-4 text-white/70" aria-hidden="true" />
        </button>
      </div>

      {loadError && (
        <LoadError
          title={signals.length ? "Signals could not be refreshed" : "Signals could not be loaded"}
          message={signals.length ? `The list below may be out of date. ${loadError}` : loadError}
          onRetry={load}
        />
      )}

      {/* Signal list */}
      {signals.length === 0 ? loadError ? null : (
        <div className="rounded-xl p-6 text-center"
          style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <p className="text-sm text-white/70">No signal is waiting</p>
          <p className="text-xs text-white/50 mt-1">New signals appear here with their entry, stop-loss and take-profit.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {signals.map((s, i) => {
            const isBuy = s.direction === "BUY";
            const color = isBuy ? "#3BE477" : "#F4606F";
            return (
              <motion.div key={s.id || i}
                initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.2) }}
                className="rounded-xl p-3"
                style={{ background: "rgba(255,255,255,0.02)", border: `1px solid ${color}25` }}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ background: `${color}12`, border: `1px solid ${color}30` }}>
                      {isBuy ? <TrendingUp className="w-3.5 h-3.5" style={{ color }} /> : <TrendingDown className="w-3.5 h-3.5" style={{ color }} />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-heading font-bold text-white">{s.symbol}</span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded font-heading tracking-wider"
                          style={{ background: `${color}12`, color }}>{s.direction}</span>
                      </div>
                      <span className={`text-[11px] font-mono font-bold ${STATUS_COLORS[s.status] || "text-white/60"}`}>{STATUS_LABELS[s.status] || s.status}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-mono text-white/40">Score</p>
                    <p className="text-sm font-mono font-bold text-amber-400">{s.confidence_score ?? "--"}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-mono mb-2">
                  <div><span className="text-white/60">Entry</span> <span className="text-white">{price(s.entry_price)}</span></div>
                  <div><span className="text-white/60">Lot</span> <span className="text-white">{s.lot_size ?? "--"}</span></div>
                  <div><span className="text-white/60">SL</span> <span className="text-[#F4606F]">{price(s.stop_loss)}</span></div>
                  <div><span className="text-white/60">TP</span> <span className="text-[#3BE477]">{price(s.take_profit)}</span></div>
                </div>

                {s.strategy_name && (
                  <p className="text-[11px] font-mono text-white/50 mb-2">Strategy: {s.strategy_name}</p>
                )}

                {s.status === "WAITING_FOR_ENTRY" && (
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => handleExecute(s)}
                      disabled={acting}
                      className="flex-1 min-h-11 rounded-md text-[11px] font-mono font-bold disabled:opacity-50 bg-[#F5C542]/10 text-[#F5C542] border border-[#F5C542]/30 hover:bg-[#F5C542]/20 transition-all flex items-center justify-center gap-1"
                    >
                      <Check className="w-3 h-3" aria-hidden="true" /> SEND ORDER
                    </button>
                    <button
                      onClick={() => handleCancel(s.id)}
                      disabled={acting}
                      className="flex-1 min-h-11 rounded-md text-[11px] font-mono font-bold disabled:opacity-50 bg-[#F4606F]/10 text-[#F4606F] border border-[#F4606F]/30 hover:bg-[#F4606F]/20 transition-all flex items-center justify-center gap-1"
                    >
                      <X className="w-3 h-3" aria-hidden="true" /> CANCEL SIGNAL
                    </button>
                  </div>
                )}

                {s.status === "CONFIRMED" && s.ticket_id && (
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-blue-400">Ticket: {s.ticket_id}</span>
                    <button
                      onClick={() => handleCancel(s.id, s.ticket_id)}
                      disabled={acting}
                      className="min-h-11 px-4 rounded-md text-[11px] font-bold disabled:opacity-50 bg-red-500/10 text-red-400 border border-red-500/30"
                    >
                      CANCEL
                    </button>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Safety notice */}
      <div className="p-2.5 rounded-xl border border-amber-500/20 bg-amber-500/5">
        <p className="text-xs text-amber-400 leading-relaxed">
          Send Order places a real trade in MT5 after you confirm.
        </p>
      </div>
    </div>
  );
}