import React, { useState, useRef, useEffect } from "react";

const FAQ_ITEMS = [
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

// The phone bezel is separate from the video: the clip keeps its native
// aspect ratio and reaches both screen edges without letterboxing.
function PhoneShowcase() {
  return (
    <div className="relative mx-auto mt-12 w-full max-w-[360px] rounded-[2.8rem] border-2 border-[#526071] bg-[#171e29] p-[3px] shadow-[0_22px_55px_rgba(0,0,0,0.45)]">
      <span aria-hidden="true" className="absolute -left-[4px] top-24 h-8 w-[2px] rounded-l-full bg-[#647182]" />
      <span aria-hidden="true" className="absolute -left-[4px] top-36 h-12 w-[2px] rounded-l-full bg-[#647182]" />
      <span aria-hidden="true" className="absolute -right-[4px] top-32 h-14 w-[2px] rounded-r-full bg-[#647182]" />
      <div className="overflow-hidden rounded-[2.45rem] bg-[#080b12]">
        <div aria-hidden="true" className="relative flex h-7 items-center justify-between px-5 text-[11px] font-semibold text-white">
          <span>9:41</span>
          <span className="absolute left-1/2 top-1/2 h-4 w-[62px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black shadow-[inset_0_0_0_1px_#202938]" />
          <svg width="39" height="13" viewBox="0 0 39 13" fill="none">
            <path d="M1 9h2v3H1zm4-3h2v6H5zm4-3h2v9H9z" fill="currentColor" />
            <path d="M15 5c3-3 7-3 10 0m-8 3c2-2 4-2 6 0m-4 3h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <rect x="28" y="3" width="9" height="8" rx="2" stroke="currentColor" />
            <path d="M38 6v2" stroke="currentColor" strokeLinecap="round" />
            <rect x="30" y="5" width="5" height="4" rx="1" fill="currentColor" />
          </svg>
        </div>
        <video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          width={1080}
          height={2182}
          aria-label="Bella Italia mobile chatbot showcase"
          poster="/chatbot-demo-poster.jpg"
          className="block h-auto w-full"
        >
          <source src="/chatbot-demo.mp4" type="video/mp4" />
          <a href="/chatbot-demo.mp4">Watch the chatbot showcase</a>
        </video>
        <div aria-hidden="true" className="flex h-4 items-center justify-center">
          <span className="h-1 w-20 rounded-full bg-white/80" />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [portraitShowcase, setPortraitShowcase] = useState(
    () => window.matchMedia("(max-width: 640px)").matches
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 640px)");
    const update = () => setPortraitShowcase(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const [chatOpen, setChatOpen] = useState(false);

  const [userName, setUserName] = useState(
    localStorage.getItem("vb_user_name") || ""
  );

  const [showNamePopup, setShowNamePopup] = useState(() => {
    return localStorage.getItem("vb_popup_completed") !== "true";
  });

  const [tempName, setTempName] = useState("");

  const [messages, setMessages] = useState(() => {
    const savedName = localStorage.getItem("vb_user_name");

    if (!savedName) {
      return [];
    }

    const saved = localStorage.getItem("vb_messages");

    return saved
      ? JSON.parse(saved)
      : [
          {
            role: "bot",
            text: "Hi! I'm Vowed Bond AI. How can I help?",
            time: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit"
            })
          }
        ];
  });

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [humanRequested, setHumanRequested] = useState(false);

  const [lastAdminReply, setLastAdminReply] = useState(() => {
    return localStorage.getItem("lastAdminReply") || "";
  });

  const [conversationId, setConversationId] = useState(() => {
    return localStorage.getItem("conversation_id") || "";
  });

  const [buildBusinessName, setBuildBusinessName] = useState("Acme Bakery");
  const [buildBotName, setBuildBotName] = useState("Acme Assistant");
  const [buildPrompt, setBuildPrompt] = useState(
    "Answer customer questions, help with bookings, and guide visitors to the right information."
  );
  const [previewReady, setPreviewReady] = useState(false);
  const [openFaq, setOpenFaq] = useState(-1);

  const chatRef = useRef(null);
  const inputRef = useRef(null);
  const visitorPromiseRef = useRef(null);
  const [visitorReady, setVisitorReady] = useState(false);
  const [visitorError, setVisitorError] = useState(false);
  const [visitorRetry, setVisitorRetry] = useState(0);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const businessInitials =
    buildBusinessName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("")
      .slice(0, 2) || "VB";

  // SAVE MESSAGES
  useEffect(() => {
    localStorage.setItem("vb_messages", JSON.stringify(messages));
  }, [messages]);

  // AUTO SCROLL
  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, loading, chatOpen]);

  // AUTO FOCUS
  useEffect(() => {
    if (chatOpen && inputRef.current && !showNamePopup && window.innerWidth > 768) {
      setTimeout(() => {
        inputRef.current.focus();
      }, 200);
    }
  }, [chatOpen, showNamePopup]);

  // The server issues the conversation ID and an HttpOnly, signed cookie.
  // Legacy IDs cannot prove ownership, so start a new secure conversation.
  useEffect(() => {
    if (!chatOpen || !userName) return;
    let cancelled = false;
    setVisitorReady(false);
    setVisitorError(false);
    if (!visitorPromiseRef.current) {
      visitorPromiseRef.current = fetch("/api/visitor", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
      }).then(async response => {
        if (!response.ok) throw new Error("Secure chat unavailable");
        return response.json();
      });
    }
    visitorPromiseRef.current.then(session => {
      if (cancelled) return;
      visitorPromiseRef.current = null;
      const previous = localStorage.getItem("conversation_id");
      if (previous && previous !== session.conversationId) {
        // Preserve the old local copy; old server records are not deleted.
        const oldMessages = localStorage.getItem("vb_messages");
        if (oldMessages) localStorage.setItem("vb_previous_messages", oldMessages);
        localStorage.removeItem("lastAdminReply");
        setLastAdminReply("");
        setMessages([{
          role: "bot",
          text: `Hello ${userName}! A new secure conversation has started. How can I help?`,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }]);
      }
      localStorage.setItem("conversation_id", session.conversationId);
      setConversationId(session.conversationId);
      setHumanRequested(!!session.humanRequested);
      setVisitorReady(true);
    }).catch(() => {
      if (!cancelled) {
        visitorPromiseRef.current = null;
        setVisitorError(true);
      }
    });
    return () => { cancelled = true; };
  }, [chatOpen, userName, visitorRetry]);

  const reconnectVisitor = () => {
    visitorPromiseRef.current = null;
    setVisitorReady(false);
    setVisitorRetry(n => n + 1);
  };

  // Only the holder of the signed visitor cookie can read this reply.
  useEffect(() => {
    if (!chatOpen || !visitorReady || !conversationId) return;
    let stopped = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/getReply");
        if (response.status === 401 && !stopped) {
          reconnectVisitor();
          return;
        }
        if (!response.ok) return;
        const data = await response.json();
        if (!stopped && data.message && data.message !== lastAdminReply) {
          setLastAdminReply(data.message);
          localStorage.setItem("lastAdminReply", data.message);
          setMessages(prev => [...prev, {
            role: "human", text: data.message,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          }]);
        }
      } catch { /* Retry on the next poll. */ }
    };
    const interval = setInterval(poll, 2000);
    return () => { stopped = true; clearInterval(interval); };
  }, [chatOpen, visitorReady, conversationId, lastAdminReply]);

  const sendMessage = async () => {
    if (!input.trim() || loading || !visitorReady) return;
    const current = input.trim();
    const time = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setMessages(prev => [...prev, { role: "user", text: current, time: time() }]);
    setInput("");
    setLoading(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: current, userName, conversationId })
      });
      if (response.status === 401) reconnectVisitor();
      if (!response.ok) throw new Error("Message failed");
      const data = await response.json();
      if (data.humanRequested) {
        setHumanRequested(true);
      } else if (data.reply) {
        setMessages(prev => [...prev, { role: "bot", text: data.reply, time: time() }]);
      }
    } catch {
      setMessages(prev => [...prev, {
        role: "bot", text: "Could not confirm your message was sent. Please try again.", time: time()
      }]);
    } finally { setLoading(false); }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      sendMessage();
    }
  };

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-black via-slate-900 to-blue-950 text-white overflow-x-hidden relative"
      style={{ fontFamily: '"Manrope", sans-serif' }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700;800&display=swap');

        .display-font {
          font-family: 'Space Grotesk', sans-serif;
        }

        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }

        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }

        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.15);
          border-radius: 999px;
        }

        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes popup {
          from {
            opacity: 0;
            transform: translateY(20px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
      `}</style>

      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[800px] rounded-full bg-emerald-500/10 blur-[160px]"></div>
        <div className="absolute top-[900px] right-0 w-[600px] h-[600px] rounded-full bg-blue-500/10 blur-[180px]"></div>
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* NAVBAR */}
      <nav className="flex items-center justify-between py-4 overflow-visible">
          <button
            onClick={() => scrollToSection("top")}
            className="flex items-center gap-3 text-left"
          >
            <img
  src="/logo.png"
  alt="Vowed Bond"
  className="h-64 w-auto object-contain -mt-20 -mb-28"
/>
          </button>

          <button
            onClick={() => scrollToSection("contact")}
            className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold transition"
          >
            Contact Us
          </button>
        </nav>

        {/* HERO */}
        <section id="top" className="pt-12 md:pt-16 pb-8 md:pb-12 text-center">
          <p className="text-emerald-400/90 uppercase tracking-[0.25em] text-[15px] md:text-xs font-semibold">
            AI Support Automation
          </p>

          <h1 className="display-font mt-6 text-3xl md:text-7xl lg:text-8xl font-bold leading-[1.02] tracking-tight">
  Support <span className="text-emerald-400">Customers</span> 24/7
  <br />
  Without Hiring
  <br />
  More Staff
</h1>

          <p className="mt-8 max-w-4xl mx-auto text-base md:text-2xl text-slate-300 leading-relaxed">
            Custom <span className="text-emerald-400">AI assistants</span> trained on
            your business to answer questions and manage conversations from one simple
            <span className="text-emerald-400"> dashboard</span>.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
            <button
              onClick={() => scrollToSection("dashboard")}
              className="px-7 py-3.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold transition"
            >
              See Dashboard
            </button>

            <button
              onClick={() => scrollToSection("builder")}
              className="px-7 py-3.5 rounded-full border border-white/15 hover:border-white/35 text-white font-semibold transition bg-white/[0.02]"
            >
              Build Your Own AI Assistant
            </button>
          </div>

          {/* HERO LOOP PREVIEW */}

<div className="mt-24 md:mt-28 text-center">

<p className="text-emerald-400 uppercase tracking-[0.20em] text-[17px] md:text-xs font-semibold mb-4">
  Chatbot Demo
</p>
  </div>

<h2 className="display-font mt-6 text-3xl md:text-6xl font-bold leading-tight">
  See How An
  <br />
  <span className="text-emerald-400">AI Assistant</span>
  <br />
  Helps Your Customers
</h2>

<p className="mt-4 text-slate-300 text-base md:text-xl max-w-3xl mx-auto leading-relaxed">
  Watch a customer interact with an AI assistant on a business website.
</p>
          {portraitShowcase ? (
            <PhoneShowcase />
          ) : (
            <div className="mt-16 mx-auto max-w-6xl rounded-[2rem] border border-white/10 bg-white/[0.03] p-3 md:p-4 shadow-2xl">
              <div className="overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#050816]">
                <div className="flex items-center gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
                  <span className="w-3 h-3 rounded-full bg-red-400/80"></span>
                  <span className="w-3 h-3 rounded-full bg-yellow-400/80"></span>
                  <span className="w-3 h-3 rounded-full bg-green-400/80"></span>
                  <div className="ml-4 h-3 w-40 rounded-full bg-white/10"></div>
                </div>
                <div className="p-2 md:p-4">
                  <video
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    aria-label="Bella Italia desktop chatbot showcase"
                    poster="/chatbot-demo-desktop-poster.jpg"
                    className="block w-full object-contain bg-[#050816] rounded-[1rem] md:rounded-[1.5rem] aspect-video max-h-[42rem]"
                  >
                    <source src="/chatbot-demo-desktop.mp4" type="video/mp4" />
                    <a href="/chatbot-demo-desktop.mp4">Watch the chatbot showcase</a>
                  </video>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* DASHBOARD PREVIEW */}
        <section id="dashboard" className="py-20 md:py-28">
          <div className="text-center max-w-3xl mx-auto">
            <p className="text-emerald-400 uppercase tracking-[0.20em] text-[17px] md:text-xs font-semibold">
              Dashboard Preview
            </p>

            <h2 className="display-font mt-10 text-4xl md:text-6xl font-bold leading-tight">
  Answer And Manage
  <br />
  Every Conversation From One Simple <span className="text-emerald-400">Dashboard</span>
</h2>

            <p className="mt-6 text-slate-300 text-base md:text-xl max-w-3xl mx-auto leading-relaxed">
               View chats, track leads, and manage support requests
  from one simple dashboard.
            </p>
          </div>

          <div className="mt-14 max-w-6xl mx-auto">
            <div className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-4 md:p-6 shadow-2xl">
              <div className="rounded-[1.5rem] border border-white/10 bg-[#060816] overflow-hidden">
                <div className="flex items-center gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
                  <span className="w-3 h-3 rounded-full bg-red-400/80"></span>
                  <span className="w-3 h-3 rounded-full bg-yellow-400/80"></span>
                  <span className="w-3 h-3 rounded-full bg-green-400/80"></span>
                  <div className="ml-4 h-3 w-40 rounded-full bg-white/10"></div>
                </div>

                <div className="grid lg:grid-cols-[260px_1fr] min-h-[460px]">
                  <aside className="border-b lg:border-b-0 lg:border-r border-white/10 p-4 md:p-5 bg-white/[0.02]">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center text-emerald-300 font-bold">
                        VB
                      </div>
                      <div>
                        <div className="font-semibold">Dashboard</div>
                        <div className="text-xs text-slate-500">Live support control</div>
                      </div>
                    </div>

                    <div className="mt-6 space-y-2 text-sm">
                      {["Chats", "Leads", "Support", "Settings"].map((item, index) => (
                        <div
                          key={item}
                          className={`flex items-center justify-between rounded-2xl px-4 py-3 border ${
                            index === 0
                              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-200"
                              : "bg-white/[0.02] border-white/10 text-slate-300"
                          }`}
                        >
                          <span>{item}</span>
                          <span className="text-xs text-slate-500">
                            {index === 0 ? "12" : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </aside>

                  <main className="p-4 md:p-6 space-y-4">
                    <div className="grid sm:grid-cols-3 gap-4">
                      {[
                        ["Conversations", "124"],
                        ["Active Leads", "17"],
                        ["Support Requests", "3"]
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className="rounded-2xl border border-white/10 bg-white/[0.04] p-4"
                        >
                          <div className="text-sm text-slate-400">{label}</div>
                          <div className="mt-2 text-3xl font-bold display-font text-white">
                            {value}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-4 md:p-5">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-lg font-semibold">Recent Chats</div>
                          <div className="text-sm text-slate-500">
                            Manage everything from one place
                          </div>
                        </div>
                        <div className="text-xs px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          Live
                        </div>
                      </div>

                      <div className="mt-5 space-y-3">
                        {[
                          {
                            name: "Maya",
                            msg: "Can I book an appointment?"
                          },
                          {
                            name: "Arjun",
                            msg: "What are your prices?"
                          },
                          {
                            name: "Sara",
                            msg: "Need help with support."
                          }
                        ].map((chat) => (
                          <div
                            key={chat.name}
                            className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-3"
                          >
                            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center font-semibold">
                              {chat.name[0]}
                            </div>
                            <div className="flex-1">
                              <div className="font-medium">{chat.name}</div>
                              <div className="text-sm text-slate-400">
                                {chat.msg}
                              </div>
                            </div>
                            <div className="text-xs text-emerald-300">
                              New
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </main>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* BUILD YOUR OWN AI ASSISTANT */}
        <section id="builder" className="py-20 md:py-28">
          <div className="text-center max-w-3xl mx-auto">
            <p className="text-emerald-400 uppercase tracking-[0.20em] text-[17px] md:text-xs font-semibold">
              Build Your Own AI Assistant
            </p>

            <h2 className="display-font mt-10 text-4xl md:text-6xl font-bold leading-tight">
  Create And Preview
  <br />
  Your <span className="text-emerald-400">Assistant</span> In Seconds
</h2>

            <p className="mt-6 text-slate-300 text-base md:text-xl max-w-3xl mx-auto leading-relaxed">
              Try creating a custom AI assistant for your business and
  instantly preview how it could answer customer questions.
            </p>
          </div>

          <div className="mt-14 grid gap-6 lg:grid-cols-2 items-start">
            <div className="rounded-[2rem] border border-white/10 bg-white/[0.03] p-6 md:p-8 shadow-2xl">
              <div className="space-y-5">
                <div>
                  <label className="block text-sm md:text-base font-medium text-slate-300 mb-2">
                    Business Name
                  </label>
                  <input
                    value={buildBusinessName}
                    onChange={(e) => setBuildBusinessName(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-black/20 border border-white/10 outline-none text-white placeholder:text-slate-500 focus:border-emerald-400/60 transition"
                    placeholder="Your business name"
                  />
                </div>

                <div>
                  <label className="block text-sm md:text-base font-medium text-slate-300 mb-2">
                    Bot Name
                  </label>
                  <input
                    value={buildBotName}
                    onChange={(e) => setBuildBotName(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-black/20 border border-white/10 outline-none text-white placeholder:text-slate-500 focus:border-emerald-400/60 transition"
                    placeholder="Your bot name"
                  />
                </div>

                <div>
                  <label className="block text-sm md:text-base font-medium text-slate-300 mb-2">
                    Prompt
                  </label>
                  <textarea
                    value={buildPrompt}
                    onChange={(e) => setBuildPrompt(e.target.value)}
                    rows={5}
                    className="w-full px-4 py-3 rounded-2xl bg-black/20 border border-white/10 outline-none text-white placeholder:text-slate-500 resize-none focus:border-emerald-400/60 transition"
                    placeholder="Tell the assistant what it should do"
                  />
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-dashed border-white/15 bg-black/10 px-5 py-5 text-center text-sm md:text-base text-slate-400">
                Logo upload placeholder
              </div>

              <button
                onClick={() => setPreviewReady(true)}
                className="mt-6 w-full px-6 py-3.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold transition"
              >
                Generate Preview
              </button>

              <p className="mt-3 text-xs md:text-sm text-slate-500">
                This section can become fully interactive later. For now, it shows the concept clearly.
              </p>
            </div>

            <div className="rounded-[2rem] border border-emerald-500/20 bg-[#06110b] p-6 md:p-8 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs uppercase tracking-[0.35em] text-emerald-400 font-semibold">
                  Live Preview
                </p>

                <span
                  className={`text-xs px-3 py-1 rounded-full border ${
                    previewReady
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-white/10 bg-white/[0.04] text-slate-400"
                  }`}
                >
                  {previewReady ? "Ready" : "Placeholder"}
                </span>
              </div>

              <div className="mt-6 flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center text-emerald-300 font-bold">
                  {businessInitials}
                </div>

                <div>
                  <h3 className="text-2xl md:text-3xl font-bold display-font">
                    {buildBotName}
                  </h3>
                  <p className="text-slate-400 text-sm md:text-base mt-1">
                    For {buildBusinessName}
                  </p>
                </div>
              </div>

              <div className="mt-8 space-y-3">
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-4 text-sm md:text-base leading-relaxed text-slate-200">
                  Hello! 👋 I&apos;m {buildBotName}. How can I help {buildBusinessName} customers today?
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-4 text-sm md:text-base leading-relaxed text-slate-300">
                  Prompt: {buildPrompt}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-2">
                {["Book Appointment", "Pricing", "Opening Hours", "Talk to Human"].map((item) => (
                  <span
                    key={item}
                    className="px-3 py-2 rounded-full border border-white/10 bg-white/[0.03] text-xs md:text-sm text-slate-300"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-20 md:py-28">
          <div className="text-center max-w-3xl mx-auto">
            <p className="text-emerald-400 uppercase tracking-[0.11em] text-[19px] md:text-xs font-semibold">
              FAQ
            </p>

            <h2 className="display-font mt-6 text-4xl md:text-6xl font-bold tracking-tight leading-tight">
              Questions People <span className="text-emerald-400">Actually Ask</span>
            </h2>

            <p className="mt-6 text-slate-300 text-base md:text-xl max-w-3xl mx-auto leading-relaxed">
              Keep the answers short and clear so visitors understand the product fast.
            </p>
          </div>

          <div className="mt-12 max-w-4xl mx-auto space-y-3">
            {FAQ_ITEMS.map((item, index) => {
              const open = openFaq === index;

              return (
                <div
                  key={item.question}
                  className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] overflow-hidden"
                >
                  <button
                    onClick={() => setOpenFaq(open ? -1 : index)}
                    className="w-full flex items-center justify-between gap-4 px-5 md:px-6 py-5 text-left"
                  >
                    <span className="font-semibold text-white text-sm md:text-base">
                      <span className="text-emerald-400 mr-3">
                        {open ? "▼" : "▶"}
                      </span>
                      {item.question}
                    </span>
                  </button>

                  {open && (
                    <div className="px-5 md:px-6 pb-5 text-slate-400 text-sm md:text-base leading-relaxed">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* CONTACT */}
        <section id="contact" className="py-20 md:py-28">
          <div className="text-center max-w-3xl mx-auto">
            <p className="text-emerald-400 uppercase tracking-[0.25em] text-[15px] md:text-xs font-semibold">
              Contact
            </p>

            <h2 className="display-font mt-6 text-4xl md:text-6xl font-bold tracking-tight leading-tight">
              Ready To <span className="text-emerald-400">Automate</span> Your Support?
            </h2>

            <p className="mt-6 text-slate-300 text-base md:text-xl max-w-3xl mx-auto leading-relaxed">
              Choose the way you want to reach us. You can add your real links later.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-3 max-w-5xl mx-auto">
            {[
              {
                title: "WhatsApp",
                desc: "Fastest way to reach us.",
                icon: "💬"
              },
              {
                title: "Instagram",
                desc: "See updates and contact us.",
                icon: "📸"
              },
              {
                title: "Email",
                desc: "For detailed inquiries.",
                icon: "✉️"
              }
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-6"
              >
                <div className="text-3xl">{item.icon}</div>
                <h3 className="mt-4 text-xl md:text-2xl font-bold">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm md:text-base text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        <footer className="py-10 border-t border-white/10 text-center text-sm text-slate-500">
          <div className="display-font text-white font-bold text-lg md:text-xl">
            Vowed Bond
          </div>
          <div className="mt-2 text-sm md:text-base">
            AI Customer Support For Modern Businesses
          </div>
          <div className="mt-2 text-sm md:text-base">
            © 2026 Vowed Bond
          </div>
        </footer>
      </div>

      {/* CHAT BUTTON */}
      <button
        onClick={() => setChatOpen(!chatOpen)}
        className="fixed bottom-5 sm:bottom-6 right-4 z-50 w-16 h-16 rounded-full bg-slate-900 border border-emerald-400/60 shadow-[0_0_25px_rgba(16,185,129,0.35)] flex items-center justify-center hover:scale-110 transition duration-300 overflow-hidden"
      >
        <img
          src="/chatbot-logo.png"
          alt="Chat"
          className="w-14 h-14 object-contain"
        />
      </button>

      {/* CHAT POPUP */}
      {chatOpen && (
        <div className="fixed bottom-24 right-2 left-2 sm:bottom-24 sm:right-6 sm:left-auto w-auto sm:w-[430px] max-w-[95vw] h-[620px] sm:h-[700px] max-h-[calc(100dvh-7rem)] bg-[#060816]/95 backdrop-blur-xl border border-white/10 rounded-[32px] shadow-[0_0_40px_rgba(0,0,0,0.8)] z-50 overflow-hidden flex flex-col animate-[popup_0.25s_ease]">
          {showNamePopup ? (
            <div className="flex-1 flex flex-col justify-center p-6 pt-2 gap-4 relative">
              <button
                onClick={() => setChatOpen(false)}
                className="absolute top-4 right-4 text-2xl text-slate-400 hover:text-white transition"
              >
                ×
              </button>

              <div className="flex flex-col items-center text-center">
                <img
                  src="/chatbot-logo.png"
                  alt="Bot"
                  className="w-20 h-20 object-contain mb-4"
                />

                <h2 className="text-2xl font-bold">
                  Welcome
                </h2>

                <p className="text-slate-300 mt-2 text-base">
                  Enter your name to start chatting.
                </p>
              </div>

              <input
                maxLength={20}
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    document.getElementById("continueBtn")?.click();
                  }
                }}
                placeholder="Your name"
                className="px-5 py-4 rounded-2xl bg-white/5 border border-white/10 text-white outline-none"
              />

              <button
                id="continueBtn"
                onClick={() => {
                  const cleaned = tempName.trim();

                  if (!/^[A-Za-z\s]+$/.test(cleaned)) {
                    alert("Name should contain only alphabets.");
                    return;
                  }

                  if (cleaned.length < 2) {
                    alert("Name is too short.");
                    return;
                  }

                  localStorage.setItem("vb_user_name", cleaned);

                  localStorage.removeItem("conversation_id");
                  visitorPromiseRef.current = null;
                  setVisitorReady(false);
                  setConversationId("");

                  setUserName(cleaned);
                  setShowNamePopup(false);

                  localStorage.setItem("vb_popup_completed", "true");

                  setMessages([
                    {
                      role: "bot",
                      text: `Hello ${cleaned}! 👋 How can I assist you today?`,
                      time: new Date().toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit"
                      })
                    }
                  ]);
                }}
                className="bg-emerald-500 hover:bg-emerald-400 transition text-black py-4 rounded-2xl font-bold"
              >
                Continue
              </button>
            </div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                <div className="flex items-center gap-3">
                  <img
                    src="/chatbot-logo.png"
                    alt="Bot"
                    className="w-12 h-12 object-contain"
                  />

                  <div>
                    <h2 className="font-bold text-xl">
                      Vowed Bond AI
                    </h2>

                    <p className="text-sm text-slate-400">
                      We reply instantly
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setChatOpen(false)}
                  className="text-2xl text-slate-400 hover:text-white transition"
                >
                  ×
                </button>
              </div>

              <div
                ref={chatRef}
                className="flex-1 min-h-0 overflow-y-auto px-4 py-5 space-y-6 custom-scrollbar"
              >
                <div className="flex items-center gap-3 text-slate-500 text-sm">
                  <div className="flex-1 h-[1px] bg-white/10"></div>
                  Today
                  <div className="flex-1 h-[1px] bg-white/10"></div>
                </div>

                {messages.map((msg, i) => (
                  <React.Fragment key={i}>
                    {msg.role === "human" &&
                      i > 0 &&
                      messages[i - 1].role !== "human" && (
                        <div className="flex items-center gap-3 my-4">
                          <div className="flex-1 h-[1px] bg-yellow-400/30"></div>

                          <p className="text-xs text-yellow-300 uppercase tracking-[3px]">
                            Human Support Joined
                          </p>

                          <div className="flex-1 h-[1px] bg-yellow-400/30"></div>
                        </div>
                      )}

                    <div
                      className={`flex animate-[fadeIn_0.25s_ease] ${
                        msg.role === "user"
                          ? "justify-end"
                          : "justify-start"
                      }`}
                    >
                      <div
                        className={`flex gap-3 max-w-[90%] ${
                          msg.role === "user"
                            ? "flex-row-reverse"
                            : ""
                        }`}
                      >
                        {(msg.role === "bot" || msg.role === "human") && (
                          <img
                            src={
                              msg.role === "human"
                                ? "/human-logo.png"
                                : "/chatbot-logo.png"
                            }
                            alt="Avatar"
                            className="w-10 h-10 object-contain mt-1"
                          />
                        )}

                        <div>
                          <div
                            className={`px-5 py-4 rounded-[26px] text-[15px] leading-relaxed ${
                              msg.role === "user"
                                ? "bg-emerald-500 text-black rounded-br-md"
                                : msg.role === "human"
                                ? "bg-yellow-400 text-black rounded-bl-md"
                                : "bg-white/10 text-white rounded-bl-md"
                            }`}
                          >
                            {msg.text}
                          </div>

                          <p
                            className={`text-xs text-slate-500 mt-2 ${
                              msg.role === "user"
                                ? "text-right"
                                : "text-left"
                            }`}
                          >
                            {msg.time}
                          </p>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                ))}

                {loading && (
                  <div className="flex justify-start animate-[fadeIn_0.25s_ease]">
                    <div className="flex gap-3 max-w-[90%]">
                      <img
                        src="/chatbot-logo.png"
                        alt="Bot"
                        className="w-10 h-10 object-contain mt-1"
                      />

                      <div className="bg-white/10 text-white rounded-[26px] rounded-bl-md px-5 py-4 flex items-center gap-1">
                        <span className="w-2 h-2 bg-white rounded-full animate-bounce"></span>

                        <span
                          className="w-2 h-2 bg-white rounded-full animate-bounce"
                          style={{ animationDelay: "0.2s" }}
                        ></span>

                        <span
                          className="w-2 h-2 bg-white rounded-full animate-bounce"
                          style={{ animationDelay: "0.4s" }}
                        ></span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-white/10 bg-white/[0.02]">
                {visitorError && (
                  <button type="button" onClick={reconnectVisitor} className="mb-3 text-sm text-emerald-300">
                    Secure chat unavailable. Retry
                  </button>
                )}
                <div className="flex items-center gap-3">
                  <input
                    ref={inputRef}
                    value={input}
                    onKeyDown={handleKeyDown}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Type your message..."
                    className="flex-1 px-5 py-4 rounded-full bg-white/5 border border-white/10 text-white outline-none"
                  />

                  <button
                    disabled={loading || !visitorReady}
                    onClick={sendMessage}
                    className={`w-14 h-14 rounded-full text-black font-bold text-xl flex items-center justify-center transition ${
                      loading
                        ? "bg-emerald-700 cursor-not-allowed"
                        : "bg-emerald-500 hover:scale-105"
                    }`}
                  >
                    ➤
                  </button>
                </div>

                <div className="flex items-center justify-between mt-3">
                  <button
                    onClick={async () => {
                      if (humanRequested || !visitorReady) return;
                      try {
                        const response = await fetch("/api/handoff", {
                          method: "POST", headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ userName, conversationId })
                        });
                        if (response.status === 401) reconnectVisitor();
                        if (!response.ok) throw new Error("Handoff failed");
                        setHumanRequested(true);
                        setMessages(prev => [...prev, {
                          role: "bot", text: "A human support member has been notified.",
                          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        }]);
                      } catch {
                        setMessages(prev => [...prev, {
                          role: "bot", text: "Could not request human support. Please try again.",
                          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        }]);
                      }
                    }}
                    disabled={humanRequested || !visitorReady}
                    className={`text-sm transition ${
                      humanRequested
                        ? "text-gray-500"
                        : "text-emerald-400 hover:text-emerald-300"
                    }`}
                  >
                    {humanRequested
                      ? "Human support requested"
                      : "Talk to a human"}
                  </button>

                  <p className="text-xs text-slate-500">
                    Powered by Vowed Bond AI
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
