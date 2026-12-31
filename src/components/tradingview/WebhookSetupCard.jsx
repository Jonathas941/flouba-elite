import React, { useState } from "react";
import { useToast } from "@/components/ui/use-toast";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import GlassCard from "@/components/GlassCard";
import { Webhook, Copy, Eye, EyeOff, RefreshCw, AlertTriangle, Zap, WifiOff } from "lucide-react";

const WEBHOOK_URL = "https://flouba-elite-trade.base44.app/api/apps/6a437ad84dc8721fedd64296/functions/tradingViewWebhook";

// 44px tap area around the standard switch.
const BIG_SWITCH = "relative after:absolute after:content-[''] after:-inset-3";

export default function WebhookSetupCard({ settings, onUpdateField, onSave, saving, onRegenerateSecret, unsaved = false }) {
  const { toast } = useToast();
  const [showSecret, setShowSecret] = useState(false);
  const [showRegenConfirm, setShowRegenConfirm] = useState(false);
  const [showLiveWarning, setShowLiveWarning] = useState(false);

  const secret = settings.webhook_secret || "";
  const maskedSecret = secret ? "••••••••••••••••" : "Not set";

  const copy = (text, label) => {
    navigator.clipboard.writeText(text).then(() => {
      toast({ title: "Copied", description: `${label} copied to clipboard.` });
    });
  };

  const handleLiveMode = () => {
    if (settings.trading_mode === "live") {
      onUpdateField("trading_mode", "test");
    } else {
      setShowLiveWarning(true);
    }
  };

  const confirmRegenerate = async () => {
    setShowRegenConfirm(false);
    await onRegenerateSecret();
  };

  return (
    <GlassCard className="p-4 space-y-4">
      <h2 className="text-sm font-heading font-bold text-white/90 flex items-center gap-2">
        <Webhook className="w-3.5 h-3.5" /> Webhook Setup
      </h2>

      {/* Webhook URL */}
      <div className="space-y-2">
        <p className="text-xs text-white/60">Webhook URL</p>
        <div className="bg-black/40 rounded-lg p-3 border border-white/5">
          <p className="text-xs text-[#F5C542] font-mono break-all leading-relaxed">{WEBHOOK_URL}</p>
        </div>
        <Button
          onClick={() => copy(WEBHOOK_URL, "Webhook URL")}
          className="min-h-11 w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          size="sm"
        >
          <Copy className="w-3.5 h-3.5 mr-2" /> Copy URL
        </Button>
        <div className="flex items-start gap-2 bg-yellow-500/5 border border-yellow-500/20 rounded-lg p-2.5">
          <AlertTriangle className="w-3.5 h-3.5 text-yellow-400 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-yellow-300">
            Do not use the preview-sandbox URL for live trading. Always use the URL above.
          </p>
        </div>
      </div>

      {/* Webhook Secret */}
      <div className="space-y-2">
        <p className="text-xs text-white/60">Webhook Secret</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 basis-full min-w-0 bg-black/40 rounded-lg px-3 py-2 border border-white/5">
            <p className="text-xs text-white/80 font-mono break-all">{showSecret ? secret : maskedSecret}</p>
          </div>
          <Button
            onClick={() => setShowSecret(!showSecret)}
            aria-label={showSecret ? "Hide webhook secret" : "Show webhook secret"}
            variant="outline"
            size="sm"
            className="min-h-11 border-white/10 text-white/60"
          >
            {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </Button>
          <Button
            onClick={() => copy(secret, "Webhook secret")}
            aria-label="Copy webhook secret"
            variant="outline"
            size="sm"
            className="min-h-11 border-white/10 text-white/60"
            disabled={!secret}
          >
            <Copy className="w-3.5 h-3.5" />
          </Button>
          <Button
            onClick={() => setShowRegenConfirm(true)}
            aria-label="Create a new webhook secret"
            variant="outline"
            size="sm"
            className="min-h-11 border-white/10 text-white/60"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Regenerate Confirmation */}
      {showRegenConfirm && (
        <div className="bg-[#F4606F]/10 border border-[#F4606F]/30 rounded-lg p-3 space-y-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F4606F] mt-0.5 flex-shrink-0" />
            <p className="text-xs text-white/80">
              Regenerating the secret will invalidate the current one. The secret in your Gold Scalper inputs must be updated, then the TradingView alert recreated.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => setShowRegenConfirm(false)}
              variant="outline"
              size="sm"
              className="min-h-11 flex-1 border-white/10 text-white/60"
            >
              Cancel
            </Button>
            <Button
              onClick={confirmRegenerate}
              size="sm"
              className="min-h-11 flex-1 bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              Regenerate
            </Button>
          </div>
        </div>
      )}

      {/* Auto Trading */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor="tv-auto" className="text-sm text-white">Auto Trading</Label>
          <p className="text-xs text-white/60">When on in Live Mode, alerts become real trades</p>
        </div>
        <Switch
          id="tv-auto"
          className={BIG_SWITCH}
          checked={settings.auto_trading_enabled}
          onCheckedChange={(v) => onUpdateField("auto_trading_enabled", v)}
        />
      </div>

      {/* Trading Mode */}
      <div>
        <Label className="text-sm text-white mb-2 block">Trading Mode</Label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={settings.trading_mode === "test"}
            onClick={() => onUpdateField("trading_mode", "test")}
            className={`flex items-center justify-center gap-1.5 min-h-11 rounded-lg text-xs font-bold transition-all ${
              settings.trading_mode === "test"
                ? "bg-[#F5C542]/15 text-[#F5C542] border border-[#F5C542]/40"
                : "bg-black/30 text-white/70 border border-white/5"
            }`}
          >
            <WifiOff className="w-3 h-3" /> Test Mode
          </button>
          <button
            type="button"
            aria-pressed={settings.trading_mode === "live"}
            onClick={handleLiveMode}
            className={`flex items-center justify-center gap-1.5 min-h-11 rounded-lg text-xs font-bold transition-all ${
              settings.trading_mode === "live"
                ? "bg-[#F4606F]/15 text-[#F4606F] border border-[#F4606F]/40"
                : "bg-black/30 text-white/70 border border-white/5"
            }`}
          >
            <Zap className="w-3 h-3" /> Live Mode
          </button>
        </div>
        {showLiveWarning && (
          <div className="mt-2 bg-[#F4606F]/10 border border-[#F4606F]/30 rounded-lg p-3 space-y-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F4606F] mt-0.5 flex-shrink-0" />
              <p className="text-xs text-white/80">
                Live Mode will execute real orders received from TradingView. In test mode, signals are validated and saved but never sent to the bridge. The change applies after you tap Save Settings.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => setShowLiveWarning(false)}
                variant="outline"
                size="sm"
                className="min-h-11 flex-1 border-white/10 text-white/60"
              >
                Cancel
              </Button>
              <Button
                onClick={() => { onUpdateField("trading_mode", "live"); setShowLiveWarning(false); }}
                size="sm"
                className="min-h-11 flex-1 bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                Choose Live Mode
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Max Open Positions — read-only, locked to 1 */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label className="text-sm text-white">Max Open Positions</Label>
          <p className="text-xs text-white/60">Locked to 1 by the app</p>
        </div>
        <div className="bg-black/40 rounded-lg px-3 py-2 border border-white/5">
          <p className="text-xs text-[#F5C542] font-mono font-bold">1</p>
        </div>
      </div>

      {/* Execution Target — read-only */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label className="text-sm text-white">Execution Target</Label>
          <p className="text-xs text-white/60">Auto = bridge (MT5 robot if connected)</p>
        </div>
        <div className="bg-black/40 rounded-lg px-3 py-2 border border-white/5">
          <p className="text-xs text-[#F5C542] font-mono font-bold">{settings.execution_target || "auto"}</p>
        </div>
      </div>

      {/* Action Permissions */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "BUY", field: "allow_buy" },
          { label: "SELL", field: "allow_sell" },
          { label: "CLOSE", field: "allow_close" },
        ].map(({ label, field }) => (
          <div key={field} className="bg-black/30 rounded-lg p-2.5 border border-white/5 flex flex-col items-center gap-1.5">
            <p className="text-xs text-white/70">{label}</p>
            <Switch
              aria-label={`Allow ${label}`}
              className={BIG_SWITCH}
              checked={settings[field] ?? true}
              onCheckedChange={(v) => onUpdateField(field, v)}
            />
          </div>
        ))}
      </div>

      {/* Allowed Symbols */}
      <div>
        <Label htmlFor="tv-symbols" className="text-sm text-white mb-1 block">Allowed Symbols</Label>
        <Input
          id="tv-symbols"
          value={settings.allowed_symbols || "XAUUSD"}
          onChange={(e) => onUpdateField("allowed_symbols", e.target.value)}
          className="h-11 text-base bg-black/40 border-white/10 text-white"
          placeholder="XAUUSD, EURUSD"
        />
      </div>

      {unsaved && (
        <p role="status" className="text-xs text-amber-300">You have changes that are not saved yet.</p>
      )}
      <Button
        onClick={onSave}
        disabled={saving}
        className="min-h-11 w-full bg-primary hover:bg-primary/90 text-primary-foreground"
      >
        {saving ? "Saving..." : "Save Settings"}
      </Button>
    </GlassCard>
  );
}