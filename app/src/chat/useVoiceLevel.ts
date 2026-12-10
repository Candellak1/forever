import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Один общий AudioContext для анализа голоса: анализаторы ничего не воспроизводят,
// они только измеряют громкость дорожки. Звук собеседника играет элемент <audio>.
let shared: AudioContext | undefined
function context() {
  if (typeof window === 'undefined' || !window.AudioContext) return undefined
  shared ??= new AudioContext()
  if (shared.state === 'suspended') void shared.resume().catch(() => undefined)
  return shared
}

const ON = 0.06
const OFF = 0.035
const HOLD = 380

/**
 * Следит за громкостью голосовой дорожки потока.
 * `onLevel` получает сглаженный уровень 0…1 примерно 30 раз в секунду (без перерисовок React),
 * а `speaking` меняется только при начале и конце речи.
 */
export function useVoiceLevel(stream: MediaStream | undefined, enabled = true, onLevel?: (level: number) => void) {
  const [speaking, setSpeaking] = useState(false)
  const levelCallback = useRef(onLevel)
  useLayoutEffect(() => { levelCallback.current = onLevel })

  useEffect(() => {
    if (!stream || !enabled) {
      levelCallback.current?.(0)
      return
    }
    let source: MediaStreamAudioSourceNode | undefined
    let analyser: AnalyserNode | undefined
    let trackId = ''
    let timer = 0
    let smooth = 0
    let lastLoud = 0
    let talking = false
    const samples = new Uint8Array(512)

    const attach = () => {
      const track = stream.getAudioTracks().find(item => item.readyState === 'live')
      if (!track || track.id === trackId) return
      const audio = context()
      if (!audio) return
      source?.disconnect()
      trackId = track.id
      analyser = audio.createAnalyser()
      analyser.fftSize = samples.length
      analyser.smoothingTimeConstant = 0.3
      source = audio.createMediaStreamSource(new MediaStream([track]))
      source.connect(analyser)
    }

    const measure = () => {
      if (!analyser) attach()
      if (!analyser) return
      if (shared?.state === 'suspended') void shared.resume().catch(() => undefined)
      analyser.getByteTimeDomainData(samples)
      let sum = 0
      for (const sample of samples) {
        const value = (sample - 128) / 128
        sum += value * value
      }
      const rms = Math.sqrt(sum / samples.length)
      smooth = rms > smooth ? smooth * 0.45 + rms * 0.55 : smooth * 0.82 + rms * 0.18
      levelCallback.current?.(Math.min(1, smooth * 6))
      const now = performance.now()
      if (smooth > ON) lastLoud = now
      const next = smooth > ON || (talking && (smooth > OFF || now - lastLoud < HOLD))
      if (next !== talking) {
        talking = next
        setSpeaking(next)
      }
    }

    attach()
    stream.addEventListener('addtrack', attach)
    timer = window.setInterval(measure, 33)
    return () => {
      window.clearInterval(timer)
      stream.removeEventListener('addtrack', attach)
      source?.disconnect()
      setSpeaking(false)
      levelCallback.current?.(0)
    }
  }, [stream, enabled])

  return Boolean(stream && enabled && speaking)
}
