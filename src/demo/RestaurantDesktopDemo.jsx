import React, { useEffect, useState } from "react";
import "./restaurant-desktop.css";

// The optional frame parameter lets the video renderer reproduce an exact moment.
function getFrame() {
  const value = new URLSearchParams(window.location.search).get("frame");
  return value !== null && Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : null;
}

export default function RestaurantDesktopDemo() {
  const [frame] = useState(getFrame);
  const [elapsed, setElapsed] = useState(frame ?? 0);

  useEffect(() => {
    if (frame !== null) {
      const seek = (event) => {
        if (Number.isFinite(event.detail)) setElapsed(Math.max(0, event.detail));
      };
      window.addEventListener("bella-render-frame", seek);
      return () => window.removeEventListener("bella-render-frame", seek);
    }
    let request;
    let start;
    const tick = (now) => {
      if (start === undefined) start = now;
      setElapsed((now - start) % 11000);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [frame]);

  const chatOpen = elapsed >= 2000;
  const userTyping = elapsed >= 3800 && elapsed < 5200;
  const question = elapsed >= 5200;
  const typing = elapsed >= 6000 && elapsed < 9000;
  const answer = elapsed >= 9000;

  return (
    <main className="bella-desktop" data-render-time={frame !== null ? Math.round(elapsed) : undefined}>
      <header className="bella-header">
        <div className="bella-brand">Bella<br />Italia</div>
        <nav aria-label="Restaurant navigation" className="bella-nav">
          <span>Home</span><span>Menu</span><span>Reservations</span><span>Contact</span>
        </nav>
      </header>
      <section className="bella-hero">
        <div className="bella-hero-photo" aria-hidden="true" />
        <div className="bella-copy">
          <p className="bella-kicker">Authentic Italian Cuisine</p>
          <h1>Fresh Italian Food<br />Made Every Day</h1>
          <p className="bella-description">
            Authentic pizzas, pasta and desserts crafted with traditional recipes and fresh ingredients.
          </p>
          <span className="bella-reserve">Reserve a Table</span>
        </div>
        {!chatOpen ? (
          <div className="bella-chat-launch" style={{ transform: `scale(${1 + 0.012 * Math.sin(elapsed / 280)})` }}>💬 Chat With Us</div>
        ) : (
          <aside className="bella-chat" aria-label="Bella Italia AI conversation" style={{
            opacity: Math.min(1, (elapsed - 2000) / 250),
            transform: `translateY(${Math.max(0, 1 - (elapsed - 2000) / 250) * 12}px)`
          }}>
            <div className="bella-chat-header">
              <span><i /> Bella Italia AI</span><b aria-hidden="true">×</b>
            </div>
            <div className="bella-messages">
              <div className="bella-bubble bella-assistant">Hey! 👋 How can I help you today?</div>
              {userTyping && <div className="bella-bubble bella-user bella-typing-text">Typing...</div>}
              {question && <div className="bella-bubble bella-user">I'd like to reserve a table for 4 people tonight.</div>}
              {typing && <div className="bella-bubble bella-assistant bella-dots" aria-label="Assistant typing">
                {[0, 1, 2].map((dot) => <span key={dot} style={{
                  opacity: 0.45 + 0.5 * Math.max(0, Math.sin(elapsed / 180 - dot * 0.8)),
                  transform: `translateY(${-2 * Math.max(0, Math.sin(elapsed / 180 - dot * 0.8))}px)`
                }}>●</span>)}
              </div>}
              {answer && <div className="bella-bubble bella-assistant">Absolutely! We'd be happy to help. What time would you like to arrive?</div>}
            </div>
            <div className="bella-input">
              <span>{userTyping ? "Typing..." : "Ask Bella Italia..."}</span><b aria-hidden="true">➤</b>
            </div>
          </aside>
        )}
      </section>
    </main>
  );
}
