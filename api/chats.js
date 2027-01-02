import summarize from "../lib/summary-handler.mjs";
import askDashboard from "../lib/ask-handler.mjs";
import settingsHandler from "../lib/settings-handler.mjs";
import { method, requireAdmin } from "../lib/security.mjs";
import { chatsRequest } from "../lib/db.mjs";

export default async function handler(req, res) {
  // Reuse this authenticated function for summaries to stay within the
  // hosting plan's serverless-function limit.
  if (req.method === "POST" && req.body?.action === "summary") return summarize(req, res);
  if (req.method === "POST" && req.body?.action === "ask") return askDashboard(req, res);
  if (req.method === "POST" && req.body?.action === "settings") return settingsHandler(req, res);
  if (!method(req, res, "GET") || !requireAdmin(req, res)) return;
  try {
    // Supabase can cap a single response at 1,000 rows. Page explicitly so a
    // newly submitted lead or support request cannot disappear behind that cap.
    const rows = [];
    const size = 500, maximum = 10000;
    for (let offset = 0; offset <= maximum; offset += size) {
      const page = await chatsRequest({ query: {
        select: "*", order: "created_at.asc,id.asc", limit: size, offset
      } });
      rows.push(...page);
      if (rows.length > maximum) throw new Error("Conversation limit exceeded");
      if (page.length < size) return res.status(200).json(rows);
    }
    return res.status(503).json({ error: "Conversation limit exceeded" });
  } catch {
    return res.status(503).json({ error: "Could not load conversations" });
  }
}
