// Shared safe defaults and validation for the single Vowed Bond installation.
export const DEFAULT_CHAT_SETTINGS = Object.freeze({
  businessName: "Vowed Bond",
  greetingMessage: "Hello {name}! 👋 How can I help you today?",
  themeColor: "#10b981",
  collectEmails: true,
  collectPhones: true,
  humanHandoff: true,
  autoLearnFAQ: true
});

export function validateChatSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const businessName = typeof value.businessName === "string" ? value.businessName.trim() : "";
  const greetingMessage = typeof value.greetingMessage === "string" ? value.greetingMessage.trim().replace(/\r\n?/g, "\n") : "";
  if (!businessName || businessName.length > 60 || !greetingMessage || greetingMessage.length > 280 ||
      /[\u0000-\u001f\u007f]/.test(businessName) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(greetingMessage) ||
      typeof value.themeColor !== "string" || !/^#[0-9a-f]{6}$/i.test(value.themeColor)) return null;
  const flags = ["collectEmails", "collectPhones", "humanHandoff", "autoLearnFAQ"];
  if (flags.some(key => typeof value[key] !== "boolean")) return null;
  return { businessName, greetingMessage, themeColor: value.themeColor.toLowerCase(),
    ...Object.fromEntries(flags.map(key => [key, value[key]])) };
}

export function publicChatSettings(settings) {
  const { businessName, greetingMessage, themeColor, collectEmails, collectPhones, humanHandoff } = settings;
  return { businessName, greetingMessage, themeColor, collectEmails, collectPhones, humanHandoff };
}

// The old dashboard stored settings only in the current browser. Importing is
// deliberately opt-in and never writes to the server until Save Changes is used.
export function readLegacyChatSettings(storage) {
  try {
    const raw = storage?.getItem("vowedBondDashboardSettings");
    return raw ? validateChatSettings(JSON.parse(raw)) : null;
  } catch { return null; }
}

export function validatePublicChatSettings(value) {
  const clean = validateChatSettings({ ...value, autoLearnFAQ: true });
  return clean ? publicChatSettings(clean) : null;
}

export function contrastInk(hex) {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

export function formatGreeting(settings, name) {
  return settings.greetingMessage.replaceAll("{name}", String(name || "there"));
}
