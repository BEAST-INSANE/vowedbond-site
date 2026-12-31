export const PUBLIC_FAQ = [
  {
    question: "What is a dashboard?",
    answer:
      "A dashboard is the control room for your AI assistant. You can view conversations, manage support requests, and keep track of customer activity in one place."
  },
  {
    question: "How does the chatbot learn my business?",
    answer:
      "You give us your business details, website information, and instructions. We use that to shape the assistant's replies and behavior."
  },
  {
    question: "Can I respond to customers myself?",
    answer:
      "Yes. You can take over conversations anytime using human support. The dashboard keeps everything organized."
  },
  {
    question: "Do I need coding knowledge?",
    answer:
      "No. The chatbot is designed to be simple to install and manage, even if you are not technical."
  },
  {
    question: "How long does installation take?",
    answer:
      "That depends on the business and the setup, but the goal is always to keep installation as smooth and quick as possible."
  },
  {
    question: "How much does it cost?",
    answer:
      "Pricing depends on your business needs, features, and customization level. We estimate cost based on what you actually need."
  }
];

// Conservative, local help for the public Vowed Bond site. This is not AI
// generation and never guesses prices, policies or account information.
export function findPublicHelp(message) {
  if (typeof message !== "string" || message.length > 500) return null;
  const q = message.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
  if (/^(hi|hello|hey|good morning|good evening)[!,. ]*$/.test(q)) {
    return "Hi! I can help with Vowed Bond’s chatbot, dashboard, setup or pricing.";
  }
  if (/\b(pricing|price|prices|cost|costs|fees)\b/.test(q) &&
      (/\b(vowed bond|chatbot|assistant|service|services|your|it|this)\b/.test(q) ||
       /^(pricing|prices|cost|costs)[?.! ]*$/.test(q))) return PUBLIC_FAQ[5].answer;
  if (/\b(install|installation|setup|set up)\b/.test(q) &&
      /\b(how long|time|duration|take|quick|fast)\b/.test(q)) return PUBLIC_FAQ[4].answer;
  if (/\b(coding|code|programming|technical)\b/.test(q) &&
      /\b(need|require|knowledge|know|learn)\b/.test(q)) return PUBLIC_FAQ[3].answer;
  if (/\b(chatbot|assistant|ai)\b/.test(q) &&
      /\b(learn|trained|training|train|knowledge)\b/.test(q)) return PUBLIC_FAQ[1].answer;
  if (/\b(what is|whats|what does|explain)\b/.test(q) &&
      /\bdashboard\b/.test(q)) return PUBLIC_FAQ[0].answer;
  if (/\b(respond|reply|take over)\b/.test(q) &&
      /\b(customers|customer|chats|chat|myself|my team)\b/.test(q)) return PUBLIC_FAQ[2].answer;
  return null;
}
