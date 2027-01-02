import { getConversationStatus, hasHumanSupportRequest } from "./conversation-state.mjs";
import { isLeadEvent, latestLeadContact } from "./lead-events.mjs";

export const METRICS = [
  "siteViews", "homeViews", "demoViews", "websiteStatus", "newConversations", "conversationsInPeriod", "activeChats",
  "waitingHuman", "aiActive", "humanActive", "resolvedAI", "resolvedHuman", "aiResolutionRate",
  "escalated", "handoffRate", "leads", "highLeads", "mediumLeads", "sharedContacts",
  "customerMessages", "aiMessages", "staffMessages", "pendingKnowledge", "approvedKnowledge",
  "disabledKnowledge", "topTopics", "lastActivity", "aiConfigured"
];
export const PERIODS = ["today", "yesterday", "7d", "30d", "90d", "month", "lastMonth", "year", "all"];
const DAY = 86400000;
const CURRENT = new Set(["activeChats", "waitingHuman", "aiActive", "humanActive", "pendingKnowledge",
  "approvedKnowledge", "disabledKnowledge", "topTopics", "lastActivity", "websiteStatus", "aiConfigured", "handoffRate"]);
const OVERVIEW = ["siteViews", "newConversations", "activeChats", "waitingHuman", "leads",
  "aiResolutionRate", "pendingKnowledge", "websiteStatus"];

export function validatePlan(plan) {
  if (!plan || !Array.isArray(plan.metrics) || !PERIODS.includes(plan.period)) return null;
  const metrics = [...new Set(plan.metrics.filter(m => METRICS.includes(m)))].slice(0, 10);
  if (!metrics.length) return null;
  return { metrics, period: plan.period, compare: plan.compare === true, explain: plan.explain === true,
    comparePeriod: PERIODS.includes(plan.comparePeriod) && plan.comparePeriod !== plan.period ? plan.comparePeriod : null };
}

// All periods use UTC calendar days. The current day is included in rolling windows.
export function periodBounds(period, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const tomorrow = today + DAY;
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const previousMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const year = Date.UTC(now.getUTCFullYear(), 0, 1);
  const starts = { today, yesterday: today - DAY, "7d": today - 6 * DAY,
    "30d": today - 29 * DAY, "90d": today - 89 * DAY, month, lastMonth: previousMonth, year, all: null };
  const key = PERIODS.includes(period) ? period : "7d";
  const start = starts[key], end = key === "yesterday" ? today : key === "lastMonth" ? month : tomorrow;
  const labels = { today: "today", yesterday: "yesterday", "7d": "the last 7 days",
    "30d": "the last 30 days", "90d": "the last 90 days", month: "this month",
    lastMonth: "last month", year: "this year", all: "all recorded time" };
  let previous = null;
  if (start !== null) {
    const pStart = key === "month" ? previousMonth :
      key === "year" ? Date.UTC(now.getUTCFullYear() - 1, 0, 1) :
      key === "lastMonth" ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1) : start - (end - start);
    previous = { start: pStart, end: start, label: "previous period" };
  }
  return { start, end, label: labels[key], previous };
}

function time(value) {
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : null;
}
function inRange(value, range) {
  const n = time(value);
  return n !== null && (range.start === null || n >= range.start) && n < range.end;
}

// Same interest rules as the dashboard. This is an estimate, not a verified sale.
function interest(messages) {
  const text = messages.filter(m => m.sender === "user").map(m => m.message || "").join(" ").toLowerCase();
  if (/book|reserve|reservation|appointment|call me|contact me|email|phone|join/.test(text)) return "high";
  if (/price|cost|delivery|opening hours|hours|menu|service|plan/.test(text)) return "medium";
  return "low";
}

function cleanCategory(value) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60) || "General" : "General";
}

export function buildAnalytics({ rows = [], knowledge = [], siteRows = null, siteStatus = null,
  aiConfigured = false, bounds }) {
  const groups = new Map();
  for (const row of rows) {
    if (!row?.conversation_id) continue;
    if (!groups.has(row.conversation_id)) groups.set(row.conversation_id, []);
    groups.get(row.conversation_id).push(row);
  }
  const result = Object.fromEntries(METRICS.map(k => [k, 0]));
  result.siteViews = result.homeViews = result.demoViews = siteRows === null ? null : 0;
  result.websiteStatus = siteStatus;
  result.aiConfigured = aiConfigured;
  result.lastActivity = null;
  result.topTopics = [];
  result.period = bounds.label;
  result.siteTrackingSince = null;
  let resolved = 0, resolvedAi = 0, handoff = 0, totalConversations = 0;
  let latest = -Infinity;

  for (const raw of groups.values()) {
    const messages = [...raw].sort((a, b) => (time(a.created_at) ?? 0) - (time(b.created_at) ?? 0) ||
      String(a.id ?? "").localeCompare(String(b.id ?? ""), undefined, { numeric: true }));
    const content = messages.filter(m => !isLeadEvent(m));
    const substantive = content.filter(m => ["user", "ai", "assistant", "admin", "human"].includes(m.sender));
    if (!substantive.length) continue;
    totalConversations++;
    const first = substantive[0], last = content[content.length - 1];
    const status = getConversationStatus(messages);
    const requested = messages.find(m => m.sender === "system" && m.message === "HUMAN SUPPORT REQUEST");
    const level = interest(messages);
    if (inRange(first.created_at, bounds)) {
      result.newConversations++;
      if (level === "high") result.highLeads++;
      if (level === "medium") result.mediumLeads++;
      if (level !== "low" || latestLeadContact(messages)) result.leads++;
    }
    if (["AI Active", "Human Active", "Needs Human"].includes(status)) result.activeChats++;
    if (status === "Needs Human") result.waitingHuman++;
    if (status === "AI Active") result.aiActive++;
    if (status === "Human Active") result.humanActive++;
    if (requested) {
      handoff++;
      if (inRange(requested.created_at, bounds)) result.escalated++;
    }
    if (inRange(last.created_at, bounds) && ["Resolved By AI", "Resolved By Human"].includes(status)) {
      resolved++;
      if (status === "Resolved By AI") { resolvedAi++; result.resolvedAI++; }
      else result.resolvedHuman++;
    }
    if (latestLeadContact(messages)) {
      const event = [...messages].reverse().find(isLeadEvent);
      if (event && inRange(event.created_at, bounds)) result.sharedContacts++;
    }
    // Count each conversation once if it has a real message in the period,
    // even when it began earlier or has a later message outside the period.
    if (substantive.some(row => inRange(row.created_at, bounds))) result.conversationsInPeriod++;
    for (const row of content) {
      const t = time(row.created_at);
      if (t !== null && t > latest) { latest = t; result.lastActivity = new Date(t).toISOString(); }
      if (!inRange(row.created_at, bounds)) continue;
      if (row.sender === "user") result.customerMessages++;
      else if (["ai", "assistant"].includes(row.sender)) result.aiMessages++;
      else if (["admin", "human"].includes(row.sender)) result.staffMessages++;
    }
  }
  result.aiResolutionRate = resolved ? Math.round(100 * resolvedAi / resolved) : null;
  result.handoffRate = totalConversations ? Math.round(100 * handoff / totalConversations) : null;
  for (const row of knowledge || []) {
    if (row.status === "pending") result.pendingKnowledge++;
    if (row.status === "approved") result.approvedKnowledge++;
    if (row.status === "disabled") result.disabledKnowledge++;
  }
  const categories = new Map();
  for (const row of knowledge || []) {
    const count = Number.isSafeInteger(row.seen_count) && row.seen_count > 0 ? row.seen_count : 0;
    const category = cleanCategory(row.category);
    if (count) categories.set(category, (categories.get(category) || 0) + count);
  }
  result.topTopics = [...categories].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (knowledge === null) {
    result.pendingKnowledge = result.approvedKnowledge = result.disabledKnowledge = result.topTopics = null;
  }
  if (siteRows !== null) {
    let earliest = Infinity;
    for (const row of siteRows) {
      const n = Number(row.views);
      const day = Date.parse(row.day + "T00:00:00Z");
      if (!Number.isSafeInteger(n) || n < 0 || !Number.isFinite(day)) continue;
      earliest = Math.min(earliest, day);
      if (day >= (bounds.start ?? -Infinity) && day < bounds.end) {
        result.siteViews += n;
        if (row.page === "home") result.homeViews += n;
        if (["demo-mobile", "demo-desktop"].includes(row.page)) result.demoViews += n;
      }
    }
    if (Number.isFinite(earliest)) result.siteTrackingSince = new Date(earliest).toISOString().slice(0, 10);
  }
  return result;
}

export function localPlan(question, previous = null) {
  const q = question.toLowerCase().replace(/[’']/g, "").trim();
  let period = "7d";
  if (/this month|current month/.test(q) && /last month|previous month/.test(q)) period = "month";
  else if (/\btoday\b/.test(q) && /\byesterday\b/.test(q)) period = "today";
  else if (/\byesterday\b/.test(q)) period = "yesterday";
  else if (/\btoday\b|right now|currently|at the moment/.test(q)) period = "today";
  else if (/last month|previous month/.test(q)) period = "lastMonth";
  else if (/this month|current month/.test(q)) period = "month";
  else if (/this year|year to date/.test(q)) period = "year";
  else if (/all.time|all time|ever|lifetime|since launch/.test(q)) period = "all";
  else if (/\b90\b|quarter/.test(q)) period = "90d";
  else if (/\b30\b|last  month|past month/.test(q)) period = "30d";
  else if (/\b7\b|week/.test(q)) period = "7d";
  else if (previous && /^(and |what about |how about )/.test(q)) period = previous.period;
  const metrics = [];
  const add = (...m) => m.forEach(x => { if (!metrics.includes(x)) metrics.push(x); });
  if (/\b(website|site|page|traffic|visits?|visitors?|views?)\b/.test(q)) {
    if (/online|offline|down|uptime|health|working|status|available/.test(q)) add("websiteStatus");
    else if (/homepage|home page/.test(q)) add("homeViews");
    else if (/demo page|restaurant demo/.test(q)) add("demoViews");
    else if (/\b(traffic|visits?|visitors?|views?|loads?)\b/.test(q)) add("siteViews");
  }
  if (/waiting|needs? human|human support|handoff|escalat/.test(q)) {
    if (/rate|percent|percentage/.test(q)) add("handoffRate");
    else if (/escalat|handoff/.test(q) && !/waiting|right now|currently/.test(q)) add("escalated");
    else add("waitingHuman");
  }
  if (/resolution|resolved|resolve|success rate/.test(q)) {
    if (/rate|percent|percentage/.test(q)) add("aiResolutionRate");
    else if (/human|staff|manual/.test(q)) add("resolvedHuman");
    else add("resolvedAI", "resolvedHuman", "aiResolutionRate");
  }
  const chatMention = /conversations?|chats?/.test(q);
  const timeWindow = /\b(today|yesterday|this (?:month|year|week)|last (?:month|year|week|\d+ days?)|past (?:month|week|\d+ days?)|all.time|lifetime)\b/.test(q);
  const nowOnly = /\b(now|currently)\b|at the moment/.test(q);
  const activityRequested = chatMention && /\b(activity|active|messages?|messaged|engaged)\b/.test(q) && timeWindow && !nowOnly;
  const newRequested = /\b(new|started|starts|began|created|opened)\b/.test(q);
  if (activityRequested && !newRequested && !metrics.length) add("conversationsInPeriod");
  else if (/active chats?|active conversations?/.test(q) && !timeWindow) add("activeChats");
  else if (/ai active|ai handling/.test(q)) add("aiActive");
  else if (/human active|staff handling/.test(q)) add("humanActive");
  else if (chatMention && !metrics.length && !/\bmessages?\b/.test(q)) {
    if (newRequested) add("newConversations");
    else if (nowOnly) add("activeChats");
    else add("conversationsInPeriod", "newConversations");
  }
  if (/leads?|potential customers?|interest/.test(q)) {
    if (/high/.test(q)) add("highLeads");
    else if (/medium/.test(q)) add("mediumLeads");
    else add("leads");
  }
  if (/contact.*(shared|details)|shared.*contact|contacted/.test(q)) add("sharedContacts");
  if (/messages?/.test(q) && !activityRequested) {
    if (/customer|visitor|incoming/.test(q)) add("customerMessages");
    else if (/\bai\b|bot|assistant/.test(q)) add("aiMessages");
    else if (/staff|human|admin/.test(q)) add("staffMessages");
    else add("customerMessages", "aiMessages", "staffMessages");
  }
  if (/knowledge|faq|topics?|questions?/.test(q) && !/ask .*question/.test(q)) {
    if (/\b(popular|common|top|frequent|asking|asked)\b/.test(q)) add("topTopics");
    else if (/pending|review|approve|attention/.test(q)) add("pendingKnowledge");
    else if (/disabled|archived/.test(q)) add("disabledKnowledge");
    else if (/approved|published/.test(q)) add("approvedKnowledge");
    else add("approvedKnowledge", "pendingKnowledge", "disabledKnowledge");
  }
  if (/last activity|latest activity|last message/.test(q)) add("lastActivity");
  if (/ai.*(configured|setup|key|enabled)|is.*ai.*(enabled|configured|working)/.test(q)) add("aiConfigured");
  const attention = /attention|focus on|priorit|what should (i|we) do|action needed/.test(q);
  const overview = /overview|summary|summari|situation|how.*(doing|look|status)|current status|dashboard status/.test(q);
  if (attention && !metrics.length) add("waitingHuman", "pendingKnowledge", "leads");
  if (overview && !metrics.length) add(...OVERVIEW);
  if (!metrics.length && previous && /^(and |what about |how about )/.test(q)) add(...previous.metrics);
  if (!metrics.length) return null;
  const comparePeriod = /this month|current month/.test(q) && /last month|previous month/.test(q) ? "lastMonth" :
    /\btoday\b/.test(q) && /\byesterday\b/.test(q) ? "yesterday" : null;
  return { metrics: metrics.slice(0, 10), period, compare: !!comparePeriod || /compar|versus|\bvs\b|increas|decreas|drop|fell|change|trend/.test(q),
    comparePeriod, explain: /\bwhy\b|reason|cause/.test(q) };
}

export function answerAnalytics(planInput, current, previous = null) {
  const plan = validatePlan(planInput);
  if (!plan) return "I can answer questions about recorded website page loads, conversations, leads, support and the Knowledge Base.";
  const lines = [];
  const labels = {
    newConversations: "New conversations started", conversationsInPeriod: "Conversations with messages", activeChats: "Active conversations now", waitingHuman: "Waiting for human support now",
    aiActive: "AI-handled conversations active now", humanActive: "Human-handled conversations active now",
    resolvedAI: "Conversations resolved by AI", resolvedHuman: "Conversations resolved by staff",
    escalated: "Conversations that requested human support", leads: "Estimated leads",
    highLeads: "High-interest leads", mediumLeads: "Medium-interest leads", sharedContacts: "Conversations with shared contact details",
    customerMessages: "Customer messages", aiMessages: "AI messages", staffMessages: "Staff messages",
    pendingKnowledge: "Knowledge topics awaiting review now", approvedKnowledge: "Approved knowledge topics now",
    disabledKnowledge: "Disabled knowledge topics now"
  };
  for (const key of plan.metrics) {
    let value = current[key], line;
    if (labels[key]) line = value === null ? labels[key] + ": unavailable." : labels[key] + ": " + value + ".";
    else if (["siteViews", "homeViews", "demoViews"].includes(key)) {
      const label = { siteViews: "Recorded page loads", homeViews: "Recorded homepage loads", demoViews: "Recorded demo-page loads" }[key];
      line = value === null ? label + ": unavailable; site analytics is not connected." : label + ": " + value + ".";
    } else if (key === "aiResolutionRate") line = value === null ? "AI resolution rate: no resolved conversations in this period." : "AI resolution rate: " + value + "%.";
    else if (key === "handoffRate") line = value === null ? "Handoff rate: no conversations recorded." : "Lifetime human-handoff rate: " + value + "%.";
    else if (key === "topTopics") line = current.topTopics === null ? "Knowledge categories: unavailable." : current.topTopics.length ? "Most observed knowledge categories (all time): " +
      current.topTopics.map(([name, count]) => name + " (" + count + ")").join(", ") + "." : "No knowledge-category observations are recorded yet.";
    else if (key === "lastActivity") line = value ? "Latest conversation activity: " + value + "." : "No conversation activity recorded.";
    else if (key === "websiteStatus") line = "Website homepage check: " + (value || "not checked") + ".";
    else if (key === "aiConfigured") line = "AI provider key: " + (value ? "configured (not a provider health check)" : "not configured") + ".";
    if (!line) continue;
    if (plan.compare && previous && !CURRENT.has(key) && typeof value === "number" && typeof previous[key] === "number") {
      const diff = value - previous[key];
      line += " Compared with " + previous.period + ": " + previous[key] + (key === "aiResolutionRate" ? "%" : "") +
        " (" + (diff >= 0 ? "+" : "") + diff + (key === "aiResolutionRate" ? " percentage points" : "") + ").";
    }
    lines.push(line);
  }
  const notes = [];
  if (plan.metrics.some(k => ["siteViews", "homeViews", "demoViews"].includes(k))) {
    notes.push("Page loads are not unique visitors and are counted only after tracking starts.");
    if (current.siteTrackingSince) notes.push("First recorded page load: " + current.siteTrackingSince + " UTC.");
  }
  if (plan.metrics.includes("conversationsInPeriod"))
    notes.push("Includes older conversations with a user, AI or staff message in this period; each conversation counts once.");
  if (plan.metrics.some(k => ["leads", "highLeads", "mediumLeads"].includes(k)))
    notes.push("Lead interest is estimated from chat wording; it is not a confirmed sale. Counts use conversation start dates.");
  if (plan.metrics.some(k => ["resolvedAI", "resolvedHuman", "aiResolutionRate"].includes(k)))
    notes.push("Resolution uses the current conversation status and last activity in the period.");
  if (plan.explain) notes.push("These counts show what happened, not the cause. Check the underlying conversations for context.");
  if (plan.compare && !previous) notes.push("A previous-period comparison is unavailable for all-time data.");
  const heading = "Period: " + current.period + " (UTC).";
  return [heading, ...lines, ...notes].join("\n");
}

// Explicitly distinguish metrics this project does not collect from recorded
// page loads and support data. Do not ask a model to invent missing telemetry.
export function untrackedMetrics(question) {
  const q = question.toLowerCase();
  const missing = [];
  if (/\bunique (visitors?|users?)\b|unique visitors?|\bdistinct visitors?\b/.test(q)) missing.push("unique visitors");
  if (/\b(bounce|session duration|time on (site|page))\b/.test(q)) missing.push("bounce rate or session duration");
  if (/\b(device|browser|geography|geographic|country|countries|location|demographics?)\b/.test(q)) missing.push("visitor location or device breakdowns");
  if (/\b(revenue|sales|payments?|income|profit)\b/.test(q)) missing.push("sales or revenue");
  if (/\bconversion (rate|rates)|\bconversions?\b/.test(q)) missing.push("conversion rates");
  if (/\b(website uptime|site uptime|uptime percentage|historical uptime|historical outages?)\b/.test(q)) missing.push("historical uptime");
  if (/\b(page speed|load time|latency|error rate|performance score)\b/.test(q)) missing.push("page speed or error-rate telemetry");
  return missing.length ? "Not tracked here: " + [...new Set(missing)].join("; ") + "." : null;
}

export function helpAnswer(question) {
  const q = question.toLowerCase();
  if (!/\b(how (do|can|to|does)|where (do|can|is))\b/.test(q)) return null;
  if (/\b(approve|publish|teach|draft)\b/.test(q) && /\b(faq|knowledge|answer|topic)\b/.test(q))
    return "Open Knowledge Base, choose Pending, then select Teach AI to review or draft an answer from notes. Save for review, then select Approve when it is accurate.";
  if (/\b(reply|respond|take over|human support)\b/.test(q) && /\b(chat|conversation|customer|request)\b/.test(q))
    return "Open Conversations and choose the Needs Human filter. Select the conversation, type your reply and press Send.";
  if (/\b(see|view|find|review|open)\b/.test(q) && /\bleads?\b/.test(q))
    return "Open Leads in the sidebar. Use Contact shared for visitors who consented to share contact details, or the interest filters for estimated lead interest.";
  if (/\b(summary|summarize)\b/.test(q) && /\b(chat|conversation|summary)\b/.test(q))
    return "Open a conversation and select AI Summary. It uses that conversation's messages and shows a fallback if the AI provider is unavailable.";
  if (/\b(settings|configure)\b/.test(q))
    return "Open Settings in the dashboard to review the available chatbot and support controls. The dashboard's Save Settings button stores these settings in this browser.";
  return null;
}
