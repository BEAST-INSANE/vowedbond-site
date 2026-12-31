// Contact details are explicit, consented events in the existing private chats
// table. They are never sent to the AI provider or returned to visitors.
const PREFIX = "VBLEADV1:";

export function validateLeadDetails(input = {}) {
  const { email = "", phone = "", consent } = input;
  if (consent !== true) return { error: "Please agree to be contacted about this request." };
  if (typeof email !== "string" || typeof phone !== "string") {
    return { error: "Enter a valid email or phone number." };
  }
  const cleanEmail = email.trim().toLowerCase();
  const rawPhone = phone.trim();
  if (cleanEmail && (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
    return { error: "Enter a valid email address." };
  }
  if (rawPhone && (rawPhone.length > 32 || !/^\+[\d\s().-]+$/.test(rawPhone))) {
    return { error: "Enter a phone number with its country code, starting with +." };
  }
  const cleanPhone = rawPhone.replace(/[\s().-]/g, "");
  if (cleanPhone && !/^\+[1-9]\d{6,14}$/.test(cleanPhone)) {
    return { error: "Enter a valid international phone number." };
  }
  if (!cleanEmail && !cleanPhone) return { error: "Add an email or phone number." };
  return { value: { email: cleanEmail, phone: cleanPhone, consent: true } };
}

export function makeLeadEvent(details, now = new Date()) {
  const result = validateLeadDetails(details);
  if (!result.value) throw new Error("Invalid contact details");
  return PREFIX + JSON.stringify({ ...result.value, consentedAt: now.toISOString() });
}

export function isLeadEvent(row) {
  return row?.sender === "system" && typeof row.message === "string" && row.message.startsWith(PREFIX);
}

export function parseLeadEvent(row) {
  if (!isLeadEvent(row)) return null;
  try {
    const data = JSON.parse(row.message.slice(PREFIX.length));
    const result = validateLeadDetails(data);
    if (!result.value || typeof data.consentedAt !== "string" || !Number.isFinite(Date.parse(data.consentedAt))) return null;
    return { ...result.value, consentedAt: data.consentedAt };
  } catch { return null; }
}

export function latestLeadContact(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const contact = parseLeadEvent(messages[i]);
    if (contact) return contact;
  }
  return null;
}

export function chatDisplayText(row, fallback = "") {
  if (!row) return fallback;
  if (isLeadEvent(row)) return "Contact details shared";
  if (row.sender === "system" && row.message === "HUMAN SUPPORT REQUEST") return "Customer requested human support";
  return row.message || fallback;
}
