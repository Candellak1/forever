import { useEffect, useRef, useState } from 'react'
import type { ChatMsg } from '../data/chat'
import { circleShapes, shapeNames, type CircleShape } from '../screens/data'
import { Icon } from '../ui/Icons'
import { ShapeBadge, ShapedVideo, VideoFrame } from '../ui/ShapedVideo'
import { AttachmentDialog } from './Attachment'
import { useAttachment, useObjectUrl } from './useAttachment'

const maxSeconds = 30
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
    if (active && active.state === 'recording') active.stop()
  }

  useEffect(() => {
    if (phase !== 'recording') return
    const stopWhenHidden = () => {
      if (document.hidden) stop()
    }
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - elapsedFrom.current) / 1000
      setSeconds(Math.min(maxSeconds, elapsed))
      if (elapsed >= maxSeconds) stop()
    }, 100)
    document.addEventListener('visibilitychange', stopWhenHidden)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', stopWhenHidden)
    }
  }, [phase])

  function begin() {
    if (!stream || recorder.current || error) return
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
        setResult(new Blob(parts, { type }))
        setSeconds(Math.min(maxSeconds, (performance.now() - elapsedFrom.current) / 1000))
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
          <VideoFrame shape={shape}><video ref={previewRef} autoPlay muted playsInline aria-label="Предпросмотр камеры" /></VideoFrame>
        ) : <CirclePlayer shape={shape} src={review} label="Предпросмотр записи" />}
        {phase === 'recording' && <span className="camera-clock"><span className="rec-dot" aria-hidden />{clock(seconds)} / 0:30</span>}
      </div>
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
              <button type="button" className="attachment-secondary" disabled={!stream} onClick={() => {
                setStream(null)
                setFacing((value) => value === 'user' ? 'environment' : 'user')
              }}>Сменить камеру</button>}
            <button type="button" className="pill-btn" disabled={!stream || Boolean(error)} onClick={begin}>Запись</button>
          </div>
        </>
      )}
      {phase === 'recording' && (
        <div className="attachment-actions"><button type="button" className="pill-btn" onClick={stop}>Остановить запись</button></div>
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
