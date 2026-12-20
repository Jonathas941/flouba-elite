/**
 * Close-command follow-up.
 *
 * A close / close-all reply from the bridge only means "queued". The bridge
 * cancels close and modify commands the EA hasn't picked up within ~2 minutes
 * (code COMMAND_EXPIRED), e.g. while MT5 is offline. When that happens the
 * position is STILL OPEN, so the user must be told clearly.
 *
 * watchCloseCommand polls the command for up to ~3 minutes and reports the
 * outcome through toast. It never re-sends a close by itself.
 */
import { mt5Api } from "@/lib/mt5Api";

const POLL_MS = 15000;
const MAX_MS = 3 * 60 * 1000;
const _watching = new Set();

export function getCommandId(res) {
  return res?.data?.commandId || res?.data?.command_id || null;
}

export function watchCloseCommand(commandId, toast, label = "Close") {
  if (!commandId || !toast || _watching.has(commandId)) return;
  _watching.add(commandId);
  const started = Date.now();

  const tick = async () => {
    let state = "pending";
    let message = null;
    try {
      const res = await mt5Api.commandStatus(commandId);
      state = res?.data?.state || "unknown";
      message = res?.data?.message || null;
    } catch {
      state = "unknown";
    }

    if (state === "expired") {
      _watching.delete(commandId);
      toast({
        title: `⚠ ${label} NOT executed`,
        description:
          "MT5 did not pick up the command within 2 minutes, so it was cancelled. " +
          "The position is STILL OPEN. Send the close again, or close it in the MT5 app.",
        variant: "destructive",
        duration: 30000,
      });
      return;
    }
    if (state === "failed") {
      _watching.delete(commandId);
      toast({
        title: `⚠ ${label} failed`,
        description: (message ? `${message}. ` : "") + "Check your open positions in MT5.",
        variant: "destructive",
        duration: 20000,
      });
      return;
    }
    if (state === "done") {
      _watching.delete(commandId);
      toast({ title: `${label} executed`, description: "MT5 confirmed the close.", duration: 5000 });
      return;
    }
    if (Date.now() - started >= MAX_MS) {
      _watching.delete(commandId);
      // "unknown" = status not available from the bridge; stay quiet then.
      if (state === "pending") {
        toast({
          title: `${label}: no confirmation yet`,
          description: "MT5 has not confirmed this close. Check your open positions.",
          variant: "destructive",
          duration: 20000,
        });
      }
      return;
    }
    setTimeout(tick, POLL_MS);
  };

  setTimeout(tick, POLL_MS);
}
