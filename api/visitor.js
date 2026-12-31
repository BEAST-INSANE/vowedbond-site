import { sessionConfigured, logSetupIncomplete, makeSession, method, rateBucket, readSession, setSession } from "../lib/security.mjs";
import { allowRate, chatsRequest, dbConfigured } from "../lib/db.mjs";
import { parseLeadEvent } from "../lib/lead-events.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;
  if (!sessionConfigured() || !dbConfigured()) {
    logSetupIncomplete();
    return res.status(503).json({ error: "Chat setup is incomplete" });
  }
  try {
    const current = readSession(req, "visitor");
    if (current) {
      const events = await chatsRequest({ query: {
        conversation_id: `eq.${current.id}`, sender: "eq.system", select: "sender,message"
      } });
      return res.status(200).json({
        conversationId: current.id,
        humanRequested: events.some(event => event.message === "HUMAN SUPPORT REQUEST"),
        contactShared: events.some(event => !!parseLeadEvent(event))
      });
    }
    if (!(await allowRate(rateBucket(req, "visitor"), 30, 3600))) {
      res.setHeader("Retry-After", "3600");
      return res.status(429).json({ error: "Please try again later" });
    }
    const session = makeSession("visitor");
    setSession(res, "visitor", session);
    return res.status(200).json({ conversationId: session.claims.id, humanRequested: false, contactShared: false });
  } catch {
    return res.status(503).json({ error: "Could not start secure chat" });
  }
}
