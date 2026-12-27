import { coverPage, observePage } from '../app/coverage'
import { cameraSettings, detachPreview, preparePreview, stopTracks, switchLens, type Facing } from './circleCamera'
import { circleStream } from './circleStream'
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { signalRecording, useChat, type ChatMsg } from '../data/chat'
import { circleShapes, shapeNames, type CircleShape } from '../screens/data'
import { Icon } from '../ui/Icons'
import { ShapeBadge, ShapeHalo, ShapeProgress, ShapeScrubber, VideoFrame } from '../ui/ShapedVideo'
import { markSeen, useSeen } from '../data/seen'
import { AttachmentDialog } from './Attachment'
import { useAttachment, useObjectUrl } from './useAttachment'
import { announcePlayback, PlaybackBar, PLAYBACK_START } from './PlaybackBar'

const maxSeconds = 60
const maxBytes = 25 * 1024 * 1024
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

// Управление быстрым кружком с кнопки камеры: отпустил — отправить, влево — отмена, вверх — закрепить.
export type QuickCircle = { send: () => void; cancel: () => void; lock: () => void }

export function CircleComposer({ onClose, onSend, quick = false, control }: {
  onClose: () => void
  onSend: (blob: Blob, duration: number, shape: CircleShape) => void
  quick?: boolean
  control?: MutableRefObject<QuickCircle | null>
}) {
  const [shape, setShape] = useState<CircleShape>('circle')
  const [facing, setFacing] = useState<Facing>('user')
  const [switching, setSwitching] = useState(false)
  const recording = useRef<ReturnType<typeof circleStream> | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [phase, setPhase] = useState<'camera' | 'recording' | 'review'>('camera')
  const [seconds, setSeconds] = useState(0)
  const timerLabel = useRef<HTMLTimeElement>(null)
  const [result, setResult] = useState<Blob | null>(null)
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const [paused, setPaused] = useState(false)
  const [torch, setTorch] = useState(false)
  const [notice, setNotice] = useState('')
  const pauseAt = useRef(0)
  const sendNow = useRef(false)
  const elapsedFrom = useRef(0)
  const feed = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLVideoElement | null>(null)
  const session = useRef<AbortController | null>(null)
  const review = useObjectUrl(result)
  const cameraActive = phase !== 'review'
  // Don't decode loops or redraw the moving wallpaper behind the camera.
  useEffect(coverPage, [])

  function releaseRecording() {
    recording.current?.release()
    recording.current = null
  }

  useEffect(() => {
    if (!cameraActive) return
    const capture = new AbortController()
    session.current = capture
    let acquired: MediaStream | undefined
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setError('Для записи открой Forever по HTTPS в браузере с поддержкой камеры.')
        return
      }
      try {
        acquired = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true },
          video: cameraSettings('user', false),
        })
        if (capture.signal.aborted || !feed.current) {
          stopTracks(acquired)
          return
        }
        const track = acquired.getVideoTracks()[0]
        const mode = track.getSettings().facingMode === 'environment' ? 'environment' : 'user'
        previewRef.current = await preparePreview(feed.current, track, mode, capture.signal)
        setFacing(mode)
        setStream(acquired)
      } catch {
        if (acquired) stopTracks(acquired)
        if (!capture.signal.aborted) setError('Камера или микрофон недоступны. Проверь разрешения браузера и попробуй снова.')
      }
    }
    void open()
    return () => {
      capture.abort()
      session.current = null
      if (previewRef.current) detachPreview(previewRef.current)
      previewRef.current = null
      const active = recorder.current
      if (active) {
        active.onstop = null
        active.onerror = null
        if (active.state !== 'inactive') active.stop()
        recorder.current = null
      }
      releaseRecording()
      if (acquired) stopTracks(acquired)
    }
  }, [attempt, cameraActive])

  function stop() {
    const active = recorder.current
    if (active && active.state !== 'inactive') {
      session.current?.abort()
      active.stop()
    }
  }

  // Быстрый кружок: круглая форма, фронтальная камера, запись начинается сама, как только камера готова.
  const [quickLocked, setQuickLocked] = useState(false)
  const quickHeld = quick && !quickLocked
  useEffect(() => {
    if (!control) return
    control.current = {
      send: () => {
        if (!recorder.current) return onClose()
        sendNow.current = true
        stop()
      },
      cancel: onClose,
      lock: () => setQuickLocked(true),
    }
    return () => {
      control.current = null
    }
  })

  useEffect(() => {
    if (phase !== 'recording') return
    signalRecording('circle', true)
    const stopWhenHidden = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', stopWhenHidden)
    return () => {
      signalRecording('circle', false)
      document.removeEventListener('visibilitychange', stopWhenHidden)
    }
  }, [phase])

  useEffect(() => {
    if (phase !== 'recording') return
    // Updating one time label shouldn't render the camera and controls ten times a second.
    const tick = () => {
      const elapsed = Math.min(maxSeconds, ((pauseAt.current || performance.now()) - elapsedFrom.current) / 1000)
      if (timerLabel.current) timerLabel.current.textContent = `${clock(elapsed)},${Math.floor(elapsed * 10) % 10}`
      if (elapsed >= maxSeconds) stop()
    }
    tick()
    if (paused) return
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [phase, paused])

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
    }
    recording.current?.setPaused(Boolean(pauseAt.current))
    setPaused(Boolean(pauseAt.current))
  }

  async function changeCamera() {
    const view = previewRef.current
    const capture = session.current
    if (!stream || !view || !capture || capture.signal.aborted || switching) return
    const next = facing === 'user' ? 'environment' : 'user'
    const current = stream.getVideoTracks()[0]
    setSwitching(true)
    setNotice('')
    try {
      if (recorder.current?.stream === stream) {
        // Without canvas capture, replacing tracks would stop MediaRecorder.
        await current.applyConstraints(cameraSettings(next))
        if (capture.signal.aborted) return
        if (current.getSettings().facingMode !== next) return setNotice('Вторая камера недоступна')
        setFacing(next)
      } else {
        const incoming = await switchLens(stream, view, facing, capture.signal)
        if (capture.signal.aborted) return
        if (incoming.video === view) return setNotice('Вторая камера недоступна')
        previewRef.current = incoming.video
        recording.current?.setVideo(incoming.video)
        setFacing(incoming.facing)
        if (incoming.facing !== next) setNotice('Вторая камера недоступна')
      }
      setTorch(false)
    } catch {
      if (capture.signal.aborted) return
      if (current.readyState === 'live' && !current.muted) setNotice('Вторая камера недоступна')
      else {
        stop()
        stopTracks(stream)
        setStream(null)
        setError('Не удалось открыть камеру')
      }
    } finally {
      if (session.current === capture) setSwitching(false)
    }
  }

  async function toggleTorch() {
    const track = stream?.getVideoTracks()[0]
    if (!track) return
    if (facing === 'user') {
      setNotice('')
      setTorch(!torch)
      return
    }
    setNotice('')
    try {
      if (!(track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean }).torch) throw new Error()
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch { setNotice('Вспышка недоступна для этой камеры') }
  }

  const tools = <div className="record-tools">
    <button aria-label="Сменить камеру" aria-busy={switching} disabled={!stream || switching} onClick={changeCamera}>↻</button>
    <button aria-label="Вспышка" disabled={!stream || switching} aria-pressed={torch} onClick={toggleTorch}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill={torch ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8"><path d="M14 2 5 14h6l-1 8 9-13h-6Z"/>{!torch && <path d="m3 3 18 18"/>}</svg>
    </button>
  </div>

  useEffect(() => {
    if (quick && stream && phase === 'camera' && !error && !switching) begin()
    // begin читает актуальные значения из замыкания этого рендера
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [quick, stream, phase, error, switching])

  function begin() {
    if (!stream || !previewRef.current || switching || recorder.current || error) return
    pauseAt.current = 0
    sendNow.current = false
    setPaused(false)
    setNotice('')
    const formats = ['video/mp4;codecs=avc1.42001E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    const mimeType = formats.find((format) => MediaRecorder.isTypeSupported(format))
    let instance: MediaRecorder
    try {
      announcePlayback(previewRef.current)
      const output = circleStream(previewRef.current, stream)
      recording.current = output
      instance = new MediaRecorder(output.stream, { ...(mimeType && { mimeType }), videoBitsPerSecond: 1_600_000, audioBitsPerSecond: 96_000 })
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
        session.current?.abort()
        signalRecording('circle', false)
        recorder.current = null
        releaseRecording()
        setTorch(false)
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
      instance.start(1000)
      setSeconds(0)
      setPhase('recording')
    } catch {
      releaseRecording()
      recorder.current = null
      setError('Запись недоступна в этом браузере. Попробуй открыть ссылку в другом браузере.')
    }
  }

  const restart = () => {
    setFacing('user')
    setSwitching(false)
    setNotice('')
    setTorch(false)
    setStream(null)
    setResult(null)
    setSeconds(0)
    setError('')
    setAttempt((value) => value + 1)
    setPhase('camera')
  }

  return (
    <AttachmentDialog title={quick ? 'Кружок' : 'Видеокружок'} onClose={onClose}>
      {quickHeld && phase === 'recording' && (
        <div className="quick-hint" aria-hidden>
          <span><b>‹</b> Отмена</span>
          <span>Отпусти — отправить</span>
          <span><b>↑</b> Закрепить</span>
        </div>
      )}
      <div className={torch && facing === 'user' ? 'camera-stage screen-light' : 'camera-stage'}>
        {cameraActive ? (
          <VideoFrame shape={shape} shadow><div className="camera-feed" ref={feed} /></VideoFrame>
        ) : <CirclePlayer shape={shape} src={review} label="Предпросмотр записи" />}
        {phase === 'recording' &&
          <ShapeProgress recording shape={shape} paused={paused} read={() => ((pauseAt.current || performance.now()) - elapsedFrom.current) / (maxSeconds * 1000)} />}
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
            <button type="button" className="pill-btn" disabled={!stream || switching || Boolean(error)} onClick={begin}>Запись</button>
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
            <time ref={timerLabel} />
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
  const [header, setHeader] = useState<Element | null>(null)
  const [paused, setPaused] = useState(false)
  const [rate, setRate] = useState(1)
  const [elapsed, setElapsed] = useState(0)
  const [broken, setBroken] = useState(false)
  const [visible, setVisible] = useState(false)
  const tile = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLVideoElement>(null)
  const active = Boolean(header)
  const [near, setNear] = useState(false)
  const { src, failed, retry } = useAttachment(m, near || visible || active)
  useEffect(() => {
    const player = ref.current
    if (!player || active) return
    return observePage(shown => {
      if (!shown) player.pause()
      else if (player.paused) void player.play().catch(() => undefined)
    })
  }, [src, active, visible])
  const shape = m.shape && Object.hasOwn(shapeNames, m.shape) ? m.shape as CircleShape : 'circle'
  const duration = m.duration ?? 0
  const remaining = Math.max(0, duration - elapsed)
  const progress = duration ? Math.min(1, elapsed / duration) : 0
  const { me, partner } = useChat()
  const mine = m.author === me.id
  const unseen = !useSeen(m.id) && !mine && Boolean(m.mediaId)

  useEffect(() => {
    const node = tile.current
    if (!node) return
    // Prefetch as the tile approaches, but only decode muted loops on screen.
    const preload = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '120px' })
    const watch = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    preload.observe(node)
    watch.observe(node)
    return () => { preload.disconnect(); watch.disconnect() }
  }, [])

  function close() {
    setHeader(null)
    setRate(1)
    setElapsed(0)
    setPaused(false)
    const video = ref.current
    if (!video) return
    video.muted = true
    video.loop = true
    video.playbackRate = 1
    // The visibility observer resumes the muted loop when the chat is visible.
  }

  useEffect(() => {
    if (!active) return
    window.addEventListener(PLAYBACK_START, close)
    return () => window.removeEventListener(PLAYBACK_START, close)
  }, [active])

  // The ring already reads the clock on each visible frame. Only refresh the
  // text when its second changes. On pause the scrubber needs the exact time.
  function readProgress() {
    const time = ref.current?.currentTime ?? 0
    if (Math.ceil(Math.max(0, duration - time)) !== Math.ceil(remaining)) setElapsed(time)
    return duration ? time / duration : 0
  }

  // Одно нажатие запускает кружок с небольшой задержкой: двойное касание ставит ❤️ и не включает его.
  const tapTimer = useRef(0)
  function tap() {
    if (tapTimer.current) {
      window.clearTimeout(tapTimer.current)
      tapTimer.current = 0
      return
    }
    tapTimer.current = window.setTimeout(() => {
      tapTimer.current = 0
      toggle()
    }, active ? 0 : 280)
  }
  useEffect(() => () => window.clearTimeout(tapTimer.current), [])

  function toggle() {
    const video = ref.current
    if (!video || selecting) return
    if (!active) {
      markSeen(m.id)
      announcePlayback(video)
      setHeader(video.closest('.chat-shell')?.querySelector('.chat-head') ?? null)
      video.loop = false
      video.muted = false
      video.currentTime = 0
      requestAnimationFrame(() => tile.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    } else if (!video.paused) {
      video.pause()
      return
    }
    void video.play().catch(() => setPaused(true))
  }

  return <div ref={tile} data-keep-row={active ? "circle" : undefined} className={'circle-bubble' + (active ? ' watching' : '')}>
    {failed || broken ? <button onClick={() => { setBroken(false); retry() }}>Кружок недоступен · Повторить</button> :
      <button type="button" disabled={!src} aria-label={active ? (paused ? 'Продолжить просмотр' : 'Приостановить просмотр') : 'Воспроизвести видеокружок'} onClick={tap}>
        <VideoFrame shape={shape}>
          {src && (visible || active) && <video ref={ref} src={src} muted={!active} loop={!active} playsInline
            onPause={event => {
              if (active) setElapsed(event.currentTarget.currentTime)
              setPaused(true)
            }} onPlay={() => setPaused(false)} onEnded={close}
            onError={() => { setHeader(null); setBroken(true) }} />}
        </VideoFrame>
        {active && visible && !paused && <ShapeProgress shape={shape} read={readProgress} />}
        {active && paused && duration > 0 && (
          <ShapeScrubber
            shape={shape}
            progress={progress}
            onSeek={(p) => {
              const video = ref.current
              if (!video) return
              video.currentTime = p * duration
              setElapsed(p * duration)
            }}
          />
        )}
        {!active && unseen && <ShapeHalo shape={shape} />}
      </button>}
    <span className="circle-time">{clock(Math.ceil(active ? remaining : duration))}</span>
    {header && <PlaybackBar
      header={header}
      label="Видеосообщение" sender={mine ? me.name : partner.name} createdAt={m.createdAt}
      closeLabel="Закрыть просмотр" playing={!paused} rate={rate} media={ref} duration={duration} onToggle={toggle}
      onRate={() => {
        const next = rate === 2 ? 1 : rate + .5
        if (ref.current) ref.current.playbackRate = next
        setRate(next)
      }}
      onClose={close}
    />}
  </div>
}

function CirclePlayer({ shape, src, label, onError }: {
  shape: CircleShape; src?: string; label: string; onError?: () => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  return (
    <>
      <VideoFrame shape={shape} shadow>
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
