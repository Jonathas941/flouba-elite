import React, { useState } from "react";

const TIMEFRAMES = [
  { l: "M1", v: "1" }, { l: "M5", v: "5" }, { l: "M15", v: "15" }, { l: "M30", v: "30" },
  { l: "H1", v: "60" }, { l: "H4", v: "240" }, { l: "D1", v: "D" },
];

// MT5 symbol -> TradingView symbol for the embedded chart (no backend calls).
function TV_SYMBOL(sym) {
  const s = String(sym || "XAUUSD").toUpperCase().replace(/[MS]$/, "");
  if (s.startsWith("XAU")) return "OANDA:XAUUSD";
  if (s.startsWith("XAG")) return "OANDA:XAGUSD";
  if (/^(NAS|USTEC|US100|NDX)/.test(s)) return "OANDA:NAS100USD";
  if (/^(US30|DJ30|WS30)/.test(s)) return "OANDA:US30USD";
  if (/^(US500|SPX)/.test(s)) return "OANDA:SPX500USD";
  if (s.startsWith("BTC")) return "BITSTAMP:BTCUSD";
  if (s.startsWith("ETH")) return "BITSTAMP:ETHUSD";
  if (/^[A-Z]{6}$/.test(s)) return "FX:" + s;
  return "OANDA:XAUUSD";
}

export default function ChartCard({ pair, pairMeta, strategy }) {
  const [tf, setTf] = useState("60");
  const tvSymbol = TV_SYMBOL(pair);
  return (
    <section className="gold-card p-3 sm:p-4 flex flex-col min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="coin" aria-hidden>{String(pair).slice(0, 3)}</span>
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-white">{pair}</h2>
            <p className="text-white/75 text-xs">{pairMeta.label}</p>
          </div>
        </div>
        <div className="grid grid-cols-7 w-full sm:w-auto sm:gap-1" role="group" aria-label="Chart timeframe">
          {TIMEFRAMES.map((t) => (
            <button key={t.v} type="button" onClick={() => setTf(t.v)} aria-pressed={tf === t.v}
              className={`h-11 sm:px-3 rounded-lg text-[13px] font-semibold transition-colors ${tf === t.v ? "bg-primary/15 text-primary" : "text-white/65 hover:text-white"}`}>
              {t.l}
            </button>
          ))}
        </div>
      </div>
      <div className="relative rounded-xl overflow-hidden flex-1 min-h-[280px] lg:min-h-[360px]" style={{ border: "1px solid rgba(255,236,200,0.08)" }}>
        <iframe
          key={`${tvSymbol}-${tf}`}
          title={`${pair} chart`}
          src={`https://s.tradingview.com/widgetembed/?symbol=${encodeURIComponent(tvSymbol)}&interval=${tf}&theme=dark&style=1&hide_top_toolbar=1&hide_side_toolbar=1&saveimage=0&toolbarbg=0B0809&withdateranges=0&locale=en&timezone=America%2FNew_York`}
          className="absolute inset-0 w-full h-full"
          loading="lazy"
        />
      </div>
      <p className="mt-2 text-xs text-white/75 leading-snug">
        Reference chart: {tvSymbol.split(":")[0]} via TradingView. Trades use your broker&apos;s MT5 price, which can differ.
      </p>
      {strategy && <p className="mt-1.5 text-sm text-white/85">Strategy: <span className="font-semibold text-[#FFE29A]">{strategy}</span></p>}
    </section>
  );
}
