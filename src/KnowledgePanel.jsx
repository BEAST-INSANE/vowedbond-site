import React, { useState } from "react";

const TABS = ["approved", "pending", "disabled"];
const blank = () => ({ question: "", category: "General", notes: "", answer: "" });
const button = "rounded-full border border-white/10 px-4 py-2 text-sm transition hover:bg-white/10 disabled:opacity-50";
const input = "mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-white";

export default function KnowledgePanel({ rows, tab, setTab, loading, loadError, onRetry, onRow, onUnauthorized }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function openForm(row = null) {
    setEditing(row?.id || "new");
    setForm(row ? { question: row.question, category: row.category || "General",
      notes: row.notes || "", answer: row.answer || "" } : blank());
    setError("");
  }

  async function request(action, extra) {
    const response = await fetch("/api/knowledge", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra })
    });
    if (response.status === 401) { onUnauthorized(); throw new Error("Please sign in again."); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not update the topic.");
    return data;
  }

  async function act(action, extra = {}) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const data = await request(action, extra);
      if (action === "draft") {
        setForm(old => ({ ...old, answer: data.answer }));
      } else {
        onRow(data);
        if (action === "create" || action === "edit") {
          setEditing(null); setForm(blank()); setTab("pending");
        } else if (data.status) setTab(data.status);
      }
    } catch (err) { setError(err.message || "Could not update the topic."); }
    finally { setBusy(false); }
  }

  function submit(e) {
    e.preventDefault();
    if (!form.question.trim() || !form.category.trim()) return;
    act(editing === "new" ? "create" : "edit", {
      ...(editing === "new" ? {} : { id: editing }), ...form
    });
  }
  const visible = rows.filter(row => row.status === tab);
  const groups = [...new Set(visible.map(row => row.category || "General"))];

  return <section className="space-y-4">
    <div className="rounded-[32px] border border-white/10 bg-white/[0.04] p-4 md:p-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-semibold text-lg">AI Knowledge Base</h2>
          <p className="text-sm text-slate-400">Similar customer questions are grouped automatically. Give the AI short notes, then review its draft.</p>
        </div>
        <button type="button" className="rounded-full bg-emerald-500 px-4 py-2 text-sm text-black hover:bg-emerald-400"
          disabled={busy || loading} onClick={() => openForm()}>Add topic manually</button>
      </div>
      {editing !== null && <form onSubmit={submit} className="mt-5 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
        <h3 className="font-semibold">{editing === "new" ? "New topic" : "Teach the AI"}</h3>
        <label className="block text-sm text-slate-300">Question
          <input required maxLength={500} className={input} value={form.question}
            onChange={e => setForm({ ...form, question: e.target.value })} />
        </label>
        <label className="block text-sm text-slate-300">Category
          <input required maxLength={60} className={input} value={form.category}
            onChange={e => setForm({ ...form, category: e.target.value })} />
        </label>
        <label className="block text-sm text-slate-300">Your short notes
          <textarea rows={3} maxLength={2000} className={input} value={form.notes}
            placeholder="For example: pricing depends on project scope"
            onChange={e => setForm({ ...form, notes: e.target.value })} />
        </label>
        <button type="button" className={button} disabled={busy || !form.question.trim() || !form.notes.trim()}
          onClick={() => act("draft", { question: form.question, notes: form.notes })}>
          {busy ? "Working…" : "Draft answer with AI"}
        </button>
        <label className="block text-sm text-slate-300">Answer draft
          <textarea rows={4} maxLength={2000} className={input} value={form.answer}
            onChange={e => setForm({ ...form, answer: e.target.value })} />
        </label>
        <p className="text-xs text-slate-400">Review the draft for accuracy. Only approved answers go to customers. Don’t include passwords or private details.</p>
        <div className="flex gap-2">
          <button type="submit" className="rounded-full bg-emerald-500 px-4 py-2 text-sm text-black disabled:opacity-50"
            disabled={busy || !form.question.trim() || !form.category.trim()}>Save for review</button>
          <button type="button" className={button} disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
        </div>
      </form>}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      <div className="mt-5 flex gap-2" role="tablist" aria-label="Topic status">
        {TABS.map(status => <button key={status} type="button" role="tab" aria-selected={tab === status}
          onClick={() => { setTab(status); setError(""); }}
          className={`rounded-full border px-3 py-2 text-xs capitalize ${tab === status ? "border-emerald-400 bg-emerald-500 text-black" : "border-white/10 text-slate-300"}`}>
          {status} ({rows.filter(row => row.status === status).length})
        </button>)}
      </div>
      {loading ? <p className="mt-5 text-sm text-slate-400">Loading topics…</p> :
        loadError ? <div className="mt-5 text-sm text-red-300" role="alert">{loadError} <button type="button" className={button} onClick={onRetry}>Retry</button></div> :
        visible.length === 0 ? <p className="mt-5 text-sm text-slate-400">No {tab} topics yet. Customer questions will appear here as they come in.</p> :
        <div className="mt-5 space-y-5">
          {groups.map(group => <section key={group}>
            <h3 className="mb-2 text-sm font-semibold text-emerald-300">{group}</h3>
            <div className="grid gap-4 lg:grid-cols-2">
              {visible.filter(row => (row.category || "General") === group).map(row => <article key={row.id}
                className="rounded-[24px] border border-white/10 bg-white/[0.03] p-5">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-400">{row.status} · {row.seen_count || 0} questions</p>
                <h4 className="mt-2 text-lg font-bold">{row.question}</h4>
                {row.answer ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{row.answer}</p> :
                  <p className="mt-3 text-sm text-slate-400">Needs your short answer notes.</p>}
                {row.examples?.length > 0 && <details className="mt-3 text-sm text-slate-300">
                  <summary className="cursor-pointer">Similar questions</summary>
                  <ul className="mt-2 list-disc pl-5">{row.examples.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </details>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className={button} disabled={busy} onClick={() => openForm(row)}>{row.status === "pending" ? "Teach AI" : "Edit"}</button>
                  {row.status === "pending" && <>
                    <button type="button" className="rounded-full bg-emerald-500 px-4 py-2 text-sm text-black disabled:opacity-50"
                      disabled={busy || !row.answer?.trim()} onClick={() => act("approve", { id: row.id })}>Approve</button>
                    <button type="button" className={button} disabled={busy} onClick={() => act("reject", { id: row.id })}>Reject</button>
                  </>}
                  {row.status === "approved" && <button type="button" className={button} disabled={busy} onClick={() => act("disable", { id: row.id })}>Disable</button>}
                  {row.status === "disabled" && <button type="button" className={button} disabled={busy} onClick={() => act("restore", { id: row.id })}>Restore to review</button>}
                </div>
              </article>)}
            </div>
          </section>)}
        </div>}
    </div>
  </section>;
}
