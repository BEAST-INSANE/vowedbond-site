import { allowRate, knowledgeRequest } from "./db.mjs";
import { rateBucket } from "./security.mjs";
import { validateBulkItems, eligibleBulkTopic } from "./knowledge-bulk.mjs";
import { draftKnowledgeBatch } from "./knowledge-ai.mjs";

const fields = "id,question,category,notes,answer,status,examples,seen_count,last_seen_at,created_at,updated_at";

export async function bulkDraftHandler(req, res) {
  const items = validateBulkItems(req.body?.items);
  if (!items) return res.status(400).json({ error: "Select up to eight pending topics with short notes." });

  const rows = await knowledgeRequest({ query: {
    id: `in.(${items.map(item => item.id).join(",")})`, select: fields, limit: items.length
  } });
  const byId = new Map(rows.map(row => [row.id, row]));
  const ready = items.filter(item => eligibleBulkTopic(byId.get(item.id), item));
  const results = new Map(items.filter(item => !ready.includes(item)).map(item => [item.id, {
    id: item.id, status: "skipped", message: "This topic changed or already has an answer. Refresh to review it."
  }]));
  if (ready.length) {
    if (!(await allowRate(rateBucket(req, "knowledge-bulk-draft"), 12, 3600)))
      return res.status(429).json({ error: "Bulk draft limit reached. Try again later." });
    let drafts;
    try {
      drafts = await draftKnowledgeBatch(ready.map(item => ({
        id: item.id, question: byId.get(item.id).question, notes: item.notes
      })));
    } catch {
      return res.status(503).json({ error: "AI drafts are unavailable. No drafts were saved in this batch." });
    }
    await Promise.all(ready.map(async item => {
      const row = byId.get(item.id), draft = drafts.get(item.id);
      if (draft.needsDetails) {
        results.set(item.id, { id: item.id, status: "needs_details", message: draft.needsDetails });
        return;
      }
      try {
        // Never overwrite a concurrent edit or publish a draft.
        const saved = await knowledgeRequest({ method: "PATCH", query: {
          id: `eq.${item.id}`, status: "eq.pending", updated_at: `eq.${row.updated_at}`, answer: "eq.", select: fields
        }, body: { notes: item.notes, answer: draft.answer, updated_at: new Date().toISOString() } });
        results.set(item.id, saved[0]
          ? { id: item.id, status: "saved", row: saved[0] }
          : { id: item.id, status: "skipped", message: "This topic changed. Refresh to review it." });
      } catch {
        results.set(item.id, { id: item.id, status: "uncertain", message: "Refresh before retrying; the save could not be confirmed." });
      }
    }));
  }
  return res.status(200).json({ results: items.map(item => results.get(item.id)) });
}
