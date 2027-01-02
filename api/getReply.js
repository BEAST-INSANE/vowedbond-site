import { method, requireVisitor } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";
import { staffCursor, staffReplyQuery } from "../lib/staff-replies.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "GET")) return;
  const visitor = requireVisitor(req, res);
  if (!visitor) return;
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const { sync, afterTime, afterId } = req.query || {};
    if (sync === "1") {
      const hasCursor = afterTime !== undefined || afterId !== undefined;
      const cursor = hasCursor ? staffCursor({ created_at: afterTime, id: afterId }) : null;
      if (hasCursor && !cursor) return res.status(400).json({ error: "Invalid reply cursor" });
      const rows = await chatsRequest({ query: staffReplyQuery(visitor.id, cursor) });
      const next = rows.length ? staffCursor(rows[rows.length - 1]) : cursor;
      if (rows.length && (!next || rows.some(row => !staffCursor(row) || typeof row.message !== "string"))) {
        throw new Error("Invalid reply data");
      }
      return res.status(200).json({ replies: rows, cursor: next });
    }
    // Older, already-open clients still expect the latest single reply.
    const rows = await chatsRequest({ query: {
      conversation_id: `eq.${visitor.id}`, sender: "eq.admin",
      select: "id,message,created_at", order: "created_at.desc,id.desc", limit: 1
    } });
    return res.status(200).json(rows[0] || {});
  } catch {
    return res.status(503).json({ error: "Could not load reply" });
  }
}
