import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { Button } from "@/components/ui/button";
import { Check, Crown, Zap, Star } from "lucide-react";
import { useNavigate } from "react-router-dom";
import MobileHeader from "@/components/MobileHeader";
import LoadError from "@/components/settings/LoadError";

const PLANS = [
  { plan: "Starter", price: 29, icon: Zap, features: ["1 MT5 account", "Normal mode", "Email support", "Daily limits"] },
  { plan: "Pro", price: 79, icon: Star, popular: true, features: ["3 MT5 accounts", "All trading modes", "Trailing stop", "Priority support", "News filter"] },
  { plan: "Elite", price: 149, icon: Crown, features: ["Unlimited accounts", "All strategies", "Advanced risk engine", "1-on-1 setup", "VIP support"] },
];

export default function Subscription() {
  const [current, setCurrent] = useState(null);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        setCurrent((await base44.entities.Subscription.list())[0]);
      } catch (e) {
        setLoadError(e?.message || "Unknown error");
      } finally {
        setLoading(false);
      }
    })();
  }, [attempt]);

  const activePlan = current?.status === "Active" ? current.plan : null;

  const choose = (plan) => {
    navigate("/redeem", { state: { plan } });
  };

  return (
    <div className="space-y-4 pb-6">
      <MobileHeader title="Subscription" subtitle="Plans are activated with a serial key." />
      <div className="px-4 space-y-4">
        {loadError ? (
          <LoadError title="Your current plan did not load" onRetry={() => setAttempt((n) => n + 1)}>{loadError}</LoadError>
        ) : (
          <p role="status" className="text-sm text-white/85">
            {loading ? "Checking your plan…" : activePlan ? `Your plan: ${activePlan}` : "You have no active plan."}
          </p>
        )}
        <p className="text-xs text-muted-foreground leading-relaxed">A plan pays for the app only. It does not promise any trading profit.</p>
        {PLANS.map((p) => {
          const active = current?.plan === p.plan && current?.status === "Active";
          return (
            <GlassCard key={p.plan} glow={p.popular} className={p.popular ? "border-red-500/40" : ""}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-red-500/15 flex items-center justify-center">
                    <p.icon className="w-5 h-5 text-red-400" />
                  </div>
                  <div>
                    <h2 className="font-heading text-lg text-white">{p.plan}</h2>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-heading text-2xl font-black text-white">${p.price}</p>
                  <p className="text-xs text-muted-foreground">/month</p>
                </div>
              </div>
              <ul className="space-y-1.5 mb-4">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Check className="w-4 h-4 text-red-400 shrink-0" /> {f}
                  </li>
                ))}
              </ul>
              <Button
                onClick={() => choose(p.plan)}
                disabled={active}
                className="w-full h-12 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground neon-red font-heading tracking-widest disabled:opacity-50"
              >
                {active ? "CURRENT PLAN" : "REDEEM KEY"}
              </Button>
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}