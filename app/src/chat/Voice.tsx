import { useEffect, useMemo, useRef, useState } from 'react'
import { markHeard, signalRecording, useChat, type ChatMsg } from '../data/chat'
import { currentPrefs } from '../app/prefs'
import { markSeen, useSeen } from '../data/seen'
import { Icon } from '../ui/Icons'
import { useAttachment } from './useAttachment'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function pickMime() {
  const options = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']
  return options.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t))
}

type VoiceProps = { onStart: () => void; onSend: (blob: Blob, duration: number, wave?: string) => void; onError: (text: string) => void }

const WAVE_CHARS = '0123456789abcdefghijklmnopqrstuv'
const BARS = 40

// Сжимает громкость записи в BARS столбиков и кодирует их строкой для сообщения.
function encodeWave(levels: number[]) {
  if (levels.length < 2) return undefined
  const peak = Math.max(...levels, 0.02)
  const out: number[] = []
  for (let i = 0; i < BARS; i++) {
    const from = Math.floor((i / BARS) * levels.length)
    const to = Math.max(from + 1, Math.floor(((i + 1) / BARS) * levels.length))
    out.push(Math.max(...levels.slice(from, to)))
  }
  return out.map((v) => WAVE_CHARS[Math.min(31, Math.round(Math.sqrt(v / peak) * 31))]).join('')
}
function decodeWave(wave: string) {
  return Array.from(wave, (c) => 4 + (Math.max(0, WAVE_CHARS.indexOf(c)) / 31) * 22)
}

type VoiceSession = {
  stream?: MediaStream
  recorder?: MediaRecorder
  started?: number
  outcome?: 'send' | 'cancel'
  locked?: boolean
  audio?: AudioContext
  analyser?: AnalyserNode
  levels: number[]
}

export function VoiceButton({ onStart, onSend, onError }: VoiceProps) {
  const [mode, setMode] = useState<'idle' | 'held' | 'locked' | 'finishing'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [live, setLive] = useState<number[]>([])
  const suppressClick = useRef(false)
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null)
  const session = useRef<VoiceSession | null>(null)

  function finish(outcome: 'send' | 'cancel') {
    const current = session.current
    if (!current || current.outcome) return
    if (!current.recorder) outcome = 'cancel'
    current.outcome = outcome
    gesture.current = null
    void current.audio?.close().catch(() => undefined)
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
      const analyser = session.current?.analyser
      if (analyser) {
        const data = new Uint8Array(analyser.fftSize)
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const v of data) sum += ((v - 128) / 128) ** 2
        const level = Math.sqrt(sum / data.length)
        session.current!.levels.push(level)
        setLive((list) => [...list.slice(-27), level])
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [mode])

  async function begin(locked: boolean) {
    if (session.current) return
    const current: VoiceSession = { locked, levels: [] }
    session.current = current
    setElapsed(0)
    setLive([])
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
      try {
        const audio = new AudioContext()
        const analyser = audio.createAnalyser()
        analyser.fftSize = 1024
        audio.createMediaStreamSource(stream).connect(analyser)
        current.audio = audio
        current.analyser = analyser
      } catch {
        /* без живой волны запись всё равно идёт */
      }
      const mimeType = pickMime()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      current.recorder = recorder
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recorder.onerror = fail
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop())
        void current.audio?.close().catch(() => undefined)
        if (session.current !== current) return
        session.current = null
        setMode('idle')
        if (current.outcome !== 'send') {
          signalRecording('voice', false)
          return
        }
        const blob = new Blob(chunks, { type: (recorder.mimeType || chunks[0]?.type || 'audio/webm').split(';')[0] })
        if (blob.size) onSend(blob, (performance.now() - (current.started ?? performance.now())) / 1000, encodeWave(current.levels))
      }
      recorder.start(250)
      current.started = performance.now()
      signalRecording('voice', true)
    } catch { fail() }
  }

  return <>
    {mode !== 'idle' && <div className={`hold-voice ${mode}`} aria-label="Запись голосового">
      <span className="rec-dot" aria-hidden />
      <span className="rec-time">{fmt(elapsed)}</span>
      <span className="rec-wave" aria-hidden>
        {Array.from({ length: 28 }, (_, i) => {
          const v = live[live.length - 28 + i]
          return <i key={i} style={{ height: v === undefined ? 3 : 3 + Math.min(1, v * 5) * 22 }} />
        })}
      </span>
      {mode === 'held' ? <span className="rec-cancel"><span aria-hidden>‹</span> Отмена</span> : <button onClick={() => finish('cancel')}>Удалить</button>}
      {mode === 'held' && <span className="voice-lock" aria-hidden><svg width="14" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="2" y="7" width="10" height="8" rx="2"/><path d="M4.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>↑</span>}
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
  return Array.from({ length: BARS }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0
    return 4 + ((h >>> 8) % 16) + (i > 2 && i < BARS - 3 ? 2 : 0)
  })
}

const RATE_KEY = 'forever.voice.rate'
const rates = [1, 1.5, 2]
function savedRate() {
  try {
    const r = Number(localStorage.getItem(RATE_KEY))
    return rates.includes(r) ? r : 1
  } catch {
    return 1
  }
}

// Следующее непрослушанное голосовое ниже по переписке включается само.
function playNextUnheard(from: HTMLElement | null) {
  if (!from) return
  const all = [...document.querySelectorAll<HTMLElement>('.voice[data-unheard="true"]')]
  const next = all.find((el) => from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
  next?.querySelector<HTMLButtonElement>('.voice-play')?.click()
}

function Player({ src, duration, seed, wave, unheard, onPlay }: { src?: string; duration: number; seed: string; wave?: string; unheard: boolean; onPlay: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [rate, setRate] = useState(savedRate)
  const [loaded, setLoaded] = useState(0)
  const heights = useMemo(() => (wave ? decodeWave(wave) : bars(seed)), [wave, seed])
  const total = duration || loaded
  const progress = total ? Math.min(1, pos / total) : 0

  const seekTo = (clientX: number) => {
    const a = audio.current
    const box = track.current?.getBoundingClientRect()
    if (!a || !box || !total) return
    const t = Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * total
    a.currentTime = t
    setPos(t)
  }

  return (
    <div className={`voice ${playing ? 'playing' : ''}`} ref={root} data-unheard={unheard}>
      <button
        className="voice-play"
        aria-label={playing ? 'Пауза' : 'Воспроизвести голосовое'}
        disabled={!src}
        onClick={(e) => {
          e.stopPropagation()
          const a = audio.current
          if (!a) return
          if (a.paused) {
            document.querySelectorAll<HTMLAudioElement>('.voice audio').forEach((other) => other !== a && other.pause())
            a.playbackRate = rate
            void a.play()
          } else a.pause()
        }}
      >
        {playing ? <span className="pause-bars" /> : <Icon name="play" size={18} fill="currentColor" />}
      </button>
      <div
        className="wave"
        ref={track}
        role="slider"
        aria-label="Перемотка"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(pos)}
        tabIndex={src ? 0 : -1}
        onPointerDown={(e) => {
          if (!src) return
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          seekTo(e.clientX)
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seekTo(e.clientX)}
        onKeyDown={(e) => {
          const a = audio.current
          if (!a || !total) return
          if (e.key === 'ArrowRight') a.currentTime = Math.min(total, a.currentTime + 2)
          if (e.key === 'ArrowLeft') a.currentTime = Math.max(0, a.currentTime - 2)
        }}
      >
        {heights.map((h, i) => (
          <i key={i} className={i / heights.length < progress ? 'on' : ''} style={{ height: h }} />
        ))}
      </div>
      <span className="voice-side">
        <span className="voice-time">{fmt(playing || pos ? pos : total)}</span>
        {unheard ? (
          <span className="voice-unheard" aria-label="Не прослушано" />
        ) : (
          (playing || pos > 0) && (
            <button
              className="voice-rate"
              aria-label={`Скорость ${rate}×`}
              onClick={(e) => {
                e.stopPropagation()
                const next = rates[(rates.indexOf(rate) + 1) % rates.length]
                setRate(next)
                if (audio.current) audio.current.playbackRate = next
                try {
                  localStorage.setItem(RATE_KEY, String(next))
                } catch {
                  /* скорость вернётся к 1× */
                }
              }}
            >
              {String(rate).replace('.', ',')}×
            </button>
          )
        )}
      </span>
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLoaded(e.currentTarget.duration)}
          onPlay={() => {
            setPlaying(true)
            onPlay()
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false)
            setPos(0)
            playNextUnheard(root.current)
          }}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        />
      )}
    </div>
  )
}

export function VoiceBubble({ m }: { m: ChatMsg }) {
  const { src, failed, retry } = useAttachment(m)
  const meId = useChat().me.id
  const heard = useSeen(m.id)
  if (failed) return <button type="button" className="attachment-inline" onClick={retry}>Голосовое недоступно · Повторить</button>
  return <Player src={src} duration={m.duration ?? 0} seed={m.id} wave={m.wave} unheard={!heard && m.author !== meId && Boolean(m.mediaId)} onPlay={() => {
    markSeen(m.id)
    if (currentPrefs().heard) markHeard(m.id)
  }} />
}
