import type { ChatMsg } from './chat'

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
