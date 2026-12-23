import type { MsgKind } from './chat'

export type Outgoing = { kind: Exclude<MsgKind, 'call'>; text?: string; replyTo?: string; blob?: Blob; duration?: number; shape?: string; gesture?: string; wave?: string; topic?: string }

export type PendingMessage = Outgoing & {
  profile: string
  opId: string
  createdAt: number
  // Older queued messages and captions retain the original FIFO treatment.
  independent?: boolean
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

// Some WebKit stores accept ArrayBuffer but reject Blob values. Preserve the
// existing schema and operation id so retries and restarts remain idempotent.
type StoredMessage = PendingMessage & { fileBytes?: ArrayBuffer; fileType?: string }

export async function pendingMessages(profile: string): Promise<PendingMessage[]> {
  const rows = await transaction<StoredMessage[]>('readonly', store => store.index('byProfile').getAll(profile))
  return rows.map(({ fileBytes, fileType, ...message }) => fileBytes
    ? { ...message, blob: new Blob([fileBytes], { type: fileType }) }
    : message)
}

export async function storePending(message: PendingMessage) {
  try {
    return await transaction('readwrite', store => store.put(message))
  } catch (error) {
    const { blob, ...fields } = message
    if (!blob || !(error instanceof DOMException) || error.name === 'QuotaExceededError' ||
      (error.name !== 'DataCloneError' && !/blob/i.test(error.message))) throw error
    const row: StoredMessage = { ...fields, fileBytes: await blob.arrayBuffer(), fileType: blob.type }
    return transaction('readwrite', store => store.put(row))
  }
}

export const removePending = (profile: string, opId: string) =>
  transaction('readwrite', store => store.delete([profile, opId]))
