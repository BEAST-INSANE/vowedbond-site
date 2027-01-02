import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createServer } from "vite";
import { JSDOM } from "jsdom";

test("bulk drafting batches selected notes and never approves topics", async () => {
  const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost/dashboard", pretendToBeVisual: true });
  const old = { window: global.window, document: global.document, navigator: Object.getOwnPropertyDescriptor(global, "navigator"),
    fetch: global.fetch, act: global.IS_REACT_ACT_ENVIRONMENT };
  global.window = dom.window; global.document = dom.window.document;
  Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const requests = [], saved = [];
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body); requests.push(body);
    return Response.json({ results: body.items.map(({ id, notes }) => ({
      id, status: "saved", row: { id, notes, answer: "Draft", status: "pending" }
    })) });
  };
  let vite, root, act;
  try {
    const { createRoot } = await import("react-dom/client");
    const { Simulate } = await import("react-dom/test-utils");
    act = React.act || (await import("react-dom/test-utils")).act;
    vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
    const { default: Bulk } = await vite.ssrLoadModule("/src/BulkKnowledgeDraft.jsx");
    const rows = Array.from({ length: 11 }, (_, i) => ({ id: "id-" + i, question: "Question " + i,
      notes: "Facts " + i, answer: "", status: "pending", updated_at: "2027-01-01T00:00:00Z" }));
    rows.push({ id: "existing", question: "Already drafted", answer: "Keep this", status: "pending" });
    rows.push({ id: "approved", question: "Approved", answer: "", status: "approved" });
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(React.createElement(Bulk, {
      rows, onRow: row => saved.push(row), onUnauthorized() {}, onClose() {}, onRefresh() {}
    })));
    const button = text => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === text);
    assert.ok(button("Generate & save 11 drafts"));
    assert.equal(document.querySelectorAll('input[type="checkbox"]').length, 10);
    await act(async () => { Simulate.click(button("Generate & save 11 drafts")); await new Promise(r => setTimeout(r, 0)); });
    assert.deepEqual(requests.map(r => r.items.length), [8, 3]);
    assert.ok(requests.every(r => r.action === "bulk-draft"));
    assert.equal(saved.length, 11);
    assert.ok(saved.every(r => r.status === "pending"));
    assert.ok(!saved.some(r => ["existing", "approved"].includes(r.id)));
    assert.match(document.body.textContent, /Processed 11 of 11/);
    await act(async () => Simulate.click(button("Next")));
    assert.match(document.body.textContent, /Page 2 of 2/);

    let attempt = 0;
    global.fetch = async (_url, options) => {
      const body = JSON.parse(options.body); attempt++;
      if (attempt === 1) return Response.json({ results: [
        { id: "retry", status: "needs_details", message: "What is the price?" }
      ] });
      if (attempt === 2) return Response.json({ error: "Bulk draft limit reached. Try again later." }, { status: 429 });
      throw Error("Network unavailable");
    };
    await act(async () => root.render(React.createElement(Bulk, { key: "retry",
      rows: [{ id: "retry", question: "What is the price?", notes: "Pricing varies",
        status: "pending", answer: "", updated_at: "2027-01-01T00:00:00Z" }],
      onRow() { throw Error("No draft should be saved"); }, onUnauthorized() {}, onClose() {}, onRefresh() {}
    })));
    await act(async () => { Simulate.click(button("Generate & save 1 draft")); await new Promise(r => setTimeout(r, 0)); });
    assert.match(document.body.textContent, /What is the price\?/);
    assert.equal(button("Generate & save 1 draft"), undefined, "needs-details waits for edited notes");
    const notes = document.querySelector("textarea");
    await act(async () => { notes.value = "Starts at 100"; Simulate.change(notes, { target: { value: "Starts at 100" } }); });
    await act(async () => { Simulate.click(button("Generate & save 1 draft")); await new Promise(r => setTimeout(r, 0)); });
    assert.match(document.querySelector('[role="alert"]').textContent, /limit reached/);
    assert.ok(!button("Generate & save 1 draft").disabled, "a known rate limit can be retried manually");
    await act(async () => { Simulate.click(button("Generate & save 1 draft")); await new Promise(r => setTimeout(r, 0)); });
    assert.ok(button("Refresh topics"));
    assert.ok(button("Generate & save 1 draft").disabled, "an uncertain save cannot be retried blindly");
  } finally {
    if (root) await act(async () => root.unmount());
    if (vite) await vite.close();
    dom.window.close(); global.window = old.window; global.document = old.document;
    if (old.navigator) Object.defineProperty(global, "navigator", old.navigator); else delete global.navigator;
    global.fetch = old.fetch; global.IS_REACT_ACT_ENVIRONMENT = old.act;
  }
});
