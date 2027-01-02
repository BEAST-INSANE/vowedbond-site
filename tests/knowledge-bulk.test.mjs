import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import handler from "../api/knowledge.js";
import { makeSession } from "../lib/security.mjs";
import { BULK_DRAFT_LIMIT, validateBulkItems, validateBulkDrafts, eligibleBulkTopic } from "../lib/knowledge-bulk.mjs";

const env = { ...process.env }, originalFetch = globalThis.fetch;
const stamp = "2027-01-01T10:00:00.000Z";
let rows, calls, aiMode, rateAllowed, conflict, uncertain;
const topic = overrides => ({ id: randomUUID(), question: "How do I book a demo?", category: "Demos",
  notes: "", answer: "", status: "pending", examples: [], seen_count: 1, updated_at: stamp, ...overrides });
const item = row => ({ id: row.id, notes: "Use the support button.", updatedAt: row.updated_at });

beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-session-".repeat(5),
    DASHBOARD_PASSWORD: "test-password-long-enough", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service", OPENROUTER_API_KEY: "test-ai" });
  delete process.env.VERCEL;
  rows = []; calls = []; aiMode = "normal"; rateAllowed = true; conflict = null; uncertain = null;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input), body = options.body ? JSON.parse(options.body) : {};
    calls.push({ path: url.pathname, method: options.method || "GET", query: url.searchParams, body });
    if (url.hostname === "openrouter.ai") {
      if (aiMode === "fail") return new Response(null, { status: 402 });
      const inputs = JSON.parse(body.messages[1].content).items;
      const drafts = inputs.map((x, i) => aiMode === "details" && i === 0
        ? { id: x.id, answer: "", needs_details: "What is the price?" }
        : { id: x.id, answer: "Use the support button.", needs_details: "" });
      if (aiMode === "malformed") drafts[0].id = randomUUID();
      return Response.json({ choices: [{ message: { content: JSON.stringify({ drafts }) } }] });
    }
    if (url.pathname.endsWith("/rpc/vb_consume_rate_limit")) return Response.json(rateAllowed);
    if (url.pathname === "/rest/v1/vb_knowledge") {
      const id = url.searchParams.get("id");
      if (id?.startsWith("in.(")) {
        const ids = id.slice(4, -1).split(",");
        return Response.json(rows.filter(row => ids.includes(row.id)));
      }
      if (options.method === "PATCH") {
        const row = rows.find(r => r.id === id?.slice(3));
        if (row?.id === uncertain) throw Error("Connection lost");
        if (row?.id === conflict && row) { row.answer = "Someone else's draft"; row.updated_at = "2027-01-02T00:00:00.000Z"; }
        if (!row || url.searchParams.get("status") !== "eq.pending" || row.status !== "pending" ||
            url.searchParams.get("updated_at") !== "eq." + row.updated_at ||
            url.searchParams.get("answer") !== "eq." || row.answer !== "") return Response.json([]);
        Object.assign(row, body); return Response.json([row]);
      }
    }
    throw Error("Unexpected request");
  };
});
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env); globalThis.fetch = originalFetch;
});
async function invoke(body, { authenticated = true, origin = "https://example.test" } = {}) {
  const req = { method: "POST", body, headers: { host: "example.test", origin,
    cookie: authenticated ? `vb_admin_dev=${makeSession("admin").token}` : undefined },
    socket: { remoteAddress: "127.0.0.1" } };
  const out = { code: 200, body: null };
  const res = { setHeader() {}, status(n) { out.code = n; return this; }, json(v) { out.body = v; return this; } };
  await handler(req, res); return out;
}
const post = (items, opts) => invoke({ action: "bulk-draft", items }, opts);
const aiCalls = () => calls.filter(c => c.path.includes("chat/completions"));

test("batch validation rejects duplicates, oversized batches, missing notes and mismatched output", () => {
  const row = topic(), valid = item(row);
  assert.equal(BULK_DRAFT_LIMIT, 8);
  assert.ok(validateBulkItems([valid]));
  assert.equal(validateBulkItems([valid, valid]), null);
  assert.equal(validateBulkItems(Array(9).fill(valid)), null);
  assert.equal(validateBulkItems([{ ...valid, notes: " " }]), null);
  assert.equal(validateBulkItems([{ ...valid, updatedAt: "bad" }]), null);
  assert.equal(eligibleBulkTopic({ ...row, answer: "Existing" }, valid), false);
  assert.throws(() => validateBulkDrafts({ drafts: [{ id: randomUUID(), answer: "x" }] }, [valid]));
});

test("authentication, origin and validation run before database or AI access", async () => {
  const valid = item(topic());
  assert.equal((await post([valid], { authenticated: false })).code, 401);
  assert.equal((await post([valid], { origin: "https://evil.test" })).code, 403);
  assert.equal((await post([valid, valid])).code, 400);
  assert.equal(calls.length, 0);
});

test("one AI call saves multiple drafts as pending without publishing", async () => {
  rows = [topic(), topic({ question: "How can I contact support?" })];
  const response = await post(rows.map(item));
  assert.equal(response.code, 200);
  assert.deepEqual(response.body.results.map(r => r.status), ["saved", "saved"]);
  assert.equal(aiCalls().length, 1);
  assert.ok(rows.every(r => r.status === "pending" && r.answer && r.notes));
  assert.ok(calls.filter(c => c.method === "PATCH").every(c =>
    !Object.hasOwn(c.body, "status") && c.query.get("status") === "eq.pending" && c.query.get("answer") === "eq."));
});

test("existing answers, approved topics and stale versions are skipped before AI", async () => {
  rows = [topic({ answer: "Existing" }), topic({ status: "approved", answer: "Approved" }), topic()];
  const items = rows.map(item); items[2].updatedAt = "2026-12-01T00:00:00Z";
  const response = await post(items);
  assert.deepEqual(response.body.results.map(r => r.status), ["skipped", "skipped", "skipped"]);
  assert.equal(aiCalls().length, 0);
});

test("missing facts are surfaced without saving, while other drafts can be saved", async () => {
  rows = [topic(), topic()]; aiMode = "details";
  const response = await post(rows.map(item));
  assert.deepEqual(response.body.results.map(r => r.status), ["needs_details", "saved"]);
  assert.match(response.body.results[0].message, /price/);
  assert.equal(rows[0].answer, ""); assert.ok(rows[1].answer);
});

test("provider errors, malformed output and rate limits never write", async () => {
  rows = [topic()]; aiMode = "fail";
  assert.equal((await post(rows.map(item))).code, 503);
  aiMode = "malformed"; assert.equal((await post(rows.map(item))).code, 503);
  rateAllowed = false; assert.equal((await post(rows.map(item))).code, 429);
  assert.equal(rows[0].answer, "");
  assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
});

test("concurrent edits are not overwritten and uncertain saves are reported", async () => {
  rows = [topic(), topic(), topic()]; conflict = rows[0].id; uncertain = rows[1].id;
  const response = await post(rows.map(item));
  assert.deepEqual(response.body.results.map(r => r.status), ["skipped", "uncertain", "saved"]);
  assert.equal(rows[0].answer, "Someone else's draft");
  assert.equal(rows[1].answer, "");
  assert.ok(rows[2].answer);
});
