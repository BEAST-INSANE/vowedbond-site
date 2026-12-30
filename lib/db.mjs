export function dbConfigured() {
  return !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
}

async function request(path, { method = "GET", query = {}, body } = {}) {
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
      operation: path.includes("/rpc/") ? "rate-limit" : "chats",
      status: response.status
    });
    throw new Error("Database request failed");
  }
  return response;
}

export async function chatsRequest(options = {}) {
  const response = await request("/rest/v1/chats", options);
  if ((options.method || "GET") !== "GET") return null;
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
