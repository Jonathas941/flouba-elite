import React, { useEffect, useState } from "react";
import { AlertTriangle, Clock, Newspaper } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { getCurrentSession, isSessionAllowed } from "@/lib/marketAnalysis";

const SESSION_OPTIONS = ["All Sessions", "London", "New York", "London+NY", "Asian"];

// Rough guesses by day of the month (hours UTC). This is NOT a live economic calendar,
// so the screen must present a match as "possible", never as a fact or a block.
const NEWS_WINDOWS = [
  { name: "NFP",  dayOfMonth: [1, 8, 15, 22], utcHour: 12, duration: 60 }, // Friday ~12:30 UTC
  { name: "CPI",  dayOfMonth: [10, 11, 12],    utcHour: 12, duration: 60 },
  { name: "FOMC", dayOfMonth: [15, 16],         utcHour: 18, duration: 60 },
];

function isNearNews() {
  const now = new Date();
  const dom = now.getDate();
  const utcH = now.getUTCHours();
  const utcM = now.getUTCMinutes();
  const minuteOfDay = utcH * 60 + utcM;
  for (const nw of NEWS_WINDOWS) {
    if (nw.dayOfMonth.includes(dom)) {
      const start = nw.utcHour * 60 - 30;
      const end   = nw.utcHour * 60 + nw.duration + 30;
      if (minuteOfDay >= start && minuteOfDay <= end) return nw.name;
    }
  }
  return null;
}

export default function SessionNewsFilter({ onFilterChange }) {
  const [selectedSession, setSelectedSession] = useState("All Sessions");
  const [newsFilter, setNewsFilter] = useState(true);
  const [currentSession, setCurrentSession] = useState(getCurrentSession());
  const [newsEvent, setNewsEvent] = useState(null);
  const [settingsId, setSettingsId] = useState(null);
  const [settingsChecked, setSettingsChecked] = useState(false);
  const [saveError, setSaveError] = useState(false);

  // Update session every minute
  useEffect(() => {
    const tick = () => {
      setCurrentSession(getCurrentSession());
      setNewsEvent(isNearNews());
    };
    tick();
    const interval = setInterval(tick, 60000);
    return () => clearInterval(interval);
  }, []);

  // Persist session preference to BotSettings
  useEffect(() => {
    (async () => {
      const list = await base44.entities.BotSettings.list('-created_date', 1).catch(() => []);
      if (list[0]) {
        const s = list[0];
        setSettingsId(s.id);
        setSelectedSession(
          s.london_session && s.new_york_session ? "London+NY"
          : s.london_session ? "London"
          : s.new_york_session ? "New York"
          : "All Sessions"
        );
        setNewsFilter(s.news_filter ?? true);
      }
      setSettingsChecked(true);
    })();
  }, []);

  useEffect(() => {
    const sessionOk = isSessionAllowed(
      selectedSession === "All Sessions" ? "All" : selectedSession,
      currentSession
    );
    const newsBlocked = newsFilter && !!newsEvent;
    onFilterChange?.({ sessionAllowed: sessionOk, newsBlocked, newsEvent, currentSession });
  }, [selectedSession, newsFilter, newsEvent, currentSession]);

  const saveSession = async (val) => {
    setSelectedSession(val);
    setSaveError(false);
    if (settingsId) {
      try {
        await base44.entities.BotSettings.update(settingsId, {
          london_session: val === "London" || val === "London+NY" || val === "All Sessions",
          new_york_session: val === "New York" || val === "London+NY" || val === "All Sessions",
          news_filter: newsFilter,
        });
      } catch { setSaveError(true); }
    }
  };

  const toggleNews = async () => {
    const next = !newsFilter;
    setNewsFilter(next);
    setSaveError(false);
    if (settingsId) {
      try { await base44.entities.BotSettings.update(settingsId, { news_filter: next }); } catch { setSaveError(true); }
    }
  };

  return (
    <div className="space-y-3">
      {/* Session selector */}
      <div>
        <h2 className="text-[11px] uppercase tracking-widest text-white/60 font-heading mb-1 flex items-center gap-1">
          <Clock className="w-3 h-3" aria-hidden="true" /> Session preference
        </h2>
        <p className="text-xs text-white/60 mb-2">
          Saved as your preference. The Trade Decision Engine does not read the London and New York choice, so it can trade outside it.
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Session preference">
          {SESSION_OPTIONS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={selectedSession === s}
              onClick={() => saveSession(s)}
              className={`min-h-11 px-3 rounded-xl font-heading font-bold text-[11px] uppercase tracking-wide transition-all ${
                selectedSession === s
                  ? "bg-primary/20 text-primary border border-primary/40"
                  : "text-white/60 border border-white/8 bg-white/3"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 mt-2">
          <div className={`w-1.5 h-1.5 rounded-full ${currentSession === "Closed" ? "bg-red-400" : "bg-green-400"}`} />
          <span className="text-xs text-white/60">Now, by the clock: <span className="text-white/90">{currentSession}</span></span>
        </div>
      </div>

      {/* News filter */}
      <div className="flex items-center justify-between px-3 py-3 rounded-xl"
        style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-2">
          <Newspaper className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-heading font-bold text-xs text-white">News filter {newsFilter ? "on" : "off"}</p>
            <p className="text-xs text-white/60">Asks the engine to avoid high-impact news</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={newsFilter}
          aria-label="News filter"
          onClick={toggleNews}
          className="w-12 h-11 -my-2 shrink-0 flex items-center justify-center"
        >
          <span className={`block w-10 h-[22px] rounded-full transition-all relative ${newsFilter ? "bg-primary" : "bg-white/20"}`}>
            <span className={`absolute top-[3px] w-4 h-4 rounded-full bg-white shadow transition-all ${newsFilter ? "left-5" : "left-0.5"}`} />
          </span>
        </button>
      </div>

      {settingsChecked && !settingsId && (
        <p role="alert" className="text-xs text-[#F5C542]">Your settings could not be loaded. These choices are defaults and changes here will not be saved.</p>
      )}
      {saveError && <p role="alert" className="text-xs text-red-400">Your last change was not saved. Reload the page and try again.</p>}

      {newsEvent && newsFilter && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <p className="text-xs text-amber-400">{newsEvent} news is possible around this time. This is an estimate from the date, not a live calendar, and it does not block trading by itself.</p>
        </div>
      )}
    </div>
  );
}