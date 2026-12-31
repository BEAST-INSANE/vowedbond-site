import { createHmac, timingSafeEqual } from "node:crypto";
import { observeAndResolve, draftKnowledge } from "../lib/knowledge-ai.mjs";
import { listKnowledge, knowledgeRequest } from "../lib/db.mjs";

// Temporary, fixed-input check on a dedicated test project only.
function sign(host,bucket,key) {
  return createHmac("sha256",key).update("vb-isolated-test:"+host+":"+bucket).digest("hex");
}
export default async function handler(req,res) {
  const key=process.env.OPENROUTER_API_KEY, host=String(req.headers.host||"");
  res.setHeader("Cache-Control","no-store");
  if (!key || process.env.VERCEL_ENV!=="preview" ||
      process.env.VERCEL_GIT_COMMIT_REF!=="ai-isolated-test" ||
      process.env.SUPABASE_URL!=="https://adsrpyzxmivumplgenjo.supabase.co" ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      !/^vowedbond-[a-z0-9-]+-beast-insanes-projects\.vercel\.app$/.test(host))
    return res.status(404).end();
  const bucket=Math.floor(Date.now()/300000), token=sign(host,bucket,key);
  if(req.method==="GET") {
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    return res.status(200).send('<!doctype html><html><meta charset="utf-8"><title>Vowed Bond isolated AI check</title><body style="font:16px system-ui;max-width:720px;margin:48px auto"><h1>Isolated AI and database check</h1><p>Uses synthetic questions in the separate test project only.</p><button id="run">Run isolated check</button><pre id="result"></pre><script>const token='+JSON.stringify(token)+';document.getElementById("run").onclick=async()=>{const b=document.getElementById("run"),r=document.getElementById("result");b.disabled=true;r.textContent="Testing…";try{const x=await fetch(location.pathname,{method:"POST",headers:{"X-Test-Token":token}});r.textContent=JSON.stringify(await x.json(),null,2);}catch{r.textContent="Request failed";}};</script></body></html>');
  }
  const given=String(req.headers["x-test-token"]||"");
  if(req.method!=="POST" || req.headers.origin!=="https://"+host ||
     !/^[0-9a-f]{64}$/.test(given) ||
     ![token,sign(host,bucket-1,key)].some(t=>timingSafeEqual(Buffer.from(t),Buffer.from(given))))
    return res.status(404).json({error:"Not found"});
  let stage="read";
  try {
    if((await listKnowledge()).length!==0) return res.status(409).json({stage:"test database not empty"});
    stage="first question";
    const first=await observeAndResolve("How much does a Vowed Bond chatbot cost?");
    let rows=await listKnowledge();
    if(first!==null || rows.length!==1 || rows[0].status!=="pending") return res.status(200).json({stage,pass:false});
    const id=rows[0].id;
    stage="paraphrase";
    const second=await observeAndResolve("What would I pay for a Vowed Bond chatbot?");
    rows=await listKnowledge();
    const grouped=second===null && rows.length===1 && rows[0].id===id && rows[0].seen_count>=2;
    if(!grouped) return res.status(200).json({stage,pass:false,topics:rows.length});
    stage="draft";
    const draft=await draftKnowledge(rows[0].question,"Pricing depends on project scope and integrations.");
    stage="approval";
    await knowledgeRequest({method:"PATCH",query:{id:"eq."+id},body:{answer:draft,status:"approved",updated_at:new Date().toISOString()}});
    stage="approved response";
    const response=await observeAndResolve("What is the price of a Vowed Bond chatbot?");
    stage="distinct intent";
    const other=await observeAndResolve("Do you offer weekend support?");
    rows=await listKnowledge();
    return res.status(200).json({pass:response===draft && other!==draft && rows.length===2,
      grouped,generated:!!draft,approvedResponse:response===draft,distinctIntent:other!==draft && rows.length===2,draft});
  } catch { return res.status(502).json({stage,pass:false,error:"Integration check failed"}); }
}
