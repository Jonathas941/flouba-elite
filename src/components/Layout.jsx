import React from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  Home as HomeIcon, CandlestickChart, BarChart3, Globe2, Settings, ShieldCheck, Radar, Wallet, Crown,
  Bell, BookOpen, Link2, Menu, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

// Desktop sidebar — mirrors the FLOUBA ELITE angelic dashboard design.
const SIDE_NAV = [
  { to: "/",              label: "Dashboard",     icon: HomeIcon },
  { to: "/strategy",      label: "Trading",       icon: CandlestickChart },
  { to: "/ai-scanner",    label: "Scanner",       icon: Radar },
  { to: "/statistics",    label: "Analytics",     icon: BarChart3 },
  { to: "/trade-journal", label: "Trade Journal", icon: BookOpen },
  { to: "/ai-analyst",    label: "AI Analyst",    icon: Globe2 },
  { to: "/risk",          label: "Risk Manager",  icon: ShieldCheck },
  { to: "/settings",      label: "Settings",      icon: Settings },
  { to: "/account",       label: "Account",       icon: Wallet },
];

// Mobile bottom bar: four main places, everything else under "More".
const NAV = [
  { to: "/",            label: "Home",       icon: HomeIcon },
  { to: "/strategy",    label: "Trading",    icon: CandlestickChart },
  { to: "/statistics",  label: "Analytics",  icon: BarChart3 },
  { to: "/settings",    label: "Settings",   icon: Settings },
];
const MORE_NAV = [
  { to: "/risk",          label: "Risk Manager",  icon: ShieldCheck },
  { to: "/ai-scanner",    label: "Scanner",       icon: Radar },
  { to: "/ai-signals",    label: "AI Signals",    icon: Zap },
  { to: "/ai-analyst",    label: "AI Analyst",    icon: Globe2 },
  { to: "/trade-journal", label: "Trade Journal", icon: BookOpen },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/connect-mt5",   label: "Connect MT5",   icon: Link2 },
  { to: "/account",       label: "Account",       icon: Wallet },
];

const TAB_CLASS = "flex flex-col items-center justify-center gap-1 rounded-xl transition-colors flex-1 min-w-0 h-12 px-0.5";
const TAB_ACTIVE = {
  background: "linear-gradient(180deg, rgba(245,197,66,0.28), rgba(184,134,11,0.14))",
  border: "1px solid rgba(245,197,66,0.7)",
  boxShadow: "0 0 12px rgba(245,197,66,0.3)",
};

function TabFace({ icon: Icon, label, active }) {
  return (
    <>
      <Icon className={cn("w-5 h-5 flex-shrink-0", active && "text-[#F5C542]")} />
      <span className="text-[11px] font-semibold truncate w-full text-center leading-none">{label}</span>
    </>
  );
}

function MoreMenu({ pathname }) {
  const active = MORE_NAV.some((i) => i.to === pathname);
  return (
    <Sheet>
      <SheetTrigger className={cn(TAB_CLASS, active ? "text-[#FFE29A]" : "text-white/80")} style={active ? TAB_ACTIVE : undefined}>
        <TabFace icon={Menu} label="More" active={active} />
      </SheetTrigger>
      <SheetContent side="bottom"
        className="rounded-t-2xl border-t-[#F5C542]/50 bg-[#120406] px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto [&>button]:w-11 [&>button]:h-11 [&>button]:flex [&>button]:items-center [&>button]:justify-center [&>button]:right-2 [&>button]:top-2">
        <SheetTitle className="text-[#FFE29A]">More</SheetTitle>
        <SheetDescription className="sr-only">Other pages of the app</SheetDescription>
        <nav aria-label="More pages" className="grid grid-cols-2 gap-2 mt-4">
          {MORE_NAV.map(({ to, label, icon: Icon }) => {
            const current = pathname === to;
            return (
              <SheetClose asChild key={to}>
                <Link to={to} aria-current={current ? "page" : undefined}
                  className={cn("min-h-[52px] rounded-xl px-3 flex items-center gap-2.5 text-sm font-semibold", current ? "text-[#FFE29A]" : "text-white/90")}
                  style={{ border: `1px solid rgba(245,197,66,${current ? 0.8 : 0.28})`, background: current ? "rgba(245,197,66,0.18)" : "rgba(255,255,255,0.03)" }}>
                  <Icon className="w-5 h-5 text-[#F5C542] flex-shrink-0" /> {label}
                </Link>
              </SheetClose>
            );
          })}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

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
  return (
    <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-[232px] z-40 p-3">
      <div className="gold-card flex-1 flex flex-col py-5 px-3 overflow-y-auto no-scrollbar">
        <Link to="/" aria-label="Flouba Elite, dashboard" className="flex flex-col items-center mb-6">
          <Crown className="w-8 h-8 text-[#F5C542]" style={{ filter: "drop-shadow(0 0 8px rgba(245,197,66,0.6))" }} />
          <span className="gold-text font-heading font-black text-[26px] leading-none tracking-wide">FLOUBA</span>
          <span className="font-heading text-[#F5C542] text-sm tracking-[0.5em] mt-1">ELITE</span>
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-1.5">
          {SIDE_NAV.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 px-3 min-h-[44px] flex-shrink-0 rounded-xl text-left transition-all font-semibold text-[14px]",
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
              </Link>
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
          // Always back at the end of the page, so nothing is ever a dead end.
          const atEnd = window.innerHeight + currentY >= document.documentElement.scrollHeight - 24;
          if (atEnd) setNavHidden(false);
          else if (delta > 4 && currentY > 80) setNavHidden(true);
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

  // A new page always starts with the bar visible.
  React.useEffect(() => { setNavHidden(false); }, [location.pathname]);

  return (
    <div className="min-h-screen relative">
      <Sidebar />

      <main className="relative lg:pl-[232px] pb-[calc(84px+env(safe-area-inset-bottom))] lg:pb-6">
        <div className={cn("relative mx-auto", isDashboard ? "w-full max-w-[1280px]" : "max-w-md lg:max-w-3xl")}>
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom bar */}
      <nav
        aria-label="Main"
        onFocus={() => setNavHidden(false)}
        className={cn(
          "lg:hidden fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-40 px-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-transform duration-300 ease-out motion-reduce:transition-none",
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
              <Link key={item.to} to={item.to} aria-current={active ? "page" : undefined}
                className={cn(TAB_CLASS, active ? "text-[#FFE29A]" : "text-white/80 hover:text-white")}
                style={active ? TAB_ACTIVE : undefined}>
                <TabFace icon={item.icon} label={item.label} active={active} />
              </Link>
            );
          })}
          <MoreMenu pathname={location.pathname} />
        </div>
      </nav>
    </div>
  );
}
