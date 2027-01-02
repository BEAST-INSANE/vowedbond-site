import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { answerAnalytics, buildAnalytics, localPlan, periodBounds, validatePlan, helpAnswer, untrackedMetrics } from "../lib/ask-analytics.mjs";
import { planWithAi, safePlanningQuestion } from "../lib/ask-planner.mjs";
import { makeSession } from "../lib/security.mjs";
import { makeLeadEvent } from "../lib/lead-events.mjs";
import chats from "../api/chats.js";
import visitor from "../api/visitor.js";

const now = new Date("2027-01-02T12:00:00Z");
const rows = [
  { id: 1, conversation_id: "a", sender: "user", message: "I want to book. private@example.com", created_at: "2027-01-01T08:00:00Z" },
  { id: 2, conversation_id: "a", sender: "ai", message: "I can help.", created_at: "2027-01-01T08:01:00Z" },
  { id: 3, conversation_id: "a", sender: "system", message: makeLeadEvent({ email: "private@example.com", consent: true }), created_at: "2027-01-01T08:02:00Z" },
  { id: 4, conversation_id: "b", sender: "user", message: "What is the price?", created_at: "2027-01-02T08:00:00Z" },
  { id: 5, conversation_id: "c", sender: "user", message: "Please help", created_at: "2027-01-02T09:00:00Z" },
  { id: 6, conversation_id: "c", sender: "system", message: "HUMAN SUPPORT REQUEST", created_at: "2027-01-02T09:01:00Z" }
];
const knowledge = [{ status: "pending", category: "Pricing", seen_count: 3 },
  { status: "approved", category: "Pricing", seen_count: 2 }];
const siteRows = [{ day: "2027-01-02", page: "home", views: 5 },
  { day: "2027-01-02", page: "demo-mobile", views: 2 },
  { day: "2027-01-01", page: "home", views: 4 }];

test("analytics count real conversation states, consented contacts and UTC page loads", () => {
  const result = buildAnalytics({ rows, knowledge, siteRows, siteStatus: "HTTP 200", bounds: periodBounds("today", now) });
  assert.equal(result.newConversations, 2);
  assert.equal(result.activeChats, 2);
  assert.equal(result.waitingHuman, 1);
  assert.equal(result.escalated, 1);
  assert.equal(result.mediumLeads, 1);
  assert.equal(result.sharedContacts, 0);
  assert.equal(result.siteViews, 7);
  assert.equal(result.homeViews, 5);
  assert.equal(result.demoViews, 2);
  assert.equal(result.pendingKnowledge, 1);
  assert.deepEqual(result.topTopics, [["Pricing", 5]]);
  assert.equal(result.aiResolutionRate, null);
  assert.doesNotMatch(JSON.stringify(result), /private@example|book|Please help/);
});


test("chat counts distinguish messages in older chats from new starts", () => {
  const history = [
    { id: 1, conversation_id: "old", sender: "user", message: "Hello", created_at: "2026-12-31T12:00:00Z" },
    { id: 2, conversation_id: "old", sender: "user", message: "Back again", created_at: "2027-01-02T12:00:00Z" },
    { id: 3, conversation_id: "old", sender: "ai", message: "Reply", created_at: "2027-02-01T12:00:00Z" },
    { id: 4, conversation_id: "other", sender: "system", message: "HUMAN SUPPORT REQUEST", created_at: "2027-01-02T12:00:00Z" }
  ];
  const result = buildAnalytics({ rows: history, bounds: periodBounds("month", now) });
  assert.equal(result.newConversations, 0); // system-only rows are not conversations
  assert.equal(result.conversationsInPeriod, 1);
  const oldOnly = buildAnalytics({ rows: history.slice(0, 3), bounds: periodBounds("month", now) });
  assert.equal(oldOnly.newConversations, 0);
  assert.equal(oldOnly.conversationsInPeriod, 1);
  const ambiguous = localPlan("how many cchats this month");
  assert.deepEqual(ambiguous.metrics, ["conversationsInPeriod", "newConversations"]);
  assert.deepEqual(localPlan("How many chats had activity this month?").metrics, ["conversationsInPeriod"]);
  assert.deepEqual(localPlan("How many active chats this month?").metrics, ["conversationsInPeriod"]);
  assert.deepEqual(localPlan("How many new chats this month?").metrics, ["newConversations"]);
  assert.deepEqual(localPlan("How many active chats now?").metrics, ["activeChats"]);
  assert.match(answerAnalytics(ambiguous, oldOnly), /Conversations with messages: 1\.[\s\S]*New conversations started: 0\./);
});

test("period comparisons use the requested period and never invent missing data", () => {
  const plan = localPlan("Compare leads this month and last month");
  assert.equal(plan.period, "month");
  assert.equal(plan.comparePeriod, "lastMonth");
  assert.equal(plan.compare, true);
  const current = buildAnalytics({ rows, knowledge: null, siteRows: null, bounds: periodBounds("month", now) });
  const previous = buildAnalytics({ rows, knowledge, siteRows, bounds: periodBounds("lastMonth", now) });
  const answer = answerAnalytics(plan, current, previous);
  assert.match(answer, /Compared with last month/);
  assert.match(answer, /Estimated leads: 2/);
  assert.match(answerAnalytics({ metrics: ["siteViews", "pendingKnowledge", "topTopics"], period: "today" }, current), /unavailable/);
  assert.equal(periodBounds("yesterday", now).end, Date.parse("2027-01-02T00:00:00Z"));
  assert.equal(periodBounds("lastMonth", now).start, Date.parse("2026-12-01T00:00:00Z"));
});

test("local plans understand status, follow-ups and do not confuse review with views", () => {
  assert.deepEqual(localPlan("How many topics are pending review?").metrics, ["pendingKnowledge"]);
  assert.deepEqual(localPlan("How many chats are waiting for human support?").metrics, ["waitingHuman"]);
  const first = localPlan("How many leads today?");
  const follow = localPlan("What about yesterday?", first);
  assert.deepEqual(follow.metrics, ["leads"]);
  assert.equal(follow.period, "yesterday");
  assert.match(helpAnswer("How do I approve a FAQ?"), /Knowledge Base/);
  assert.match(untrackedMetrics("What is our bounce rate?"), /Not tracked/);
  assert.equal(validatePlan({ metrics: ["deleteAll"], period: "today" }), null);
  assert.equal(validatePlan({ metrics: ["leads"], period: "bad" }), null);
});

test("AI planning only sends a redacted question and validates the returned plan", async () => {
  let body;
  const plan = await planWithAi("Summarize leads for private@example.com password=secret123", null, {
    apiKey: "test", fetchImpl: async (_, options) => {
      body = JSON.parse(options.body);
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        metrics: ["leads", "arbitrarySQL"], period: "7d", compare: false
      }) } }] });
    }
  });
  assert.deepEqual(plan.metrics, ["leads"]);
  assert.deepEqual(body.provider, { zdr: true, data_collection: "deny" });
  assert.doesNotMatch(JSON.stringify(body), /private@example|secret123/);
  assert.match(safePlanningQuestion("call +1 202 555 0198"), /number removed/);
});

const env = { ...process.env }, originalFetch = globalThis.fetch;
let calls, allow;
beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-secret-".repeat(5),
    DASHBOARD_PASSWORD: "test-password-long-enough", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service", OPENROUTER_API_KEY: "test-ai" });
  delete process.env.VERCEL;
  calls = []; allow = true;
  globalThis.fetch = async (url, options = {}) => {
    const u = new URL(String(url));
    calls.push({ url: u.href, body: options.body ? JSON.parse(options.body) : null });
    if (u.pathname.includes("vb_consume_rate_limit")) return Response.json(allow);
    if (u.pathname.endsWith("/chats")) return Response.json(rows);
    if (u.pathname.endsWith("/vb_knowledge")) return Response.json(knowledge);
    if (u.pathname.endsWith("/vb_site_daily")) return Response.json(siteRows);
    if (u.pathname.includes("vb_record_site_view")) return new Response(null, { status: 204 });
    if (u.hostname === "openrouter.ai") return Response.json({ choices: [{ message: {
      content: JSON.stringify({ metrics: ["leads"], period: "7d", compare: false })
    } }] });
    throw new Error("Unexpected request");
  };
});
afterEach(() => { globalThis.fetch = originalFetch; process.env = { ...env }; });

async function invoke(handler, { authenticated = true, origin = "https://example.test", body, method = "POST" }) {
  const token = authenticated ? makeSession("admin").token : "";
  const req = { method, body, headers: { host: "example.test", origin, cookie: "vb_admin_dev=" + token },
    socket: { remoteAddress: "127.0.0.1" } };
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; } };
  await handler(req, res);
  return res;
}

test("ask endpoint rejects unauthenticated and cross-origin requests before database access", async () => {
  assert.equal((await invoke(chats, { authenticated: false, body: { action: "ask", question: "How many leads?" } })).code, 401);
  assert.equal((await invoke(chats, { origin: "https://evil.test", body: { action: "ask", question: "How many leads?" } })).code, 403);
  assert.equal((await invoke(chats, { body: { action: "ask", question: "x".repeat(501) } })).code, 400);
  assert.equal(calls.length, 0);
});

test("ask uses live database aggregates and never sends chat records to the model", async () => {
  const res = await invoke(chats, { body: { action: "ask", question: "How are things improving?" } });
  assert.equal(res.code, 200);
  assert.match(res.body.answer, /Estimated leads/);
  const provider = calls.find(c => c.url.includes("openrouter.ai"));
  assert.ok(provider);
  assert.doesNotMatch(JSON.stringify(provider), /private@example|I want to book|HUMAN SUPPORT REQUEST/);
  assert.doesNotMatch(JSON.stringify(res.body), /private@example|I want to book/);
});

test("rate limits fail closed and unsupported metrics are stated honestly", async () => {
  allow = false;
  assert.equal((await invoke(chats, { body: { action: "ask", question: "How many leads?" } })).code, 429);
  assert.equal(calls.length, 1);
  allow = true; calls = [];
  const res = await invoke(chats, { body: { action: "ask", question: "What is the bounce rate?" } });
  assert.match(res.body.answer, /Not tracked/);
  assert.ok(!calls.some(c => c.url.includes("openrouter.ai")));
});

test("site view endpoint accepts only fixed public pages and records aggregates", async () => {
  assert.equal((await invoke(visitor, { authenticated: false, body: { action: "pageview", page: "/dashboard" } })).code, 400);
  const res = await invoke(visitor, { authenticated: false, body: { action: "pageview", page: "home" } });
  assert.equal(res.code, 200);
  assert.ok(calls.some(c => c.url.includes("vb_record_site_view") && c.body.p_page === "home"));
  assert.ok(!calls.some(c => c.url.endsWith("/chats")));
});

test("dashboard demo controls are gone without removing the public showcase", async () => {
  const dashboard = await readFile(new URL("../src/Dashboard.jsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(dashboard, /startDemo|demoMode|Stop Demo|AUTOMATED PRODUCT DEMO/);
  assert.match(dashboard, /Ask Vowed Bond/);
  assert.match(app, /<DashboardShowcase/);
});

test("dashboard assistant conversation is in memory only, not browser storage", async () => {
  const panel = await readFile(new URL("../src/AskDashboard.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(panel, /localStorage|sessionStorage|indexedDB|document\.cookie/);
  assert.match(panel, /useState\(\[\]\)/);
  assert.match(panel, /clears on page reload/);
});
