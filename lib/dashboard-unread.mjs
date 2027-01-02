// Read state is local to this browser. "Seen" records messages already counted;
// opening a conversation removes its badge without forgetting those IDs.
export function markConversationRead(counts, conversationId) {
  if (!conversationId || !Object.prototype.hasOwnProperty.call(counts, conversationId)) return counts;
  const next = { ...counts };
  delete next[conversationId];
  return next;
}

export function visibleConversation(view, { visible = true, desktop = false } = {}) {
  if (!visible || view.activePage !== "conversations" || !view.selectedUser) return null;
  return desktop || view.mobileConversationView === "chat" ? view.selectedUser : null;
}

export function reconcileUnread(rows, seen = {}, counts = {}, visibleId = null, initial = false) {
  const nextSeen = { ...seen };
  let nextCounts = { ...counts };
  const existing = new Set();
  for (const row of rows) {
    if (!row?.id) continue;
    if (row.conversation_id) existing.add(row.conversation_id);
    if (!nextSeen[row.id]) {
      if (!initial && row.sender === "user" && row.conversation_id && row.conversation_id !== visibleId) {
        nextCounts[row.conversation_id] = (nextCounts[row.conversation_id] || 0) + 1;
      }
      nextSeen[row.id] = true;
    }
  }
  // The dashboard fetches all conversations; discard badges for deleted chats.
  for (const id of Object.keys(nextCounts)) if (!existing.has(id)) delete nextCounts[id];
  nextCounts = markConversationRead(nextCounts, visibleId);
  return { seen: nextSeen, counts: nextCounts };
}
