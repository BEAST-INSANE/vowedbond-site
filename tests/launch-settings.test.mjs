import test, { beforeEach, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";
import { DEFAULT_CHAT_SETTINGS, validateChatSettings, publicChatSettings, formatGreeting, contrastInk, readLegacyChatSettings } from "../lib/chat-settings.mjs";
import { validatePreview } from "../lib/builder-preview.mjs";
import { observeAndResolve } from "../lib/knowledge-ai.mjs";
import { makeSession } from "../lib/security.mjs";
import chats from "../api/chats.js";
import visitor from "../api/visitor.js";
import chat from "../api/chat.js";
import handoff from "../api/handoff.js";
import lead from "../api/lead.js";

const env = { ...process.env }, originalFetch = globalThis.fetch;
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
after(() => vite.close());
let record, calls, topics, rateAllowed, providerOK, chatRows;
beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-secret-".repeat(5),
    DASHBOARD_PASSWORD: "test-password-long-enough", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service", OPENROUTER_API_KEY: "test-ai" });
  delete process.env.VERCEL;
  record = { settings: { ...DEFAULT_CHAT_SETTINGS }, revision: 1, updated_at: "2027-01-01T00:00:00Z" };
  calls = []; topics = []; rateAllowed = true; providerOK = true; chatRows = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input), body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path: url.pathname, host: url.hostname, method: options.method || "GET", body });
    if (url.hostname === "openrouter.ai")
      return providerOK ? Response.json({ choices: [{ message: { content: "A safe preview reply." } }] })
        : Response.json({}, { status: 402 });
    if (url.pathname.endsWith("/rpc/vb_consume_rate_limit")) return Response.json(rateAllowed);
    if (url.pathname === "/rest/v1/vb_chat_settings") {
      if (options.method === "PATCH") {
        if (url.searchParams.get("revision") !== "eq." + record.revision) return Response.json([]);
        record = { ...record, ...body }; return Response.json([record]);
      }
      return Response.json([record]);
    }
    if (url.pathname === "/rest/v1/vb_knowledge") return Response.json(topics);
    if (url.pathname.endsWith("/rpc/vb_observe_knowledge")) throw Error("Unexpected learning write");
    if (url.pathname === "/rest/v1/chats") {
      if (options.method === "POST") { chatRows.push(body); return new Response(null, { status: 201 }); }
      return Response.json(chatRows);
    }
    throw Error("Unexpected request");
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env);
});

async function invoke(handler, { kind = null, body = {}, origin = "https://example.test", method = "POST" } = {}) {
  const session = kind ? makeSession(kind) : null;
  const req = { method, body, headers: { host: "example.test", origin,
    ...(session ? { cookie: "vb_" + kind + "_dev=" + session.token } : {}) },
    socket: { remoteAddress: "127.0.0.1" } };
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  await handler(req, res);
  return { ...res, session };
}

test("settings validate bounded fields and expose only public settings", () => {
  assert.equal(validateChatSettings({ ...DEFAULT_CHAT_SETTINGS, themeColor: "red" }), null);
  assert.equal(validateChatSettings({ ...DEFAULT_CHAT_SETTINGS, collectEmails: "false" }), null);
  assert.equal(validateChatSettings({ ...DEFAULT_CHAT_SETTINGS, greetingMessage: "x".repeat(281) }), null);
  assert.equal(formatGreeting(DEFAULT_CHAT_SETTINGS, "Sam"), "Hello Sam! 👋 How can I help you today?");
  assert.equal(contrastInk("#ffffff"), "#000000");
  assert.equal(contrastInk("#000000"), "#ffffff");
  assert.equal(Object.hasOwn(publicChatSettings(DEFAULT_CHAT_SETTINGS), "autoLearnFAQ"), false);
  assert.equal(readLegacyChatSettings({ getItem() { return "{bad"; } }), null);
  assert.equal(readLegacyChatSettings({ getItem() { return JSON.stringify({ ...DEFAULT_CHAT_SETTINGS, businessName: "Previous" }); } }).businessName, "Previous");
});

test("settings require an admin and origin; save uses optimistic revision checks", async () => {
  assert.equal((await invoke(chats, { body: { action: "settings", operation: "read" } })).code, 401);
  assert.equal((await invoke(chats, { kind: "admin", origin: "https://evil.test", body: { action: "settings", operation: "read" } })).code, 403);
  assert.equal(calls.length, 0);
  const read = await invoke(chats, { kind: "admin", body: { action: "settings", operation: "read" } });
  assert.equal(read.body.revision, 1);
  const settings = { ...DEFAULT_CHAT_SETTINGS, businessName: "New name", collectPhones: false };
  const save = await invoke(chats, { kind: "admin", body: { action: "settings", operation: "save", settings, revision: 1 } });
  assert.equal(save.code, 200); assert.equal(save.body.revision, 2);
  assert.equal(record.settings.businessName, "New name");
  const stale = await invoke(chats, { kind: "admin", body: { action: "settings", operation: "save", settings, revision: 1 } });
  assert.equal(stale.code, 409);
  assert.equal((await invoke(chats, { kind: "admin", body: { action: "settings", operation: "save", settings: {}, revision: 2 } })).code, 400);
});

test("public config excludes internal flags; disabled handoff and contact methods are enforced", async () => {
  record.settings = { ...DEFAULT_CHAT_SETTINGS, humanHandoff: false, collectEmails: false, collectPhones: false };
  const config = await invoke(visitor, { body: { action: "public-config" } });
  assert.equal(config.code, 200); assert.equal(config.body.humanHandoff, false);
  assert.equal(Object.hasOwn(config.body, "autoLearnFAQ"), false);
  const v = await invoke(handoff, { kind: "visitor", body: { userName: "Test", conversationId: "placeholder" } });
  assert.equal(v.code, 400);
  const session = makeSession("visitor"), id = session.claims.id;
  const req = (body) => ({ method: "POST", body, headers: { host: "example.test", origin: "https://example.test",
    cookie: "vb_visitor_dev=" + session.token }, socket: { remoteAddress: "127.0.0.1" } });
  const run = async (fn, body) => {
    const res = { code: 0, setHeader() {}, status(n) { this.code = n; return this; }, json() { return this; } };
    await fn(req(body), res); return res.code;
  };
  assert.equal(await run(handoff, { userName: "Test", conversationId: id }), 403);
  assert.equal(await run(lead, { userName: "Test", conversationId: id, email: "test@example.com", consent: true }), 403);
  assert.equal(chatRows.length, 0);
});

test("turning off learning reuses approved FAQs without storing observations", async () => {
  topics = [{ id: "123e4567-e89b-42d3-a456-426614174000", question: "How much is pricing?",
    category: "Pricing", examples: [], status: "approved", answer: "Pricing depends on scope." }];
  assert.equal(await observeAndResolve("How much is pricing?", { learn: false }), "Pricing depends on scope.");
  assert.ok(!calls.some(c => c.path.includes("vb_observe_knowledge")));
});

const preview = { action: "preview", businessName: "Acme", botName: "Acme AI",
  brief: "Help customers with opening hours.", messages: [{ role: "user", content: "When are you open?" }] };

test("builder validates bounded alternating messages and never writes visitor records", async () => {
  assert.ok(validatePreview(preview));
  assert.equal(validatePreview({ ...preview, messages: [{ role: "assistant", content: "x" }] }), null);
  assert.equal(validatePreview({ ...preview, brief: "x".repeat(1001) }), null);
  assert.equal((await invoke(chat, { body: preview, origin: "https://evil.test" })).code, 403);
  const res = await invoke(chat, { body: preview });
  assert.equal(res.code, 200); assert.equal(res.body.reply, "A safe preview reply.");
  const provider = calls.find(c => c.host === "openrouter.ai");
  assert.deepEqual(provider.body.provider, { zdr: true, data_collection: "deny" });
  assert.ok(!calls.some(c => c.path === "/rest/v1/chats" || c.path === "/rest/v1/vb_knowledge"));
  assert.equal(chatRows.length, 0);
});

test("builder stops on rate limit and provider failure without storing a chat", async () => {
  rateAllowed = false;
  assert.equal((await invoke(chat, { body: preview })).code, 429);
  assert.ok(!calls.some(c => c.host === "openrouter.ai"));
  rateAllowed = true; providerOK = false; calls = [];
  const unavailable = await invoke(chat, { body: preview });
  assert.equal(unavailable.code, 503);
  assert.match(unavailable.body.error, /credit|spending limit/);
  assert.ok(!calls.some(c => c.path === "/rest/v1/chats"));
});

test("privacy notice and builder render responsive, usable entry points", async () => {
  const { default: Privacy } = await vite.ssrLoadModule("/src/PrivacyNotice.jsx");
  const { default: Builder } = await vite.ssrLoadModule("/src/AssistantBuilder.jsx");
  const notice = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Privacy)));
  assert.match(notice, /Visitor privacy notice/);
  assert.match(notice, /fixed automatic deletion schedule/);
  const builder = renderToStaticMarkup(React.createElement(Builder));
  assert.match(builder, /Generate preview/);
  assert.match(builder, /type="file"/);
  assert.match(builder, /Message preview assistant/);
});
