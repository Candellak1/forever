import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { signalTyping, type ChatMsg } from '../data/chat'
import { Icon } from '../ui/Icons'
import { useAttachment, useObjectUrl } from './useAttachment'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function pickMime() {
  const options = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']
  return options.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t))
}

// Запись голосового: явная кнопка, живая волна, таймер. «Стоп» → прослушать, удалить или отправить.
export function VoiceComposer({ onCancel, onSend, onError }: { onCancel: () => void; onSend: (blob: Blob, duration: number) => void; onError: (text: string) => void }) {
  const [phase, setPhase] = useState<'rec' | 'review'>('rec')
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>(Array(28).fill(3))
  const [blob, setBlob] = useState<Blob | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const started = useRef(0)
  const chunks = useRef<Blob[]>([])
  const sendAfterStop = useRef(false)

  useEffect(() => {
    let raf = 0
    let ctx: AudioContext | undefined
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        onError('Микрофон работает только по защищённой ссылке (https)')
        return
      }
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      } catch {
        onError('Нет доступа к микрофону. Разреши его в настройках браузера — текст по-прежнему можно отправлять.')
        return
      }
      const mime = pickMime()
      const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined)
      rec.current = r
      chunks.current = []
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
      r.onstop = () => {
        const b = new Blob(chunks.current, { type: (r.mimeType || 'audio/webm').split(';')[0] })
        stream.current?.getTracks().forEach((t) => t.stop())
        signalTyping('recording', false)
        const dur = (Date.now() - started.current) / 1000
        if (sendAfterStop.current) onSend(b, dur)
        else {
          setBlob(b)
          setPhase('review')
        }
      }
      r.start(250)
      started.current = Date.now()
      signalTyping('recording', true)
      // Живая волна из уровня громкости.
      ctx = new AudioContext()
      const an = ctx.createAnalyser()
      an.fftSize = 256
      ctx.createMediaStreamSource(stream.current).connect(an)
      const buf = new Uint8Array(an.frequencyBinCount)
      let lastPush = 0
      const tick = (t: number) => {
        an.getByteTimeDomainData(buf)
        let peak = 0
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
        if (t - lastPush > 90) {
          lastPush = t
          setLevels((l) => [...l.slice(1), 3 + Math.min(22, peak / 2.6)])
          setSeconds((Date.now() - started.current) / 1000)
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    void start()
    return () => {
      cancelAnimationFrame(raf)
      void ctx?.close()
      if (rec.current?.state === 'recording') {
        rec.current.onstop = null
        rec.current.stop()
      }
      stream.current?.getTracks().forEach((t) => t.stop())
      signalTyping('recording', false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stop = (send: boolean) => {
    sendAfterStop.current = send
    if (rec.current?.state === 'recording') rec.current.stop()
  }

  if (phase === 'review' && blob) return <VoiceReview blob={blob} duration={seconds} onDelete={onCancel} onSend={() => onSend(blob, seconds)} />

  return (
    <div className="composer voice-rec" role="group" aria-label="Запись голосового">
      <button className="icon-btn" aria-label="Удалить запись" onClick={onCancel}>
        <Icon name="close" />
      </button>
      <span className="rec-dot" aria-hidden />
      <span className="rec-time">{fmt(seconds)}</span>
      <div className="wave live-wave" aria-hidden>
        {levels.map((h, i) => (
          <i key={i} style={{ height: h }} />
        ))}
      </div>
      <button className="icon-btn" aria-label="Остановить и прослушать" onClick={() => stop(false)}>
        <span className="stop-sq" />
      </button>
      <motion.button className="round-btn" aria-label="Отправить голосовое" onClick={() => stop(true)} whileTap={{ scale: 0.9 }}>
        <Icon name="send" />
      </motion.button>
    </div>
  )
}

function VoiceReview({ blob, duration, onDelete, onSend }: { blob: Blob; duration: number; onDelete: () => void; onSend: () => void }) {
  const url = useObjectUrl(blob)
  return (
    <div className="composer voice-rec">
      <button className="icon-btn" aria-label="Удалить запись" onClick={onDelete}>
        <Icon name="close" />
      </button>
      <div className="review-player">
        <Player src={url} duration={duration} seed={url ?? 'preview'} />
      </div>
      <button className="round-btn" aria-label="Отправить голосовое" onClick={onSend}>
        <Icon name="send" />
      </button>
    </div>
  )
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
