import { useEffect, useRef, useState } from 'react'
import { voiceMime } from '../chat/voiceMime'

type Take = { recorder?: MediaRecorder; stream?: MediaStream; timer?: number }

function release(take: Take) {
  window.clearInterval(take.timer)
  if (take.recorder && take.recorder.state !== 'inactive') take.recorder.stop()
  take.stream?.getTracks().forEach(track => track.stop())
}

// A private draft. No recording indicator in chat, no upload until confirmed.
export function useVoiceDraft(onReady: (blob: Blob) => void, onError: (message: string) => void) {
  const active = useRef<Take | null>(null)
  const [seconds, setSeconds] = useState<number | null>(null)
  useEffect(() => () => {
    const take = active.current
    active.current = null
    if (take) release(take)
  }, [])

  const cancel = () => {
    const take = active.current
    active.current = null
    if (take) release(take)
    setSeconds(null)
  }
  const start = async () => {
    if (active.current) return
    const type = voiceMime()
    if (!type || !navigator.mediaDevices?.getUserMedia) return onError('Запись недоступна в этом браузере.')
    onError('')
    const take: Take = {}
    active.current = take
    setSeconds(-1)
    const fail = () => {
      if (active.current !== take) return
      cancel()
      onError('Не удалось записать голосовое. Проверь доступ к микрофону.')
    }
    try {
      take.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (active.current !== take) return release(take)
      const recorder = new MediaRecorder(take.stream, { mimeType: type })
      take.recorder = recorder
      const chunks: Blob[] = []
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recorder.onerror = fail
      recorder.onstop = () => {
        if (active.current !== take) return
        cancel()
        const blob = new Blob(chunks, { type: (recorder.mimeType || type).split(';')[0] })
        if (blob.size > 25 * 1024 * 1024) onError('Запись больше 25 МБ. Попробуй записать покороче.')
        else if (blob.size) onReady(blob)
        else onError('Запись пустая. Попробуй ещё раз.')
      }
      recorder.start(500)
      const started = Date.now()
      setSeconds(0)
      take.timer = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - started) / 1000)
        setSeconds(elapsed)
        if (elapsed >= 300) release(take)
      }, 500)
    } catch { fail() }
  }
  return { seconds, start, cancel, stop: () => { if (active.current?.recorder) release(active.current) } }
}
