import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Globe2 } from "lucide-react";

export default function NewsCard({ settings }) {
  const text = !settings
    ? "Your news filter setting has not loaded."
    : settings.news_filter !== false
      ? "The news filter is ON. New entries are refused when the MT5 feed flags high-impact news. If the feed sends no news data, nothing is blocked."
      : "The news filter is OFF. The bot can open trades during high-impact news.";
  return (
    <section className="gold-card p-4 flex flex-col">
      <div className="flex items-center gap-2">
        <Globe2 className="w-5 h-5 text-[#F5C542]" />
        <h2 className="font-semibold text-base text-white">News filter</h2>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-white/85">{text}</p>
      <Link to="/ai-analyst" className="mt-auto pt-2 min-h-[44px] flex items-center justify-between text-sm font-semibold text-[#F5C542]">
        Ask the AI Analyst <ChevronRight className="w-4 h-4" />
      </Link>
    </section>
  );
}
