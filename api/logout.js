import { method, setSession } from "../lib/security.mjs";

export default function handler(req, res) {
  if (!method(req, res, "POST")) return;
  setSession(res, "admin", null);
  return res.status(200).json({ success: true });
}
