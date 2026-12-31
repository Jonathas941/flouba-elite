import React from "react";
import { AlertTriangle, CheckCircle2, Loader2, PencilLine } from "lucide-react";

const VIEW = {
  dirty:  { icon: PencilLine,    tone: "text-amber-300", text: "You have unsaved changes." },
  saving: { icon: Loader2,       tone: "text-white/80",  text: "Saving…" },
  saved:  { icon: CheckCircle2,  tone: "text-green-400", text: "Saved." },
  failed: { icon: AlertTriangle, tone: "text-red-300",   text: "Not saved." },
  clean:  { icon: CheckCircle2,  tone: "text-white/70",  text: "No unsaved changes." },
};

/** One line that always says whether what is on screen has been saved. */
export default function SaveState({ state = "clean", detail = "" }) {
  const v = VIEW[state] || VIEW.clean;
  return (
    <p role="status" className={`flex items-start gap-2 text-xs leading-snug ${v.tone}`}>
      <v.icon className={`w-4 h-4 shrink-0 ${state === "saving" ? "animate-spin" : ""}`} aria-hidden="true" />
      <span className="min-w-0 break-words">{v.text}{detail ? ` ${detail}` : ""}</span>
    </p>
  );
}
