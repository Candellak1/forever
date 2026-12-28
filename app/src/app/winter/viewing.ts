import { useEffect, useState } from 'react'
import { mediaBlob } from '../../data/chat'
import type { Assets, Gift, Shot } from './model'

// Private files are served no-store. Only keep the next pair of shots warm
// during this viewing, separately from the editor's unsaved attachments.
export function useAlbumBuffer(gift: Gift, assets: Assets | undefined, startWithTree: boolean) {
  const [buffer] = useState(() => new Map(assets))
  const [next, warm] = useState<Shot | undefined>(() => startWithTree ? gift.album[0] : undefined)
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (!next || connection?.saveData) return
    const index = gift.album.indexOf(next)
    if (index < 0) return
    const shots = gift.album.slice(index, index + (gift.album[index + 1]?.paired ? 2 : 1))
    const controller = new AbortController()
    async function prepare() {
      for (const { mediaId } of shots) {
        if (buffer.has(mediaId)) continue
        const blob = await mediaBlob(mediaId, controller.signal)
        if (controller.signal.aborted) return
        if (blob) buffer.set(mediaId, blob)
      }
    }
    const timer = window.setTimeout(() => void prepare().catch(() => {
      // The visible page owns its normal retry control.
    }), 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
      for (const { mediaId } of shots) if (!assets?.has(mediaId)) buffer.delete(mediaId)
    }
  }, [assets, buffer, gift.album, next])
  return { buffer, warm }
}

// A long letter or a pause to watch the lights shouldn't put the screen to sleep.
export function useScreenAwake(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined
    let version = 0
    const refresh = async () => {
      const current = ++version
      if (document.hidden) {
        await lock?.release()
        lock = undefined
        return
      }
      const next = await navigator.wakeLock.request('screen')
      if (current !== version) await next.release()
      else lock = next
    }
    const update = () => { void refresh().catch(() => {}) }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      version++
      void lock?.release().catch(() => {})
    }
  }, [enabled])
}
