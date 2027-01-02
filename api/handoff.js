import { method, rateBucket, requireVisitor, textField, validConversationId } from "../lib/security.mjs";
import { allowRate, chatsRequest, readChatSettings } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;
  const { conversationId, userName } = req.body || {};
  if (!validConversationId(conversationId) || !textField(userName, 80)) {
    return res.status(400).json({ error: "Invalid request" });
  }
  if (!requireVisitor(req, res, conversationId)) return;
  try {
    // A retry after a lost response should not add another support request.
    const existing = await chatsRequest({ query: {
      conversation_id: `eq.${conversationId}`, sender: "eq.system",
      message: "eq.HUMAN SUPPORT REQUEST", select: "id", limit: 1
    } });
    if (existing.length) return res.status(200).json({ success: true });
    const { settings } = await readChatSettings();
    if (!settings.humanHandoff) return res.status(403).json({ error: "Human handoff is currently unavailable." });
    if (!(await allowRate(rateBucket(req, "handoff"), 10, 60))) {
      res.setHeader("Retry-After", "60");
      return res.status(429).json({ error: "Please try again later" });
    }
    await chatsRequest({ method: "POST", body: {
      conversation_id: conversationId, user_name: userName.trim(),
      sender: "system", message: "HUMAN SUPPORT REQUEST"
    } });
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ error: "Could not request support" });
  }
}
