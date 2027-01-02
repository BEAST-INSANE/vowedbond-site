import { DEFAULT_CHAT_SETTINGS } from "../lib/chat-settings.mjs";
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { makeSession, readSession, setSession } from "../lib/security.mjs";
import login from "../api/login.js";
import session from "../api/session.js";
import logout from "../api/logout.js";
import visitor from "../api/visitor.js";
import chats from "../api/chats.js";
import reply from "../api/reply.js";
import deleteChat from "../api/deleteChat.js";
import getReply from "../api/getReply.js";
import handoff from "../api/handoff.js";
import chat from "../api/chat.js";

const env = { ...process.env };
const originalFetch = globalThis.fetch;
let calls, rateAllowed, dbRows;
beforeEach(() => {
  Object.assign(process.env, {
    NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-only-secret-".repeat(4),
    DASHBOARD_PASSWORD: "test-only-long-password", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-only-service-key", OPENROUTER_API_KEY: "test-only-ai-key"
  });
  delete process.env.VERCEL;
  calls = []; rateAllowed = true; dbRows = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname === "/rest/v1/vb_chat_settings") return Response.json([{ settings: DEFAULT_CHAT_SETTINGS, revision: 1, updated_at: "2027-01-01T00:00:00Z" }]);
    calls.push({ url, options });
    if (url.pathname.endsWith("/rpc/vb_consume_rate_limit")) return Response.json(rateAllowed);
    if (url.pathname === "/rest/v1/vb_knowledge") return Response.json([]);
    if (url.pathname.endsWith("/rpc/vb_observe_knowledge")) throw Error("Unexpected observation");
    if (url.hostname === "openrouter.ai") return Response.json({ choices: [{ message: { content: "Test answer" } }] });
    if (url.pathname === "/rest/v1/chats") {
      if (options.method === "POST") {
        dbRows.push(JSON.parse(options.body));
        return new Response(null, { status: 201 });
      }
      if (options.method === "DELETE") return new Response(null, { status: 204 });
      let rows = [...dbRows];
      for (const key of ["conversation_id", "sender", "message"]) {
        const filter = url.searchParams.get(key);
        if (filter?.startsWith("eq.")) rows = rows.filter(x => x[key] === filter.slice(3));
      }
      return Response.json(rows);
    }
    throw new Error("Unexpected fetch");
  };
});
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env);
  globalThis.fetch = originalFetch;
});

async function invoke(handler, { method = "GET", body, cookie, origin = "https://example.test", headers = {} } = {}) {
  const req = { method, body, headers: { host: "example.test", origin, cookie, ...headers }, socket: { remoteAddress: "127.0.0.1" } };
  const result = { code: 200, headers: {}, body: null };
  const res = {
    setHeader(k, v) { result.headers[k.toLowerCase()] = v; return this; },
    status(code) { result.code = code; return this; },
    json(value) { result.body = value; return this; }
  };
  await handler(req, res);
  return result;
}
const cookie = r => r.headers["set-cookie"]?.split(";")[0];

test("login issues a scoped HttpOnly session and rotation invalidates it", async () => {
  const bad = await invoke(login, { method: "POST", body: { password: "wrong" } });
  assert.equal(bad.code, 401);
  const good = await invoke(login, { method: "POST", body: { password: process.env.DASHBOARD_PASSWORD } });
  assert.equal(good.code, 200);
  assert.match(good.headers["set-cookie"], /HttpOnly; SameSite=Strict/);
  assert.equal((await invoke(session, { cookie: cookie(good) })).code, 200);
  process.env.DASHBOARD_PASSWORD = "different-test-password";
  assert.equal((await invoke(session, { cookie: cookie(good) })).code, 401);
});

test("private endpoints reject anonymous and visitor sessions before touching the database", async () => {
  const v = await invoke(visitor, { method: "POST", body: {} });
  calls.length = 0;
  assert.equal((await invoke(chats)).code, 401);
  assert.equal((await invoke(chats, { cookie: cookie(v) })).code, 401);
  assert.equal((await invoke(reply, { method: "POST", cookie: cookie(v), body: { conversation_id: v.body.conversationId, reply: "x" } })).code, 401);
  assert.equal((await invoke(deleteChat, { method: "POST", body: { conversation_id: v.body.conversationId } })).code, 401);
  assert.equal(calls.length, 0);
});

test("visitor cookies are isolated, tamper resistant and cannot be chosen by the client", async () => {
  const a = await invoke(visitor, { method: "POST", body: { conversationId: "vb_chosen" } });
  const b = await invoke(visitor, { method: "POST", body: {} });
  assert.notEqual(a.body.conversationId, "vb_chosen");
  assert.notEqual(a.body.conversationId, b.body.conversationId);
  const spoof = await invoke(handoff, { method: "POST", cookie: cookie(a), body: {
    conversationId: b.body.conversationId, userName: "Visitor"
  } });
  assert.equal(spoof.code, 401);
  assert.equal((await invoke(getReply, { cookie: cookie(a) + "x" })).code, 401);
  assert.equal((await invoke(getReply, { cookie: cookie(a) })).code, 200);
  assert.equal((await invoke(visitor, { method: "POST", cookie: cookie(a) })).body.conversationId, a.body.conversationId);
});

test("cross-origin mutations, missing setup and rate limits fail closed", async () => {
  assert.equal((await invoke(login, { method: "POST", origin: "https://evil.test", body: { password: process.env.DASHBOARD_PASSWORD } })).code, 403);
  rateAllowed = false;
  assert.equal((await invoke(login, { method: "POST", body: { password: process.env.DASHBOARD_PASSWORD } })).code, 429);
  assert.equal((await invoke(visitor, { method: "POST" })).code, 429);
  delete process.env.DASHBOARD_SESSION_SECRET;
  assert.equal((await invoke(login, { method: "POST" })).code, 503);
  assert.equal((await invoke(chats)).code, 401);
});

test("authenticated dashboard and visitor chat/handoff work against the mock database", async () => {
  const admin = await invoke(login, { method: "POST", body: { password: process.env.DASHBOARD_PASSWORD } });
  const v = await invoke(visitor, { method: "POST" });
  const body = { conversationId: v.body.conversationId, userName: "Test Visitor", message: "Hello" };
  const answer = await invoke(chat, { method: "POST", cookie: cookie(v), body });
  assert.equal(answer.body.reply, "Test answer");
  assert.equal((await invoke(chats, { cookie: cookie(admin) })).body.length, 2);
  assert.equal((await invoke(handoff, { method: "POST", cookie: cookie(v), body })).code, 200);
  const after = await invoke(chat, { method: "POST", cookie: cookie(v), body: { ...body, message: "Hello human" } });
  assert.equal(after.body.humanRequested, true);
  assert.equal((await invoke(reply, { method: "POST", cookie: cookie(admin), body: {
    conversation_id: body.conversationId, reply: "Hello from support"
  } })).code, 200);
  assert.equal((await invoke(getReply, { cookie: cookie(v) })).body.message, "Hello from support");
  assert.equal((await invoke(deleteChat, { method: "POST", cookie: cookie(admin), body: {
    conversation_id: body.conversationId
  } })).code, 200);
  assert.equal((await invoke(logout, { method: "POST" })).headers["set-cookie"].includes("Max-Age=0"), true);
});

test("signed tokens reject tampering, expiry and wrong kind", () => {
  const admin = makeSession("admin");
  const v = makeSession("visitor");
  const req = token => ({ headers: { cookie: `vb_admin_dev=${token}` } });
  assert.ok(readSession(req(admin.token), "admin"));
  assert.equal(readSession(req(admin.token + "x"), "admin"), null);
  assert.equal(readSession(req(v.token), "admin"), null);
  const now = Date.now;
  try {
    Date.now = () => (admin.claims.exp + 1) * 1000;
    assert.equal(readSession(req(admin.token), "admin"), null);
  } finally { Date.now = now; }
  process.env.NODE_ENV = "production";
  const headers = {};
  setSession({ setHeader: (k, v) => { headers[k] = v; } }, "admin", admin);
  assert.match(headers["Set-Cookie"], /^__Host-vb_admin=.*; Secure$/);
});

test("visitor chat remains available when only the admin password is unconfigured", async () => {
  delete process.env.DASHBOARD_PASSWORD;
  const v = await invoke(visitor, { method: "POST" });
  assert.equal(v.code, 200);
  assert.equal((await invoke(getReply, { cookie: cookie(v) })).code, 200);
  assert.equal((await invoke(login, { method: "POST", body: { password: "anything" } })).code, 503);
  assert.equal((await invoke(chats)).code, 401);
});
