import React, { useId, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import GlassCard from "@/components/GlassCard";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import MobileHeader from "@/components/MobileHeader";
import MobileSelect from "@/components/MobileSelect";
import { mt5Api } from "@/lib/mt5Api";
import { logNotification } from "@/lib/notifications";
import EaDownloadButton from "@/components/EaDownloadButton";
import LoadError from "@/components/settings/LoadError";
import { WifiOff, Info,
  Loader2, CheckCircle2, Unplug,
} from "lucide-react";

const BROKER_SERVERS = {
  "Exness": [
    "Exness-MT5Real",
    "Exness-MT5Real2",
    "Exness-MT5Real3",
    "Exness-MT5Real4",
    "Exness-MT5Real5",
    "Exness-MT5Real6",
    "Exness-MT5Real7",
    "Exness-MT5Real8",
    "Exness-MT5Real9",
    "Exness-MT5Real10",
    "Exness-MT5Real11",
    "Exness-MT5Real12",
    "Exness-MT5Real13",
    "Exness-MT5Real14",
    "Exness-MT5Real15",
    "Exness-MT5Real16",
    "Exness-MT5Real17",
    "Exness-MT5Real18",
    "Exness-MT5Real19",
    "Exness-MT5Real20",
    "Exness-MT5Real21",
    "Exness-MT5Real22",
    "Exness-MT5Real23",
    "Exness-MT5Real24",
    "Exness-MT5Real25",
    "Exness-MT5Real26",
    "Exness-MT5Real27",
    "Exness-MT5Real28",
    "Exness-MT5Real29",
    "Exness-MT5Real30",
    "Exness-MT5Trial",
    "Exness-Technician",
  ],
  "IC Markets": [
    "ICMarketsSC-MT5",
    "ICMarketsSC-MT5-2",
    "ICMarketsSC-MT5-3",
    "ICMarketsSC-MT5-4",
    "ICMarketsSC-MT5-5",
    "ICMarketsSC-MT5-6",
    "ICMarketsSC-MT5-7",
    "ICMarketsEU-MT5",
    "ICMarketsEU-MT5-2",
    "ICMarketsEU-MT5-3",
  ],
  "Pepperstone": [
    "Pepperstone-Edge06",
    "Pepperstone-Edge07",
    "Pepperstone-Edge08",
    "Pepperstone-Edge09",
    "Pepperstone-Edge10",
    "Pepperstone-Edge11",
    "Pepperstone-Edge12",
    "Pepperstone-Edge13",
    "Pepperstone-Edge14",
    "Pepperstone-Edge15",
  ],
  "FBS": [
    "FBS-Real",
    "FBS-Real-2",
    "FBS-Real-3",
    "FBS-Real4",
    "FBS-Real5",
    "FBS-Real6",
    "FBS-Real7",
    "FBS-Real8",
    "FBS-Real9",
    "FBS-Demo",
  ],
  "OctaFX": [
    "OctaFX-Real",
    "OctaFX-Real2",
    "OctaFX-Real3",
    "OctaFX-Real4",
    "OctaFX-Real5",
    "OctaFX-Demo",
  ],
  "FXTM": [
    "FXTM-ECNMT5",
    "FXTM-Advantage",
    "FXTM-AdvantagePlus",
    "FXTM-Cent",
    "FXTM-Standard",
  ],
  "XM": [
    "XM-Real1",
    "XM-Real2",
    "XM-Real3",
    "XM-Real4",
    "XM-Real5",
    "XM-Real6",
    "XM-Real7",
    "XM-Real8",
    "XM-Real9",
    "XM-Real10",
    "XM-Real11",
    "XM-Real12",
    "XM-Real13",
    "XM-Real14",
    "XM-Real15",
    "XM-Real16",
    "XM-Real17",
    "XM-Real18",
    "XM-Real19",
    "XM-Real20",
    "XM-Real21",
    "XM-Real22",
    "XM-Real23",
    "XM-Real24",
    "XM-Real25",
    "XM-Demo",
  ],
  "RoboForex": [
    "RoboForex-Pro",
    "RoboForex-Pro2",
    "RoboForex-ECN",
    "RoboForex-Prime",
    "RoboForex-RF9",
    "RoboForex-Standard",
    "RoboForex-Demo",
  ],
  "Alpari": [
    "Alpari-MT5",
    "Alpari-MT5-ECN",
    "Alpari-MT5-Standard",
    "Alpari-MT5-Demo",
  ],
  "Tickmill": [
    "Tickmill-Live",
    "Tickmill-Live2",
    "Tickmill-Live3",
    "Tickmill-Demo",
  ],
  "HFM (HotForex)": [
    "HF-Markets-Server",
    "HFReal1",
    "HFReal2",
    "HFReal3",
    "HFReal4",
    "HFReal5",
    "HFReal6",
    "HFReal7",
    "HFReal8",
    "HFReal9",
    "HFReal10",
    "HFDemo",
  ],
  "Vantage": [
    "Vantage-IC-MT5",
    "Vantage-IC-MT5-2",
    "Vantage-IC-MT5-3",
    "Vantage-Global",
    "Vantage-Demo",
  ],
  "LiteFinance": [
    "LiteFinance-Real",
    "LiteFinance-Real2",
    "LiteFinance-Real3",
    "LiteFinance-Demo",
  ],
  "OANDA": [
    "OANDA-MT5",
    "OANDA-Live",
    "OANDA-Demo",
  ],
  "Forex.com": [
    "Forexcom-MT5",
    "Forexcom-GLOBAL-MT5",
    "Forexcom-US-MT5",
    "Forexcom-Demo",
  ],
  "Eightcap": [
    "Eightcap-MT5Server",
    "Eightcap-MT5Real",
    "Eightcap-Real",
    "Eightcap-Standard",
  ],
  "Axi": [
    "Axi-MT5",
    "Axi-Standard",
    "Axi-ECN",
    "Axi-Pro",
  ],
  "FTMO": [
    "FTMO-Server",
    "FTMO-MT5",
    "FTMO-Server2",
    "FTMO-Server3",
  ],
  "MetaQuotes Demo": [
    "MetaQuotes-Demo",
    "MetaQuotes",
  ],
  "Custom Broker": [],
};

const BROKERS = Object.keys(BROKER_SERVERS);

const STATUS = {
  checking:   { label: "Looking for MT5…",       color: "text-amber-400",        bg: "bg-amber-500/10", icon: Loader2 },
  idle:       { label: "Not connected",          color: "text-white/80",         bg: "bg-white/5",      icon: WifiOff },
  testing:    { label: "Testing the server…",    color: "text-amber-400",        bg: "bg-amber-500/10", icon: Loader2 },
  connecting: { label: "Connecting…",            color: "text-amber-400",        bg: "bg-amber-500/10", icon: Loader2 },
  success:    { label: "MT5 connected",          color: "text-green-400",        bg: "bg-green-500/10", icon: CheckCircle2 },
  error:      { label: "Something went wrong",   color: "text-red-400",          bg: "bg-red-500/10",   icon: WifiOff },
  disconnecting: { label: "Disconnecting…",      color: "text-amber-400",        bg: "bg-amber-500/10", icon: Loader2 },
};

const INPUT_CLASS = "w-full h-11 px-3 rounded-xl text-base text-white border border-white/15 bg-white/5 placeholder:text-muted-foreground/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542]";

export default function ConnectMT5() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [broker, setBroker]                   = useState("");
  const [login, setLogin]                     = useState("");
  const [server, setServer]                   = useState("");
  const [status, setStatus]                   = useState(/** @type {string} */ ("idle"));
  const [errorMsg, setErrorMsg]               = useState("");
  const [settingsId, setSettingsId]           = useState(null);
  const [autoDetected, setAutoDetected]       = useState(false);
  const [checking, setChecking]               = useState(true);
  const [loadError, setLoadError]             = useState("");
  const [loadAttempt, setLoadAttempt]         = useState(0);
  const fieldId = useId();

  useEffect(() => {
    (async () => {
      setChecking(true);
      setLoadError("");
      try {
        const list = await base44.entities.BotSettings.list('-created_date', 1);
        if (list[0]) {
          setSettingsId(list[0].id);
          if (list[0].broker_name) setBroker(list[0].broker_name);
          if (list[0].mt5_account) setLogin(list[0].mt5_account);
          if (list[0].mt5_server)  setServer(list[0].mt5_server);
          // Password is never prefilled from the database — it is write-only.
        }

        // ── Auto-detect account info from the EA (no manual credentials needed) ──
        const detectRes = await mt5Api.detect();
        const d = detectRes?.data;
        if (detectRes?.ok && d?.connected) {
          if (d.login)   setLogin(String(d.login));
          if (d.broker)  setBroker(d.broker);
          if (d.server)  setServer(d.server);
          setAutoDetected(true);
          // If the EA is already connected, reflect that immediately
          if (list[0]) {
            await base44.entities.BotSettings.update(list[0].id, {
              broker_name: d.broker || broker || undefined,
              mt5_account: d.login ? String(d.login) : list[0].mt5_account || undefined,
              mt5_server: d.server || undefined,
              connection_status: "Connected",
            }).catch(() => {});
          }
          setStatus("success");
          toast({ title: "MT5 Auto-Detected", description: d.login ? `${d.broker || "Broker"} · ${d.login}` : "EA connected — no credentials needed", duration: 3000 });
        } else {
          // Fall back to checking the existing account endpoint
          const res = await mt5Api.account();
          const acct = res?.data?.account;
          if (res?.ok && acct?.balance != null) {
            setStatus("success");
            if (list[0] && list[0].connection_status !== "Connected") {
              await base44.entities.BotSettings.update(list[0].id, { connection_status: "Connected" }).catch(() => {});
            }
          } else if (list[0] && list[0].connection_status === "Connected") {
            await base44.entities.BotSettings.update(list[0].id, { connection_status: "Disconnected" }).catch(() => {});
          }
        }
      } catch (e) {
        setLoadError(e?.message || "Unknown error");
      } finally {
        setChecking(false);
      }
    })();

  }, [loadAttempt]);

  const isFormValid = autoDetected || (broker && login && server);

  const saveToDb = async (connectionStatus) => {
    const payload = {
      broker_name: broker,
      mt5_account: login,
      mt5_server: server,
      connection_status: connectionStatus,
    };
    // Re-resolve the target row immediately before writing instead of trusting
    // `settingsId` from state. If the initial load hadn't resolved yet, settingsId is
    // still null and we would CREATE a second BotSettings row -- and because every
    // backend function reads the NEWEST row per user, that credential-less duplicate
    // would immediately shadow the account we just connected, silently breaking MT5.
    let targetId = settingsId;
    if (!targetId) {
      const existing = await base44.entities.BotSettings.list("-created_date", 1).catch(() => []);
      targetId = existing?.[0]?.id || null;
    }
    if (targetId) {
      await base44.entities.BotSettings.update(targetId, payload);
      setSettingsId(targetId);
    } else {
      const created = await base44.entities.BotSettings.create(payload);
      setSettingsId(created.id);
    }
    // Upsert a TradingAccount record so the dashboard switcher can list this account
    try {
      const existing = await base44.entities.TradingAccount.filter({ account_number: login });
      if (existing?.length) {
        await base44.entities.TradingAccount.update(existing[0].id, { broker_name: broker, server, is_active: true });
      } else {
        await base44.entities.TradingAccount.create({ account_number: login, broker_name: broker, server, is_active: true });
      }
      const all = await base44.entities.TradingAccount.list();
      const others = all.filter((a) => a.account_number !== login);
      if (others.length) {
        await base44.entities.TradingAccount.bulkUpdate(others.map((a) => ({ id: a.id, is_active: false })));
      }
    } catch {}
  };

  const handleDisconnect = async () => {
    setStatus("disconnecting");
    setErrorMsg("");
    try {
      // Stop the robot if it's running
      await mt5Api.robotStop().catch(() => {});
      await saveToDb("Disconnected");
      setStatus("idle");
      setAutoDetected(false);
      toast({ title: "MT5 Disconnected", description: "Your account has been disconnected.", duration: 3000 });
      logNotification({ type: "connection", title: "MT5 Disconnected", message: `Account ${login || ""} disconnected.`, category: "warning", meta: { broker, login } });
    } catch (err) {
      setStatus("error");
      const msg = err?.message || "Failed to disconnect.";
      setErrorMsg(msg);
      toast({ title: "Disconnect Failed", description: msg, variant: "destructive" });
    }
  };

  const handleTest = async () => {
    if (!isFormValid) return;
    setStatus("testing");
    setErrorMsg("");
    try {
      const res = await mt5Api.status();
      if (res?.ok && res?.data) {
        setStatus("idle");
        toast({ title: "Server reachable", description: "The server answers. Now press Connect MT5." });
      } else {
        setStatus("error");
        const msg = res?.error || "Could not reach the MT5 server.";
        setErrorMsg(msg);
        toast({ title: "Server unreachable", description: msg, variant: "destructive" });
      }
    } catch (err) {
      setStatus("error");
      const msg = err?.message?.includes("Rate limit")
        ? "Too many requests. Please wait a few seconds and try again."
        : (err?.message || "Could not reach the MT5 server.");
      setErrorMsg(msg);
      toast({ title: "Server unreachable", description: msg, variant: "destructive" });
    }
  };

  const handleConnect = async () => {
    if (!isFormValid) { toast({ title: "Fill in all fields or ensure the EA is running.", variant: "destructive" }); return; }
    setStatus("connecting");
    setErrorMsg("");
    try {
      // Save whatever we have first so the bridge can authenticate.
      await saveToDb("Disconnected");
      // The EA connects to MT5 automatically when running. Poll to confirm live data.
      let connected = false;
      let res = null;
      let acct = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        res = await mt5Api.detect();
        acct = res?.data;
        connected = res?.ok && (acct?.balance != null || acct?.connected === true);
        if (connected) break;
        if (attempt < 5) { await new Promise((r) => setTimeout(r, 5000)); }
      }
      if (connected) {
        setStatus("success");
        await saveToDb("Connected");
        const connLabel = broker || login ? `${broker || "MT5"}${login ? ` · ${login}` : ""}` : "EA connected";
        toast({ title: "MT5 Connected", description: connLabel, duration: 2000 });
        logNotification({ type: "connection", title: "MT5 Connected", message: `Account ${login || "auto-detected"} connected${broker ? ` on ${broker}` : ""}.`, category: "success", meta: { broker, login } });
        // Send the EA file to the user's email after successful connection
        base44.functions.invoke("sendEaFile", {}).catch(() => {});
        navigate("/");
      } else {
        setStatus("error");
        let msg;
        const st = await mt5Api.status().catch(() => null);
        const eaConnected = st?.data?.bridge?.connected === true;
        if (!eaConnected) {
          msg = "The Flouba Elite EA is not connected to the bridge. Make sure the EA is installed and running on your MetaTrader 5 terminal, then try again.";
        } else {
          msg = "The EA is connected, but it sent no account data. In MT5, check that you are logged in to your broker, then try again.";
        }
        await saveToDb("Disconnected");
        setErrorMsg(msg);
        toast({ title: "Connection Failed", description: msg, variant: "destructive" });
      }
    } catch (err) {
      setStatus("error");
      const msg = err?.message?.includes("Rate limit")
        ? "Too many requests. Please wait a few seconds and try again."
        : (err?.message || "Connection failed. Check that MT5 and the EA are running.");
      setErrorMsg(msg);
      toast({ title: "Connection Failed", description: msg, variant: "destructive" });
    }
  };

  const busy = status === "testing" || status === "connecting";
  const connected = status === "success" || status === "disconnecting";
  const st = STATUS[checking && status === "idle" ? "checking" : status] || STATUS.idle;
  const spinning = st.icon === Loader2;

  return (
    <div className="min-h-screen pb-32 max-w-md sm:max-w-2xl lg:max-w-4xl mx-auto">
      <MobileHeader title="Connect MT5" subtitle="Link your MetaTrader 5 account to this app." />

      <div className="px-4 space-y-5">
        {/* ── 1. CONNECTION STATE ── */}
        <GlassCard className={`flex items-start gap-3 ${st.bg}`} role="status">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${st.bg}`}>
            <st.icon className={`w-5 h-5 ${st.color} ${spinning ? "animate-spin" : ""}`} aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-base font-bold ${st.color}`}>{st.label}</p>
            {status === "error" && errorMsg && <p className="text-xs text-red-200 mt-1 leading-relaxed break-words">{errorMsg}</p>}
            {status === "connecting" && <p className="text-xs text-white/80 mt-1 leading-relaxed">Waiting for the EA to answer. This can take about 30 seconds.</p>}
            {status === "idle" && !checking && <p className="text-xs text-white/80 mt-1 leading-relaxed">Follow the steps below, then press Connect MT5.</p>}
            {connected && (
              <p className="text-sm text-white/90 mt-1 break-words">{[broker, login, server].filter(Boolean).join(" · ") || "Account details not reported"}</p>
            )}
            {status === "success" && autoDetected && <p className="text-xs text-white/75 mt-1">Read from the EA running in your MT5.</p>}
          </div>
        </GlassCard>

        {loadError && (
          <LoadError title="Could not check your connection" onRetry={() => setLoadAttempt((n) => n + 1)} busy={checking}>{loadError}</LoadError>
        )}

        {/* ── 2. STEPS ── */}
        {!connected && (
          <GlassCard>
            <h2 className="text-sm font-semibold text-white mb-3">What to do</h2>
            <ol className="space-y-3 text-xs text-white/80 leading-relaxed list-decimal pl-5 marker:text-[#F5C542] marker:font-bold">
              <li>On the computer or VPS that runs MetaTrader 5, download the EA and its preset. An EA does not run in the MT5 phone app.</li>
              <li>In MT5, log in to your broker account. Your MT5 password is typed there, not here.</li>
              <li>Attach the EA to a gold chart, load the preset, and turn on Algo Trading.</li>
              <li>Come back here, check the details below and press Connect MT5.</li>
            </ol>
          </GlassCard>
        )}

        <EaDownloadButton
          robotId={login}
          className="w-full h-12 border-[#F5C542]/40 text-[#F5C542] font-bold text-sm rounded-xl hover:bg-[#F5C542]/10"
        />

        {/* ── 3. ACCOUNT DETAILS ── */}
        <GlassCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Account details</h2>
            {autoDetected && (
              <span className="text-xs text-green-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Filled in from the EA
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <p id={`${fieldId}-broker`} className="text-xs text-white/85 font-semibold">Broker</p>
            <MobileSelect
              value={broker}
              onChange={(v) => {
                setBroker(v);
                // Clear server if it's not valid for the newly selected broker
                if (!BROKER_SERVERS[v]?.includes(server)) setServer("");
              }}
              options={BROKERS}
              placeholder={broker || "Select your broker"}
              label="Select Broker"
              labelledBy={`${fieldId}-broker`}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${fieldId}-login`} className="text-xs text-white/85 font-semibold">MT5 account number (login)</label>
            <input
              id={`${fieldId}-login`}
              type="text" inputMode="numeric" autoComplete="off" value={login}
              onChange={(e) => setLogin(e.target.value)} placeholder="e.g. 40123456"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            {broker && BROKER_SERVERS[broker]?.length > 0 ? (
              <>
                <p id={`${fieldId}-server`} className="text-xs text-white/85 font-semibold">Server</p>
                <MobileSelect
                  value={server}
                  onChange={setServer}
                  options={BROKER_SERVERS[broker]}
                  placeholder={server || "Select your server"}
                  label="Select Server"
                  labelledBy={`${fieldId}-server`}
                />
              </>
            ) : (
              <>
                <label htmlFor={`${fieldId}-server`} className="text-xs text-white/85 font-semibold">Server</label>
                <input
                  id={`${fieldId}-server`}
                  type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={server}
                  onChange={(e) => setServer(e.target.value)} placeholder="e.g. Exness-MT5Real8"
                  className={INPUT_CLASS}
                />
              </>
            )}
            <p className="text-[11px] text-white/70 leading-relaxed">
              Use the exact server name shown in MT5. If it is not in the list, choose Custom Broker and type it.
            </p>
          </div>
        </GlassCard>

        {/* ── 4. BUTTONS ── */}
        <div className="space-y-3">
          {!connected && (
            <>
              <Button
                className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm rounded-xl"
                onClick={handleConnect} disabled={busy || !isFormValid}>
                {status === "connecting" ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Connecting…</> : "Connect MT5"}
              </Button>
              {!isFormValid && !checking && (
                <p className="text-xs text-white/80 text-center">Choose a broker, account number and server first.</p>
              )}
              <Button variant="outline"
                className="w-full h-12 border-white/20 text-white font-bold text-sm rounded-xl hover:bg-white/10"
                onClick={handleTest} disabled={busy || !isFormValid}>
                {status === "testing" ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Testing…</> : "Test server only"}
              </Button>
              <p className="text-[11px] text-white/70 text-center leading-relaxed">The test checks that the server answers. It does not check your MT5 login.</p>
            </>
          )}
          {connected && (
            <>
              <Button
                className="w-full h-12 bg-white/10 hover:bg-white/15 text-white font-bold text-sm rounded-xl border border-white/20"
                onClick={handleDisconnect} disabled={status === "disconnecting"}>
                {status === "disconnecting" ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Disconnecting…</> : <><Unplug className="w-4 h-4 mr-2" />Disconnect</>}
              </Button>
              <p className="text-xs text-white/75 text-center leading-relaxed">
                Disconnect asks the robot to stop and marks the account as disconnected in this app. It does not close your open
                trades, and MT5 stays logged in.
              </p>
            </>
          )}
        </div>

        {/* ── 5. WHAT IS SAVED ── */}
        <div className="flex items-start gap-2.5 px-1">
          <Info className="w-4 h-4 text-[#F5C542] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-white/75 leading-relaxed">
            This page never asks for your MT5 password. It saves only the broker, account number and server in your app settings.
          </p>
        </div>
      </div>
    </div>
  );
}
