import React from "react";
import { mapStatus, statusColor } from "@/lib/tradingViewStatus";
import { dateTime } from "@/components/trade/format";

function LegRow({ leg, label, fallbackTp }) {
  const status = leg?.status || "pending";
  const isOpen = status === "opened" || status === "open";
  const isFailed = status === "failed";
  const isSimulated = status === "simulated";

  const color = isOpen ? "#F5C542" : isFailed ? "#FF6B6B" : isSimulated ? "#FFCC42" : "#B3B3B3";
  const text = !leg ? "No order" : status === "pending" ? "Pending" : isSimulated ? "Test only" : status;

  return (
    <div className="px-2.5 py-2 rounded text-xs space-y-1" style={{ background: `${color}08`, border: `1px solid ${color}30` }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-white/80">{label}: <span className="font-mono">{leg?.tp ?? fallbackTp ?? "--"}</span></span>
        <span className="font-bold capitalize" style={{ color }}>{text}</span>
      </div>
      {leg && (
        <p className="text-white/60 font-mono break-all">
          Lot {leg.lot != null ? Number(leg.lot).toFixed(2) : "--"}{leg.order_id ? ` · Ticket ${leg.order_id}` : ""}
        </p>
      )}
      {isFailed && leg?.error && <p className="text-[#FF6B6B] break-words">{leg.error}</p>}
    </div>
  );
}

export default function SignalDetailCard({ signal }) {
  if (!signal) return null;

  const mappedStatus = mapStatus(signal.status);
  // The shared mapping calls a simulated signal "Accepted". Say plainly that it was a test.
  const statusText = signal.status === "Simulated" ? "Test only" : signal.status === "Error" ? "Error" : mappedStatus;
  const cls = statusColor(signal.status);
  const legs = Array.isArray(signal.legs) ? signal.legs : [];
  const legByLabel = (label) => legs.find((l) => l.label === label);

  return (
    <div className="bg-black/30 rounded-lg p-3 border border-white/10 text-xs space-y-2">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-white font-bold">{signal.action || "--"} {signal.symbol || "--"}</p>
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}`}>{statusText}</span>
      </div>
      <p className="text-white/60">{dateTime(signal.received_at)}</p>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-white/60">
        <span>Entry <span className="text-white/90 font-semibold">{signal.price ?? "--"}</span></span>
        <span>Stop loss <span className="text-white/90 font-semibold">{signal.sl ?? "--"}</span></span>
        {signal.total_lot != null && (
          <span>Total lot <span className="text-white/90 font-semibold">{Number(signal.total_lot).toFixed(2)}</span></span>
        )}
      </div>

      <div className="space-y-1.5">
        <LegRow label="TP1" leg={legByLabel("TP1")} fallbackTp={signal.tp1} />
        <LegRow label="TP2" leg={legByLabel("TP2")} fallbackTp={signal.tp2} />
        <LegRow label="TP3" leg={legByLabel("TP3")} fallbackTp={signal.tp3} />
      </div>

      {(signal.rejection_reason || signal.message) && (
        <p className={`break-words ${mappedStatus === "Rejected" ? "text-orange-400" : "text-white/60"}`}>
          {signal.rejection_reason || signal.message}
        </p>
      )}
    </div>
  );
}
