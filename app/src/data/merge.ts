import type { ChatMsg } from './chat'

const order = (a: ChatMsg, b: ChatMsg) => a.createdAt - b.createdAt || (a.seq ?? 0) - (b.seq ?? 0)

// One index and one sort per sync, including acknowledgements of offline sends.
export function mergeHistory(current: ChatMsg[], incoming: ChatMsg[]) {
  const list = current.slice()
  const ids = new Map<string, number>()
  const operations = new Map<string, number>()
  function index(m: ChatMsg, i: number) {
    ids.set(m.id, i)
    if (m.opId) operations.set(m.author + ':' + m.opId, i)
  }
  list.forEach(index)
  for (const m of incoming) {
    const i = ids.get(m.id) ?? (m.opId ? operations.get(m.author + ':' + m.opId) : undefined) ?? list.length
    const old = list[i]
    if (old?.seq && m.seq && old.seq > m.seq) continue
    if (old) ids.delete(old.id)
    list[i] = { ...old, ...m, localUrl: m.localUrl ?? old?.localUrl, pendingBlob: undefined, status: 'sent', error: undefined }
    index(list[i], i)
  }
  return list.sort(order)
}
