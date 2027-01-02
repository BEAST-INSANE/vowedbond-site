import React, { useEffect, useRef, useState } from "react";

const INITIAL = {
  businessName: "Acme Bakery",
  botName: "Acme Assistant",
  brief: "Answer customer questions, help with bookings, and guide visitors to the right information."
};
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

export default function AssistantBuilder() {
  const [draft, setDraft] = useState(INITIAL);
  const [config, setConfig] = useState(INITIAL);
  const [logo, setLogo] = useState("");
  const [previewLogo, setPreviewLogo] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(null), logoRef = useRef(null), scrollRef = useRef(null), fileRef = useRef(null);

  useEffect(() => () => {
    requestRef.current?.abort();
    if (logoRef.current) URL.revokeObjectURL(logoRef.current);
  }, []);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy]);

  function pickLogo(event) {
    const file = event.target.files?.[0];
    setError("");
    if (file && (!LOGO_TYPES.includes(file.type) || file.size > 2 * 1024 * 1024)) {
      setError("Choose a PNG, JPEG or WebP image under 2 MB.");
      event.target.value = "";
      return;
    }
    const next = file ? URL.createObjectURL(file) : "";
    const previous = logoRef.current;
    logoRef.current = next; setLogo(next); setReady(false);
    // The generated preview no longer uses the old object URL.
    setPreviewLogo("");
    if (previous) URL.revokeObjectURL(previous);
  }

  function generate(event) {
    event.preventDefault();
    const clean = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim()]));
    if (!clean.businessName || !clean.botName || !clean.brief) {
      setError("Enter a business name, assistant name and brief."); return;
    }
    requestRef.current?.abort(); requestRef.current = null;
    setBusy(false); setConfig(clean); setPreviewLogo(logo);
    setMessages([]); setInput(""); setError(""); setReady(true);
  }

  async function send(event) {
    event.preventDefault();
    const text = input.trim();
    if (!text || !ready || requestRef.current) return;
    const next = [...messages, { role: "user", content: text }].slice(-9);
    const controller = new AbortController();
    requestRef.current = controller; setBusy(true); setError(""); setInput("");
    setMessages(next);
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", ...config, messages: next }), signal: controller.signal
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.reply !== "string") {
        const message = typeof data?.error === "string" ? data.error :
          response.status === 429 ? "Preview limit reached. Please try again later." : "AI preview is unavailable right now. Please try again later.";
        throw new Error(message);
      }
      if (!controller.signal.aborted) setMessages(old => [...old, { role: "assistant", content: data.reply }]);
    } catch (err) {
      if (!controller.signal.aborted) {
        setMessages(old => old.slice(0, -1)); setInput(text);
        setError(err.message || "Preview unavailable. Try again later.");
      }
    } finally {
      if (requestRef.current === controller) { requestRef.current = null; setBusy(false); }
    }
  }

  return <section id="builder" className="py-20 md:py-28">
    <div className="mx-auto max-w-3xl text-center">
      <p className="text-xl font-semibold uppercase tracking-[0.16em] text-emerald-400 md:text-[22px]">Build Your Own AI Assistant</p>
      <h2 className="display-font mt-8 text-4xl font-bold leading-tight md:text-6xl">Create And Preview Your <span className="text-emerald-400">Assistant</span></h2>
      <p className="mt-5 text-base text-slate-300 md:text-xl">Try a temporary assistant with your business name, instructions and logo.</p>
    </div>
    <div className="mt-12 grid items-start gap-6 lg:grid-cols-2">
      <form onSubmit={generate} className="space-y-5 rounded-[2rem] border border-white/10 bg-white/[0.03] p-6 md:p-8">
        {[["businessName", "Business name", 60], ["botName", "Assistant name", 60]].map(([key, label, max]) =>
          <label key={key} className="block text-sm font-medium text-slate-300">{label}
            <input value={draft[key]} maxLength={max} required
              onChange={e => { setDraft(old => ({ ...old, [key]: e.target.value })); setReady(false); }}
              className="mt-2 w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-emerald-400" />
          </label>)}
        <label className="block text-sm font-medium text-slate-300">What should the assistant know?
          <textarea value={draft.brief} maxLength={1000} required rows={4}
            onChange={e => { setDraft(old => ({ ...old, brief: e.target.value })); setReady(false); }}
            className="mt-2 w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-emerald-400" />
        </label>
        <label className="block text-sm font-medium text-slate-300">Logo (optional)
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={pickLogo}
            className="mt-2 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-emerald-500 file:px-4 file:py-2 file:font-semibold file:text-black" />
          <span className="mt-1 block text-xs text-slate-400">PNG, JPEG or WebP, up to 2 MB. The logo stays on this device.</span>
        </label>
        {logo && <button type="button" onClick={() => { URL.revokeObjectURL(logoRef.current); logoRef.current = ""; if (fileRef.current) fileRef.current.value = ""; setLogo(""); setPreviewLogo(""); setReady(false); }}
          className="text-sm text-slate-300 underline">Remove logo</button>}
        <button type="submit" className="w-full rounded-full bg-emerald-500 px-6 py-3 font-bold text-black hover:bg-emerald-400">Generate preview</button>
        <p className="text-xs text-slate-400">Preview only. Nothing is published or saved as an assistant.</p>
      </form>
      <div className="rounded-[2rem] border border-emerald-500/20 bg-[#06110b] p-5 shadow-2xl md:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald-400">Interactive preview</p>
        <div className="mt-4 flex items-center gap-3">
          {previewLogo ? <img src={previewLogo} alt="" className="h-12 w-12 rounded-xl object-contain" /> :
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 font-bold text-emerald-300">
              {config.businessName.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("")}
            </div>}
          <div><h3 className="text-xl font-bold">{config.botName}</h3><p className="text-sm text-slate-400">For {config.businessName}</p></div>
        </div>
        <div ref={scrollRef} className="mt-5 max-h-80 space-y-3 overflow-y-auto" aria-live="polite">
          <p className="rounded-2xl bg-white/10 p-3 text-sm text-slate-200">Hi! I’m {config.botName}. How can I help you today?</p>
          {messages.map((m, i) => <p key={i} className={"rounded-2xl p-3 text-sm whitespace-pre-wrap " +
            (m.role === "user" ? "ml-6 bg-emerald-500 text-black" : "mr-6 bg-white/10 text-slate-200")}>{m.content}</p>)}
          {busy && <p className="text-sm text-emerald-300">Thinking…</p>}

        </div>
        <form onSubmit={send} className="mt-4 flex gap-2">
          <input value={input} onChange={e => setInput(e.target.value)} maxLength={600} disabled={!ready || busy}
            aria-label="Message preview assistant" placeholder={ready ? "Try a customer question…" : "Generate a preview first"}
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/20 px-3 py-3 text-sm text-white outline-none focus:border-emerald-400" />
          <button type="submit" disabled={!ready || busy || !input.trim()}
            className="rounded-xl bg-emerald-500 px-4 py-3 font-bold text-black disabled:opacity-40">Send</button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-amber-200">{error}</p>}
        <p className="mt-3 text-xs text-slate-400">Preview messages and the brief are sent to the AI provider. Don’t include private information.</p>
      </div>
    </div>
  </section>;
}
