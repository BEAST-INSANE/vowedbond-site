import { method, requireAdmin, validConversationId, rateBucket } from "../lib/security.mjs";
import { allowRate, chatsRequest } from "../lib/db.mjs";
import { prepareSummary, fallbackSummary } from "../lib/summary.mjs";
import { generateAiSummary } from "../lib/summary-ai.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST") || !requireAdmin(req, res)) return;
  const { conversationId } = req.body || {};
  if (!validConversationId(conversationId)) return res.status(400).json({ error: "Invalid conversation" });
  let rows;
  try {
    rows = await chatsRequest({ query: {
      conversation_id: "eq." + conversationId, select: "sender,message,created_at,id",
      order: "created_at.desc,id.desc", limit: 101
    } });
  } catch {
    return res.status(503).json({ error: "Could not load conversation" });
  }
  if (!rows.length) return res.status(404).json({ error: "Conversation not found" });
  const prepared = prepareSummary(rows.slice(0, 100).reverse(), rows.length > 100);
  const fallback = fallbackSummary(prepared);
  if (!prepared.messages.length || !process.env.OPENROUTER_API_KEY) return res.status(200).json(fallback);
  try {
    // Rate-limit before calling the provider. Fail closed if the limiter is unavailable.
    if (!(await allowRate(rateBucket(req, "summary"), 20, 60))) {
      res.setHeader("Retry-After", "60");
      return res.status(429).json({ ...fallback, error: "Summary request limit reached" });
    }
    return res.status(200).json(await generateAiSummary(prepared));
  } catch {
    // No secrets or chat content are logged. The dashboard remains usable when
    // the provider, key, rate limiter, or response is unavailable.
    return res.status(200).json(fallback);
  }
}
