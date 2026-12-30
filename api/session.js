import { method, readSession } from "../lib/security.mjs";

export default function handler(req, res) {
  if (!method(req, res, "GET")) return;
  return readSession(req, "admin")
    ? res.status(200).json({ authenticated: true })
    : res.status(401).json({ authenticated: false });
}
