import { method, requireAdmin, rateBucket } from "./security.mjs";
import { allowRate, readChatSettings, updateChatSettings } from "./db.mjs";
import { validateChatSettings } from "./chat-settings.mjs";

export default async function settingsHandler(req, res) {
  if (!method(req, res, "POST") || !requireAdmin(req, res)) return;
  const { operation, settings, revision } = req.body || {};
  if (!["read", "save"].includes(operation)) return res.status(400).json({ error: "Invalid settings request." });
  if (operation === "save" && (!validateChatSettings(settings) || !Number.isSafeInteger(revision) || revision < 1))
    return res.status(400).json({ error: "Check the settings and try again." });
  try {
    if (operation === "read") return res.status(200).json(await readChatSettings());
    if (!(await allowRate(rateBucket(req, "settings-save"), 30, 3600))) {
      res.setHeader("Retry-After", "3600");
      return res.status(429).json({ error: "Too many changes. Try again later." });
    }
    const result = await updateChatSettings(validateChatSettings(settings), revision);
    if (!result) return res.status(409).json({ error: "Settings changed elsewhere. Reload them before saving." });
    return res.status(200).json(result);
  } catch {
    return res.status(503).json({ error: "Settings could not be saved or loaded. Please try again." });
  }
}
