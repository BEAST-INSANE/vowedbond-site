import { createHmac, timingSafeEqual } from "node:crypto";
import { modelJson, CLASSIFY, draftKnowledge } from "../lib/knowledge-ai.mjs";

// Temporary fixed-input check behind Vercel preview authentication.
function sign(host, bucket, key) {
  return createHmac("sha256",key).update("vb-isolated-test:"+host+":"+bucket).digest("hex");
}
export default async function handler(req,res) {
  const key=process.env.OPENROUTER_API_KEY, host=String(req.headers.host||"");
  res.setHeader("Cache-Control","no-store");
  if (!key || process.env.VERCEL_ENV!=="preview" ||
      process.env.VERCEL_GIT_COMMIT_REF!=="ai-isolated-test" ||
      !/^vowedbond-[a-z0-9-]+-beast-insanes-projects\.vercel\.app$/.test(host))
    return res.status(404).end();
  const bucket=Math.floor(Date.now()/300000), token=sign(host,bucket,key);
  if(req.method==="GET") {
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    return res.status(200).send('<!doctype html><html><meta charset="utf-8"><title>Vowed Bond isolated AI check</title><body style="font:16px system-ui;max-width:720px;margin:48px auto"><h1>Isolated AI check</h1><p>Runs four fixed synthetic OpenRouter requests. No customer data or production database is used.</p><button id="run">Run isolated check</button><pre id="result"></pre><script>const token='+JSON.stringify(token)+';document.getElementById("run").onclick=async()=>{const b=document.getElementById("run"),r=document.getElementById("result");b.disabled=true;r.textContent="Testing…";try{const x=await fetch(location.pathname,{method:"POST",headers:{"X-Test-Token":token}});r.textContent=JSON.stringify(await x.json(),null,2);}catch{r.textContent="Request failed";}};</script></body></html>');
  }
  const given=String(req.headers["x-test-token"]||"");
  if(req.method!=="POST" || req.headers.origin!=="https://"+host ||
     !/^[0-9a-f]{64}$/.test(given) ||
     ![token,sign(host,bucket-1,key)].some(t=>timingSafeEqual(Buffer.from(t),Buffer.from(given))))
    return res.status(404).json({error:"Not found"});
  try {
    const first=await modelJson(CLASSIFY,{question:"How much does a chatbot cost?",topics:[]},8000,280);
    const id="c73f9f18-1d2c-4062-9888-504594d930ec";
    const topics=[{id,question:first.canonical_question,category:first.category}];
    const [similar,different,answer]=await Promise.all([
      modelJson(CLASSIFY,{question:"What would I pay for a chatbot?",topics},8000,280),
      modelJson(CLASSIFY,{question:"Do you offer weekend support?",topics},8000,280),
      draftKnowledge(first.canonical_question,"Pricing depends on project scope and integrations.")
    ]);
    return res.status(200).json({configured:true,initialQuestion:first.is_question===true,
      paraphraseMatched:similar.match_id===id && Number(similar.confidence)>=.9,
      confidence:similar.confidence,distinctIntent:!different.match_id,
      draftGenerated:typeof answer==="string" && answer.length>0,draft:answer});
  } catch {return res.status(502).json({error:"Model check failed"});}
}
