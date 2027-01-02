import test from "node:test";
import assert from "node:assert/strict";
import { markConversationRead, reconcileUnread, visibleConversation } from "../lib/dashboard-unread.mjs";

const rows = [
  { id: 1, conversation_id: "a", sender: "user" },
  { id: 2, conversation_id: "a", sender: "ai" },
  { id: 3, conversation_id: "b", sender: "user" },
  { id: 4, conversation_id: "a", sender: "user" },
  { id: 5, conversation_id: "b", sender: "system" }
];

test("first visit does not label historical messages unread", () => {
  const result = reconcileUnread(rows, {}, {}, null, true);
  assert.deepEqual(result.counts, {});
  assert.equal(Object.keys(result.seen).length, 5);
});

test("new customer messages count once; AI and system events do not count", () => {
  const result = reconcileUnread(rows, {}, {}, null);
  assert.deepEqual(result.counts, { a: 2, b: 1 });
  assert.deepEqual(reconcileUnread(rows, result.seen, result.counts).counts, result.counts);
});

test("opening a chat clears only its badge, including after a reload", () => {
  const result = reconcileUnread(rows, {}, {}, null);
  const read = markConversationRead(result.counts, "a");
  assert.deepEqual(read, { b: 1 });
  assert.deepEqual(result.counts, { a: 2, b: 1 });
  assert.deepEqual(reconcileUnread(rows, result.seen, read).counts, { b: 1 });
  assert.equal(markConversationRead(read, "a"), read);
});

test("messages in the visible conversation are read, but other chats still notify", () => {
  const result = reconcileUnread(rows, {}, { a: 7 }, "a");
  assert.deepEqual(result.counts, { b: 1 });
  const next = [...rows, { id: 6, conversation_id: "a", sender: "user" },
    { id: 7, conversation_id: "b", sender: "user" }];
  assert.deepEqual(reconcileUnread(next, result.seen, result.counts, "a").counts, { b: 2 });
});

test("a hidden tab or mobile list does not silently mark a selected chat read", () => {
  const view = { activePage: "conversations", selectedUser: "a", mobileConversationView: "list" };
  assert.equal(visibleConversation(view, { desktop: false }), null);
  assert.equal(visibleConversation(view, { desktop: true, visible: false }), null);
  assert.equal(visibleConversation(view, { desktop: true }), "a");
  assert.equal(visibleConversation({ ...view, mobileConversationView: "chat" }), "a");
  assert.equal(visibleConversation({ ...view, activePage: "settings" }, { desktop: true }), null);
});

test("deleted conversations cannot leave a permanent badge", () => {
  assert.deepEqual(reconcileUnread(rows, {}, { deleted: 9 }, null, true).counts, {});
});
