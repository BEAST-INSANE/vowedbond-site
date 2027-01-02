import { createHmac } from "node:crypto";
import { method, rateBucket, requireVisitor, textField, validConversationId } from "../lib/security.mjs";
import { allowRate, chatsRequest, readChatSettings } from "../lib/db.mjs";
import { makeLeadEvent, parseLeadEvent, validateLeadDetails } from "../lib/lead-events.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;
  const { conversationId, userName, email, phone, consent, action = "save" } = req.body || {};
  if (!validConversationId(conversationId) || !textField(userName, 80)) {
    return res.status(400).json({ error: "Invalid request" });
  }
  if (!requireVisitor(req, res, conversationId)) return;
  if (!["save", "remove"].includes(action)) return res.status(400).json({ error: "Invalid action" });
  const result = action === "save" ? validateLeadDetails({ email, phone, consent }) : null;
  if (action === "save" && !result.value) return res.status(400).json({ error: result.error });

  try {
    const windowSeconds = action === "remove" ? 60 : 3600;
    if (!(await allowRate(rateBucket(req, action === "remove" ? "lead-remove" : "lead"),
      action === "remove" ? 60 : 10, windowSeconds))) {
      res.setHeader("Retry-After", String(windowSeconds));
      return res.status(429).json({ error: "Please try again later." });
    }
    if (action === "save") {
      const { settings } = await readChatSettings();
      if ((!settings.collectEmails && result.value.email) || (!settings.collectPhones && result.value.phone))
        return res.status(403).json({ error: "That contact method is currently unavailable." });
    }
    if (action === "remove") {
      await chatsRequest({ method: "DELETE", query: {
        conversation_id: `eq.${conversationId}`, sender: "eq.system", message: "like.VBLEADV1:*"
      } });
      return res.status(200).json({ success: true });
    }
    const existing = await chatsRequest({ query: {
      conversation_id: `eq.${conversationId}`, sender: "eq.system", message: "like.VBLEADV1:*",
      select: "id,message,created_at", order: "created_at.desc,id.desc", limit: 1
    } });
    const previous = parseLeadEvent(existing[0]);
    if (previous && previous.email === result.value.email && previous.phone === result.value.phone) {
      return res.status(200).json({ success: true });
    }
    const message = makeLeadEvent(result.value);
    if (existing.length) {
      const id = String(existing[0].id ?? "");
      if (!/^[A-Za-z0-9_-]+$/.test(id) || !previous) {
        return res.status(409).json({ error: "Could not update contact details." });
      }
      const updated = await chatsRequest({ method: "PATCH", representation: true, query: {
        id: `eq.${id}`, conversation_id: `eq.${conversationId}`, sender: "eq.system",
        message: "like.VBLEADV1:*", select: "id"
      }, body: { message } });
      if (!updated.length) return res.status(409).json({ error: "Please try again." });
    } else {
      // Claim the first insert atomically, so concurrent retries cannot leave
      // duplicate copies of a visitor's contact details.
      const bucket = createHmac("sha256", process.env.DASHBOARD_SESSION_SECRET)
        .update(`vowedbond:lead-create:v1:${conversationId}`).digest("hex");
      if (!(await allowRate(bucket, 1, 30))) {
        res.setHeader("Retry-After", "30");
        return res.status(429).json({ error: "Please retry in a moment." });
      }
      await chatsRequest({ method: "POST", body: {
        conversation_id: conversationId, user_name: userName.trim(), sender: "system", message
      } });
    }
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ error: "Could not save contact details." });
  }
}
