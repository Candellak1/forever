import { useEffect, useRef, useState, type RefObject } from 'react'
import { PLAYBACK_START } from './PlaybackBar'

// The Player is keyed by its original object URL. Switching rows or leaving
// chat must stop pending conversion and release any temporary WAV.
export function useVoicePlayback(audio: RefObject<HTMLAudioElement | null>, src: string | undefined, rate: number) {
  const recovery = useRef<AbortController | null>(null)
  const requested = useRef(false)
  const [status, setStatus] = useState<'idle' | 'converting' | 'blocked' | 'failed'>('idle')

  useEffect(() => () => recovery.current?.abort(), [])

  // Don't steal playback back if another clip started during conversion.
  useEffect(() => {
    if (status !== 'converting') return
    const stop = () => { requested.current = false }
    window.addEventListener(PLAYBACK_START, stop)
    return () => window.removeEventListener(PLAYBACK_START, stop)
  }, [status])

  function fail() {
    requested.current = false
    setStatus('failed')
  }

  async function recover(player: HTMLAudioElement) {
    if (!src || !requested.current || audio.current !== player || recovery.current) return
    const controller = new AbortController()
    recovery.current = controller
    const { signal } = controller
    setStatus('converting')
    try {
      const response = await fetch(src, { signal })
      if (!response.ok) return fail()
      const blob = await response.blob()
      if (signal.aborted) return
      const worker = new Worker(new URL('./voiceDecode.worker.ts', import.meta.url), { type: 'module' })
      const timeout = window.setTimeout(() => { controller.abort(); fail() }, 30000)
      const stop = () => { worker.terminate(); clearTimeout(timeout) }
      signal.addEventListener('abort', stop, { once: true })
      worker.onerror = () => { stop(); fail() }
      worker.onmessage = ({ data }: MessageEvent<Blob | null>) => {
        stop()
        if (signal.aborted || audio.current !== player) return
        if (!data) return fail()
        const url = URL.createObjectURL(data)
        signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
        player.src = url
        setStatus('idle')
        if (requested.current) start(player)
      }
      worker.postMessage(blob)
    } catch {
      if (!signal.aborted) fail()
    }
  }

  function start(player: HTMLAudioElement) {
    requested.current = true
    if (player.error && player.src === src) return void recover(player)
    player.playbackRate = rate
    void player.play().catch(error => {
      if (audio.current !== player || error.name === 'AbortError') return
      if (error.name === 'NotAllowedError') {
        requested.current = false
        setStatus('blocked')
      } else if (player.src === src) void recover(player)
      else fail()
    })
  }

  function toggle() {
    const player = audio.current
    if (!player || status === 'converting') return
    if (!player.paused) {
      requested.current = false
      return player.pause()
    }
    setStatus('idle')
    start(player)
  }

  function playbackError() {
    const player = audio.current
    if (!player || !requested.current) return
    if (player.src === src) void recover(player)
    else fail()
  }

  return { status, toggle, playbackError }
}
