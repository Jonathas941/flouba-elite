import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, HelpCircle } from "lucide-react";

const FAQ_ITEMS = [
  {
    q: "How do I start trading with Flouba Elite?",
    a: "Connect your MT5 account via the Connect MT5 page, then start the robot from the dashboard. The Start Robot screen lets you choose your strategy, lot size, risk, and all execution settings before launch.",
  },
  {
    q: "What is the Trade Decision Engine?",
    a: "It scores each signal from 0 to 100 using trend, market structure, trend strength, momentum, volatility, key price levels, spread, session and news. It answers TRADE or NO_TRADE. A high score does not mean the trade will win.",
  },
  {
    q: "Why does the robot sometimes refuse to trade?",
    a: "Common reasons: the score is too low, the spread is too wide, news is close, a daily limit is reached, or the smallest order (0.01 lot) would risk more than the limit. The trading server refuses any app order that risks more than 2% of your balance.",
  },
  {
    q: "What is Danger Mode (HFT)?",
    a: "A very risky mode. Its own trading engine in the app is retired, and normal AI trades pause while it is on. But the switch can still make the app start the robot with no stop loss and no daily loss limit. Keep it off unless you accept losing the balance.",
  },
  {
    q: "How does the Dynamic Daily Target work?",
    a: "You set three profit targets. After Target 1 and Target 2 the app lowers its risk by the percentage you choose. At the final target or the loss stop, it opens no new trades and stops the robot. The check runs about every 5 minutes.",
  },
  {
    q: "Can the bot trade multiple pairs at once?",
    a: "Yes, with 'Let the app choose several pairs' in the Start Robot screen. More pairs means more trades can lose at the same time.",
  },
  {
    q: "What is the LSR-3R Scanner?",
    a: "A specialized module that detects Liquidity Sweep, CHOCH (Change of Character), and Fair Value Gap setups on M1/M5 charts with a fixed 1:3 risk-reward ratio. Access it from the dashboard.",
  },
  {
    q: "Does the bot ever increase lot size after a loss?",
    a: "The app's AI engine does not. But some strategies have recovery trades with a lot multiplier, and those can be bigger than the losing trade if you set the multiplier above 1. Win Compounding raises the lot after wins.",
  },
  {
    q: "What happens if I lose connection to MT5?",
    a: "The dashboard auto-reconnects after consecutive heartbeat failures. A RECONNECTING banner appears while the link is being restored, and a toast confirms when the connection is back.",
  },
  {
    q: "How do I get a subscription / serial key?",
    a: "Subscriptions are activated via serial keys (Starter, Pro, Elite). Redeem a key on the /redeem page. Only admins can generate new keys from the Admin panel.",
  },
  {
    q: "Where can I see my full trade history?",
    a: "Open the Trade Journal from the dashboard — it shows every closed trade with date, time, pair, direction, and P&L. Detailed statistics are on the Statistics page.",
  },
  {
    q: "What are all the available strategies?",
    a: "The Start Robot list includes Swing Trend Pullback, SMC Liquidity Sweep, EMA Trend Progressive Recovery, Hybrid Confluence, NQ London Kill Zone, Market Structure BOS Retest, Orderflow Opening Range, Gold Morning Range, Gold Daily Breakout, and Hedge Scalper and others. Auto (AI Select) lets the app choose one from the current market.",
  },
];

export default function FAQ() {
  const [openIdx, setOpenIdx] = useState(null);

  return (
    <div className="hud-clip" style={{ background: "rgba(245,197,66,0.04)", border: "1px solid rgba(245,197,66,0.18)", backdropFilter: "blur(12px)" }}>
      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#F5C542]/10">
        <div className="w-10 h-10 hud-clip-sm flex items-center justify-center shrink-0"
          style={{ background: "rgba(245,197,66,0.1)", border: "1px solid rgba(245,197,66,0.3)" }}>
          <HelpCircle className="w-5 h-5" style={{ color: "#F5C542" }} />
        </div>
        <div className="flex-1">
          <p className="font-mono font-bold text-sm text-white tracking-[0.1em]">FAQ</p>
          <p className="text-[11px] font-mono text-white/75">Tap a question to read the answer</p>
        </div>
      </div>

      <div className="divide-y divide-[#F5C542]/8">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={idx}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full min-h-[48px] flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5C542]/5"
              >
                <span className="text-sm text-white/90 leading-snug">{item.q}</span>
                <motion.div animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.2 }} className="shrink-0">
                  <ChevronDown className="w-3.5 h-3.5 text-[#F5C542]/60" />
                </motion.div>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <p className="px-4 pb-3 text-xs text-white/80 leading-relaxed">{item.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}