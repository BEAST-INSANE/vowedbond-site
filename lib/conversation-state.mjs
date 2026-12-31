import { isLeadEvent } from "./lead-events.mjs";

export function hasHumanSupportRequest(messages = []) {
  return messages.some(msg => msg?.sender === "system" && msg.message === "HUMAN SUPPORT REQUEST");
}

export function getConversationStatus(messages = []) {
  // Contact events do not count as replies or reopen an answered support request.
  const latest = [...messages].reverse().find(msg => msg && !isLeadEvent(msg) &&
    (["user", "ai", "admin", "human", "assistant"].includes(msg.sender) ||
      (msg.sender === "system" && msg.message === "HUMAN SUPPORT REQUEST")));
  if (!latest) return "Active";
  if (hasHumanSupportRequest(messages)) {
    return ["admin", "human"].includes(latest.sender) ? "Resolved By Human" : "Needs Human";
  }
  if (latest.sender === "user") return "AI Active";
  if (["admin", "human"].includes(latest.sender)) return "Human Active";
  return "Resolved By AI";
}
