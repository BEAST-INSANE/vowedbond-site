import { configured, logSetupIncomplete, makeSession, method, passwordMatches, rateBucket, setSession } from "../lib/security.mjs";
import { allowRate, dbConfigured } from "../lib/db.mjs";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;
  if (!configured() || !dbConfigured()) {
    logSetupIncomplete();
    return res.status(503).json({ error: "Dashboard setup is incomplete" });
  }
  try {
    if (!(await allowRate(rateBucket(req, "login"), 10, 900))) {
      res.setHeader("Retry-After", "900");
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }
    if (!passwordMatches(req.body?.password)) return res.status(401).json({ error: "Invalid password" });
    setSession(res, "admin", makeSession("admin"));
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ error: "Dashboard setup is incomplete" });
  }
}
