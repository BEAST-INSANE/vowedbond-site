import React, { useEffect, useRef, useState } from "react";
import { BULK_DRAFT_LIMIT } from "../lib/knowledge-bulk.mjs";

const PAGE_SIZE = 10;
const button = "rounded-full border border-white/10 px-4 py-2 text-sm transition hover:bg-white/10 disabled:opacity-50";
const field = "mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white";
const finished = entry => ["saved", "skipped", "uncertain"].includes(entry.status);

export default function BulkKnowledgeDraft({ rows, onRow, onUnauthorized, onClose, onRefresh }) {
  const [entries, setEntries] = useState(() => rows
    .filter(row => row.status === "pending" && !row.answer?.trim())
    .map(row => ({ id: row.id, question: row.question, updatedAt: row.updated_at,
      notes: row.notes || "", originalNotes: row.notes || "", selected: true, status: "", message: "" })));
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  const ready = entries.filter(entry => entry.selected && entry.notes.trim() && !finished(entry) && entry.status !== "needs_details");
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const shown = entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function update(id, changes) {
    setEntries(old => old.map(entry => entry.id === id ? { ...entry, ...changes } : entry));
  }

  function close(refresh = false) {
    if (busy) return;
    if (entries.some(entry => entry.status !== "saved" && entry.notes !== entry.originalNotes) &&
        !window.confirm("Close bulk drafting? Unsaved notes in this panel will be discarded.")) return;
    onClose();
    if (refresh) onRefresh();
  }

  async function generate() {
    if (busy || locked || !ready.length) return;
    const work = [...ready];
    setBusy(true); setError(""); setProgress({ done: 0, total: work.length });
    try {
      for (let offset = 0; offset < work.length; offset += BULK_DRAFT_LIMIT) {
        if (!mounted.current) return;
        const batch = work.slice(offset, offset + BULK_DRAFT_LIMIT);
        const response = await fetch("/api/knowledge", { method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "bulk-draft",
            items: batch.map(({ id, notes, updatedAt }) => ({ id, notes, updatedAt })) }) });
        if (response.status === 401) { onUnauthorized(); return; }
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const failure = new Error(data?.error || "Bulk drafting could not be confirmed.");
          failure.safeToRetry = response.status === 429 ||
            (response.status === 503 && data?.error === "AI drafts are unavailable. No drafts were saved in this batch.");
          throw failure;
        }
        if (!Array.isArray(data?.results) || data.results.length !== batch.length ||
            batch.some(entry => !data.results.some(result => result.id === entry.id &&
              ["saved", "needs_details", "skipped", "uncertain"].includes(result.status) &&
              (result.status !== "saved" || (result.row?.id === entry.id && result.row?.status === "pending"))))) {
          throw new Error("Bulk drafting could not be confirmed.");
        }
        const results = new Map(data.results.map(result => [result.id, result]));
        for (const result of results.values()) if (result.status === "saved" && result.row) onRow(result.row);
        if (!mounted.current) return;
        setEntries(old => old.map(entry => {
          const result = results.get(entry.id);
          return result ? { ...entry, status: result.status, message: result.message || "" } : entry;
        }));
        setProgress({ done: Math.min(offset + batch.length, work.length), total: work.length });
      }
    } catch (err) {
      if (!mounted.current) { onRefresh(); return; }
      if (err.safeToRetry) {
        setError((err.message || "Bulk drafting failed.") + " Earlier batches, if any, are already saved.");
      } else {
        setError((err.message || "Bulk drafting failed.") + " Refresh topics before retrying; some drafts may have been saved.");
        setLocked(true);
      }
    } finally { if (mounted.current) setBusy(false); }
  }

  return <section aria-label="Bulk FAQ drafting" className="mt-5 space-y-4 rounded-2xl border border-emerald-500/20 bg-black/20 p-4">
    <div>
      <h3 className="font-semibold">Bulk draft pending FAQs</h3>
      <p className="mt-1 text-sm text-slate-400">Add short facts to the topics you want to draft. Only topics with notes are sent to AI. Saved drafts remain pending for review.</p>
      <p className="mt-1 text-xs text-slate-400">Existing answers are never overwritten. AI generation may use provider credits; don’t include private details.</p>
    </div>
    {!entries.length ? <p className="text-sm text-slate-400">No pending topics without an answer draft.</p> :
      <div className="space-y-3">
        {shown.map(entry => <div key={entry.id} className="rounded-xl border border-white/10 p-3">
          <label className="flex items-start gap-2 text-sm font-semibold text-slate-200">
            <input type="checkbox" className="mt-1 accent-emerald-500" checked={entry.selected}
              disabled={busy || locked || finished(entry)}
              onChange={e => update(entry.id, { selected: e.target.checked })} />
            {entry.question}
          </label>
          <label className="mt-2 block text-xs text-slate-400">Short notes
            <textarea rows={2} maxLength={2000} className={field} value={entry.notes}
              placeholder="Add the facts the answer should use"
              disabled={busy || locked || finished(entry)}
              onChange={e => update(entry.id, { notes: e.target.value, status: "", message: "" })} />
          </label>
          {entry.status && <p className="mt-2 text-xs text-emerald-300">
            {entry.status === "saved" ? "Draft saved for review." : entry.message || "Check this topic before retrying."}
          </p>}
        </div>)}
        {pages > 1 && <div className="flex items-center gap-3 text-sm text-slate-400">
          <button type="button" className={button} disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
          Page {page + 1} of {pages}
          <button type="button" className={button} disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>}
      </div>}
    {progress && <p role="status" className="text-sm text-slate-300">Processed {progress.done} of {progress.total} topics.</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded-full bg-emerald-500 px-4 py-2 text-sm text-black disabled:opacity-50"
        disabled={busy || locked || !ready.length} onClick={generate}>
        {busy ? "Drafting…" : `Generate & save ${ready.length} draft${ready.length === 1 ? "" : "s"}`}
      </button>
      {(locked || entries.some(entry => ["skipped", "uncertain"].includes(entry.status))) &&
        <button type="button" className={button} disabled={busy} onClick={() => close(true)}>Refresh topics</button>}
      <button type="button" className={button} disabled={busy} onClick={() => close()}>Close bulk draft</button>
    </div>
  </section>;
}
