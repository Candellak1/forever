import { useEffect, useRef, useState } from 'react'
import type { ChatMsg } from '../data/chat'
import { circleShapes, shapeNames, type CircleShape } from '../screens/data'
import { Icon } from '../ui/Icons'
import { ShapeBadge, ShapedVideo, VideoFrame } from '../ui/ShapedVideo'
import { AttachmentDialog } from './Attachment'
import { useAttachment, useObjectUrl } from './useAttachment'

const maxSeconds = 60
const maxBytes = 25 * 1024 * 1024
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop())

export function CircleComposer({ onClose, onSend }: {
  onClose: () => void
  onSend: (blob: Blob, duration: number, shape: CircleShape) => void
}) {
  const [shape, setShape] = useState<CircleShape>('circle')
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  const [attempt, setAttempt] = useState(0)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [phase, setPhase] = useState<'camera' | 'recording' | 'review'>('camera')
  const [seconds, setSeconds] = useState(0)
  const [result, setResult] = useState<Blob | null>(null)
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const [paused, setPaused] = useState(false)
  const [torch, setTorch] = useState(false)
  const [notice, setNotice] = useState('')
  const pauseAt = useRef(0)
  const sendNow = useRef(false)
  const elapsedFrom = useRef(0)
  const previewRef = useRef<HTMLVideoElement>(null)
  const review = useObjectUrl(result)
  const cameraActive = phase !== 'review'

  useEffect(() => {
    if (!cameraActive) return
    let cancelled = false
    let acquired: MediaStream | undefined
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setError('Для записи открой Forever по HTTPS в браузере с поддержкой камеры.')
        return
      }
      try {
        acquired = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true },
          video: { facingMode: { ideal: facing }, width: { ideal: 720, max: 720 }, height: { ideal: 720, max: 720 } },
        })
        if (cancelled) {
          stopTracks(acquired)
          return
        }
        setStream(acquired)
      } catch {
        if (!cancelled) setError('Камера или микрофон недоступны. Проверь разрешения браузера и попробуй снова.')
      }
    }
    void open()
    return () => {
      cancelled = true
      const active = recorder.current
      if (active) {
        active.onstop = null
        active.onerror = null
        if (active.state !== 'inactive') active.stop()
        recorder.current = null
      }
      if (acquired) stopTracks(acquired)
    }
  }, [attempt, cameraActive, facing])

  useEffect(() => {
    const video = previewRef.current
    if (!video || !stream) return
    video.srcObject = stream
    return () => { video.srcObject = null }
  }, [stream, cameraActive])

  function stop() {
    const active = recorder.current
    if (active && active.state !== 'inactive') active.stop()
  }

  useEffect(() => {
    if (phase !== 'recording') return
    const stopWhenHidden = () => {
      if (document.hidden) stop()
    }
    const timer = window.setInterval(() => {
      const elapsed = ((pauseAt.current || performance.now()) - elapsedFrom.current) / 1000
      setSeconds(Math.min(maxSeconds, elapsed))
      if (elapsed >= maxSeconds) stop()
    }, 100)
    document.addEventListener('visibilitychange', stopWhenHidden)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', stopWhenHidden)
    }
  }, [phase])

  function togglePause() {
    const active = recorder.current
    if (!active || active.state === 'inactive') return
    if (active.state === 'paused') {
      active.resume()
      elapsedFrom.current += performance.now() - pauseAt.current
      pauseAt.current = 0
    } else {
      active.pause()
      pauseAt.current = performance.now()
      setSeconds((pauseAt.current - elapsedFrom.current) / 1000)
    }
    setPaused(Boolean(pauseAt.current))
  }

  async function changeCamera() {
    const next = facing === 'user' ? 'environment' : 'user'
    setNotice('')
    setTorch(false)
    if (phase === 'camera') {
      setStream(null)
      setFacing(next)
      return
    }
    const track = stream?.getVideoTracks()[0]
    if (!track) return
    try {
      await track.applyConstraints({ facingMode: { exact: track.getSettings().facingMode === 'environment' ? 'user' : 'environment' } })
      if (previewRef.current) previewRef.current.style.transform = track.getSettings().facingMode === 'user' ? 'scaleX(-1)' : ''
    } catch { setNotice('На этом устройстве выбери камеру до записи') }
  }

  async function toggleTorch() {
    const track = stream?.getVideoTracks()[0]
    if (!track) return
    setNotice('')
    try {
      if (!(track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean }).torch) throw new Error()
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch { setNotice('Вспышка недоступна для этой камеры') }
  }

  const tools = <div className="record-tools">
    <button aria-label="Сменить камеру" disabled={!stream} onClick={changeCamera}>↻</button>
    <button aria-label="Вспышка" aria-pressed={torch} onClick={toggleTorch}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill={torch ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8"><path d="M14 2 5 14h6l-1 8 9-13h-6Z"/>{!torch && <path d="m3 3 18 18"/>}</svg>
    </button>
  </div>

  function begin() {
    if (!stream || recorder.current || error) return
    pauseAt.current = 0
    sendNow.current = false
    setPaused(false)
    setNotice('')
    const formats = ['video/mp4;codecs=avc1.42001E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    const mimeType = formats.find((format) => MediaRecorder.isTypeSupported(format))
    let instance: MediaRecorder
    try {
      instance = new MediaRecorder(stream, { ...(mimeType && { mimeType }), videoBitsPerSecond: 1_600_000, audioBitsPerSecond: 96_000 })
      const parts: Blob[] = []
      let size = 0
      let failure = ''
      instance.ondataavailable = ({ data }) => {
        if (!data.size || failure) return
        size += data.size
        if (size > maxBytes) {
          failure = 'Кружок слишком большой. Запиши более короткий.'
          stop()
        } else parts.push(data)
      }
      instance.onerror = () => { failure = 'Запись прервалась. Попробуй ещё раз.' }
      instance.onstop = () => {
        recorder.current = null
        stopTracks(stream)
        setStream(null)
        const type = (instance.mimeType || parts[0]?.type || '').split(';')[0]
        if (failure || !parts.length || !['video/mp4', 'video/webm'].includes(type)) {
          setPhase('camera')
          setError(failure || 'Браузер не создал видео в поддерживаемом формате.')
          return
        }
        const blob = new Blob(parts, { type })
        const duration = Math.min(maxSeconds, ((pauseAt.current || performance.now()) - elapsedFrom.current) / 1000)
        if (sendNow.current) return onSend(blob, duration, shape)
        setResult(blob)
        setSeconds(duration)
        setPhase('review')
      }
      recorder.current = instance
      elapsedFrom.current = performance.now()
      instance.start(250)
      setSeconds(0)
      setPhase('recording')
    } catch {
      recorder.current = null
      setError('Запись недоступна в этом браузере. Попробуй открыть ссылку в другом браузере.')
    }
  }

  const restart = () => {
    setStream(null)
    setResult(null)
    setSeconds(0)
    setError('')
    setAttempt((value) => value + 1)
    setPhase('camera')
  }

  return (
    <AttachmentDialog title="Видеокружок" onClose={onClose}>
      <div className="camera-stage">
        {cameraActive ? (
          <VideoFrame shape={shape}><video style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }} ref={previewRef} autoPlay muted playsInline aria-label="Предпросмотр камеры" /></VideoFrame>
        ) : <CirclePlayer shape={shape} src={review} label="Предпросмотр записи" />}
        {phase === 'recording' && <svg className="progress-ring" viewBox="0 0 104 104" aria-hidden>
          <circle cx="52" cy="52" r="50" stroke="currentColor" opacity=".2" />
          <circle cx="52" cy="52" r="50" pathLength="60" stroke="var(--accent)" strokeDasharray={seconds + ' 60'} />
        </svg>}
      </div>
      {notice && <div role="status">{notice}</div>}
      {phase === 'camera' && (
        <>
          {error && <p className="attachment-status" role="status">{error}</p>}
          {!error && !stream && <p className="attachment-status" role="status">Открываем камеру…</p>}
          <div className="camera-shapes" role="group" aria-label="Форма видеокружка">
            {circleShapes.map((item) => (
              <button type="button" key={item} aria-label={shapeNames[item]} aria-pressed={shape === item} onClick={() => setShape(item)}>
                <ShapeBadge shape={item} />
                {shapeNames[item]}
              </button>
            ))}
          </div>
          <div className="attachment-actions">
            {error ? <button type="button" className="attachment-secondary" onClick={restart}>Повторить</button> :
              tools}
            <button type="button" className="pill-btn" disabled={!stream || Boolean(error)} onClick={begin}>Запись</button>
          </div>
        </>
      )}
      {phase === 'recording' && (
        <>
          <div className="record-row">{tools}
            <button aria-label={paused ? 'Продолжить' : 'Пауза'} onClick={togglePause}>{paused ? <Icon name="play" /> : <span className="pause-bars" />}</button>
          </div>
          <div className="record-bar">
            <button aria-label="Удалить запись" onClick={onClose}><svg width="20" height="22" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 5h18M7 2h6M4 7l1 13h10l1-13M8 9v8m4-8v8"/></svg></button>
            <time>{clock(seconds)},{Math.floor(seconds * 10) % 10}</time>
            <button onClick={onClose}>Отмена</button>
            <button className="round-btn" aria-label="Отправить кружок" onClick={() => { sendNow.current = true; stop() }}><Icon name="send" /></button>
          </div>
        </>
      )}
      {phase === 'review' && (
        <div className="attachment-actions">
          <button type="button" className="attachment-secondary" onClick={restart}>Перезаписать</button>
          <button type="button" className="pill-btn" disabled={!review} onClick={() => result && onSend(result, seconds, shape)}>Отправить кружок</button>
        </div>
      )}
    </AttachmentDialog>
  )
}

export function CircleBubble({ m, selecting }: { m: ChatMsg; selecting: boolean }) {
  const [open, setOpen] = useState(false)
  const [playbackError, setPlaybackError] = useState(false)
  const { src, failed, retry } = useAttachment(m, open)
  const shape = m.shape && Object.hasOwn(shapeNames, m.shape) ? m.shape as CircleShape : 'circle'
  if (failed || playbackError) return (
    <button className="attachment-inline" type="button" onClick={() => { setPlaybackError(false); retry() }}>Кружок недоступен · Повторить</button>
  )
  return (
    <div className="circle-bubble">
      {open && src ? (
        <CirclePlayer shape={shape} src={src} label="Видеокружок" onError={() => setPlaybackError(true)} />
      ) : (
        <button type="button" aria-label="Воспроизвести видеокружок" disabled={open || (!m.localUrl && !m.mediaId)} onClick={() => !selecting && setOpen(true)}>
          <ShapedVideo shape={shape} size={180} />
          <span className="circle-play"><Icon name="play" fill="currentColor" size={20} /></span>
        </button>
      )}
      <span className="circle-time">{open && !src ? 'Загрузка…' : clock(m.duration ?? 0)}</span>
    </div>
  )
}

function CirclePlayer({ shape, src, label, onError }: {
  shape: CircleShape; src?: string; label: string; onError?: () => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  return (
    <>
      <VideoFrame shape={shape}>
        <video ref={ref} src={src} playsInline preload="metadata" aria-label={label} onError={() => {
          setError('Не удалось открыть запись.')
          onError?.()
        }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      </VideoFrame>
      <button type="button" className="circle-toggle" disabled={!src} onClick={() => {
        const video = ref.current
        if (!video) return
        if (video.paused) void video.play().catch(() => setError('Не удалось воспроизвести запись.'))
        else video.pause()
      }}>{playing ? 'Пауза' : 'Воспроизвести'}</button>
      {error && <p className="attachment-status" role="status">{error}</p>}
    </>
  )
}
