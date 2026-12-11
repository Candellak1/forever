import type { MsgKind } from './chat'

export type Outgoing = { kind: Exclude<MsgKind, 'call'>; text?: string; replyTo?: string; blob?: Blob; duration?: number; shape?: string; gesture?: string; wave?: string; topic?: string }

export type PendingMessage = Outgoing & {
  profile: string
  opId: string
  createdAt: number
  error?: string
}

let connection: Promise<IDBDatabase> | undefined

function open() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('forever-outbox', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('messages', { keyPath: ['profile', 'opId'] })
      store.createIndex('byProfile', 'profile')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        connection = undefined
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    connection = undefined
    throw error
  })
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction('messages', mode)
    const request = run(transaction.objectStore('messages'))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error ?? request.error)
  })
}

export const pendingMessages = (profile: string) =>
  transaction<PendingMessage[]>('readonly', store => store.index('byProfile').getAll(profile))

export const storePending = (message: PendingMessage) =>
  transaction('readwrite', store => store.put(message))

export const removePending = (profile: string, opId: string) =>
  transaction('readwrite', store => store.delete([profile, opId]))
