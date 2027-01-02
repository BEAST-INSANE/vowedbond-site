import React, { useEffect, useRef } from "react";

// The demo fades this dialog in and out. While hidden, it must never
// intercept clicks or keyboard focus on the dashboard beneath it.
export default function SummaryDialog({ open, visible, data, loading = false, name, onClose, onRetry }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!open || !visible || (!data && !loading)) return;
    const previous = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open, visible, !!data || loading]);

  useEffect(() => {
    if (open && visible && loading) dialogRef.current?.focus();
  }, [open, visible, loading]);

  if (!open || (!data && !loading)) return null;

  function handleKeyDown(event) {
    if (!visible) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const buttons = [...(dialogRef.current?.querySelectorAll("button:not([disabled])") || [])];
    if (!buttons.length) { event.preventDefault(); return; }
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 transition-opacity duration-300 ease-out motion-reduce:transition-none ${visible ? "opacity-100" : "opacity-0 pointer-events-none"}`}
      aria-hidden={!visible || undefined}
      onClick={event => { if (visible && event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal={visible || undefined}
        aria-labelledby="ai-summary-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[32px] bg-[#0b1220] border border-white/10 shadow-[0_25px_80px_rgba(0,0,0,0.55)] transition-all duration-300 ease-out transform-gpu outline-none motion-reduce:transition-none ${visible ? "opacity-100 scale-100 translate-y-0" : "opacity-0 scale-[0.96] translate-y-2"}`}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <div id="ai-summary-title" className="text-xl font-bold">AI Summary</div>
            <div className="text-sm text-slate-400">{name || "Conversation"}</div>
          </div>
          <button type="button" aria-label="Close AI Summary" tabIndex={visible ? 0 : -1} onClick={onClose}
            className="w-10 h-10 rounded-2xl border border-white/10 bg-white/[0.04]">×</button>
        </div>
        <div className="p-5 space-y-4">
          {loading ? (
            <p role="status" className="text-slate-300">Reading the conversation and preparing a summary…</p>
          ) : <>
          {data.source && <p className="text-xs text-slate-400">{
            data.source === "ai" ? (data.partial ? "AI-generated from recent messages" : "AI-generated from the conversation") :
            data.source === "demo" ? "Sample summary" : "AI unavailable · showing recent customer messages"
          }</p>}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="text-xs uppercase tracking-[0.25em] text-emerald-400">Summary</div>
            <p className="mt-2 text-slate-200 leading-relaxed">{data.summary}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Sentiment", data.sentiment],
              ["Lead Potential", data.leadPotential],
              ["Topics", (data.topics || []).join(", ") || "Not assessed"]
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="text-xs text-slate-400">{label}</div>
                <div className="mt-1 font-semibold">{value}</div>
              </div>
            ))}
          </div>
          </>}
          <div className="flex justify-end gap-3">
            {!loading && data?.source === "fallback" && onRetry && (
              <button type="button" tabIndex={visible ? 0 : -1} onClick={onRetry}
                className="px-4 py-3 rounded-2xl border border-white/15 text-slate-200">Try AI again</button>
            )}
            <button type="button" tabIndex={visible ? 0 : -1} onClick={onClose}
              className="px-5 py-3 rounded-2xl bg-emerald-500 text-black font-bold">Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}
