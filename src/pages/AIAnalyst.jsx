import React, { useState, useEffect, useRef } from "react";
import { motion, MotionConfig } from "framer-motion";
import { Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import ReactMarkdown from "react-markdown";
import MobileHeader from "@/components/MobileHeader";

const SUGGESTIONS = [
  "Summarize my trading performance today",
  "Which strategy has the best win rate?",
  "Why was my last trade filtered out?",
  "What's my current risk configuration?",
  "Show me my recent market structure signals",
];

export default function AIAnalyst() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Ask a question about your trades, signals or settings. An external AI server writes the answer. If that server is not running, no answer will arrive. Check any figure against your MT5 history before you act on it." },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);
  const pollingRef = useRef(null);

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, []);

  const send = async (text) => {
    const msg = text || input.trim();
    if (!msg || loading) return;
    setInput("");
    setLoading(true);

    // Add user message immediately
    const userMsg = { role: "user", content: msg };
    const pendingId = `pending-${Date.now()}`;
    const placeholderMsg = { role: "assistant", content: "Question sent. Waiting for the AI server.", _pending: true, _id: pendingId };
    setMessages((prev) => [...prev, userMsg, placeholderMsg]);

    try {
      // Create an AnalysisRequest — the external bridge server polls these
      const req = await base44.entities.AnalysisRequest.create({
        request_type: "general",
        context: msg,
        status: "pending",
      });

      if (!req || !req.id) {
        setMessages((prev) => prev.map((m) => m._id === pendingId
          ? { ...m, content: "Failed to create analysis request. Please try again.", _pending: false }
          : m));
        setLoading(false);
        return;
      }

      // Poll for the result (every 5s, up to ~2 minutes)
      let attempts = 0;
      const maxAttempts = 24;

      const poll = async () => {
        attempts++;
        try {
          const record = await base44.entities.AnalysisRequest.get(req.id);
          if (!record) return;

          if (record.status === "done") {
            if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; }
            setMessages((prev) => prev.map((m) => m._id === pendingId
              ? { ...m, content: record.result || "Analysis completed (no result text).", _pending: false }
              : m));
            setLoading(false);
          } else if (record.status === "error") {
            if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; }
            setMessages((prev) => prev.map((m) => m._id === pendingId
              ? { ...m, content: `Analysis error: ${record.error_message || "Unknown error"}`, _pending: false }
              : m));
            setLoading(false);
          } else if (attempts >= maxAttempts) {
            if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; }
            setMessages((prev) => prev.map((m) => m._id === pendingId
              ? { ...m, content: "The AI server did not answer in time. Please try again later.", _pending: false }
              : m));
            setLoading(false);
          }
        } catch (e) {
          // Network blip — keep polling
        }
      };

      await poll(); // immediate first check
      if (loading) {
        pollingRef.current = setInterval(poll, 15000);
      }
    } catch (e) {
      setMessages((prev) => prev.map((m) => m._id === pendingId
        ? { ...m, content: "Connection error. Please try again.", _pending: false }
        : m));
      setLoading(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="h-[100dvh] bg-black flex flex-col max-w-md mx-auto">
      <MobileHeader title="AI Analyst" subtitle="Questions about your trading" onBack={() => navigate("/")} />

      {/* Messages */}
      <div ref={scrollRef} aria-live="polite" className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3">
        {messages.map((m, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={m.role === "user" ? "flex justify-end" : "flex justify-start"}
          >
            <div className={m.role === "user"
              ? "max-w-[85%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-sm"
              : "max-w-[90%] rounded-2xl rounded-tl-sm px-3.5 py-2.5"}
              style={m.role === "user"
                ? { background: "rgba(245,197,66,0.12)", border: "1px solid rgba(245,197,66,0.25)" }
                : { background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              {m.role === "user"
                ? <p className="text-white/90 text-sm break-words">{m.content}</p>
                : <ReactMarkdown className="text-sm text-white/90 break-words prose prose-sm prose-invert max-w-none [&>p]:my-1 [&>ul]:my-1 [&>ol]:my-1 [&>li]:my-0.5">{m.content}</ReactMarkdown>}
            </div>
          </motion.div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-tl-sm px-3.5 py-2.5 flex items-center gap-2"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              <motion.span className="w-1.5 h-1.5 shrink-0 rounded-full bg-[#F5C542]"
                animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1, repeat: Infinity }} />
              <span className="text-xs text-white/70">Waiting for the AI server. If nothing arrives after a few minutes, leave this page and ask again later.</span>
            </div>
          </div>
        )}
      </div>

      {/* Suggestions */}
      {messages.length <= 1 && (
        <div className="px-4 pb-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => send(s)}
              className="min-h-11 text-left text-xs text-[#F5C542] px-3 py-2 rounded-lg transition hover:bg-[#F5C542]/10"
              style={{ border: "1px solid rgba(245,197,66,0.2)" }}>
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="shrink-0 px-3" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>
        <div className="flex items-center gap-2 rounded-2xl px-3 py-2"
          style={{ background: "rgba(12,12,12,0.97)", border: "1px solid rgba(245,197,66,0.15)", backdropFilter: "blur(14px)" }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") send(); }}
            aria-label="Your question"
            placeholder="Ask about your trading…"
            className="flex-1 min-w-0 h-11 bg-transparent text-base text-white placeholder:text-white/50 outline-none"
          />
          <button type="button" aria-label="Send question" onClick={() => send()} disabled={!input.trim() || loading}
            className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center disabled:opacity-30 transition"
            style={{ background: "rgba(245,197,66,0.15)", border: "1px solid rgba(245,197,66,0.3)" }}>
            <Send className="w-4 h-4 text-[#F5C542]" />
          </button>
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}