import React from "react";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import GlassCard from "@/components/GlassCard";
import { BookOpen, Copy } from "lucide-react";

const JSON_EXAMPLE = `{
  "secret": "your-webhook-secret",
  "alert_id": "unique-id",
  "action": "BUY",
  "symbol": "XAUUSD",
  "sl": 2340.00,
  "tp1": 2348.00,
  "tp2": 2351.00,
  "tp3": 2355.00
}`;

export default function SetupChecklist() {
  const { toast } = useToast();

  const copy = () => {
    navigator.clipboard.writeText(JSON_EXAMPLE).then(() => {
      toast({ title: "Copied", description: "JSON example copied to clipboard." });
    });
  };

  return (
    <GlassCard className="p-4 space-y-3">
      <h2 className="text-sm font-heading font-bold text-white/90 flex items-center gap-2">
        <BookOpen className="w-3.5 h-3.5" /> How to set up the alert
      </h2>
      <ol className="text-xs leading-relaxed text-white/70 space-y-3 list-decimal pl-5">
        <li>
          In TradingView, open <span className="text-white">FLOUBA Gold Scalper V4</span> → Settings → Inputs:
          Alert format = <span className="text-white">"JSON (for a bot)"</span>, paste the webhook secret into
          <span className="text-white"> "Base44 webhook secret"</span>.
        </li>
        <li>
          Create the alert <span className="text-white">after</span> saving the script: Condition =
          FLOUBA Gold Scalper V4 → <span className="text-white">"Any alert() function call"</span>;
          Notifications → Webhook URL = the URL above; leave Message empty.
        </li>
        <li>
          <span className="text-white">FLOUBA Gold OB A+</span> (order block strategy) uses the same webhook:
          set the same Alert format and secret in its inputs, then create a second alert on it
          ("Any alert() function call", same Webhook URL, Message empty). Its signals show an
          <span className="text-[#B388FF]"> OB A+</span> badge and its MT5 orders are tagged OBA.
        </li>
        <li>
          If the script or the secret changes, <span className="text-white">delete and recreate</span> the alert
          (TradingView keeps the old script version).
        </li>
      </ol>

      <div className="bg-black/40 rounded-lg p-3 border border-white/5">
        <p className="text-xs text-white/60 mb-1">Message format (example values)</p>
        <pre className="text-[11px] text-[#F5C542] font-mono whitespace-pre-wrap break-all leading-relaxed">{JSON_EXAMPLE}</pre>
      </div>
      <Button
        onClick={copy}
        variant="outline"
        size="sm"
        className="w-full min-h-11 border-[#F5C542]/20 text-[#F5C542]/80 hover:bg-[#F5C542]/5"
      >
        <Copy className="w-3.5 h-3.5 mr-2" /> Copy JSON Example
      </Button>
    </GlassCard>
  );
}