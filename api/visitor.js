import { sessionConfigured, logSetupIncomplete, makeSession, method, rateBucket, readSession, setSession } from "../lib/security.mjs";
import { allowRate, chatsRequest, dbConfigured, recordSiteView, readChatSettings } from "../lib/db.mjs";
import { publicChatSettings } from "../lib/chat-settings.mjs";
import { parseLeadEvent } from "../lib/lead-events.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;
  if (!sessionConfigured() || !dbConfigured()) {
    logSetupIncomplete();
    return res.status(503).json({ error: "Chat setup is incomplete" });
  }
  try {
    if (req.body?.action === "public-config") {
      if (!(await allowRate(rateBucket(req, "public-config"), 300, 60)))
        return res.status(429).json({ error: "Please try again later." });
      const { settings } = await readChatSettings();
      return res.status(200).json(publicChatSettings(settings));
    }
    if (req.body?.action === "pageview") {
      if (!["home", "demo-mobile", "demo-desktop"].includes(req.body.page))
        return res.status(400).json({ error: "Invalid page" });
      // Preview deployments must not inflate production page counts.
      if (process.env.VERCEL && process.env.VERCEL_ENV !== "production")
        return res.status(200).json({ ok: true });
      if (!(await allowRate(rateBucket(req, "site-view"), 240, 60)))
        return res.status(429).json({ error: "Rate limit reached" });
      await recordSiteView(req.body.page);
      return res.status(200).json({ ok: true });
    }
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
