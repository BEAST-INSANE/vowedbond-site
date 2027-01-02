import test, { after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom" });
after(() => vite.close());
const { default: SummaryDialog } = await vite.ssrLoadModule("/src/SummaryDialog.jsx");
const data = { summary: "A booking question.", sentiment: "Neutral", leadPotential: "High", topics: ["reservations"] };
const render = props => renderToStaticMarkup(React.createElement(SummaryDialog, {
  open: true, visible: true, data, name: "Test visitor", onClose() {}, ...props
}));

test("an open summary is visible and has accessible close controls", () => {
  const html = render({});
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /opacity-100/);
  assert.doesNotMatch(html, /pointer-events-none|aria-hidden="true"/);
  assert.match(html, /Close AI Summary/);
  assert.match(html, /A booking question/);
  assert.match(html, /reservations/);
});

test("a faded demo overlay cannot intercept pointer or keyboard input", () => {
  const html = render({ visible: false });
  assert.match(html, /pointer-events-none/);
  assert.match(html, /aria-hidden="true"/);
  assert.equal((html.match(/tabindex="-1"/g) || []).length, 3);
});

test("a closed or uninitialized summary mounts no overlay", () => {
  assert.equal(render({ open: false }), "");
  assert.equal(render({ data: null }), "");
});
