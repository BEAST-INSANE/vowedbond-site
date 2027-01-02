import { method, requireAdmin, rateBucket } from "../lib/security.mjs";
import { allowRate, dbConfigured, knowledgeRequest, listKnowledge } from "../lib/db.mjs";
import { knowledgeFields, validKnowledgeId } from "../lib/knowledge.mjs";
import { draftKnowledge } from "../lib/knowledge-ai.mjs";
import { bulkDraftHandler } from "../lib/knowledge-bulk-handler.mjs";

const fields = "id,question,category,notes,answer,status,examples,seen_count,last_seen_at,created_at,updated_at";

export default async function handler(req, res) {
  const allowed = req.method === "GET" ? "GET" : "POST";
  if (!method(req, res, allowed) || !requireAdmin(req, res)) return;
  if (!dbConfigured()) return res.status(503).json({ error: "Knowledge Base unavailable" });
  try {
    if (allowed === "GET") return res.status(200).json(await listKnowledge({ fields }));
    const { action, id, notes, question } = req.body || {};
    if (action === "bulk-draft") return await bulkDraftHandler(req, res);
    if (action === "draft") {
      if (typeof notes !== "string" || !notes.trim() || notes.length > 2000)
        return res.status(400).json({ error: "Add a short answer or notes first." });
      if (!(await allowRate(rateBucket(req, "knowledge-draft"), 60, 3600)))
        return res.status(429).json({ error: "Draft limit reached. Try again later." });
      try { return res.status(200).json({ answer: await draftKnowledge(question, notes) }); }
      catch { return res.status(503).json({ error: "AI draft unavailable. Please try again." }); }
    }
    if (action === "create" || action === "edit") {
      const content = knowledgeFields(req.body);
      if (!content || (action === "edit" && !validKnowledgeId(id)))
        return res.status(400).json({ error: "Check the topic and answer fields." });
      const rows = await knowledgeRequest(action === "create"
        ? { method: "POST", query: { select: fields }, body: { ...content, status: "pending" } }
        : { method: "PATCH", query: { id: `eq.${id}`, select: fields },
            body: { ...content, status: "pending", updated_at: new Date().toISOString() } });
      if (!rows[0]) return res.status(409).json({ error: "This topic changed. Refresh and try again." });
      return res.status(action === "create" ? 201 : 200).json(rows[0]);
    }
    if (!validKnowledgeId(id)) return res.status(400).json({ error: "Invalid topic" });
    const transitions = { approve: ["pending", "approved"], disable: ["approved", "disabled"],
      reject: ["pending", "disabled"], restore: ["disabled", "pending"] };
    if (!Object.hasOwn(transitions, action)) return res.status(400).json({ error: "Invalid action" });
    const [previous, status] = transitions[action];
    if (action === "approve") {
      const [topic] = await knowledgeRequest({ query: { id: `eq.${id}`, select: "answer,status", limit: 1 } });
      if (!topic?.answer?.trim()) return res.status(400).json({ error: "Generate or enter an answer before approving." });
    }
    const rows = await knowledgeRequest({ method: "PATCH",
      query: { id: `eq.${id}`, status: `eq.${previous}`, select: fields },
      body: { status, updated_at: new Date().toISOString() } });
    if (!rows[0]) return res.status(409).json({ error: "This topic changed. Refresh and try again." });
    return res.status(200).json(rows[0]);
  } catch (error) {
    if (error?.status === 409) return res.status(409).json({ error: "A topic with that question already exists." });
    return res.status(503).json({ error: "Knowledge Base unavailable" });
  }
}
