import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createServer } from "vite";
import { JSDOM } from "jsdom";
import { knowledgeCategories, canonicalCategory } from "../lib/knowledge-categories.mjs";

test("category choices include all statuses, deduplicate and preserve the current value", () => {
  const choices = knowledgeCategories([
    { category: "Pricing", status: "approved" },
    { category: " pricing ", status: "pending" },
    { category: "Delivery", status: "disabled" },
    { category: "" }
  ], "Legacy");
  assert.deepEqual(choices, ["Delivery", "General Information", "Legacy", "Pricing", "Technical Information"]);
  assert.equal(canonicalCategory("  PRICING ", choices), "Pricing");
  assert.equal(canonicalCategory("  Billing  ", choices), "Billing");
});

test("the Knowledge Base picker selects existing and new categories", async () => {
  const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost/dashboard", pretendToBeVisual: true });
  const old = { window: global.window, document: global.document, navigator: Object.getOwnPropertyDescriptor(global, "navigator"),
    fetch: global.fetch, act: global.IS_REACT_ACT_ENVIRONMENT };
  global.window = dom.window; global.document = dom.window.document;
  Object.defineProperty(global, "navigator", { value: dom.window.navigator, configurable: true });
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const requests = [];
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body); requests.push(body);
    return Response.json({ ...body, id: "new-" + requests.length, status: "pending" });
  };
  let vite, root, act;
  try {
    const { createRoot } = await import("react-dom/client");
    const { Simulate } = await import("react-dom/test-utils");
    act = React.act || (await import("react-dom/test-utils")).act;
    vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
    const { default: Panel } = await vite.ssrLoadModule("/src/KnowledgePanel.jsx");
    const initial = [{ id: "a", category: "Pricing", status: "approved", question: "Price?" },
      { id: "b", category: "Delivery", status: "disabled", question: "Delivery?" }];
    function Host() {
      const [rows, setRows] = React.useState(initial);
      return React.createElement(Panel, { rows, tab: "pending", setTab() {}, onUnauthorized() {},
        onRow: row => setRows(prev => [...prev, row]) });
    }
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(React.createElement(Host)));
    const button = text => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === text);
    const click = async el => {
      assert.ok(el); await act(async () => { Simulate.click(el); });
    };
    const change = async (el, value) => {
      assert.ok(el); await act(async () => { el.value = value; Simulate.change(el, { target: { value } }); });
    };
    const submit = async () => {
      await act(async () => { Simulate.submit(document.querySelector("form")); await new Promise(r => setTimeout(r, 0)); });
    };
    await click(button("Add topic manually"));
    let select = document.querySelector("#knowledge-category");
    assert.ok(select);
    assert.deepEqual([...select.options].map(o => o.textContent),
      ["Delivery", "General Information", "Pricing", "Technical Information", "+ Add new category…"]);
    await change(select, "category:Pricing");
    await change(document.querySelector("form input"), "What does it cost?");
    await submit();
    assert.equal(requests[0].category, "Pricing");
    await click(button("Add topic manually"));
    select = document.querySelector("#knowledge-category");
    await change(select, "new-category");
    await change(document.querySelector('input[placeholder="e.g. Pricing"]'), "  Billing  ");
    await change(document.querySelector("form input"), "How do I pay?");
    await submit();
    assert.equal(requests[1].category, "Billing");
    await click(button("Add topic manually"));
    select = document.querySelector("#knowledge-category");
    assert.ok([...select.options].some(o => o.value === "category:Billing"));
    await change(select, "new-category");
    await change(document.querySelector('input[placeholder="e.g. Pricing"]'), " pricing ");
    await change(document.querySelector("form input"), "Another price question?");
    await submit();
    assert.equal(requests[2].category, "Pricing", "reuse an existing category regardless of case");
  } finally {
    if (root) await act(async () => root.unmount());
    if (vite) await vite.close();
    dom.window.close(); global.window = old.window; global.document = old.document;
    if (old.navigator) Object.defineProperty(global, "navigator", old.navigator); else delete global.navigator;
    global.fetch = old.fetch; global.IS_REACT_ACT_ENVIRONMENT = old.act;
  }
});
