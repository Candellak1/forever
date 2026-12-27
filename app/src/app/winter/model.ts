import { useAttachment } from '../../chat/useAttachment'
import { useEffect, useState } from 'react'
import { winterApi } from '../../data/chat'

export type Stats = { days: number; messages: number; hearts: number; gestures: number; seconds: number }
export type Shot = { mediaId: string; caption: string; kind: 'image' | 'video' }
export type Gift = {
  revision: number; scheduled: boolean; openAt: number; offset: number; unlockAt: number
  greeting: string; letter: string; signature: string; notes: string[]; finale: string
  album: Shot[]; voice: string; music: string; wish: string
  wishes?: string[]; sealed?: boolean; stats: Stats
}
export type Assets = Map<string, Blob>
export type Scene = 'cabin' | 'entry' | 'tree' | 'album' | 'stats' | 'notes' | 'letter' | 'wish' | 'house' | 'end'
export const toys = [
  ['album', 'Наши кадры', 39, 28, '#c95675', 'M3 6h18v13H3z M3 16l5-5 5 5 3-3 5 5 M16 9h.1'],
  ['stats', 'Наш год', 62, 34, '#367e79', 'M5 18v-4m6 4V9m6 9v-6 M4 10l6-6 5 3 5-4'],
  ['notes', 'Записки', 33, 45, '#be713f', 'M6 4h12v3H6z M7 7l-2 4v8q0 2 2 2h10q2 0 2-2v-8l-2-4 M12 17c-8-5-2-8 0-5 2-3 8 0 0 5z'],
  ['letter', 'Письмо', 67, 51, '#a34769', 'M3 6h18v13H3z M3 7l9 7 9-7'],
  ['wish', 'Две звезды', 27, 64, '#695a9a', 'M12 2l2.5 7L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-3z'],
  ['house', 'Наш домик', 54, 64, '#a94b38', 'M2 11l10-9 10 9 M5 9v12h14V9 M10 21v-7h4v7'],
] as const
export type Toy = typeof toys[number][0]

type Result = { gift: Gift | null; checkAfter?: number }
export function useWinter(online: boolean, member: string, auto: boolean) {
  const [delivery, setDelivery] = useState<{ member: string; gift: Gift }>()
  const [open, show] = useState(false)
  const gift = delivery?.member === member ? delivery.gift : null
  const storage = 'forever.winter.2027.' + member + '.' + gift?.revision
  useEffect(() => {
    if (!online) return
    let stopped = false, running = false, timer = 0
    const load = async () => {
      if (running || document.hidden) return
      running = true
      window.clearTimeout(timer)
      try {
        const { gift, checkAfter } = await winterApi<Result>()
        if (stopped) return
        setDelivery(gift ? { gift, member } : undefined)
        if (!gift) timer = window.setTimeout(load, Math.max(1000, Math.min(checkAfter ?? 900000, 900000)))
      } catch {
        if (!stopped) timer = window.setTimeout(load, 60000)
      } finally { running = false }
    }
    void load()
    document.addEventListener('visibilitychange', load)
    return () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', load) }
  }, [online, member])
  useEffect(() => {
    if (!gift || !auto) return
    const timer = window.setTimeout(() => {
      try { if (localStorage.getItem(storage)) return } catch { return }
      if (!document.hidden && !document.documentElement.hasAttribute('data-covered') && !document.querySelector('input:focus,textarea:focus,[contenteditable=true]:focus')) show(true)
    }, 850)
    return () => window.clearTimeout(timer)
  }, [gift, storage, auto])
  return { gift, storage, open, show, seal: () => { if (gift) setDelivery({ member, gift: { ...gift, sealed: true } }) } }
}

export function useAsset(id: string, assets?: Assets) {
  return useAttachment({ mediaId: id || undefined, pendingBlob: assets?.get(id) })
}
