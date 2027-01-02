import { safeQuestion, validKnowledgeId } from "./knowledge.mjs";

export const BULK_DRAFT_LIMIT = 8;

export function validateBulkItems(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > BULK_DRAFT_LIMIT) return null;
  const ids = new Set(), clean = [];
  for (const item of items) {
    if (!item || !validKnowledgeId(item.id) || ids.has(item.id) ||
        typeof item.notes !== "string" || !item.notes.trim() || item.notes.length > 2000 ||
        typeof item.updatedAt !== "string" || item.updatedAt.length > 50 ||
        !Number.isFinite(Date.parse(item.updatedAt))) return null;
    ids.add(item.id);
    clean.push({ id: item.id, notes: item.notes.trim(), updatedAt: item.updatedAt });
  }
  return clean;
}

// Reject malformed or mismatched model output before saving anything.
export function validateBulkDrafts(result, items) {
  if (!Array.isArray(result?.drafts) || result.drafts.length !== items.length) throw new Error("Invalid drafts");
  const expected = new Set(items.map(item => item.id)), drafts = new Map();
  for (const draft of result.drafts) {
    if (!draft || !expected.has(draft.id) || drafts.has(draft.id)) throw new Error("Invalid draft ID");
    const answer = typeof draft.answer === "string" ? draft.answer.trim() : "";
    const details = typeof draft.needs_details === "string" ? draft.needs_details.trim() : "";
    if (answer.length > 1200 || details.length > 300 || (!answer && !details)) throw new Error("Invalid draft text");
    drafts.set(draft.id, details ? { needsDetails: details } : { answer });
  }
  return drafts;
}

export function eligibleBulkTopic(row, item) {
  return !!row && row.id === item.id && row.status === "pending" &&
    typeof row.answer === "string" && !row.answer.trim() &&
    row.updated_at === item.updatedAt && !!safeQuestion(row.question);
}
