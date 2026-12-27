import { useSyncExternalStore } from 'react'
import { gestureById, type GestureId } from './gestures'
import type { ChatMsg } from '../data/chat'
import type { ProfileName } from '../data/nameCases'

function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next: T) => {
      value = next
      listeners.forEach((l) => l())
    },
    use: () =>
      useSyncExternalStore(
        (l) => {
          listeners.add(l)
          return () => listeners.delete(l)
        },
        () => value,
      ),
  }
}

// ——— Сцена на весь экран ———
// У отправителя сразу, у получателя — если сообщение пришло, пока приложение открыто.
// Для «Открой, когда…» показываем только повод: само письмо открывается отдельно.
export type Show = { key: number; id: GestureId; text: string; from?: ProfileName; topic?: string }
export const showStore = createStore<Show | null>(null)
let nextShow = 0
export function playGesture(id: string | undefined, text: string, from?: ProfileName, topic?: string) {
  showStore.set({ key: ++nextShow, id: gestureById(id).id, text, from, topic })
}
export const closeGesture = () => showStore.set(null)

// ——— Письмо «Открой, когда…» для чтения ———
export type Reading = { id: string; topic: string; text: string; from?: ProfileName; audio?: Pick<ChatMsg, 'mediaId' | 'pendingBlob' | 'localUrl' | 'mediaRemoved'> }
export const readingStore = createStore<Reading | null>(null)

// ——— Закреплённые знаки (на этом устройстве) ———
const PINS = 'forever.love.pins'
function loadPins(): GestureId[] {
  try {
    const saved: GestureId[] = JSON.parse(localStorage.getItem(PINS) ?? '[]')
    return [...new Set(saved.map(id => id === 'hands' ? 'withyou' : id))]
  } catch {
    return []
  }
}
export const pinsStore = createStore<GestureId[]>(loadPins())
export function togglePin(id: GestureId) {
  const pins = pinsStore.get()
  const next = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id]
  pinsStore.set(next)
  try {
    localStorage.setItem(PINS, JSON.stringify(next))
  } catch {
    /* закрепление останется до перезагрузки */
  }
}
