import type { ChatMsg } from '../data/chat'

// A status change creates a new history snapshot. Reuse its array until the
// first hidden row and collect the pin and quote targets in the same pass.
export function indexHistory(messages: ChatMsg[]) {
  let filtered: ChatMsg[] | undefined
  let pinned: ChatMsg | undefined
  const byId = new Map<string, ChatMsg | undefined>()
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i]
    if (m.hidden) {
      filtered ??= messages.slice(0, i)
      continue
    }
    filtered?.push(m)
    if (!pinned && m.pinned && !m.deleted) pinned = m
    if (m.replyTo) byId.set(m.replyTo, undefined)
  }
  // Resolve only quoted IDs, including tombstones for removed messages.
  if (byId.size) {
    for (const m of messages) if (byId.has(m.id)) byId.set(m.id, m)
  }
  return { visible: filtered ?? messages, pinned, byId }
}
