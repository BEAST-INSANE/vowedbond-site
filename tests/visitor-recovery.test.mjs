import { DEFAULT_CHAT_SETTINGS } from "../lib/chat-settings.mjs";
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import chat from "../api/chat.js";
import handoff from "../api/handoff.js";
import { makeSession } from "../lib/security.mjs";
import { findPublicHelp, PUBLIC_FAQ } from "../lib/public-help.mjs";

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
let rows, aiMode, failWrites, allowRate, aiCalls;

beforeEach(() => {
  Object.assign(process.env, {
    NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-session-".repeat(5),
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-service",
    OPENROUTER_API_KEY: "test-ai"
  });
  delete process.env.VERCEL;
  rows = []; aiMode = "ok"; failWrites = false; allowRate = true; aiCalls = 0;
  globalThis.fetch = async (input, opt = {}) => {
    const url = new URL(input);
    if (url.pathname === "/rest/v1/vb_chat_settings") return Response.json([{ settings: DEFAULT_CHAT_SETTINGS, revision: 1, updated_at: "2027-01-01T00:00:00Z" }]);
    if (url.hostname === "openrouter.ai") {
      aiCalls++;
      if (aiMode === "network") throw new Error("network unavailable");
      if (aiMode === "credits") return Response.json({ error: { code: 402 } }, { status: 402 });
      const body = JSON.parse(opt.body);
      const content = body.messages[0].content.includes("organize incoming customer")
        ? JSON.stringify({ is_question: false })
        : "A real model reply";
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (url.pathname.endsWith("/rpc/vb_consume_rate_limit")) return Response.json(allowRate);
    if (url.pathname === "/rest/v1/vb_knowledge") return Response.json([]);
    if (url.pathname === "/rest/v1/chats") {
      if (opt.method === "POST") {
        if (failWrites) return new Response(null, { status: 503 });
        rows.push(JSON.parse(opt.body));
        return new Response(null, { status: 201 });
      }
      const filtered = rows.filter(row => ["conversation_id", "sender", "message"].every(key => {
        const value = url.searchParams.get(key);
        return !value?.startsWith("eq.") || row[key] === value.slice(3);
      }));
      return Response.json(filtered);
    }
    throw new Error("Unexpected request");
  };
});
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
  globalThis.fetch = originalFetch;
});

function visitor() {
  const session = makeSession("visitor");
  return { id: session.claims.id, cookie: `vb_visitor_dev=${session.token}` };
}
async function invoke(handler, v, body) {
  const req = { method: "POST", body: { conversationId: v.id, userName: "Visitor", ...body },
    headers: { host: "example.test", origin: "https://example.test", cookie: v.cookie },
    socket: { remoteAddress: "127.0.0.1" } };
  const out = { code: 200, body: null, headers: {} };
  const res = { setHeader(k, val) { out.headers[k] = val; }, status(n) { out.code = n; return this; },
    json(value) { out.body = value; return this; } };
  await handler(req, res);
  return out;
}

test("the visitor chatbot still uses the configured model when it is available", async () => {
  const v = visitor();
  const result = await invoke(chat, v, { message: "Tell me about your services" });
  assert.equal(result.code, 200);
  assert.equal(result.body.reply, "A real model reply");
  assert.equal(rows.filter(r => r.sender === "user").length, 1);
  assert.equal(rows.filter(r => r.sender === "ai").length, 1);
  assert.ok(aiCalls > 0);
});

test("credit failure offers clearly labelled public help without losing the message", async () => {
  aiMode = "credits";
  const result = await invoke(chat, visitor(), { message: "How much does it cost?" });
  assert.equal(result.code, 200);
  assert.equal(result.body.aiUnavailable, true);
  assert.equal(result.body.source, "public_help");
  assert.equal(result.body.reply, PUBLIC_FAQ[5].answer);
  assert.equal(aiCalls, 1, "a blocked classifier should not repeat the paid request");
  assert.deepEqual(rows.map(r => r.sender), ["user", "ai"]);
});

test("unknown question during outage can be handed to a human without duplicate requests", async () => {
  aiMode = "network";
  const v = visitor();
  const result = await invoke(chat, v, { message: "Can you help with my custom integration?" });
  assert.deepEqual(result.body, { aiUnavailable: true });
  assert.equal(rows.length, 1);
  assert.equal((await invoke(handoff, v)).code, 200);
  assert.equal((await invoke(handoff, v)).code, 200);
  assert.equal(rows.filter(r => r.message === "HUMAN SUPPORT REQUEST").length, 1);
  const callsBefore = aiCalls;
  const followup = await invoke(chat, v, { message: "Please see my earlier message" });
  assert.equal(followup.body.humanRequested, true);
  assert.equal(aiCalls, callsBefore);
});

test("a failed message write never claims the message was saved", async () => {
  failWrites = true;
  const result = await invoke(chat, visitor(), { message: "Hello" });
  assert.equal(result.code, 503);
  assert.equal(result.body.aiUnavailable, undefined);
  assert.equal(rows.length, 0);
});

test("support requests stay authenticated and respect rate limits", async () => {
  const a = visitor(), b = visitor();
  assert.equal((await invoke(handoff, { id: b.id, cookie: a.cookie })).code, 401);
  allowRate = false;
  const result = await invoke(handoff, a);
  assert.equal(result.code, 429);
  assert.equal(result.headers["Retry-After"], "60");
  assert.equal(rows.length, 0);
});

test("local help uses only the existing public FAQ and declines unrelated questions", () => {
  assert.equal(findPublicHelp("What is a dashboard?"), PUBLIC_FAQ[0].answer);
  assert.equal(findPublicHelp("How long does installation take?"), PUBLIC_FAQ[4].answer);
  assert.equal(findPublicHelp("What is my account password?"), null);
  assert.equal(findPublicHelp("What is the weather today?"), null);
  assert.equal(findPublicHelp("x".repeat(501)), null);
});
