import type { ChatMsg } from './chat'

// A two-person chat has four common ordered receipt lists. Share only
// immutable metadata, never message text, attachments or actual reactions.
const readerLists: (readonly string[])[] = []
const noReactions = Object.freeze({})

// Call once on fresh JSON, before a page joins the in-memory history.
export function compactMessage(m: ChatMsg) {
  if (m.hidden) return
  if (m.reactions && !Object.keys(m.reactions).length) m.reactions = noReactions
  const ids = m.readBy
  if (!ids || ids.length < 1 || ids.length > 2) return
  for (const list of readerLists) {
    if (list.length === ids.length && list[0] === ids[0] && list[1] === ids[1]) {
      m.readBy = list
      return
    }
  }
  if (readerLists.length < 4) readerLists.push(Object.freeze(ids))
}

// Hidden records contain only id and seq. Do not let a missing timestamp
// disturb the order of the visible messages around them.
const order = (a: ChatMsg, b: ChatMsg) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || (a.seq ?? 0) - (b.seq ?? 0)

// Each history page and read batch contains at most one row per message.
// Index the smaller side on reconnect. Equal revisions were already applied
// over the socket and should not invalidate the entire chat view.
export function mergeHistory(current: ChatMsg[], incoming: ChatMsg[]) {
  const ids = new Map<string, number>()
  const operations = new Map<string, number>()
  const wanted = incoming.length < current.length ? new Set(incoming.map(m => m.id)) : null
  current.forEach((m, i) => {
    if (!wanted || wanted.has(m.id)) ids.set(m.id, i)
    if (!m.seq && m.opId) operations.set(m.author + ':' + m.opId, i)
  })
  let list = current
  for (const m of incoming) {
    const i = ids.get(m.id) ?? (m.opId && operations.size ? operations.get(m.author + ':' + m.opId) : undefined)
    const old = i === undefined ? undefined : list[i]
    if (old?.seq && m.seq && old.seq >= m.seq) continue
    if (list === current) list = current.slice()
    if (i === undefined) list.push(m.status === 'sent' ? m : { ...m, status: 'sent' })
    else list[i] = { ...old, ...m, localUrl: m.localUrl ?? old?.localUrl, pendingBlob: undefined, status: 'sent', error: undefined }
  }
  return list === current ? current : list.sort(order)
}
