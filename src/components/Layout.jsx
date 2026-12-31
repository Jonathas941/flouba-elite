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

const TAB_CLASS = "flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors flex-1 min-w-0 h-[52px] px-0.5";

function TabFace({ icon: Icon, label, active }) {
  return (
    <>
      <span className={cn("flex items-center justify-center w-14 h-7 rounded-full transition-colors", active && "bg-primary/15")}>
        <Icon className="w-5 h-5" />
      </span>
      <span className="text-[11px] font-semibold truncate w-full text-center leading-[1.3]">{label}</span>
    </>
  );
}

function MoreMenu({ pathname }) {
  const active = MORE_NAV.some((i) => i.to === pathname);
  return (
    <Sheet>
      <SheetTrigger className={cn(TAB_CLASS, active ? "text-primary" : "text-white/65 hover:text-white")}>
        <TabFace icon={Menu} label="More" active={active} />
      </SheetTrigger>
      <SheetContent side="bottom"
        className="rounded-t-3xl border-t-white/10 bg-card px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto [&>button]:w-11 [&>button]:h-11 [&>button]:flex [&>button]:items-center [&>button]:justify-center [&>button]:right-2 [&>button]:top-2">
        <SheetTitle className="text-white">More</SheetTitle>
        <SheetDescription className="sr-only">Other pages of the app</SheetDescription>
        <nav aria-label="More pages" className="grid grid-cols-2 gap-2 mt-4">
          {MORE_NAV.map(({ to, label, icon: Icon }) => {
            const current = pathname === to;
            return (
              <SheetClose asChild key={to}>
                <Link to={to} aria-current={current ? "page" : undefined}
                  className={cn("min-h-[52px] rounded-xl px-3 flex items-center gap-2.5 text-sm font-semibold", current ? "bg-primary/15 text-primary" : "bg-white/[0.05] text-white/90")}>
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

function Sidebar() {
  const location = useLocation();
  return (
    <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-[232px] z-40 border-r border-white/[0.07] bg-card">
      <div className="flex-1 flex flex-col py-6 px-3 overflow-y-auto no-scrollbar">
        <Link to="/" aria-label="Flouba Elite, dashboard" className="flex flex-col items-center mb-6">
          <Crown className="w-8 h-8 text-[#F5C542]" />
          <span className="gold-text font-display font-black text-[26px] leading-none tracking-wide">FLOUBA</span>
          <span className="font-display text-[#F5C542] text-sm tracking-[0.5em] mt-1">ELITE</span>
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
                  active ? "bg-primary/[0.14] text-primary" : "text-white/70 hover:text-white hover:bg-white/5"
                )}
              >
                <item.icon className={cn("w-5 h-5 flex-shrink-0", active ? "text-primary" : "text-white/55")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <p className="mt-auto pt-6 text-center text-[11px] text-white/50">v4.6</p>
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
          "lg:hidden fixed bottom-0 left-1/2 -translate-x-1/2 w-full z-40 transition-transform duration-300 ease-out motion-reduce:transition-none",
          navHidden && "translate-y-full"
        )}
      >
        <div
          className="border-t border-white/10 bg-background/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
        >
          <div className="flex items-stretch justify-between gap-0.5 py-1.5 px-2 max-w-md mx-auto">
          {NAV.map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link key={item.to} to={item.to} aria-current={active ? "page" : undefined}
                className={cn(TAB_CLASS, active ? "text-primary" : "text-white/65 hover:text-white")}
               >
                <TabFace icon={item.icon} label={item.label} active={active} />
              </Link>
            );
          })}
          <MoreMenu pathname={location.pathname} />
          </div>
        </div>
      </nav>
    </div>
  );
}
