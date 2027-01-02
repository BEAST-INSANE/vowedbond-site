import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import React from "react";
import { JSDOM } from "jsdom";

test("dashboard notification interactions keep read state in sync", async () => {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost/dashboard", pretendToBeVisual: true
  });
  const original = {
    window: global.window, document: global.document, localStorage: global.localStorage,
    navigator: Object.getOwnPropertyDescriptor(global, "navigator"),
    fetch: global.fetch, setInterval: global.setInterval, clearInterval: global.clearInterval,
    act: global.IS_REACT_ACT_ENVIRONMENT
  };
  global.window = dom.window;
  global.document = dom.window.document;
  global.localStorage = dom.window.localStorage;
  Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  let desktop = true, visibility = "visible";
  window.matchMedia = () => ({ matches: desktop, addEventListener() {}, removeEventListener() {} });
  Object.defineProperty(document, "visibilityState", { get: () => visibility, configurable: true });

  const rows = [
    { id: 1, conversation_id: "a", user_name: "Alice", sender: "user", message: "Hello", created_at: "2027-01-02T10:00:00Z" },
    { id: 2, conversation_id: "a", user_name: "Alice", sender: "user", message: "Question", created_at: "2027-01-02T10:01:00Z" },
    { id: 3, conversation_id: "b", user_name: "Bob", sender: "user", message: "Hi", created_at: "2027-01-02T10:02:00Z" }
  ];
  global.fetch = async (url, options = {}) => {
    const path = new URL(url, "http://localhost").pathname;
    const data = path === "/api/chats" && (!options.method || options.method === "GET") ? rows
      : path === "/api/knowledge" ? [] : {};
    return Response.json(data);
  };
  const intervals = new Map(); let nextTimer = 0;
  global.setInterval = (fn, ms) => { const id = ++nextTimer; intervals.set(id, { fn, ms }); return id; };
  global.clearInterval = id => intervals.delete(id);
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const counts = () => JSON.parse(window.localStorage.getItem("unreadCounts") || "{}");
  const button = text => [...document.querySelectorAll("button")].find(b => b.textContent.includes(text));
  const bell = () => document.querySelector('button[aria-label="Notifications"]');
  let vite, root, act, createRoot, Dashboard;
  const click = async element => {
    assert.ok(element, "Expected button is present");
    await act(async () => { element.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await flush(); });
  };
  const poll = async () => {
    const entry = [...intervals.values()].find(x => x.ms === 5000);
    assert.ok(entry, "Polling is active");
    await act(async () => { await entry.fn(); await flush(); });
  };
  const mount = async () => {
    root = createRoot(document.getElementById("root"));
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, React.createElement(Dashboard)));
      await flush(); await flush();
    });
    await act(async () => { await flush(); await flush(); });
    assert.ok(bell(), "Authenticated dashboard rendered");
  };
  const unmount = async () => {
    await act(async () => { root.unmount(); await new Promise(resolve => setTimeout(resolve, 120)); });
    root = null;
  };
  try {
    ({ createRoot } = await import("react-dom/client"));
    act = React.act || (await import("react-dom/test-utils")).act;
    vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
    ({ default: Dashboard } = await vite.ssrLoadModule("/src/Dashboard.jsx"));
    window.localStorage.setItem("seenMessages", JSON.stringify({ 1: true, 2: true, 3: true }));
    window.localStorage.setItem("unreadCounts", JSON.stringify({ a: 2, b: 1 }));
    await mount();
    await click(bell()); await click(button("Alice2 unread message"));
    assert.deepEqual(counts(), { b: 1 }, "opening Alice clears only Alice");
    await click(bell());
    assert.equal(button("Alice2 unread message"), undefined, "Alice disappears from notifications");
    await click(button("Bob1 unread message"));
    assert.deepEqual(counts(), {}, "opening Bob clears the remaining unread count");
    await unmount(); await mount();
    assert.deepEqual(counts(), {}, "read state survives remount");
    await click(bell()); assert.ok(button("All caught up")); await click(bell());

    rows.push({ id: 4, conversation_id: "a", user_name: "Alice", sender: "user", message: "New", created_at: "2027-01-02T10:03:00Z" });
    await poll(); assert.deepEqual(counts(), { a: 1 }, "new message on dashboard notifies");
    await click(bell()); await click(button("Alice1 unread message"));
    rows.push({ id: 5, conversation_id: "a", user_name: "Alice", sender: "user", message: "While open", created_at: "2027-01-02T10:04:00Z" });
    await poll(); assert.deepEqual(counts(), {}, "visible chat stays read");
    visibility = "hidden";
    rows.push({ id: 6, conversation_id: "a", user_name: "Alice", sender: "user", message: "While hidden", created_at: "2027-01-02T10:05:00Z" });
    await poll(); assert.deepEqual(counts(), { a: 1 }, "hidden tab notifies");
    visibility = "visible";
    await act(async () => { document.dispatchEvent(new window.Event("visibilitychange")); await flush(); });
    assert.deepEqual(counts(), {}, "returning to the visible chat clears its badge");

    await unmount(); desktop = false;
    window.localStorage.setItem("unreadCounts", JSON.stringify({ a: 2, b: 1 }));
    await mount(); await click(bell()); await click(button("Alice2 unread message"));
    assert.deepEqual(counts(), { b: 1 }, "mobile opens and clears the selected chat");
    await act(async () => {
      window.localStorage.setItem("unreadCounts", "{}");
      window.dispatchEvent(new window.StorageEvent("storage", { key: "unreadCounts", newValue: "{}", storageArea: window.localStorage }));
      await flush();
    });
    await click(bell()); assert.ok(button("All caught up"), "other tabs synchronize read state");
    await unmount();
  } finally {
    if (root) await act(async () => root.unmount());
    if (vite) await vite.close();
    dom.window.close();
    global.window = original.window; global.document = original.document; global.localStorage = original.localStorage;
    if (original.navigator) Object.defineProperty(global, "navigator", original.navigator);
    else delete global.navigator;
    global.fetch = original.fetch; global.setInterval = original.setInterval; global.clearInterval = original.clearInterval;
    global.IS_REACT_ACT_ENVIRONMENT = original.act;
  }
});
