import React from "react";
import { Crown } from "lucide-react";

export default function Logo({ size = 64, withText = false }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="relative flex items-center justify-center rounded-2xl hero-card"
        style={{ width: size, height: size }}
      >
        <Crown
          className="relative text-primary"
          style={{ width: size * 0.55, height: size * 0.55 }}
          strokeWidth={1.8}
        />
      </div>
      {withText && (
        <div className="text-center">
          <h1 className="font-display text-2xl font-black tracking-widest text-white">
            FLOUBA <span className="text-primary">ELITE</span>
          </h1>
          <p className="text-xs uppercase tracking-[0.35em] text-white/60">AI Trading Robot</p>
        </div>
      )}
    </div>
  );
}