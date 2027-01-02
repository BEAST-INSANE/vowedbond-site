import React from "react";
import { Link } from "react-router-dom";

export default function PrivacyNotice() {
  return <main className="min-h-screen bg-[#080f1e] px-5 py-12 text-slate-200 md:px-10 md:py-20">
    <article className="mx-auto max-w-3xl space-y-7 leading-relaxed">
      <Link to="/" className="inline-block text-sm font-semibold text-emerald-300 underline">Back to Vowed Bond</Link>
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-300">Vowed Bond</p>
        <h1 className="mt-2 text-4xl font-bold text-white md:text-5xl">Visitor privacy notice</h1>
        <p className="mt-3 text-slate-400">How the website chat and preview handle information.</p>
      </header>
      <section>
        <h2 className="text-xl font-bold text-white">Website chat</h2>
        <p>When you use the website chat, we store your chosen name, messages, conversation ID, timestamps and support requests in our database so the assistant and support team can respond. Your browser also keeps a local copy of chat messages and a conversation identifier until its site data is cleared.</p>
        <p className="mt-2">If you choose to share an email or phone number for follow-up, we store it with your consent. You can update or remove shared contact details in the chat’s contact form while your secure chat session is available.</p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white">AI and the knowledge base</h2>
        <p>Chat messages may be sent to OpenRouter and its AI providers to generate replies or identify FAQ topics. When automatic FAQ learning is enabled, sanitized questions and examples may be retained separately in the knowledge base. Avoid sharing passwords, payment details or other sensitive information in chat.</p>
        <p className="mt-2">The assistant builder is a temporary preview. Its brief and preview messages are sent to the AI provider to generate replies; the logo stays in your browser. The preview is not published as a live assistant.</p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white">Website measurements</h2>
        <p>We record aggregate page-load counts for the homepage and showcase pages. These counts do not identify unique visitors. Hosting and security services may process technical request information, including for rate limiting.</p>
      </section>
      <section>
        <h2 className="text-xl font-bold text-white">Retention and requests</h2>
        <p>Chat records and knowledge topics do not currently have a fixed automatic deletion schedule. The support team can delete a conversation from the dashboard; derived FAQ topics may remain separately. Browser copies remain until site data is cleared. AI and hosting providers may have their own retention rules.</p>
        <p className="mt-2">To ask about a record or request deletion, use Contact Us on the homepage and request human support when available. If you already have a support conversation, ask the support team directly.</p>
      </section>
      <p className="border-t border-white/10 pt-5 text-sm text-slate-400">This notice describes the current website features. Please review it if your data practices change.</p>
    </article>
  </main>;
}
