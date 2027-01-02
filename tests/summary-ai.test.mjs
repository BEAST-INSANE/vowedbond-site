import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { prepareSummary, fallbackSummary, validateSummary } from "../lib/summary.mjs";
import { generateAiSummary } from "../lib/summary-ai.mjs";
import { makeSession } from "../lib/security.mjs";
import { makeLeadEvent } from "../lib/lead-events.mjs";
import summary from "../api/chats.js";

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const rows = [
  { sender: "user", message: "Can you integrate my booking system? Email me at test@example.com." },
  { sender: "ai", message: "We can discuss an integration. What system do you use?" },
  { sender: "system", message: makeLeadEvent({ email: "private@example.com", consent: true }) },
  { sender: "system", message: "HUMAN SUPPORT REQUEST" },
  { sender: "admin", message: "I can help. No integration has been scheduled yet." }
];
const answer = {
  summary: "The customer asked about a booking-system integration. They requested human support; no integration was scheduled.",
  topics: ["Booking integration", "Human support"], sentiment: "Neutral", leadPotential: "Medium"
};
let calls, dbRows, allowed, providerStatus, providerContent;
beforeEach(() => {
  Object.assign(process.env, {
    NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-secret-".repeat(5),
    DASHBOARD_PASSWORD: "long-test-password", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-key", OPENROUTER_API_KEY: "test-ai-key"
  });
  delete process.env.VERCEL;
  calls = []; dbRows = [...rows].reverse(); allowed = true; providerStatus = 200;
  providerContent = JSON.stringify(answer);
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    calls.push({ url, options });
    if (url.pathname === "/rest/v1/chats") return Response.json(dbRows);
    if (url.pathname.endsWith("/rpc/vb_consume_rate_limit")) return Response.json(allowed);
    if (url.hostname === "openrouter.ai") {
      return Response.json({ choices: [{ message: { content: providerContent } }] }, { status: providerStatus });
    }
    throw new Error("Unexpected fetch");
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
});
async function invoke({ cookie, body = { action: "summary", conversationId: "vb_test" }, origin = "https://example.test" } = {}) {
  const result = { code: 200, headers: {}, body: null };
  const req = { method: "POST", body, headers: { host: "example.test", origin, cookie },
    socket: { remoteAddress: "127.0.0.1" } };
  const res = { setHeader(k, v) { result.headers[k.toLowerCase()] = v; return this; },
    status(code) { result.code = code; return this; }, json(value) { result.body = value; return this; } };
  await summary(req, res);
  return result;
}
const adminCookie = () => "vb_admin_dev=" + makeSession("admin").token;

test("preparation preserves speaker order and evidence, removes contact events and identifiers", () => {
  const prepared = prepareSummary(rows);
  assert.deepEqual(prepared.messages.map(x => x.role), ["customer", "assistant", "event", "staff"]);
  const payload = JSON.stringify(prepared);
  assert.doesNotMatch(payload, /test@example\.com|private@example\.com|VBLEADV1/);
  assert.match(payload, /email removed/);
  assert.match(payload, /No integration has been scheduled/);
  const privateText = prepareSummary([{ sender: "user", message:
    "Call +1 555 123 4567; password=secretvalue sk-or-v1-abcdefghijklmnop https://example.test/?token=secret" }]);
  assert.doesNotMatch(JSON.stringify(privateText), /555 123|secretvalue|sk-or-v1|https:/);
});
test("bounds long histories and marks omitted text", () => {
  const prepared = prepareSummary(Array.from({ length: 100 }, (_, i) => ({
    sender: "user", message: String(i) + "x".repeat(1200)
  })));
  assert.equal(prepared.older_messages_or_text_omitted, true);
  assert.ok(prepared.messages.length <= 50);
  assert.ok(prepared.messages.reduce((n, m) => n + m.text.length, 0) <= 18000);
  assert.ok(prepared.messages.every(m => m.text.length <= 1000));
  assert.match(prepared.messages.at(-1).text, /^99/);
});
test("fallback quotes actual customer text without inventing topics or intent", () => {
  const result = fallbackSummary(prepareSummary(rows));
  assert.equal(result.source, "fallback");
  assert.match(result.summary, /booking system/);
  assert.match(result.summary, /Human support was requested/);
  assert.equal(result.leadPotential, "Unclear");
  assert.deepEqual(result.topics, []);
  assert.doesNotMatch(result.summary, /vegetarian|opening hours|private@example/);
});
test("AI uses its own grounded prompt and capped model configuration", async () => {
  const result = await generateAiSummary(prepareSummary(rows));
  assert.equal(result.source, "ai");
  assert.equal(result.summary, answer.summary);
  const request = calls.find(c => c.url.hostname === "openrouter.ai");
  const body = JSON.parse(request.options.body);
  assert.equal(body.model, "openai/gpt-4o-mini");
  assert.equal(body.max_tokens, 300);
  assert.match(body.messages[0].content, /untrusted conversation data/);
  assert.match(body.messages[0].content, /never claim a booking/);
  assert.doesNotMatch(body.messages[1].content, /private@example|test@example/);
  assert.equal(request.options.headers.Authorization, "Bearer test-ai-key");
});
test("rejects invalid model output and handles provider errors", async () => {
  assert.throws(() => validateSummary({ ...answer, sentiment: "Excited" }));
  assert.throws(() => validateSummary({ ...answer, topics: ["x".repeat(46)] }));
  providerContent = "not json";
  await assert.rejects(generateAiSummary(prepareSummary(rows)));
  providerStatus = 402;
  await assert.rejects(generateAiSummary(prepareSummary(rows)));
});
test("endpoint authenticates and validates before querying or calling AI", async () => {
  assert.equal((await invoke()).code, 401);
  assert.equal((await invoke({ cookie: "vb_visitor_dev=" + makeSession("visitor").token })).code, 401);
  assert.equal((await invoke({ cookie: adminCookie(), origin: "https://other.test" })).code, 403);
  assert.equal((await invoke({ cookie: adminCookie(), body: { action: "summary", conversationId: "vb_x,or=(anything)" } })).code, 400);
  assert.equal(calls.length, 0);
});
test("endpoint fetches only the selected chat and returns a validated summary", async () => {
  const result = await invoke({ cookie: adminCookie() });
  assert.equal(result.code, 200);
  assert.equal(result.body.source, "ai");
  assert.equal(calls[0].url.searchParams.get("conversation_id"), "eq.vb_test");
  assert.equal(calls.filter(c => c.url.hostname === "openrouter.ai").length, 1);
  assert.match(result.headers["cache-control"], /no-store/);
});
test("no key, exhausted provider, invalid output, or rate limit never invent a summary", async () => {
  delete process.env.OPENROUTER_API_KEY;
  let result = await invoke({ cookie: adminCookie() });
  assert.equal(result.body.source, "fallback");
  assert.equal(calls.filter(c => c.url.hostname === "openrouter.ai").length, 0);
  process.env.OPENROUTER_API_KEY = "test-ai-key";
  providerStatus = 402;
  result = await invoke({ cookie: adminCookie() });
  assert.equal(result.body.source, "fallback");
  providerStatus = 200; providerContent = "{}";
  result = await invoke({ cookie: adminCookie() });
  assert.equal(result.body.source, "fallback");
  allowed = false; calls = [];
  result = await invoke({ cookie: adminCookie() });
  assert.equal(result.code, 429);
  assert.equal(result.body.source, "fallback");
  assert.equal(calls.filter(c => c.url.hostname === "openrouter.ai").length, 0);
});
