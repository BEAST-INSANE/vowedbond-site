import { method, requireAdmin, rateBucket, textField } from "./security.mjs";
import { allowRate, chatsRequest, listKnowledge, listSiteViews } from "./db.mjs";
import { answerAnalytics, buildAnalytics, localPlan, periodBounds, validatePlan, helpAnswer, untrackedMetrics } from "./ask-analytics.mjs";
import { planWithAi } from "./ask-planner.mjs";

async function allChats() {
  const rows = [];
  for (let offset = 0; offset <= 10000; offset += 500) {
    const page = await chatsRequest({ query: {
      select: "id,conversation_id,sender,message,created_at", order: "created_at.asc,id.asc", limit: 500, offset
    } });
    rows.push(...page);
    if (rows.length > 10000) throw new Error("Conversation limit exceeded");
    if (page.length < 500) return rows;
  }
  throw new Error("Conversation limit exceeded");
}

// This is a single HTTP probe, not an uptime or browser-performance measurement.
async function checkHomepage() {
  try {
    const response = await fetch("https://vowedbond.vercel.app/", {
      method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(4500)
    });
    return "HTTP " + response.status + " at " + new Date().toISOString();
  } catch { return "no response from the server at the time of the check"; }
}

export default async function handler(req, res) {
  if (!method(req, res, "POST") || !requireAdmin(req, res)) return;
  const { question, previous } = req.body || {};
  if (!textField(question, 500)) return res.status(400).json({ error: "Enter a question of up to 500 characters." });
  try {
    if (!(await allowRate(rateBucket(req, "dashboard-ask"), 60, 3600))) {
      res.setHeader("Retry-After", "3600");
      return res.status(429).json({ error: "Question limit reached. Please try again later." });
    }
    const help = helpAnswer(question);
    if (help) return res.status(200).json({ answer: help, plan: null, asOf: new Date().toISOString() });
    const missing = untrackedMetrics(question);
    const prior = validatePlan(previous);
    const local = localPlan(question, prior);
    // Simple questions are answered without spending an AI request. For a
    // compound or unrecognized question, ask the model only for a validated plan.
    const complex = !local || /\b(and|why|compare|versus|vs|trend|changed?)\b/i.test(question);
    let plan = local;
    if (!missing && complex && process.env.OPENROUTER_API_KEY) {
      if (await allowRate(rateBucket(req, "dashboard-ask-ai"), 30, 3600)) {
        const suggested = await planWithAi(question, prior);
        // Keep explicitly parsed dates and requested metrics when the model
        // handles a compound question; the model never receives dashboard data.
        if (suggested && local) plan = { ...suggested, period: local.period,
          comparePeriod: local.comparePeriod, compare: local.compare || suggested.compare,
          explain: local.explain || suggested.explain,
          metrics: [...new Set([...local.metrics, ...suggested.metrics])].slice(0, 10) };
        else if (suggested) plan = suggested;
      }
    }
    plan = validatePlan(plan);
    if (!plan) return res.status(200).json({
      answer: missing || answerAnalytics(null, {}), plan: null, asOf: new Date().toISOString()
    });
    const needsChats = plan.metrics.some(m => ["newConversations", "conversationsInPeriod", "activeChats", "waitingHuman", "aiActive",
      "humanActive", "resolvedAI", "resolvedHuman", "aiResolutionRate", "escalated", "handoffRate",
      "leads", "highLeads", "mediumLeads", "sharedContacts", "customerMessages", "aiMessages",
      "staffMessages", "lastActivity"].includes(m));
    const needsKnowledge = plan.metrics.some(m => ["pendingKnowledge", "approvedKnowledge", "disabledKnowledge", "topTopics"].includes(m));
    const [rows, knowledge, siteRows, siteStatus] = await Promise.all([
      needsChats ? allChats() : [],
      needsKnowledge ? listKnowledge({ fields: "status,category,seen_count" }).catch(() => null) : [],
      plan.metrics.some(m => ["siteViews", "homeViews", "demoViews"].includes(m)) ? listSiteViews().catch(() => null) : null,
      plan.metrics.includes("websiteStatus") ? checkHomepage() : null
    ]);
    const now = new Date();
    const bounds = periodBounds(plan.period, now);
    const input = { rows, knowledge, siteRows, siteStatus, aiConfigured: !!process.env.OPENROUTER_API_KEY };
    const current = buildAnalytics({ ...input, bounds });
    const comparisonBounds = plan.comparePeriod ? periodBounds(plan.comparePeriod, now) : bounds.previous;
    const previousData = plan.compare && comparisonBounds ? buildAnalytics({ ...input, bounds: comparisonBounds }) : null;
    return res.status(200).json({ answer: answerAnalytics(plan, current, previousData) + (missing ? "\n" + missing : ""), plan, asOf: now.toISOString() });
  } catch {
    return res.status(503).json({ error: "Dashboard analytics could not be loaded. Please try again." });
  }
}
