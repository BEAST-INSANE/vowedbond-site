import { method, requireVisitor, textField, validConversationId } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;
  const { conversationId, userName } = req.body || {};
  if (!validConversationId(conversationId) || !textField(userName, 80)) {
    return res.status(400).json({ error: "Invalid request" });
  }
  if (!requireVisitor(req, res, conversationId)) return;
  try {
    await chatsRequest({ method: "POST", body: {
      conversation_id: conversationId, user_name: userName.trim(),
      sender: "system", message: "HUMAN SUPPORT REQUEST"
    } });
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ error: "Could not request support" });
  }
}
