import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

const ADMIN_TTL = 60 * 60;
const VISITOR_TTL = 30 * 24 * 60 * 60;
const production = () => process.env.NODE_ENV === "production" || !!process.env.VERCEL;
const cookieName = (kind) => production() ? `__Host-vb_${kind}` : `vb_${kind}_dev`;
const hash = (value) => createHash("sha256").update(value).digest();

export function sessionConfigured() {
  return typeof process.env.DASHBOARD_SESSION_SECRET === "string" &&
    Buffer.byteLength(process.env.DASHBOARD_SESSION_SECRET) >= 32;
}

export function configured() {
  return sessionConfigured() &&
    typeof process.env.DASHBOARD_PASSWORD === "string" &&
    process.env.DASHBOARD_PASSWORD.length >= 12;
}

function sessionReady(kind) {
  return kind === "visitor" ? sessionConfigured() : configured();
}

// Log only readiness flags, never credentials or their lengths.
export function logSetupIncomplete() {
  console.error("vb_setup_incomplete", {
    sessionReady: Buffer.byteLength(process.env.DASHBOARD_SESSION_SECRET || "") >= 32,
    passwordReady: (process.env.DASHBOARD_PASSWORD || "").length >= 12,
    databaseUrlPresent: !!process.env.SUPABASE_URL,
    serviceKeyPresent: !!process.env.SUPABASE_SERVICE_ROLE_KEY
  });
}

export function passwordMatches(input) {
  if (!configured() || typeof input !== "string" || input.length > 1024) return false;
  return timingSafeEqual(hash(input), hash(process.env.DASHBOARD_PASSWORD));
}

function signature(kind, payload) {
  // Changing the dashboard password also invalidates existing admin sessions.
  const binding = kind === "admin" ? hash(process.env.DASHBOARD_PASSWORD).toString("hex") : "";
  return createHmac("sha256", process.env.DASHBOARD_SESSION_SECRET)
    .update(`vowedbond:v1:${kind}:${binding}:${payload}`).digest("base64url");
}

export function makeSession(kind) {
  if (!["admin", "visitor"].includes(kind) || !sessionReady(kind)) throw new Error("Session configuration missing");
  const ttl = kind === "admin" ? ADMIN_TTL : VISITOR_TTL;
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    kind, iat: now, exp: now + ttl,
    id: kind === "visitor" ? `vb_${randomUUID()}` : randomBytes(16).toString("hex")
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return { token: `${payload}.${signature(kind, payload)}`, claims, ttl };
}

function cookieValue(req, name) {
  const raw = req.headers?.cookie;
  if (typeof raw !== "string") return null;
  const matches = raw.split(";").map(x => x.trim()).filter(x => x.startsWith(name + "="));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : null;
}

export function readSession(req, kind) {
  if (!["admin", "visitor"].includes(kind) || !sessionReady(kind)) return null;
  const token = cookieValue(req, cookieName(kind));
  if (!token || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts.every(x => /^[A-Za-z0-9_-]+$/.test(x))) return null;
  const [payload, supplied] = parts;
  const expected = signature(kind, payload);
  if (supplied.length !== expected.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (claims.kind !== kind || !Number.isSafeInteger(claims.exp) ||
        !Number.isSafeInteger(claims.iat) || claims.iat > now + 30 || claims.exp <= now ||
        typeof claims.id !== "string") return null;
    if (kind === "visitor" && !/^vb_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(claims.id)) return null;
    return claims;
  } catch { return null; }
}

export function setSession(res, kind, session) {
  const secure = production() ? "; Secure" : "";
  const age = session ? session.ttl : 0;
  res.setHeader("Set-Cookie", `${cookieName(kind)}=${session?.token || ""}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`);
}

export function noStore(res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

export function sameOrigin(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.host;
  if (typeof origin !== "string" || typeof host !== "string") return false;
  try {
    const url = new URL(origin);
    return url.host.toLowerCase() === host.toLowerCase() &&
      (url.protocol === "https:" || (!production() && url.protocol === "http:")) &&
      req.headers?.["sec-fetch-site"] !== "cross-site";
  } catch { return false; }
}

export function method(req, res, allowed) {
  noStore(res);
  if (req.method !== allowed) {
    res.setHeader("Allow", allowed);
    res.status(405).json({ error: "Method not allowed" });
    return false;
  }
  if (allowed === "POST" && !sameOrigin(req)) {
    res.status(403).json({ error: "Invalid origin" });
    return false;
  }
  return true;
}

export function requireAdmin(req, res) {
  if (!readSession(req, "admin")) {
    res.status(401).json({ error: "Login required" });
    return false;
  }
  return true;
}

export function requireVisitor(req, res, id) {
  const session = readSession(req, "visitor");
  if (!session || (id !== undefined && id !== session.id)) {
    res.status(401).json({ error: "Secure chat session required" });
    return null;
  }
  return session;
}

export function validConversationId(id) {
  // Admins can still manage legacy conversations. Never interpolate these into URLs.
  return typeof id === "string" && /^vb_[A-Za-z0-9_-]{1,80}$/.test(id);
}

export function textField(value, max) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}


export function rateBucket(req, scope) {
  if (!sessionConfigured()) throw new Error("Session configuration missing");
  // Vercel supplies the client IP through its forwarded header. Store only
  // a keyed digest, never the raw IP address, in the rate-limit table.
  const ip = String(req.headers?.["x-vercel-forwarded-for"] || req.headers?.["x-forwarded-for"] ||
    req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  return createHmac("sha256", process.env.DASHBOARD_SESSION_SECRET)
    .update(`vowedbond:rate:v1:${scope}:${ip}`).digest("hex");
}
