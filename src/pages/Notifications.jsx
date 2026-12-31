import React, { useEffect, useState, useCallback } from "react";
import { motion, MotionConfig } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import MobileHeader from "@/components/MobileHeader";
import LoadError from "@/components/settings/LoadError";
import GlassCard from "@/components/GlassCard";
import { useToast } from "@/components/ui/use-toast";
import {
  Bot, AlertTriangle, Wifi, Activity, Bell,
  CheckCheck, Trash2, Loader2, Inbox,
} from "lucide-react";

const TYPE_META = {
  bot_action:  { icon: Bot,           color: "#5fe8ff", bg: "rgba(95,232,255,0.10)", ring: "rgba(95,232,255,0.35)" },
  alert:       { icon: AlertTriangle, color: "#F5C542", bg: "rgba(245,197,66,0.10)", ring: "rgba(245,197,66,0.35)" },
  connection:  { icon: Wifi,           color: "#FFD77A", bg: "rgba(59,228,119,0.10)",  ring: "rgba(59,228,119,0.35)" },
  trade:       { icon: Activity,       color: "#a78bfa", bg: "rgba(167,139,250,0.10)", ring: "rgba(167,139,250,0.35)" },
  system:      { icon: Bell,           color: "#94a3b8", bg: "rgba(148,163,184,0.10)", ring: "rgba(148,163,184,0.30)" },
};

const CAT_TONE = {
  info:    "#5fe8ff",
  success: "#FFD77A",
  warning: "#F5C542",
  danger:  "#F4606F",
};

function timeAgo(iso) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 0) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export default function Notifications() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [loadError, setLoadError] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const list = await base44.entities.Notification.list("-created_date", 100);
      setItems(list || []);
    } catch (e) {
      setLoadError(e?.message || "Unknown error");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const markAllRead = async () => {
    try {
      const unread = (items || []).filter((n) => !n.read);
      if (unread.length === 0) return;
      await base44.entities.Notification.bulkUpdate(unread.map((n) => ({ id: n.id, read: true })));
      setItems((prev) => (prev || []).map((n) => ({ ...n, read: true })));
      toast({ title: "All marked as read", duration: 1500 });
    } catch {
      toast({ title: "Failed to update", variant: "destructive", duration: 2000 });
    }
  };

  const clearAll = async () => {
    setConfirmClear(false);
    try {
      await base44.entities.Notification.deleteMany({});
      setItems([]);
      load();
      toast({ title: "Notifications cleared", duration: 1500 });
    } catch {
      toast({ title: "Failed to clear", variant: "destructive", duration: 2000 });
    }
  };

  const filtered = (items || []).filter((n) => filter === "all" ? true : n.type === filter);
  const unreadCount = (items || []).filter((n) => !n.read).length;

  const FILTERS = [
    { key: "all", label: "All" },
    { key: "bot_action", label: "Bot" },
    { key: "alert", label: "Alerts" },
    { key: "connection", label: "Connection" },
    { key: "trade", label: "Trades" },
  ];

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen pb-32 max-w-md sm:max-w-2xl lg:max-w-4xl mx-auto">
      <MobileHeader title="Notifications" subtitle={loading ? "Loading…" : loadError ? "Not loaded" : `${unreadCount} unread`} />

      <div className="px-4 space-y-4">
        {/* Action bar */}
        <div className="flex items-center justify-between gap-2">
          <div role="group" aria-label="Filter notifications" className="min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}
                className="min-h-[44px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-all"
                style={filter === f.key
                  ? { background: "rgba(245,197,66,0.15)", color: "#F5C542", border: "1px solid rgba(245,197,66,0.5)" }
                  : { background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.12)" }}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" aria-label="Mark all as read" onClick={markAllRead} disabled={unreadCount === 0}
              className="w-11 h-11 rounded-xl glass flex items-center justify-center disabled:opacity-30 active:scale-95 transition-transform">
              <CheckCheck className="w-4 h-4 text-[#F5C542]" />
            </button>
            <button type="button" aria-label="Delete all notifications" aria-expanded={confirmClear} onClick={() => setConfirmClear(true)} disabled={!items || items.length === 0}
              className="w-11 h-11 rounded-xl glass flex items-center justify-center disabled:opacity-30 active:scale-95 transition-transform">
              <Trash2 className="w-4 h-4 text-[#F4606F]" />
            </button>
          </div>
        </div>

        {confirmClear && (
          <GlassCard role="alert" className="space-y-3">
            <p className="text-sm text-white">Delete all notifications? This cannot be undone.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmClear(false)} className="h-11 rounded-xl border border-white/20 text-sm text-white">Keep</button>
              <button type="button" onClick={clearAll} className="h-11 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white">Delete all</button>
            </div>
          </GlassCard>
        )}

        {/* List */}
        {loading ? (
          <div role="status" aria-label="Loading notifications" className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 text-[#F5C542] animate-spin" />
          </div>
        ) : loadError ? (
          <LoadError title="Notifications did not load" onRetry={load}>{loadError}</LoadError>
        ) : filtered.length === 0 && items?.length > 0 ? (
          <GlassCard className="py-10 text-center space-y-3">
            <p className="text-sm text-white/85">Nothing of this type.</p>
            <button type="button" onClick={() => setFilter("all")} className="min-h-[44px] px-4 text-sm font-semibold text-[#F5C542] underline">Show all</button>
          </GlassCard>
        ) : filtered.length === 0 ? (
          <GlassCard className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-14 h-14 rounded-2xl glass flex items-center justify-center">
              <Inbox className="w-7 h-7 text-white/70" />
            </div>
            <p className="font-heading text-sm tracking-wider text-white/85">No notifications yet</p>
            <p className="text-xs text-white/75 text-center max-w-[240px]">
              Robot actions, alerts and connection changes will be listed here.
            </p>
            <button onClick={() => navigate("/")}
              className="mt-2 min-h-[44px] px-4 rounded-xl text-xs font-heading font-bold tracking-widest text-black bg-[#F5C542]">
              BACK TO DASHBOARD
            </button>
          </GlassCard>
        ) : (
          <motion.div className="space-y-2.5" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.03 } } }}>
            {filtered.map((n) => {
              const meta = TYPE_META[n.type] || TYPE_META.system;
              const Icon = meta.icon;
              const tone = CAT_TONE[n.category] || meta.color;
              return (
                <motion.div key={n.id}
                  variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                  className="glass rounded-2xl p-3.5 flex items-start gap-3 relative overflow-hidden"
                  style={{ borderLeft: `2px solid ${tone}`, opacity: n.read ? 0.8 : 1 }}>
                  {!n.read && (
                    <span role="img" aria-label="Unread" className="absolute top-3 right-3 w-2 h-2 rounded-full" style={{ background: tone, boxShadow: `0 0 6px ${tone}` }} />
                  )}
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: meta.bg, border: `1px solid ${meta.ring}` }}>
                    <Icon className="w-5 h-5" style={{ color: meta.color }} strokeWidth={2} />
                  </div>
                  <div className="flex-1 min-w-0 pr-4">
                    <p className="text-sm font-bold text-white leading-snug break-words">{n.title}</p>
                    <p className="text-xs text-white/80 mt-0.5 leading-relaxed break-words">{n.message}</p>
                    <p className="text-[11px] text-white/70 mt-1.5">{timeAgo(n.created_date)}</p>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>
    </div>
    </MotionConfig>
  );
}