import { createHash, timingSafeEqual } from "node:crypto";
import { modelJson, CLASSIFY, draftKnowledge } from "../lib/knowledge-ai.mjs";

// Temporary, fixed-input integration check. Never available in production.
const digest = "32afe7ddb3ce9812fdfe56a6d5e945f0070ab3106788aa726e51d2ba30d66617";
export default async function handler(req,res) {
  const supplied = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  const token = supplied.startsWith("Bearer ") ? supplied.slice(7) : "";
  const hash = createHash("sha256").update(token).digest();
  if (req.method !== "POST" || process.env.VERCEL_ENV !== "preview" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "ai-isolated-test" ||
      !timingSafeEqual(hash, Buffer.from(digest,"hex")))
    return res.status(404).json({error:"Not found"});
  try {
    const first = await modelJson(CLASSIFY,{question:"How much does a chatbot cost?",topics:[]},8000,280);
    const id = "c73f9f18-1d2c-4062-9888-504594d930ec";
    const topics = [{id,question:first.canonical_question,category:first.category}];
    const [similar,different,answer] = await Promise.all([
      modelJson(CLASSIFY,{question:"What would I pay for a chatbot?",topics},8000,280),
      modelJson(CLASSIFY,{question:"Do you offer weekend support?",topics},8000,280),
      draftKnowledge(first.canonical_question,"Pricing depends on project scope and integrations.")
    ]);
    return res.status(200).json({
      configured:true, initialQuestion:first.is_question === true,
      paraphraseMatched:similar.match_id === id && Number(similar.confidence) >= .9,
      confidence:similar.confidence, distinctIntent:!different.match_id,
      draftGenerated:typeof answer === "string" && answer.length > 0,
      draft:answer
    });
  } catch { return res.status(502).json({error:"Model check failed"}); }
}

// Redeploy after the preview-only secret was configured.
