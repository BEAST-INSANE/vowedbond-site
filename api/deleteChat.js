import { method, requireAdmin, validConversationId } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST") || !requireAdmin(req, res)) return;
  const id = req.body?.conversation_id;
  if (!validConversationId(id)) return res.status(400).json({ error: "Invalid conversation" });
  try {
    await chatsRequest({ method: "DELETE", query: { conversation_id: `eq.${id}` } });
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ error: "Could not delete conversation" });
  }
}
