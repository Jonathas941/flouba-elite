import React from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Home as HomeIcon, CandlestickChart, BarChart3, Globe2, Settings, ShieldCheck, Info, Radar, Wallet, Crown,
} from "lucide-react";
import { cn } from "@/lib/utils";

// Desktop sidebar — mirrors the FLOUBA ELITE angelic dashboard design.
const SIDE_NAV = [
  { to: "/",            label: "Dashboard",     icon: HomeIcon },
  { to: "/strategy",    label: "Trading",       icon: CandlestickChart },
  { to: "/statistics",  label: "Analytics",     icon: BarChart3 },
  { to: "/ai-analyst",  label: "News Watch AI", icon: Globe2 },
  { to: "/settings",    label: "Settings",      icon: Settings },
  { to: "/risk",        label: "Risk Manager",  icon: ShieldCheck },
  { to: "/account",     label: "About",         icon: Info },
];

// Mobile bottom bar.
const NAV = [
  { to: "/",            label: "Dashboard",  icon: HomeIcon },
  { to: "/ai-scanner",  label: "Scanner",    icon: Radar },
  { to: "/statistics",  label: "Analytics",  icon: BarChart3 },
  { to: "/settings",    label: "Settings",   icon: Settings },
  { to: "/account",     label: "Account",    icon: Wallet },
];

function LotusMark({ className = "" }) {
  return (
    <svg viewBox="0 0 64 40" className={className} fill="none" stroke="url(#lg)" strokeWidth="2" aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF3C4" /><stop offset=".5" stopColor="#F5C542" /><stop offset="1" stopColor="#B8860B" />
        </linearGradient>
      </defs>
      <path d="M32 4c6 7 6 18 0 30-6-12-6-23 0-30z" />
      <path d="M32 34C24 30 16 22 14 12c9 2 15 9 18 22z" />
      <path d="M32 34c8-4 16-12 18-22-9 2-15 9-18 22z" />
      <path d="M32 36C20 36 8 30 3 21c11-1 20 5 29 15z" />
      <path d="M32 36c12 0 24-6 29-15-11-1-20 5-29 15z" />
    </svg>
  );
}

function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-[232px] z-40 p-3">
      <div className="gold-card flex-1 flex flex-col py-5 px-3 overflow-y-auto no-scrollbar">
        <button onClick={() => navigate("/")} className="flex flex-col items-center mb-6">
          <Crown className="w-8 h-8 text-[#F5C542]" style={{ filter: "drop-shadow(0 0 8px rgba(245,197,66,0.6))" }} />
          <span className="gold-text font-heading font-black text-[26px] leading-none tracking-wide">FLOUBA</span>
          <span className="font-heading text-[#F5C542] text-sm tracking-[0.5em] mt-1">ELITE</span>
        </button>
        <nav className="flex flex-col gap-1.5">
          {SIDE_NAV.map((item) => {
            const active = location.pathname === item.to;
            return (
              <button
                key={item.to}
                onClick={() => navigate(item.to)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all font-semibold text-[14px]",
                  active ? "text-[#FFE29A]" : "text-white/85 hover:text-[#FFE29A] hover:bg-white/5"
                )}
                style={active ? {
                  background: "linear-gradient(180deg, rgba(245,197,66,0.30), rgba(184,134,11,0.18))",
                  border: "1.5px solid rgba(245,197,66,0.85)",
                  boxShadow: "0 0 16px rgba(245,197,66,0.35), inset 0 1px 0 rgba(255,243,196,0.35)",
                } : { border: "1.5px solid transparent" }}
              >
                <item.icon className="w-5 h-5 text-[#F5C542] flex-shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="mt-auto pt-6 flex flex-col items-center text-center">
          <LotusMark className="w-16 h-10" />
          <span className="font-heading font-bold text-[#F5C542] text-sm tracking-wide mt-1">FLOUBA ELITE</span>
          <span className="text-[11px] text-white/60">v4.6</span>
        </div>
      </div>
    </aside>
  );
}

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [navHidden, setNavHidden] = React.useState(false);
  const isDashboard = location.pathname === "/";

  React.useEffect(() => {
    let lastScrollY = window.scrollY;
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentY = window.scrollY;
          const delta = currentY - lastScrollY;
          if (delta > 4 && currentY > 80) setNavHidden(true);
          else if (delta < -4) setNavHidden(false);
          lastScrollY = currentY;
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div className="min-h-screen relative">
      <Sidebar />

      <main
        className={cn(
          "relative mx-auto lg:ml-[232px] pb-[calc(84px+env(safe-area-inset-bottom))] lg:pb-6",
          isDashboard ? "w-full" : "max-w-md lg:max-w-3xl lg:mx-auto lg:pl-[232px] lg:ml-0"
        )}
      >
        <Outlet />
      </main>

      {/* Mobile bottom bar */}
      <nav
        className={cn(
          "lg:hidden fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-50 px-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-transform duration-300 ease-out",
          navHidden && "translate-y-[calc(100%+env(safe-area-inset-bottom)+0.75rem)]"
        )}
      >
        <div
          className="flex items-stretch justify-between gap-0.5 py-1.5 px-1"
          style={{
            background: "linear-gradient(180deg, rgba(40,10,10,0.97), rgba(8,3,4,0.98))",
            backdropFilter: "blur(20px)",
            border: "1.5px solid rgba(245,197,66,0.55)",
            borderRadius: "22px",
            boxShadow: "0 -4px 24px rgba(0,0,0,0.5), 0 0 18px rgba(245,197,66,0.15)",
          }}
        >
          {NAV.map((item) => {
            const active = location.pathname === item.to;
            return (
              <button
                key={item.to}
                onClick={() => navigate(item.to)}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 rounded-xl transition-all flex-1 min-w-0 h-12 px-0.5",
                  active ? "text-[#FFE29A]" : "text-white/70 hover:text-white/90"
                )}
                style={active ? {
                  background: "linear-gradient(180deg, rgba(245,197,66,0.28), rgba(184,134,11,0.14))",
                  border: "1px solid rgba(245,197,66,0.7)",
                  boxShadow: "0 0 12px rgba(245,197,66,0.3)",
                } : undefined}
              >
                <item.icon className={cn("w-[18px] h-[18px] flex-shrink-0", active ? "text-[#F5C542]" : "")} />
                <span className="text-[10px] font-semibold truncate w-full text-center leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
