import type { ChatMsg } from './chat'

// Только подтверждённая переписка. Очередь и файлы хранятся отдельно.
// Страницы позволяют записывать новое сообщение без копирования всей истории в IndexedDB.
const pageSize = 384
let connection: Promise<IDBDatabase> | undefined

function open() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('forever-history', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pages')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); connection = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    connection = undefined
    throw error
  })
}

const range = (profile: string, start = 0) => IDBKeyRange.bound([profile, start], [profile, Infinity])

export async function readHistory(profile: string): Promise<ChatMsg[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const request = db.transaction('pages').objectStore('pages').getAll(range(profile))
    request.onsuccess = () => resolve(request.result.flat())
    request.onerror = () => reject(request.error)
  })
}

let previous: ChatMsg[] = []
let pending: ChatMsg[] | undefined
let timer = 0

export function scheduleHistory(profile: string, messages: ChatMsg[]) {
  pending = messages
  if (!timer) timer = window.setTimeout(() => flushHistory(profile), 150)
}

export function flushHistory(profile: string) {
  window.clearTimeout(timer)
  timer = 0
  if (!profile || !pending) return
  const rows = pending.filter(m => m.status === 'sent' && m.seq && !m.hidden && !m.deleted && !m.pendingBlob && !m.localUrl)
  pending = undefined
  void open().then(db => {
    const tx = db.transaction('pages', 'readwrite')
    const store = tx.objectStore('pages')
    for (let i = 0; i < rows.length; i += pageSize) {
      const end = Math.min(i + pageSize, rows.length)
      let j = i
      while (j < end && rows[j] === previous[j]) j++
      if (j < end || (end === rows.length && rows.length < previous.length)) {
        store.put(rows.slice(i, end), [profile, i])
      }
    }
    store.delete(range(profile, rows.length))
    previous = rows
    tx.onabort = () => { previous = [] }
  }).catch(() => { previous = [] })
}

export function forgetHistory(profile: string) {
  window.clearTimeout(timer)
  timer = 0
  pending = undefined
  previous = []
  if (profile) void open().then(db => db.transaction('pages', 'readwrite').objectStore('pages').delete(range(profile))).catch(() => undefined)
}
