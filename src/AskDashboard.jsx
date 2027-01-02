import React, { useEffect, useRef, useState } from "react";

const EXAMPLES = [
  "How is the website doing right now?",
  "How many chats are waiting for human support?",
  "Compare leads this month and last month",
  "What are the most common topics?"
];

export default function AskDashboard({ open, onClose, onUnauthorized }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const dialogRef = useRef(null), inputRef = useRef(null), bottomRef = useRef(null);
  const requestRef = useRef(null), closeRef = useRef(onClose), authRef = useRef(onUnauthorized);
  closeRef.current = onClose;
  authRef.current = onUnauthorized;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    inputRef.current?.focus();
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
      setLoading(false);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, loading, open]);

  function onKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...(dialogRef.current?.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), [tabindex="0"]'
    ) || [])];
    if (!items.length) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === items[0] || document.activeElement === dialogRef.current)) {
      event.preventDefault(); items[items.length - 1].focus();
    } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
      event.preventDefault(); items[0].focus();
    }
  }

  async function ask(value) {
    const q = value.trim();
    if (!q || q.length > 500 || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setQuestion("");
    setMessages(old => [...old, { role: "question", text: q }].slice(-20));
    setLoading(true);
    try {
      const response = await fetch("/api/chats", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ask", question: q, previous: plan }), signal: controller.signal
      });
      if (response.status === 401) { authRef.current(); return; }
      const data = await response.json();
      if (!response.ok || typeof data.answer !== "string") throw new Error(data.error || "Could not load insights.");
      if (controller.signal.aborted) return;
      setPlan(data.plan || null);
      setMessages(old => [...old, { role: "answer", text: data.answer }].slice(-20));
    } catch (error) {
      if (!controller.signal.aborted)
        setMessages(old => [...old, { role: "error", text: error.message || "Could not load insights. Try again." }].slice(-20));
    } finally {
      if (requestRef.current === controller) { requestRef.current = null; setLoading(false); }
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-5"
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="ask-title" tabIndex={-1}
        onKeyDown={onKeyDown}
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-emerald-400/20 bg-[#0a1422] text-white shadow-2xl sm:rounded-[28px]">
        <header className="flex items-start justify-between gap-4 border-b border-white/10 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Dashboard assistant</p>
            <h2 id="ask-title" className="mt-1 text-2xl font-bold">Ask Vowed Bond</h2>
            <p className="mt-1 text-sm text-slate-400">Explore website and dashboard activity using recorded data.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close assistant"
            className="rounded-xl border border-white/10 px-3 py-2 text-slate-300 hover:bg-white/10">✕</button>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5" aria-live="polite">
          {!messages.length && (
            <div className="space-y-2">
              <p className="text-sm text-slate-400">Try asking:</p>
              {EXAMPLES.map(example => <button key={example} type="button" onClick={() => ask(example)}
                className="block w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left text-sm text-slate-200 hover:bg-emerald-500/10">
                {example}
              </button>)}
            </div>
          )}
          {messages.map((message, index) => <div key={index}
            className={message.role === "question"
              ? "ml-6 rounded-2xl bg-emerald-500/15 px-4 py-3 text-sm text-emerald-100"
              : "mr-3 whitespace-pre-line rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm leading-relaxed " +
                (message.role === "error" ? "text-amber-200" : "text-slate-200")}>
            {message.text}
          </div>)}
          {loading && <p className="text-sm text-emerald-300">Checking the latest data…</p>}
          <div ref={bottomRef} />
        </div>
        <form className="border-t border-white/10 p-4" onSubmit={event => { event.preventDefault(); ask(question); }}>
          <div className="flex gap-2">
            <input ref={inputRef} value={question} onChange={event => setQuestion(event.target.value)}
              maxLength={500} placeholder="Ask about your website or dashboard…"
              aria-label="Your question" className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/20 px-3 py-3 text-sm outline-none focus:border-emerald-400" />
            <button type="submit" disabled={loading || !question.trim()}
              className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-black disabled:opacity-40">Ask</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Dates use UTC. This chat clears on page reload. Complex questions request zero-data-retention routing from OpenRouter.</p>
        </form>
      </section>
    </div>
  );
}
