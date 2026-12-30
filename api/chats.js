import { method, requireAdmin } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "GET") || !requireAdmin(req, res)) return;
  try {
    const rows = await chatsRequest({ query: { select: "*", order: "created_at.asc" } });
    return res.status(200).json(rows);
  } catch {
    return res.status(503).json({ error: "Could not load conversations" });
  }
}
