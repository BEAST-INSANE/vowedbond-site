// Preserve the database timestamp verbatim (including microseconds) for keyset
// pagination. Only accept values that cannot alter a PostgREST filter.
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/;
const idPattern = /^(?:\d{1,19}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const STAFF_PAGE_SIZE = 100;

export function staffCursor(value) {
  if (!value || typeof value.created_at !== "string" ||
      !timestamp.test(value.created_at) || !Number.isFinite(Date.parse(value.created_at))) return null;
  if (typeof value.id === "number" && !Number.isSafeInteger(value.id)) return null;
  if (!["string", "number"].includes(typeof value.id) || !idPattern.test(String(value.id))) return null;
  return { created_at: value.created_at, id: String(value.id) };
}

export function staffReplyQuery(conversationId, cursor) {
  const query = {
    conversation_id: `eq.${conversationId}`, sender: "eq.admin",
    select: "id,message,created_at", order: "created_at.asc,id.asc", limit: STAFF_PAGE_SIZE
  };
  if (cursor) {
    const valid = staffCursor(cursor);
    if (!valid) throw new Error("Invalid staff cursor");
    query.or = `(created_at.gt.${valid.created_at},and(created_at.eq.${valid.created_at},id.gt.${valid.id}))`;
  }
  return query;
}

export function staffReplyUrl(cursor) {
  const params = new URLSearchParams({ sync: "1" });
  const valid = staffCursor(cursor);
  if (valid) {
    params.set("afterTime", valid.created_at);
    params.set("afterId", valid.id);
  }
  return `/api/getReply?${params}`;
}

// IDs, not text, distinguish separate replies. Match any legacy text-only
// messages once when upgrading an existing browser's local history.
export function mergeStaffReplies(messages, replies) {
  const result = [...messages];
  const valid = replies.filter(row => staffCursor(row) && typeof row.message === "string");
  for (let i = valid.length - 1; i >= 0; i--) {
    const row = valid[i], id = String(row.id);
    if (result.some(msg => msg.staffReplyId === id)) continue;
    const legacy = result.findLastIndex(msg => msg.role === "human" && !msg.staffReplyId && msg.text === row.message);
    if (legacy !== -1) result[legacy] = { ...result[legacy], staffReplyId: id };
  }
  for (let i = 0; i < valid.length; i++) {
    const row = valid[i], id = String(row.id);
    if (result.some(msg => msg.staffReplyId === id)) continue;
    const next = valid.slice(i + 1).map(r => String(r.id))
      .map(nextId => result.findIndex(msg => msg.staffReplyId === nextId)).find(index => index !== -1);
    const message = { role: "human", text: row.message, staffReplyId: id,
      time: new Date(row.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
    if (next === undefined) result.push(message);
    else result.splice(next, 0, message);
  }
  return result;
}
