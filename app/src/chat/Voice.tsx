import { useEffect, useMemo, useRef, useState } from 'react'
import { signalRecording, type ChatMsg } from '../data/chat'
import { Icon } from '../ui/Icons'
import { useAttachment } from './useAttachment'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function pickMime() {
  const options = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']
  return options.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t))
}

type VoiceProps = { onStart: () => void; onSend: (blob: Blob, duration: number) => void; onError: (text: string) => void }

type VoiceSession = {
  stream?: MediaStream
  recorder?: MediaRecorder
  started?: number
  outcome?: 'send' | 'cancel'
  locked?: boolean
}

export function VoiceButton({ onStart, onSend, onError }: VoiceProps) {
  const [mode, setMode] = useState<'idle' | 'held' | 'locked' | 'finishing'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const suppressClick = useRef(false)
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null)
  const session = useRef<VoiceSession | null>(null)

  function finish(outcome: 'send' | 'cancel') {
    const current = session.current
    if (!current || current.outcome) return
    if (!current.recorder) outcome = 'cancel'
    current.outcome = outcome
    gesture.current = null
    signalRecording('voice', false)
    if (outcome === 'cancel') {
      session.current = null
      if (current.recorder?.state === 'recording') current.recorder.stop()
      current.stream?.getTracks().forEach(track => track.stop())
      setMode('idle')
    } else {
      setMode('finishing')
      if (current.recorder?.state === 'recording') current.recorder.stop()
    }
  }

  useEffect(() => {
    const hide = () => { if (document.hidden) finish('cancel') }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      const current = session.current
      session.current = null
      if (current?.recorder?.state === 'recording') current.recorder.stop()
      current?.stream?.getTracks().forEach(track => track.stop())
      if (current) signalRecording('voice', false)
    }
  }, [])

  useEffect(() => {
    if (mode !== 'held' && mode !== 'locked') return
    const timer = window.setInterval(() => {
      const started = session.current?.started
      if (started === undefined) return
      const seconds = (performance.now() - started) / 1000
      setElapsed(seconds)
    }, 100)
    return () => window.clearInterval(timer)
  }, [mode])

  async function begin(locked: boolean) {
    if (session.current) return
    const current: VoiceSession = { locked }
    session.current = current
    setElapsed(0)
    setMode(locked ? 'locked' : 'held')
    onStart()
    const fail = () => {
      if (session.current !== current) return
      finish('cancel')
      onError('Не удалось записать голосовое. Проверь доступ к микрофону.')
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      if (session.current !== current || current.outcome) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      current.stream = stream
      const mimeType = pickMime()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      current.recorder = recorder
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recorder.onerror = fail
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop())
        if (session.current !== current) return
        session.current = null
        setMode('idle')
        if (current.outcome !== 'send') {
          signalRecording('voice', false)
          return
        }
        const blob = new Blob(chunks, { type: (recorder.mimeType || chunks[0]?.type || 'audio/webm').split(';')[0] })
        if (blob.size) onSend(blob, (performance.now() - (current.started ?? performance.now())) / 1000)
      }
      recorder.start(250)
      current.started = performance.now()
      signalRecording('voice', true)
    } catch { fail() }
  }

  return <>
    {mode !== 'idle' && <div className="hold-voice" aria-label="Запись голосового">
      <span className="rec-dot" aria-hidden />
      <span className="rec-time">{fmt(elapsed)}</span>
      {mode === 'held' ? <span>← Отмена</span> : <button onClick={() => finish('cancel')}>Удалить</button>}
      {mode === 'held' && <span className="voice-lock">↑ Закрепить</span>}
    </div>}
    <button className="round-btn voice-gesture" type="button" disabled={mode === 'finishing'}
      aria-label={mode === 'locked' ? 'Отправить голосовое' : 'Записать голосовое'}
      onContextMenu={event => event.preventDefault()}
      onPointerDown={event => {
        if (event.button !== 0) return
        suppressClick.current = false
        if (mode !== 'idle') return
        event.currentTarget.setPointerCapture(event.pointerId)
        suppressClick.current = false
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        void begin(false)
      }}
      onPointerMove={event => {
        const start = gesture.current
        const current = session.current
        if (!start || start.id !== event.pointerId || !current || current.locked) return
        const left = start.x - event.clientX
        const up = start.y - event.clientY
        if (left > 65 && left > up) finish('cancel')
        else if (up > 60) {
          suppressClick.current = true
          current.locked = true
          setMode('locked')
        }
      }}
      onPointerUp={event => {
        if (gesture.current?.id !== event.pointerId) return
        gesture.current = null
        const current = session.current
        if (!current?.locked) finish(current?.recorder ? 'send' : 'cancel')
      }}
      onLostPointerCapture={() => { if (gesture.current && !session.current?.locked) finish('cancel') }}
      onPointerCancel={() => { if (!session.current?.locked) finish('cancel') }}
      onClick={event => {
        if (event.detail !== 0 && suppressClick.current) {
          suppressClick.current = false
          return
        }
        if (mode === 'locked') {
          finish('send')
        } else if (event.detail === 0 && mode === 'idle') void begin(true)
      }}>
      <Icon name={mode === 'locked' ? 'send' : 'mic'} />
    </button>
  </>
}

function bars(seed: string) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return Array.from({ length: 30 }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0
    return 4 + ((h >>> 8) % 16) + (i > 2 && i < 27 ? 2 : 0)
  })
}

function Player({ src, duration, seed }: { src?: string; duration: number; seed: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const wave = useMemo(() => bars(seed), [seed])
  const total = duration || audio.current?.duration || 0
  const progress = total ? pos / total : 0
  return (
    <div className="voice">
      <button
        className="voice-play"
        aria-label={playing ? 'Пауза' : 'Воспроизвести голосовое'}
        disabled={!src}
        onClick={(e) => {
          e.stopPropagation()
          const a = audio.current
          if (!a) return
          if (a.paused) void a.play()
          else a.pause()
        }}
      >
        {playing ? <span className="pause-bars" /> : <Icon name="play" size={18} fill="currentColor" />}
      </button>
      <div className="wave" aria-hidden>
        {wave.map((h, i) => (
          <i key={i} style={{ height: h, opacity: i / wave.length < progress ? 1 : 0.4 }} />
        ))}
      </div>
      <span className="voice-time">{fmt(playing || pos ? pos : total)}</span>
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => (setPlaying(false), setPos(0))}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        />
      )}
    </div>
  )
}

export function VoiceBubble({ m }: { m: ChatMsg }) {
  const { src, failed, retry } = useAttachment(m)
  if (failed) return <button type="button" className="attachment-inline" onClick={retry}>Голосовое недоступно · Повторить</button>
  return <Player src={src} duration={m.duration ?? 0} seed={m.id} />
}
