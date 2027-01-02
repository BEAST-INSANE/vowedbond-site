import { validateChatSettings } from "./chat-settings.mjs";

export function dbConfigured() {
  return !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
}

async function request(path, { method = "GET", query = {}, body, representation = false } = {}) {
  if (!dbConfigured()) throw new Error("Database configuration missing");
  let url;
  try { url = new URL(path, process.env.SUPABASE_URL); }
  catch { console.error("vb_database_url_invalid"); throw new Error("Invalid database URL"); }
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Database URL must use HTTPS");
  }
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (representation) headers.Prefer = "return=representation";
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  let response;
  try {
    response = await fetch(url, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    console.error("vb_database_transport_failed");
    throw new Error("Database request failed");
  }
  if (!response.ok) {
    console.error("vb_database_request_failed", {
      operation: path.includes("vb_observe_knowledge") ? "knowledge" : path.includes("/rpc/") ? "rate-limit" : path.includes("/vb_knowledge") ? "knowledge" : "chats",
      status: response.status
    });
    const error = new Error("Database request failed");
    error.status = response.status;
    throw error;
  }
  return response;
}

export async function chatsRequest(options = {}) {
  const response = await request("/rest/v1/chats", options);
  if ((options.method || "GET") !== "GET" && !options.representation) return null;
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("Invalid database response");
  return data;
}

export async function allowRate(bucket, limit, seconds) {
  const response = await request("/rest/v1/rpc/vb_consume_rate_limit", {
    method: "POST", body: { p_bucket: bucket, p_limit: limit, p_seconds: seconds }
  });
  return (await response.json()) === true;
}


export async function knowledgeRequest(options = {}) {
  const response = await request("/rest/v1/vb_knowledge", {
    ...options, representation: !!options.method && options.method !== "GET"
  });
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("Invalid knowledge response");
  return data;
}

// Read in stable pages rather than silently dropping older approved FAQs.
export async function listKnowledge({ status, fields = "id,question,category,notes,answer,status,examples,seen_count,last_seen_at,created_at,updated_at" } = {}) {
  const rows = [];
  for (let offset = 0; offset <= 2000; offset += 200) {
    const page = await knowledgeRequest({ query: {
      select: fields, order: "updated_at.desc,id.asc", limit: 200, offset,
      ...(status ? { status: `eq.${status}` } : {})
    } });
    rows.push(...page);
    if (rows.length > 2000) throw new Error("Knowledge limit exceeded");
    if (page.length < 200) return rows;
  }
  throw new Error("Knowledge limit exceeded");
}

export async function observeKnowledge({ example, matchId = null, question, category }) {
  const response = await request("/rest/v1/rpc/vb_observe_knowledge", {
    method: "POST", body: { p_example: example, p_match_id: matchId, p_question: question, p_category: category }
  });
  const row = await response.json();
  if (!row || typeof row.id !== "string") throw new Error("Invalid knowledge observation");
  return row;
}

export async function recordSiteView(page) {
  await request("/rest/v1/rpc/vb_record_site_view", {
    method: "POST", body: { p_page: page }
  });
}

export async function listSiteViews() {
  const rows = [];
  for (let offset = 0; offset <= 15000; offset += 200) {
    const response = await request("/rest/v1/vb_site_daily", { query: {
      select: "day,page,views", order: "day.desc,page.asc", limit: 200, offset
    } });
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error("Invalid site analytics");
    rows.push(...page);
    if (rows.length > 15000) throw new Error("Site analytics limit exceeded");
    if (page.length < 200) return rows;
  }
  throw new Error("Site analytics limit exceeded");
}


// The singleton is created by security/05-chat-settings.sql. Fail closed if it
// cannot be read rather than silently ignoring an administrator's switches.
function settingsRow(row) {
  const settings = validateChatSettings(row?.settings);
  if (!settings || !Number.isSafeInteger(row?.revision) || row.revision < 1) return null;
  return { settings, revision: row.revision, updatedAt: row.updated_at };
}

export async function readChatSettings() {
  const response = await request("/rest/v1/vb_chat_settings", {
    query: { id: "eq.default", select: "settings,revision,updated_at", limit: 1 }
  });
  const rows = await response.json();
  const result = Array.isArray(rows) && settingsRow(rows[0]);
  if (!result) throw new Error("Chat settings unavailable");
  return result;
}

export async function updateChatSettings(settings, revision) {
  const response = await request("/rest/v1/vb_chat_settings", {
    method: "PATCH", representation: true,
    query: { id: "eq.default", revision: "eq." + revision, select: "settings,revision,updated_at" },
    body: { settings, revision: revision + 1, updated_at: new Date().toISOString() }
  });
  const rows = await response.json();
  return Array.isArray(rows) && rows.length ? settingsRow(rows[0]) : null;
}
