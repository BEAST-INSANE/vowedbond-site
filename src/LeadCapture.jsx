import React, { useEffect, useState } from "react";
import { validateLeadDetails } from "../lib/lead-events.mjs";

const field = "mt-1 w-full rounded-xl border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none focus:border-emerald-400";

export default function LeadCapture({ ready, conversationId, userName, shared, onSaved, onRemoved, onSessionExpired, openRequest = 0, collectEmails = true, collectPhones = true }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (openRequest && (collectEmails || collectPhones || shared)) { setOpen(true); setError(""); setConfirmRemove(false); }
  }, [openRequest, collectEmails, collectPhones, shared]);

  async function submit(event) {
    event.preventDefault();
    if (busy || !ready) return;
    const result = validateLeadDetails({ email: collectEmails ? email : "", phone: collectPhones ? phone : "", consent });
    if (!result.value) { setError(result.error); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, userName, ...result.value })
      });
      if (response.status === 401) {
        onSessionExpired();
        throw new Error("Your chat session changed. Please submit again once connected.");
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || "Could not confirm your details. Please try again.");
      setEmail(""); setPhone(""); setConsent(false); setOpen(false);
      onSaved();
    } catch (err) {
      setError(err.message === "Failed to fetch" ? "Could not confirm your details. Please try again." : err.message || "Please try again.");
    } finally { setBusy(false); }
  }

  async function remove() {
    if (busy || !ready) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", conversationId, userName })
      });
      if (response.status === 401) onSessionExpired();
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error("Could not confirm removal. Please try again.");
      setEmail(""); setPhone(""); setConsent(false); setConfirmRemove(false); setOpen(false);
      onRemoved();
    } catch (err) { setError(err.message || "Could not confirm removal."); }
    finally { setBusy(false); }
  }

  if (!shared && !collectEmails && !collectPhones) return null;
  return <div className="mt-3 border-t border-white/10 pt-3">
    <button type="button" onClick={() => { setOpen(value => !value); setError(""); setConfirmRemove(false); }}
      aria-expanded={open} className="text-sm font-semibold text-emerald-300 hover:text-emerald-200">
      {open ? "Close contact form" : shared ? "Update contact details" : "Share contact details"}
    </button>
    {shared && !open && <p role="status" className="mt-1 text-xs text-emerald-300">Contact details shared.</p>}
    {shared && open && <div className="mt-2 text-xs text-slate-300">
      {confirmRemove ? <>
        <p>Remove the contact details shared in this chat?</p>
        <div className="mt-2 flex gap-3">
          <button type="button" disabled={busy || !ready} onClick={remove} className="text-red-300">Confirm removal</button>
          <button type="button" disabled={busy} onClick={() => setConfirmRemove(false)}>Cancel</button>
        </div>
      </> : <button type="button" onClick={() => setConfirmRemove(true)} className="text-red-300">Remove shared details</button>}
    </div>}
    {open && <form onSubmit={submit} className="mt-2 max-h-[38dvh] space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-sm text-slate-300">Tell us what you need in chat, then share an email or phone number for a follow-up.</p>
      {shared && <p className="text-xs text-slate-400">Submitting replaces the details previously shared.</p>}
      {collectEmails && <label className="block text-xs text-slate-300">Email (optional)
        <input className={field} type="email" autoComplete="email" maxLength={254} value={email}
          onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
      </label>}
      {collectPhones && <label className="block text-xs text-slate-300">Phone (optional)
        <input className={field} type="tel" autoComplete="tel" maxLength={32} value={phone}
          onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" />
      </label>}
      <label className="flex items-start gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 accent-emerald-500" />
        I agree to be contacted about this request.
      </label>
      {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
      {!ready && <p role="status" className="text-xs text-slate-400">Connect to secure chat before sending.</p>}
      <button type="submit" disabled={busy || !ready}
        className="rounded-full bg-emerald-500 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
        {busy ? "Saving…" : "Send contact details"}
      </button>
    </form>}
  </div>;
}
