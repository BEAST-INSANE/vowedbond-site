import { method, requireVisitor } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "GET")) return;
  const visitor = requireVisitor(req, res);
  if (!visitor) return;
  try {
    const rows = await chatsRequest({ query: {
      conversation_id: `eq.${visitor.id}`, sender: "eq.admin",
      select: "id,message,created_at", order: "created_at.desc", limit: 1
    } });
    return res.status(200).json(rows[0] || {});
  } catch {
    return res.status(503).json({ error: "Could not load reply" });
  }
}
