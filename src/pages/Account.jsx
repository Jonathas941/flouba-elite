import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { User, Crown, Shield, LogOut, ChevronRight, Settings, Bell, Lock, Trash2, Link2, ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import MobileHeader from "@/components/MobileHeader";
import LoadError from "@/components/settings/LoadError";
import FAQ from "@/components/FAQ";

export default function Account() {
  const [me, setMe] = useState(null);
  const [sub, setSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const user = await base44.auth.me();
        setMe(user);
        const subs = await base44.entities.Subscription.list('-created_date', 1);
        setSub(subs[0] || null);
      } catch (e) {
        setMe(null);
        setLoadError(e?.message || "Unknown error");
      } finally {
        setLoading(false);
      }
    })();
  }, [loadAttempt]);

  const planName = loading ? "Loading…" : loadError ? "Plan unknown" : sub?.plan ? `${sub.plan} plan` : "No plan";

  const planColor = sub?.plan === "Elite" ? "text-red-400" : sub?.plan === "Pro" ? "text-amber-400" : "text-white/85";

  const menuItems = [
    { icon: Settings, label: "Bot Settings", action: () => navigate("/settings") },
    { icon: ShieldAlert, label: "Risk & Kill Switch", action: () => navigate("/risk") },
    { icon: Link2,    label: "MT5 Connection", action: () => navigate("/connect-mt5") },
    { icon: Bell,     label: "Notifications", action: () => navigate("/notifications") },
    { icon: Lock,     label: "Security", note: "Not available yet", disabled: true, action: () => {} },
    { icon: Shield,   label: "Admin Panel", action: () => navigate("/admin"), admin: true },
  ];

  return (
    <div className="space-y-4 pb-6">
      <MobileHeader title="Account" />
      <div className="px-4 space-y-4">

      {loadError && (
        <LoadError title="Your account did not load" onRetry={() => setLoadAttempt((n) => n + 1)} busy={loading}>{loadError}</LoadError>
      )}

      <GlassCard className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
          <User className="w-8 h-8 text-red-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-heading text-lg font-bold text-white truncate">{me?.full_name || (loading ? "Loading…" : "Trader")}</p>
          <p className="text-sm text-muted-foreground truncate">{me?.email || "—"}</p>
          <div className="flex items-center gap-1.5 mt-1">
            <Crown className="w-3 h-3 text-red-500" />
            <span className={`text-xs font-semibold ${planColor}`}>{planName}</span>
          </div>
        </div>
      </GlassCard>

      <GlassCard className="p-0 overflow-hidden">
        {menuItems.filter(m => !m.admin || me?.role === "admin").map((item, i, arr) => (
          <button key={item.label} type="button" onClick={item.action} disabled={item.disabled}
            className={`w-full min-h-[56px] disabled:opacity-60 flex items-center gap-3 px-4 py-4 hover:bg-white/5 transition-colors ${i < arr.length - 1 ? "border-b border-white/5" : ""}`}>
            <div className="w-9 h-9 rounded-xl bg-red-500/10 flex items-center justify-center">
              <item.icon className="w-4 h-4 text-red-400" />
            </div>
            <span className="flex-1 min-w-0 text-sm font-semibold text-white text-left">
              {item.label}
              {item.note && <span className="block text-xs font-normal text-muted-foreground">{item.note}</span>}
            </span>
            {!item.disabled && <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />}
          </button>
        ))}
      </GlassCard>

      <GlassCard>
        <h2 className="text-sm font-semibold text-white mb-2">Subscription</h2>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className={`font-heading text-xl font-black ${planColor}`}>{planName}</p>
            <p className="text-xs text-muted-foreground">{loading || loadError ? "" : sub?.status === "Active" ? `Active, ends ${sub?.expires_date ? new Date(sub.expires_date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "date not set"}` : "Not active"}</p>
          </div>
          <button onClick={() => navigate("/subscription")}
            className="shrink-0 min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-heading tracking-widest text-white transition-colors">
            VIEW PLANS
          </button>
        </div>
      </GlassCard>

      <button
        onClick={() => base44.auth.logout("/")}
        className="w-full h-12 glass rounded-2xl flex items-center justify-center gap-2 text-red-400 font-heading tracking-widest text-sm hover:bg-red-500/10 transition-colors"
      >
        <LogOut className="w-4 h-4" /> LOGOUT
      </button>

      {!deleteConfirm ? (
        <button
          onClick={() => setDeleteConfirm(true)}
          className="w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-white/75 font-heading tracking-widest text-xs hover:text-red-400 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" /> DELETE ACCOUNT
        </button>
      ) : (
        <GlassCard className="border border-red-500/40 space-y-3">
          <p className="text-sm text-white font-semibold text-center">Ask to delete your account?</p>
          <p className="text-xs text-white/80 text-center leading-relaxed">
            This sends a delete request and signs you out, even if the request fails. Sign in again to check whether the account is
            gone. It does not stop the robot or close your MT5 trades: do that first.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setDeleteConfirm(false)}
              className="h-11 rounded-2xl border border-white/10 text-white/60 font-heading text-xs tracking-widest hover:bg-white/5 transition-colors"
            >
              CANCEL
            </button>
            <button
              onClick={async () => {
                try {
                  await base44.functions.invoke("deleteUserAccount");
                  await base44.auth.logout("/");
                } catch (e) {
                  // still log out even if the backend call fails
                  await base44.auth.logout("/");
                }
              }}
              className="h-11 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-heading text-xs tracking-widest transition-colors"
            >
              DELETE
            </button>
          </div>
        </GlassCard>
      )}
      <FAQ />

      </div>
    </div>
  );
}