export function normalizeQuestion(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/n['’]t\b/gu, " not")
    .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

export function validKnowledgeId(id) {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

// Avoid collecting obvious personal data or credentials as FAQ examples.
export function safeQuestion(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s || s.length > 500 || /[\r\n@]|https?:|www\.|(?:\+?\d[\s().-]*){7,}|\b(?:password|passcode|otp|credit card|bank account|api key)\s*(?:is\s+|[:=]\s*)\S+/i.test(s)) return null;
  return normalizeQuestion(s) ? s : null;
}

export function knowledgeFields(body = {}) {
  const question = typeof body.question === "string" ? body.question.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "General";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  const answer = typeof body.answer === "string" ? body.answer.trim() : "";
  if (!safeQuestion(question) || !category || category.length > 60 || notes.length > 2000 || answer.length > 2000) return null;
  return { question, category, notes, answer };
}

export function exactTopic(message, topics) {
  const q = normalizeQuestion(message);
  if (!q) return null;
  return topics.find(t => [t.question, ...(Array.isArray(t.examples) ? t.examples : [])]
    .some(x => normalizeQuestion(x) === q)) || null;
}

// Used by the offline preview only; the production resolver uses the model.
export function matchApprovedFaq(message, entries) {
  const topic = exactTopic(message, entries.filter(e => e?.status === "approved"));
  return typeof topic?.answer === "string" && topic.answer.trim() ? topic.answer.trim() : null;
}
