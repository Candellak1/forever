import { useVoicePlayback } from './useVoicePlayback'
import { voiceMime } from './voiceMime'
import { buzz } from '../app/haptics'
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { markHeard, signalRecording, useChat, type ChatMsg } from '../data/chat'
import { markSeen, useSeen } from '../data/seen'
import { Icon } from '../ui/Icons'
import { useAttachment } from './useAttachment'
import { announcePlayback, PlaybackBar, PLAYBACK_START } from './PlaybackBar'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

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
  duration?: number
  audio?: AudioContext
  analyser?: AnalyserNode
  levels: number[]
}

const fmtTenths = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')},${Math.floor((s * 10) % 10)}`
const CANCEL_AT = 110
const LOCK_AT = 70

export function VoiceButton({ onStart, onSend, onError }: VoiceProps) {
  const [mode, setMode] = useState<'idle' | 'held' | 'locked' | 'finishing'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [live, setLive] = useState<number[]>([])
  const [drag, setDrag] = useState({ x: 0, y: 0 })
  const [paused, setPaused] = useState(false)
  const suppressClick = useRef(false)
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null)
  const session = useRef<VoiceSession | null>(null)
  const pausedFor = useRef(0)
  const pausedAt = useRef(0)

  const recorded = () => {
    const started = session.current?.started
    if (started === undefined) return 0
    const now = pausedAt.current || performance.now()
    return (now - started - pausedFor.current) / 1000
  }

  function finish(outcome: 'send' | 'cancel', animate = outcome === 'cancel') {
    const current = session.current
    if (!current || current.outcome) return
    if (!current.recorder) outcome = 'cancel'
    current.outcome = outcome
    current.duration = recorded()
    gesture.current = null
    setDrag({ x: 0, y: 0 })
    setPaused(false)
    void current.audio?.close().catch(() => undefined)
    signalRecording('voice', false)
    if (outcome === 'cancel') {
      session.current = null
      if (current.recorder && current.recorder.state !== 'inactive') current.recorder.stop()
      current.stream?.getTracks().forEach(track => track.stop())
      setMode('idle')
      if (animate) buzz(25)
    } else {
      setMode('finishing')
      if (current.recorder && current.recorder.state !== 'inactive') current.recorder.stop()
    }
  }

  useEffect(() => {
    const hide = () => { if (document.hidden) finish('cancel', false) }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      const current = session.current
      session.current = null
      if (current?.recorder && current.recorder.state !== 'inactive') current.recorder.stop()
      current?.stream?.getTracks().forEach(track => track.stop())
      if (current) signalRecording('voice', false)
    }
  }, [])

  useEffect(() => {
    if (mode !== 'held' && mode !== 'locked') return
    const timer = window.setInterval(() => {
      if (session.current?.started === undefined || pausedAt.current) return
      setElapsed(recorded())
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

  function togglePause() {
    const recorder = session.current?.recorder
    if (!recorder) return
    if (recorder.state === 'recording') {
      recorder.pause()
      pausedAt.current = performance.now()
      setPaused(true)
    } else if (recorder.state === 'paused') {
      pausedFor.current += performance.now() - pausedAt.current
      pausedAt.current = 0
      recorder.resume()
      setPaused(false)
    }
  }

  async function begin(locked: boolean) {
    if (session.current) return
    const current: VoiceSession = { locked, levels: [] }
    session.current = current
    pausedFor.current = 0
    pausedAt.current = 0
    setElapsed(0)
    setLive([])
    setPaused(false)
    setMode(locked ? 'locked' : 'held')
    buzz(12)
    onStart()
    const fail = () => {
      if (session.current !== current) return
      finish('cancel', false)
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
      const mimeType = voiceMime()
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
        if (blob.size) onSend(blob, current.duration ?? 0, encodeWave(current.levels))
      }
      recorder.start(250)
      current.started = performance.now()
      signalRecording('voice', true)
    } catch { fail() }
  }

  const level = live.length ? Math.min(1, live[live.length - 1] * 5) : 0
  const recording = mode === 'held' || mode === 'locked'
  const cancelProgress = Math.min(1, -drag.x / CANCEL_AT)
  const lockProgress = Math.min(1, -drag.y / LOCK_AT)

  return <>
    {recording && <div className={`hold-voice ${mode}`} aria-label="Запись голосового">
      <span className={`rec-dot ${paused ? 'paused' : ''}`} aria-hidden />
      <span className="rec-time">{fmtTenths(elapsed)}</span>
      {mode === 'held' ? (
        <span className="rec-slide" style={{ transform: `translateX(${drag.x * 0.6}px)`, opacity: 1 - cancelProgress * 0.9 }}>
          ‹ Влево — отмена
        </span>
      ) : (
        <>
          <span className="rec-wave" aria-hidden>
            {Array.from({ length: 22 }, (_, i) => {
              const v = live[live.length - 22 + i]
              return <i key={i} style={{ height: v === undefined ? 3 : 3 + Math.min(1, v * 5) * 20 }} />
            })}
          </span>
          <button className="rec-cancel-btn" onClick={() => finish('cancel')}>Отмена</button>
        </>
      )}
      <motion.span
        className={`rec-lock ${mode}`}
        aria-hidden={mode === 'held'}
        initial={{ opacity: 0, y: 12, scale: 0.8 }}
        animate={{ opacity: 1, y: mode === 'held' ? drag.y * 0.5 : 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      >
        {mode === 'held' ? (
          <>
            <svg width="18" height="20" viewBox="0 0 18 20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
              <rect x="3" y="9" width="12" height="9" rx="2.5" fill="currentColor" stroke="none" />
              <path d={`M5.5 9V6.5a3.5 3.5 0 0 1 7 0V${9 - lockProgress * 3}`} />
            </svg>
            <span className="rec-lock-arrow">⌃</span>
          </>
        ) : (
          <button aria-label={paused ? 'Продолжить запись' : 'Пауза'} onClick={togglePause}>
            {paused ? <Icon name="mic" size={20} /> : <span className="pause-bars" />}
          </button>
        )}
      </motion.span>
    </div>}
    <button className={`round-btn voice-gesture ${recording ? 'recording' : ''}`} type="button" disabled={mode === 'finishing'}
      aria-label={mode === 'locked' ? 'Отправить голосовое' : 'Записать голосовое'}
      onContextMenu={event => event.preventDefault()}
      onPointerDown={event => {
        if (event.button !== 0) return
        suppressClick.current = false
        if (mode !== 'idle') return
        event.currentTarget.setPointerCapture(event.pointerId)
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
        void begin(false)
      }}
      onPointerMove={event => {
        const start = gesture.current
        const current = session.current
        if (!start || start.id !== event.pointerId || !current || current.locked) return
        const left = Math.max(0, start.x - event.clientX)
        const up = Math.max(0, start.y - event.clientY)
        // Тянем в одну сторону: влево — отмена, вверх — закрепить.
        const next = left > up ? { x: -Math.min(left, CANCEL_AT + 30), y: 0 } : { x: 0, y: -Math.min(up, LOCK_AT + 20) }
        setDrag(next)
        if (left >= CANCEL_AT && left > up) finish('cancel')
        else if (up >= LOCK_AT) {
          suppressClick.current = true
          current.locked = true
          buzz(15)
          setDrag({ x: 0, y: 0 })
          setMode('locked')
        }
      }}
      onPointerUp={event => {
        if (gesture.current?.id !== event.pointerId) return
        gesture.current = null
        setDrag({ x: 0, y: 0 })
        const current = session.current
        if (!current?.locked) finish(current?.recorder ? 'send' : 'cancel', false)
      }}
      onLostPointerCapture={() => { if (gesture.current && !session.current?.locked) finish('cancel', false) }}
      onPointerCancel={() => { if (!session.current?.locked) finish('cancel', false) }}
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
      {recording && (
        <motion.span
          className="rec-orb"
          aria-hidden
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1, x: drag.x, y: drag.y }}
          transition={{ type: 'spring', stiffness: 520, damping: 32 }}
        >
          <span className="rec-orb-glow" style={{ transform: `scale(${1 + level * 0.45})` }} />
          <span className="rec-orb-core">
            {mode === 'locked' ? (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2Z" /></svg>
            ) : (
              <Icon name="mic" size={26} />
            )}
          </span>
        </motion.span>
      )}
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

function Player({ src, enabled, duration, seed, wave, unheard, sender, createdAt, onPlay, retry }: {
  src?: string
  enabled: boolean
  duration: number
  seed: string
  wave?: string
  unheard: boolean
  sender: string
  createdAt: number
  onPlay: () => void
  retry: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [header, setHeader] = useState<Element | null>(null)
  const [pos, setPos] = useState(0)
  const [rate, setRate] = useState(savedRate)
  const audio = useRef<HTMLAudioElement>(null)
  const { status, toggle, playbackError } = useVoicePlayback(audio, src, rate)
  const [loaded, setLoaded] = useState(0)
  const heights = useMemo(() => enabled ? (wave ? decodeWave(wave) : bars(seed)) : [], [enabled, wave, seed])
  const total = duration || loaded
  const progress = total ? Math.min(1, pos / total) : 0

  useEffect(() => {
    if (!header) return
    const switchPlayer = (event: Event) => {
      if ((event as CustomEvent<HTMLMediaElement>).detail === audio.current) return
      audio.current?.pause()
      setHeader(null)
    }
    window.addEventListener(PLAYBACK_START, switchPlayer)
    return () => window.removeEventListener(PLAYBACK_START, switchPlayer)
  }, [header])

  const cycleRate = () => {
    const next = rates[(rates.indexOf(rate) + 1) % rates.length]
    setRate(next)
    if (audio.current) audio.current.playbackRate = next
    try { localStorage.setItem(RATE_KEY, String(next)) } catch { /* скорость вернётся к 1× */ }
  }
  const close = () => {
    const player = audio.current
    if (player) {
      player.pause()
      player.currentTime = 0
    }
    setHeader(null)
    setPos(0)
  }

  const seekTo = (clientX: number) => {
    const a = audio.current
    const box = track.current?.getBoundingClientRect()
    if (!a || !box || !total) return
    const t = Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * total
    a.currentTime = t
    setPos(t)
  }

  if (status === 'failed') return <button type="button" className="attachment-inline" onClick={retry}>Не удалось воспроизвести · Повторить</button>
  return (
    <div className={`voice ${playing ? 'playing' : ''}`} data-keep-row={header ? "voice" : undefined} ref={root} data-unheard={unheard}>
      <button
        className="voice-play"
        aria-label={playing ? 'Пауза' : 'Воспроизвести голосовое'}
        disabled={!src || status === 'converting'}
        onClick={(e) => {
          e.stopPropagation()
          toggle()
        }}
      >
        {playing ? <span className="pause-bars" /> : <Icon name="play" size={18} fill="currentColor" />}
      </button>
      {status !== 'idle' ? (
        <small className="voice-hint" role="status">{status === 'converting' ? 'Готовим звук…' : 'Нажми ещё раз'}</small>
      ) : <div
        className="wave"
        ref={track}
        role="slider"
        aria-label="Перемотка"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(pos)}
        tabIndex={src ? 0 : -1}
        onClick={(e) => {
          // Нажатие перематывает; протяжка по пузырьку остаётся для ответа свайпом.
          if (!src) return
          e.stopPropagation()
          seekTo(e.clientX)
        }}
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
      </div>}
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
                cycleRate()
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
          onPlaying={event => {
            announcePlayback(event.currentTarget)
            setHeader(root.current?.closest('.chat-shell')?.querySelector('.chat-head') ?? null)
            setPlaying(true)
            onPlay()
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false)
            setPos(0)
            setHeader(null)
            playNextUnheard(root.current)
          }}
          onError={() => { setHeader(null); setPlaying(false); playbackError() }}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        />
      )}
      {header && <PlaybackBar header={header} label="Голосовое сообщение" sender={sender} createdAt={createdAt} closeLabel="Закрыть прослушивание"
        playing={playing} rate={rate} media={audio} duration={total} onToggle={toggle} onRate={cycleRate} onClose={close} />}
    </div>
  )
}

export function VoiceBubble({ m, enabled = true, onVoice }: { m: ChatMsg; enabled?: boolean; onVoice?: (id: string) => void }) {
  const { src, local, failed, retry } = useAttachment(m, enabled)
  const [attempt, setAttempt] = useState(0)
  const { me, partner } = useChat()
  const heard = useSeen(m.id)
  const mine = m.author === me.id
  if (failed) return <button type="button" className="attachment-inline" onClick={retry}>Голосовое недоступно · Повторить</button>
  return <Player key={local ? attempt : src} retry={local ? () => setAttempt(n => n + 1) : retry} enabled={enabled} src={src} duration={m.duration ?? 0} seed={m.id} wave={m.wave}
    sender={mine ? me.name : partner.name} createdAt={m.createdAt} unheard={!heard && !mine && Boolean(m.mediaId)} onPlay={() => {
    onVoice?.(m.id)
    markSeen(m.id)
    markHeard(m.id)
  }} />
}
