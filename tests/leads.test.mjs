import { DEFAULT_CHAT_SETTINGS } from "../lib/chat-settings.mjs";
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import visitor from "../api/visitor.js";
import chat from "../api/chat.js";
import lead from "../api/lead.js";
import handoff from "../api/handoff.js";
import chats from "../api/chats.js";
import reply from "../api/reply.js";
import getReply from "../api/getReply.js";
import deleteChat from "../api/deleteChat.js";
import { makeSession } from "../lib/security.mjs";
import { chatDisplayText, latestLeadContact, makeLeadEvent, parseLeadEvent, validateLeadDetails } from "../lib/lead-events.mjs";
import { getConversationStatus, hasHumanSupportRequest } from "../lib/conversation-state.mjs";

const env = { ...process.env }, originalFetch = globalThis.fetch;
let rows, sequence, aiInputs, rateAllowed, pageReads, claimed;
beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-secret-".repeat(5),
    DASHBOARD_PASSWORD: "test-password-long-enough", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service", OPENROUTER_API_KEY: "test-ai" });
  delete process.env.VERCEL;
  rows = []; sequence = 0; aiInputs = []; rateAllowed = true; pageReads = 0; claimed = new Set();
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname === "/rest/v1/vb_chat_settings") return Response.json([{ settings: DEFAULT_CHAT_SETTINGS, revision: 1, updated_at: "2027-01-01T00:00:00Z" }]);
    if (url.hostname === "openrouter.ai") {
      const body = JSON.parse(options.body); aiInputs.push(body);
      const content = body.messages[0].content.includes("organize incoming customer")
        ? JSON.stringify({ is_question: false }) : "A helpful AI reply";
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (url.pathname.endsWith("/rpc/vb_consume_rate_limit")) {
      const body = JSON.parse(options.body);
      if (body.p_limit === 1) {
        if (claimed.has(body.p_bucket)) return Response.json(false);
        claimed.add(body.p_bucket);
      }
      return Response.json(rateAllowed);
    }
    if (url.pathname === "/rest/v1/vb_knowledge") return Response.json([]);
    if (url.pathname === "/rest/v1/chats") {
      const matches = row => ["id", "conversation_id", "sender", "message"].every(key => {
        const filter = url.searchParams.get(key);
        if (!filter) return true;
        if (filter.startsWith("eq.")) return String(row[key]) === filter.slice(3);
        if (filter.startsWith("like.")) return String(row[key]).startsWith(filter.slice(5).replace(/\*$/, ""));
        throw new Error("Unexpected filter");
      });
      if (options.method === "POST") {
        const body = JSON.parse(options.body), id = ++sequence;
        rows.push({ ...body, id, created_at: new Date(1700000000000 + id * 1000).toISOString() });
        return new Response(null, { status: 201 });
      }
      if (options.method === "PATCH") {
        const changed = rows.filter(matches), body = JSON.parse(options.body);
        changed.forEach(row => Object.assign(row, body));
        return Response.json(changed.map(({ id }) => ({ id })));
      }
      if (options.method === "DELETE") {
        rows = rows.filter(row => !matches(row)); return new Response(null, { status: 204 });
      }
      pageReads++;
      let selected = rows.filter(matches);
      if (url.searchParams.get("order")?.includes("desc")) selected = [...selected].reverse();
      const offset = Number(url.searchParams.get("offset") || 0);
      const limit = Number(url.searchParams.get("limit") || selected.length);
      return Response.json(selected.slice(offset, offset + limit));
    }
    throw new Error("Unexpected fetch");
  };
});
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env); globalThis.fetch = originalFetch;
});

async function invoke(handler, { method = "POST", body = {}, cookie, origin = "https://example.test" } = {}) {
  const req = { method, body, headers: { host: "example.test", origin, cookie }, socket: { remoteAddress: "127.0.0.1" } };
  const out = { code: 200, body: null, headers: {} };
  const res = { setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    status(n) { out.code = n; return this; }, json(v) { out.body = v; return this; } };
  await handler(req, res); return out;
}
const cookie = response => response.headers["set-cookie"]?.split(";")[0];
const adminCookie = () => `vb_admin_dev=${makeSession("admin").token}`;

test("visitor, AI, consented lead, human handoff, admin reply and cleanup work end to end", async () => {
  const session = await invoke(visitor);
  assert.equal(session.code, 200);
  const vCookie = cookie(session), conversationId = session.body.conversationId;
  const body = { conversationId, userName: "Test Visitor" };
  const answer = await invoke(chat, { cookie: vCookie, body: { ...body, message: "Tell me about your services" } });
  assert.equal(answer.body.reply, "A helpful AI reply");
  const saved = await invoke(lead, { cookie: vCookie, body: {
    ...body, email: "visitor@example.com", phone: "+91 98765 43210", consent: true
  } });
  assert.equal(saved.code, 200);
  assert.equal((await invoke(visitor, { cookie: vCookie })).body.contactShared, true);
  const contactRow = rows.find(row => parseLeadEvent(row));
  assert.equal(parseLeadEvent(contactRow).phone, "+919876543210");

  // A contact form is never part of the model's conversation history.
  await invoke(chat, { cookie: vCookie, body: { ...body, message: "What services are available?" } });
  assert.ok(!JSON.stringify(aiInputs).includes("visitor@example.com"));
  assert.ok(!JSON.stringify(aiInputs).includes("919876543210"));

  assert.equal((await invoke(handoff, { cookie: vCookie, body })).code, 200);
  const privateList = await invoke(chats, { method: "GET", cookie: adminCookie() });
  assert.equal(privateList.code, 200);
  assert.equal(latestLeadContact(privateList.body).email, "visitor@example.com");
  assert.equal(getConversationStatus(privateList.body), "Needs Human");
  assert.equal((await invoke(reply, { cookie: adminCookie(), body: { conversation_id: conversationId, reply: "We can help." } })).code, 200);
  assert.equal((await invoke(getReply, { method: "GET", cookie: vCookie })).body.message, "We can help.");
  assert.equal(getConversationStatus(rows), "Resolved By Human");
  assert.equal((await invoke(lead, { cookie: vCookie, body: { ...body, action: "remove" } })).code, 200);
  assert.equal((await invoke(visitor, { cookie: vCookie })).body.contactShared, false);
  assert.equal(latestLeadContact(rows), null);
  assert.equal((await invoke(deleteChat, { cookie: adminCookie(), body: { conversation_id: conversationId } })).code, 200);
  assert.equal(rows.length, 0);
});

test("contact requires explicit consent, validates input and cannot access another visitor", async () => {
  const a = await invoke(visitor), b = await invoke(visitor);
  const body = { conversationId: b.body.conversationId, userName: "Visitor", email: "x@example.com", consent: true };
  assert.equal((await invoke(lead, { cookie: cookie(a), body })).code, 401);
  assert.equal((await invoke(lead, { cookie: cookie(b), origin: "https://evil.test", body })).code, 403);
  assert.equal((await invoke(lead, { cookie: cookie(b), body: { ...body, consent: false } })).code, 400);
  assert.equal((await invoke(lead, { cookie: cookie(b), body: { ...body, email: "bad" } })).code, 400);
  assert.equal((await invoke(lead, { cookie: cookie(b), body: { ...body, email: "", phone: "123" } })).code, 400);
  rateAllowed = false;
  assert.equal((await invoke(lead, { cookie: cookie(b), body })).code, 429);
  assert.equal(rows.length, 0);
});

test("repeat saves are idempotent; updates replace rather than retain old contact details", async () => {
  const v = await invoke(visitor);
  const body = { conversationId: v.body.conversationId, userName: "Visitor", email: "FIRST@example.com", consent: true };
  const send = data => invoke(lead, { cookie: cookie(v), body: data });
  assert.equal((await send(body)).code, 200);
  assert.equal((await send(body)).code, 200);
  assert.equal(rows.length, 1);
  assert.equal((await send({ ...body, email: "second@example.com" })).code, 200);
  assert.equal(rows.length, 1);
  assert.equal(latestLeadContact(rows).email, "second@example.com");
  assert.ok(!rows[0].message.includes("first@example.com"));
  const other = await invoke(visitor);
  assert.equal((await invoke(lead, { cookie: cookie(other), body: { ...body, action: "remove" } })).code, 401);
  assert.equal(rows.length, 1);
});

test("contact events do not reopen resolved support or expose raw details in previews", () => {
  const event = { sender: "system", message: makeLeadEvent({ email: "x@example.com", consent: true }, new Date("2026-12-31T00:00:00Z")) };
  const request = { sender: "system", message: "HUMAN SUPPORT REQUEST" };
  assert.equal(hasHumanSupportRequest([{ sender: "user", message: "HUMAN SUPPORT REQUEST" }]), false);
  assert.equal(getConversationStatus([{ sender: "user", message: "Help" }, request, event]), "Needs Human");
  assert.equal(getConversationStatus([request, { sender: "admin", message: "Done" }, event]), "Resolved By Human");
  assert.equal(getConversationStatus([request, { sender: "admin", message: "Done" }, event, { sender: "user", message: "More" }]), "Needs Human");
  assert.equal(chatDisplayText(event), "Contact details shared");
  assert.equal(parseLeadEvent({ ...event, sender: "user" }), null);
  assert.equal(validateLeadDetails({ email: "", phone: "", consent: true }).error, "Add an email or phone number.");
});

test("admin conversation listing pages past the default Supabase row limit", async () => {
  rows = Array.from({ length: 1203 }, (_, i) => ({ id: i + 1, conversation_id: `vb_test${i}`, sender: "user", message: "test" }));
  assert.equal((await invoke(chats, { method: "GET" })).code, 401);
  const result = await invoke(chats, { method: "GET", cookie: adminCookie() });
  assert.equal(result.code, 200);
  assert.equal(result.body.length, 1203);
  assert.equal(pageReads, 3);
});

test("simultaneous first submissions cannot duplicate contact records", async () => {
  const v = await invoke(visitor);
  const body = { conversationId: v.body.conversationId, userName: "Visitor", email: "x@example.com", consent: true };
  const results = await Promise.all([
    invoke(lead, { cookie: cookie(v), body }),
    invoke(lead, { cookie: cookie(v), body })
  ]);
  assert.ok(results.every(result => [200, 429].includes(result.code)));
  assert.equal(rows.filter(row => parseLeadEvent(row)).length, 1);
});
