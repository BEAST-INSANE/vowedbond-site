import { isLeadEvent } from "./lead-events.mjs";

const MAX_MESSAGES = 50;
const MAX_MESSAGE_CHARS = 1000;
const MAX_TOTAL_CHARS = 18000;

function redact(value) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/https?:\/\/[^\s<>"']+/gi, "[link removed]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email removed]")
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, "[key removed]")
    .replace(/\b(?:password|passcode|api[_ -]?key|token)\s*[:=]\s*\S+/gi, "[secret removed]")
    .replace(/\+?\d[\d ().-]{6,}\d/g, match => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(match)) return match;
      return match.replace(/\D/g, "").length >= 8 ? "[number removed]" : match;
    })
    .trim();
}

// Only conversational content is sent to the model. Contact-sharing events,
// names from database metadata, IDs, and unrelated system events are excluded.
export function prepareSummary(rows = [], olderOmitted = false) {
  const entries = [];
  let omitted = olderOmitted;
  for (const row of rows) {
    if (!row || isLeadEvent(row) || typeof row.message !== "string") continue;
    let role;
    if (row.sender === "user") role = "customer";
    else if (["ai", "assistant"].includes(row.sender)) role = "assistant";
    else if (["admin", "human"].includes(row.sender)) role = "staff";
    else if (row.sender === "system" && row.message === "HUMAN SUPPORT REQUEST") {
      entries.push({ role: "event", text: "Customer requested human support." });
      continue;
    } else continue;
    const clean = redact(row.message);
    if (!clean) continue;
    if (clean.length > MAX_MESSAGE_CHARS) omitted = true;
    entries.push({ role, text: clean.slice(0, MAX_MESSAGE_CHARS) });
  }
  if (entries.length > MAX_MESSAGES) omitted = true;
  const messages = [];
  let chars = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (messages.length >= MAX_MESSAGES || chars + entry.text.length > MAX_TOTAL_CHARS) {
      omitted = true;
      break;
    }
    messages.unshift(entry);
    chars += entry.text.length;
  }
  return { messages, older_messages_or_text_omitted: omitted };
}

export function fallbackSummary(prepared) {
  const messages = Array.isArray(prepared?.messages) ? prepared.messages : [];
  const recent = messages.filter(row => row.role === "customer").slice(-2);
  const excerpts = recent.map(row => row.text.slice(0, 240) + (row.text.length > 240 ? "…" : ""));
  const requested = messages.some(row => row.role === "event");
  let summary = "AI summary is unavailable.";
  if (excerpts.length) summary += " Recent customer messages: " + excerpts.map(text => "“" + text + "”").join(" ");
  else summary += " No customer messages are available in the recent history.";
  if (requested) summary += " Human support was requested.";
  return { source: "fallback", summary, partial: !!prepared?.older_messages_or_text_omitted, sentiment: "Unclear", leadPotential: "Unclear", topics: [] };
}

export function validateSummary(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid summary");
  const summary = typeof value.summary === "string" ? redact(value.summary) : "";
  if (!summary || summary.length > 800 || !["Positive", "Neutral", "Negative", "Unclear"].includes(value.sentiment) ||
      !["High", "Medium", "Low", "Unclear"].includes(value.leadPotential) ||
      !Array.isArray(value.topics) || value.topics.length > 4) throw new Error("Invalid summary");
  const topics = value.topics.map(topic => typeof topic === "string" ? redact(topic) : "");
  if (topics.some(topic => !topic || topic.length > 45 || /[\r\n]/.test(topic))) throw new Error("Invalid topics");
  return { source: "ai", summary, sentiment: value.sentiment, leadPotential: value.leadPotential,
    topics: [...new Set(topics)] };
}
