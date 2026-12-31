import React from "react";
import { cn } from "@/lib/utils";

const STATUS_COLORS = {
  "Waiting for anchor":       { bg: "rgba(245,197,66,0.10)", border: "rgba(245,197,66,0.30)", text: "#F5C542" },
  "Waiting for sweep":        { bg: "rgba(245,197,66,0.10)", border: "rgba(245,197,66,0.30)", text: "#F5C542" },
  "Sweep detected":           { bg: "rgba(124,196,232,0.10)",  border: "rgba(124,196,232,0.30)",  text: "#7CC4E8" },
  "Waiting for CHOCH":        { bg: "rgba(124,196,232,0.10)",  border: "rgba(124,196,232,0.30)",  text: "#7CC4E8" },
  "CHOCH confirmed":          { bg: "rgba(124,196,232,0.15)",  border: "rgba(124,196,232,0.35)",  text: "#7CC4E8" },
  "FVG detected":             { bg: "rgba(183,156,240,0.12)", border: "rgba(183,156,240,0.35)", text: "#B79CF0" },
  "Pending retest":           { bg: "rgba(183,156,240,0.12)", border: "rgba(183,156,240,0.35)", text: "#B79CF0" },
  "Entry signal ready":       { bg: "rgba(245,197,66,0.12)",   border: "rgba(245,197,66,0.35)",   text: "#F5C542" },
  "Setup invalidated":        { bg: "rgba(244,96,111,0.12)",  border: "rgba(244,96,111,0.35)",  text: "#F4606F" },
  "Session completed":        { bg: "rgba(255,255,255,0.06)",border: "rgba(255,255,255,0.15)", text: "#999" },
  "Market feed disconnected": { bg: "rgba(244,96,111,0.12)",  border: "rgba(244,96,111,0.35)",  text: "#F4606F" },
};

export default function SetupStatusBadge({ status, direction, size = "md" }) {
  const colors = STATUS_COLORS[status] || STATUS_COLORS["Waiting for anchor"];
  const padding = size === "sm" ? "px-2 py-1" : "px-3 py-1.5";

  return (
    <div className="inline-flex items-center gap-2">
      <span className={cn("rounded-full font-heading font-bold tracking-wider uppercase", padding)}
        style={{ background: colors.bg, border: `1px solid ${colors.border}`, color: colors.text, fontSize: size === "sm" ? "9px" : "10px" }}>
        {status}
      </span>
      {direction && (status === "Entry signal ready" || status === "FVG detected") && (
        <span className={cn("rounded-full px-2.5 py-1 font-heading font-black tracking-wider", padding)}
          style={{
            background: direction === "BUY" ? "rgba(245,197,66,0.15)" : "rgba(244,96,111,0.15)",
            border: `1px solid ${direction === "BUY" ? "rgba(245,197,66,0.40)" : "rgba(244,96,111,0.40)"}`,
            color: direction === "BUY" ? "#F5C542" : "#F4606F",
            fontSize: size === "sm" ? "9px" : "10px",
          }}>
          {direction}
        </span>
      )}
    </div>
  );
}