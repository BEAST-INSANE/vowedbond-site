import { DEFAULT_CHAT_SETTINGS } from "../lib/chat-settings.mjs";
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import knowledge from "../api/knowledge.js";
import chat from "../api/chat.js";
import { makeSession } from "../lib/security.mjs";
import { draftKnowledge, observeAndResolve } from "../lib/knowledge-ai.mjs";
import { normalizeQuestion, safeQuestion, knowledgeFields } from "../lib/knowledge.mjs";

const env = { ...process.env }, originalFetch = globalThis.fetch;
let topics, chats, classifications, drafts, failClassifier;
beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-session-".repeat(5),
    DASHBOARD_PASSWORD: "test-password-long-enough", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service", OPENROUTER_API_KEY: "test-ai" });
  delete process.env.VERCEL;
  topics = []; chats = []; classifications = 0; drafts = 0; failClassifier = false;
  globalThis.fetch = async (input, opt = {}) => {
    const u = new URL(input), b = opt.body ? JSON.parse(opt.body) : {};
    if (u.pathname === "/rest/v1/vb_chat_settings") return Response.json([{ settings: DEFAULT_CHAT_SETTINGS, revision: 1, updated_at: "2027-01-01T00:00:00Z" }]);
    if (u.hostname === "openrouter.ai") {
      const sys = b.messages[0].content;
      const data = sys.includes("organize incoming customer") || sys.includes("customer-facing FAQ answer") ? JSON.parse(b.messages[1].content) : {};
      if (sys.includes("organize incoming customer")) {
        classifications++;
        if (failClassifier) throw Error("Model unavailable");
        const demo = /demo|demonstration|walkthrough/i.test(data.question);
        const candidate = data.topics.find(t => /demo/i.test(t.question));
        return Response.json({ choices: [{ message: { content: JSON.stringify({
          is_question: /\?|how|what|can|cost|price/i.test(data.question),
          match_id: demo && candidate ? candidate.id : null, confidence: demo && candidate ? .97 : .2,
          category: demo ? "Demos" : "Pricing",
          canonical_question: demo ? "How can I request a demo?" : "How much does it cost?",
          example_question: data.question
        }) } }] });
      }
      if (sys.includes("customer-facing FAQ answer")) {
        drafts++;
        return Response.json({ choices: [{ message: { content: JSON.stringify({ answer: "Use the support button to request a demo." }) } }] });
      }
      return Response.json({ choices: [{ message: { content: "Normal AI fallback" } }] });
    }
    if (u.pathname.endsWith("/rpc/vb_consume_rate_limit")) return Response.json(true);
    if (u.pathname.endsWith("/rpc/vb_observe_knowledge")) {
      let row = topics.find(t => [t.question, ...t.examples].some(x => normalizeQuestion(x) === normalizeQuestion(b.p_example)));
      row ||= topics.find(t => t.id === b.p_match_id);
      row ||= topics.find(t => normalizeQuestion(t.question) === normalizeQuestion(b.p_question));
      if (!row) {
        row = { id: randomUUID(), question: b.p_question, category: b.p_category, notes: "", answer: "",
          status: "pending", examples: [], seen_count: 0 };
        topics.push(row);
      }
      row.seen_count++;
      if (!row.examples.includes(b.p_example) && row.examples.length < 8) row.examples.push(b.p_example);
      return Response.json({ id: row.id, status: row.status, answer: row.status === "approved" ? row.answer : null });
    }
    if (u.pathname === "/rest/v1/vb_knowledge") {
      if (opt.method === "POST") {
        const row = { id: randomUUID(), examples: [], seen_count: 0, ...b };
        topics.push(row); return Response.json([row], { status: 201 });
      }
      const id = u.searchParams.get("id")?.replace(/^eq\./, "");
      const status = u.searchParams.get("status")?.replace(/^eq\./, "");
      const rows = topics.filter(t => (!id || t.id === id) && (!status || t.status === status));
      if (opt.method === "PATCH") rows.forEach(t => Object.assign(t, b));
      const offset = Number(u.searchParams.get("offset") || 0), limit = Number(u.searchParams.get("limit") || rows.length);
      return Response.json(rows.slice(offset, offset + limit));
    }
    if (u.pathname === "/rest/v1/chats") {
      if (opt.method === "POST") { chats.push(b); return new Response(null, { status: 201 }); }
      const rows = chats.filter(t => ["conversation_id","sender","message"].every(k => {
        const f = u.searchParams.get(k); return !f?.startsWith("eq.") || t[k] === f.slice(3);
      }));
      return Response.json(rows);
    }
    throw Error("Unexpected request");
  };
});
afterEach(() => {
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env); globalThis.fetch = originalFetch;
});
function cookie(kind) { return `vb_${kind}_dev=${makeSession(kind).token}`; }
async function invoke(handler, { method = "GET", body, cookie: c, origin = "https://example.test" } = {}) {
  const req = { method, body, headers: { host: "example.test", origin, cookie: c }, socket: { remoteAddress: "127.0.0.1" } };
  const out = { code: 200, body: null };
  const res = { setHeader() {}, status(n) { out.code = n; return this; }, json(v) { out.body = v; return this; } };
  await handler(req, res); return out;
}
test("paraphrases group into one intent; short notes draft and approval control answers", async () => {
  const admin = cookie("admin");
  const post = body => invoke(knowledge, { method: "POST", cookie: admin, body });
  assert.equal(await observeAndResolve("How do I request a demo?"), null);
  assert.equal(topics.length, 1);
  const id = topics[0].id;
  assert.equal(await observeAndResolve("Can I book a demonstration?"), null);
  assert.equal(topics.length, 1);
  assert.equal(topics[0].seen_count, 2);
  assert.equal(classifications, 2);
  assert.equal((await post({ action: "approve", id })).code, 400);
  const draft = await post({ action: "draft", question: topics[0].question, notes: "Use the support button" });
  assert.equal(draft.code, 200); assert.equal(drafts, 1);
  assert.equal((await post({ action: "edit", id, question: topics[0].question, category: "Demos",
    notes: "Use the support button", answer: draft.body.answer })).body.status, "pending");
  assert.equal((await post({ action: "approve", id })).body.status, "approved");
  assert.equal(await observeAndResolve("Could I schedule a demo?"), "Use the support button to request a demo.");
  assert.equal((await post({ action: "disable", id })).body.status, "disabled");
  assert.equal(await observeAndResolve("Can I book a demo?"), null);
  assert.equal(topics.length, 1);
});
test("private data is skipped and model failure never blocks normal chat", async () => {
  assert.equal(safeQuestion("Email me at person@example.com"), null);
  assert.equal(safeQuestion("My OTP is 123456"), null);
  assert.ok(safeQuestion("How do I reset my password?"));
  assert.equal(await observeAndResolve("Email me at person@example.com"), null);
  assert.equal(classifications, 0);
  failClassifier = true;
  const visitor = makeSession("visitor");
  const result = await invoke(chat, { method: "POST", cookie: `vb_visitor_dev=${visitor.token}`,
    body: { conversationId: visitor.claims.id, userName: "Test", message: "How do I request a demo?" } });
  assert.equal(result.code, 200); assert.equal(result.body.reply, "Normal AI fallback");
  assert.equal(topics.length, 0);
});
test("admin-only drafts and mutations reject cross-origin and invalid input", async () => {
  const admin = cookie("admin");
  assert.equal((await invoke(knowledge)).code, 401);
  assert.equal((await invoke(knowledge, { method: "POST", cookie: admin, origin: "https://evil.test",
    body: { action: "draft", question: "Q?", notes: "A" } })).code, 403);
  assert.equal((await invoke(knowledge, { method: "POST", cookie: admin,
    body: { action: "draft", question: "Q?", notes: "" } })).code, 400);
  assert.equal(knowledgeFields({ question: "", category: "General" }), null);
  assert.equal(drafts, 0);
});
