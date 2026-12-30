import { method, requireAdmin, textField, validConversationId } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST") || !requireAdmin(req, res)) return;
  const { conversation_id, reply } = req.body || {};
  if (!validConversationId(conversation_id) || !textField(reply, 4000)) {
    return res.status(400).json({ error: "Invalid reply" });
  }
  try {
    await chatsRequest({ method: "POST", body: { conversation_id, sender: "admin", message: reply.trim() } });
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ error: "Could not send reply" });
  }
}
