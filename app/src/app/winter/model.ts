import { useAttachment } from '../../chat/useAttachment'
import { createContext, useEffect, useState } from 'react'
import { winterApi } from '../../data/chat'

export const NextOpeningContext = createContext<((revision: number) => Promise<void>) | null>(null)

export type Stats = { days: number; messages: number; hearts: number; gestures: number; seconds: number }
export type Shot = {
  mediaId: string; caption: string; kind: 'image' | 'video'
  label?: string; paired?: boolean; previewSeconds?: number; zoomPercent?: number
}
export type WishResult = { wishes?: string[]; wishesAt?: number }
export type Gift = WishResult & {
  revision: number; together?: boolean; scheduled: boolean; openAt: number; offset: number
  greeting: string; letter: string; signature: string; notes: string[]; finale: string
  fireworksTitle: string; fireworksMessage: string
  album: Shot[]; voice: string; music: string; wish: string
  albumTitle?: string; albumReveal?: string; albumFuture?: string
  yearLines?: string[]; yearStart?: string
  stats: Stats
}
export type Assets = Map<string, Blob>
export type Scene = 'cabin' | 'entry' | 'tree' | 'album' | 'stats' | 'notes' | 'letter' | 'wish' | 'house' | 'end'
export const toys = [
  ['album', 'Наши кадры', 39, 28, '#c95675', 'M3 6h18v13H3z M3 16l5-5 5 5 3-3 5 5 M16 9h.1'],
  ['stats', 'Наш год', 62, 34, '#367e79', 'M12 2v20M3.34 7l17.32 10M3.34 17l17.32-10M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M4 14l4 1-1 4M20 10l-4-1 1-4'],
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
    let stopped = false, running = false, pending = false, timer = 0
    const load = async () => {
      if (stopped || document.hidden) return
      if (running) { pending = true; return }
      running = true
      window.clearTimeout(timer)
      try {
        const { gift, checkAfter } = await winterApi<Result>()
        if (stopped) return
        setDelivery(current => {
          if (current?.member === member && current.gift.revision === gift?.revision &&
              (current.gift.wishes || (current.gift.wishesAt && !gift?.wishes))) return current
          return gift ? { gift, member } : undefined
        })
        // Recheck with the server at the anniversary, staying below the browser timer limit.
        if (gift?.wishesAt) timer = window.setTimeout(load, Math.max(1000, Math.min(checkAfter ?? 60000, 2_000_000_000)))
        else if (!gift) timer = window.setTimeout(load, Math.max(1000, Math.min(checkAfter ?? 900000, 900000)))
      } catch {
        if (!stopped) timer = window.setTimeout(load, 60000)
      } finally {
        running = false
        if (pending) { pending = false; void load() }
      }
    }
    void load()
    document.addEventListener('visibilitychange', load)
    window.addEventListener('forever:winter-wishes', load)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('forever:winter-wishes', load)
    }
  }, [online, member])
  useEffect(() => {
    if (!gift || gift.together || !auto) return
    const timer = window.setTimeout(() => {
      try { if (localStorage.getItem(storage)) return } catch { return }
      if (!document.hidden && !document.documentElement.hasAttribute('data-covered') && !document.querySelector('input:focus,textarea:focus,[contenteditable=true]:focus')) show(true)
    }, 850)
    return () => window.clearTimeout(timer)
  }, [gift, storage, auto])
  return { gift, storage, open, show, reveal: (result: WishResult) => {
    if (gift) setDelivery({ member, gift: { ...gift, ...result } })
    if (result.wishesAt) window.dispatchEvent(new Event('forever:winter-wishes'))
  } }
}

export function useAsset(id: string, assets?: Assets, thumbnail = false) {
  return useAttachment({ mediaId: id || undefined, pendingBlob: assets?.get(id) }, true, thumbnail)
}
