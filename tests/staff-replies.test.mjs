import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import getReply from "../api/getReply.js";
import reply from "../api/reply.js";
import { makeSession } from "../lib/security.mjs";
import { mergeStaffReplies, staffCursor, staffReplyUrl, STAFF_PAGE_SIZE } from "../lib/staff-replies.mjs";

const env = { ...process.env }, originalFetch = globalThis.fetch;
let rows, queries;
const stamp = "2027-01-01T12:00:00.123456+00:00";

beforeEach(() => {
  Object.assign(process.env, { NODE_ENV: "test", DASHBOARD_SESSION_SECRET: "test-secret-".repeat(5),
    DASHBOARD_PASSWORD: "test-password-long-enough", SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service" });
  delete process.env.VERCEL;
  rows = []; queries = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/rest/v1/chats");
    if (options.method === "POST") {
      rows.push({ ...JSON.parse(options.body), id: rows.length + 1, created_at: stamp });
      return new Response(null, { status: 201 });
    }
    const q = url.searchParams; queries.push(q);
    let selected = rows.filter(row => row.conversation_id === q.get("conversation_id")?.slice(3) &&
      row.sender === q.get("sender")?.slice(3));
    const or = q.get("or");
    if (or) {
      const match = /^\(created_at\.gt\.(.+),and\(created_at\.eq\.(.+),id\.gt\.(\d+)\)\)$/.exec(or);
      assert.ok(match, "keyset filter is well formed");
      assert.equal(match[1], match[2]);
      selected = selected.filter(row => row.created_at > match[1] ||
        (row.created_at === match[1] && row.id > Number(match[3])));
    }
    selected.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
    if (q.get("order")?.includes("desc")) selected.reverse();
    return Response.json(selected.slice(0, Number(q.get("limit") || selected.length)));
  };
});
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env); globalThis.fetch = originalFetch;
});

function session(kind) {
  const s = makeSession(kind);
  return { id: s.claims.id, cookie: `vb_${kind}_dev=${s.token}` };
}
async function invoke(handler, { method = "GET", cookie, body, url = "/api/getReply" } = {}) {
  const out = { code: 200, headers: {} };
  const req = { method, body, query: Object.fromEntries(new URL(url, "https://example.test").searchParams),
    headers: { cookie, host: "example.test", origin: "https://example.test" } };
  const res = { setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    status(n) { out.code = n; return this; }, json(v) { out.body = v; return this; } };
  await handler(req, res); return out;
}
const read = (visitor, cursor) => invoke(getReply, { cookie: visitor.cookie, url: staffReplyUrl(cursor) });
const send = (admin, visitor, text) => invoke(reply, { method: "POST", cookie: admin.cookie,
  body: { conversation_id: visitor.id, reply: text } });

test("closing and reopening chat retrieves every reply, even identical text", async () => {
  const visitor = session("visitor"), other = session("visitor"), admin = session("admin");
  let messages = [], cursor = null;
  assert.deepEqual((await read(visitor)).body.replies, []);
  // No polling while the widget is closed.
  assert.equal((await send(admin, visitor, "First reply")).code, 200);
  assert.equal((await send(admin, visitor, "Same reply")).code, 200);
  assert.equal((await send(admin, other, "Private to another visitor")).code, 200);
  let page = await read(visitor, cursor);
  assert.equal(page.code, 200);
  assert.equal(page.headers["cache-control"], "private, no-store");
  messages = mergeStaffReplies(messages, page.body.replies); cursor = page.body.cursor;
  assert.deepEqual(messages.map(m => m.text), ["First reply", "Same reply"]);
  assert.equal((await send(admin, visitor, "Same reply")).code, 200);
  page = await read(visitor, cursor);
  messages = mergeStaffReplies(messages, page.body.replies);
  messages = mergeStaffReplies(messages, page.body.replies); // a retry is harmless
  assert.deepEqual(messages.map(m => m.text), ["First reply", "Same reply", "Same reply"]);
  assert.equal(new Set(messages.map(m => m.staffReplyId)).size, 3);
  assert.equal((await invoke(getReply, { url: staffReplyUrl(null) })).code, 401);
  assert.deepEqual((await read(other)).body.replies.map(r => r.message), ["Private to another visitor"]);
  assert.equal((await invoke(getReply, { cookie: visitor.cookie })).body.message, "Same reply");
});

test("keyset pages retain timestamp precision and handle equal timestamps", async () => {
  const visitor = session("visitor");
  rows = Array.from({ length: STAFF_PAGE_SIZE + 3 }, (_, i) => ({
    id: i + 1, conversation_id: visitor.id, sender: "admin", message: `Reply ${i + 1}`, created_at: stamp
  }));
  const first = await read(visitor);
  assert.equal(first.body.replies.length, STAFF_PAGE_SIZE);
  assert.deepEqual(first.body.cursor, { created_at: stamp, id: String(STAFF_PAGE_SIZE) });
  const second = await read(visitor, first.body.cursor);
  assert.deepEqual(second.body.replies.map(r => r.id), [101, 102, 103]);
  assert.match(queries[1].get("or"), /123456\+00:00/);
  assert.deepEqual((await read(visitor, second.body.cursor)).body.replies, []);
});

test("invalid cursors cannot change filters; legacy text history upgrades once", async () => {
  const visitor = session("visitor");
  assert.equal(staffCursor({ id: "1),sender.eq.user", created_at: stamp }), null);
  assert.equal((await invoke(getReply, { cookie: visitor.cookie,
    url: "/api/getReply?sync=1&afterTime=bad&afterId=1" })).code, 400);
  assert.equal((await invoke(getReply, { cookie: visitor.cookie,
    url: "/api/getReply?sync=1&afterId=1" })).code, 400);
  const replies = [1, 2].map(id => ({ id, created_at: stamp, message: "Repeated" }));
  const merged = mergeStaffReplies([{ role: "human", text: "Repeated" }], replies);
  assert.deepEqual(merged.map(m => m.staffReplyId), ["1", "2"]);
  assert.equal(mergeStaffReplies(merged, replies).length, 2);
});
