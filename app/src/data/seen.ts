import { useSyncExternalStore } from 'react'

// Какие голосовые и кружки уже прослушаны или просмотрены на этом устройстве.
// Отметка своя у каждого устройства и никуда не отправляется.
const KEY = 'forever.seen'
let seen: Set<string> = load()
const listeners = new Set<() => void>()

function load() {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    return new Set<string>()
  }
}

export function markSeen(id: string) {
  if (seen.has(id)) return
  seen = new Set(seen).add(id)
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen].slice(-800)))
  } catch {
    /* отметка останется до перезагрузки */
  }
  listeners.forEach((l) => l())
}

export function hasSeen(id: string) {
  return seen.has(id)
}

export function useSeen(id: string) {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => seen.has(id),
  )
}
