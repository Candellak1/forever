import { useCue } from './score'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { AnimatePresence, motion, useIsPresent, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useAsset, type Assets, type Gift, type Shot } from './model'
import { PhotoView } from './PhotoView'
import { Icon } from '../../ui/Icons'
import { buzz } from '../haptics'
import '@fontsource/caveat/cyrillic-500.css'
import '@fontsource/caveat/latin-500.css'

type Page = { first: Shot; second?: Shot }
type Playback = { assets?: Assets; onSound: (playing: boolean) => void }

function pages(shots: Shot[]) {
  const result: Page[] = []
  for (const shot of shots) {
    const last = result.at(-1)
    if (shot.paired && last && !last.second && last.first.kind === 'image') last.second = shot
    else result.push({ first: shot })
  }
  return result
}

function Film({ src, seconds, zoomPercent = 100, active, onSound }: Playback & {
  src: string; seconds?: number; zoomPercent?: number; active: boolean
}) {
  const backdrop = useRef<HTMLCanvasElement>(null)
  const ref = useRef<HTMLVideoElement>(null)
  const [manual, setManual] = useState(false)
  const present = useIsPresent()
  const reduce = useReducedMotion()
  const controls = manual || !!reduce
  const press = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const video = ref.current!
    const canvas = backdrop.current!
    const ctx = canvas.getContext('2d')
    if (!active || !present || !ctx) return

    // Sample the existing player at low resolution. No second decoder or audio track.
    const paint = () => {
      if (document.hidden || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return
      const ratio = video.videoWidth / video.videoHeight
      const width = Math.max(1, Math.round(160 * Math.min(1, ratio)))
      const height = Math.max(1, Math.round(160 / Math.max(1, ratio)))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      ctx.drawImage(video, 0, 0, width, height)
    }
    const events = ['seeked', 'pause', 'ended']
    let frame: number | undefined
    if (typeof video.requestVideoFrameCallback === 'function') {
      let last = -Infinity
      const update = (now: number) => {
        if (now - last >= 90) { paint(); last = now }
        frame = video.requestVideoFrameCallback(update)
      }
      frame = video.requestVideoFrameCallback(update)
    } else events.push('loadeddata', 'playing', 'timeupdate')
    for (const event of events) video.addEventListener(event, paint)
    paint()
    return () => {
      if (frame !== undefined) video.cancelVideoFrameCallback(frame)
      for (const event of events) video.removeEventListener(event, paint)
    }
  }, [active, present, src])
  useEffect(() => {
    const video = ref.current!
    if (!active || !present) return
    let cancelled = false
    if (!reduce) {
      video.muted = true
      if (video.ended || (seconds && video.currentTime >= seconds)) video.currentTime = 0
      void video.play().catch(error => {
        if (!cancelled && error.name === 'NotAllowedError') setManual(true)
      })
    }
    const hide = () => { if (document.hidden) video.pause() }
    document.addEventListener('visibilitychange', hide)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', hide)
      video.pause()
      onSound(false)
    }
  }, [active, present, reduce, seconds, onSound])
  function sound() {
    const video = ref.current
    onSound(!!video && !video.paused && !video.muted && video.volume > 0)
  }
  function watch(restart: boolean) {
    const video = ref.current!
    setManual(true)
    if (restart || video.ended || (seconds && video.currentTime >= seconds)) video.currentTime = 0
    if (video.paused) void video.play().catch(() => {})
  }
  return <>
    <canvas className="ny-film-backdrop" ref={backdrop} aria-hidden />
    <div className="ny-projection">
      <video ref={ref} playsInline muted controls={controls} preload="auto" src={src}
        onLoadedMetadata={({ currentTarget: video }) => {
          const ratio = video.videoWidth / video.videoHeight
          if (ratio > 0 && Number.isFinite(ratio)) {
            video.style.width = 'min(100%, ' + zoomPercent * ratio + 'cqh)'
            video.style.height = 'min(100%, ' + zoomPercent / ratio + 'cqw)'
          }
        }}
        onPointerDown={e => {
          const box = e.currentTarget.getBoundingClientRect()
          if (e.clientY > box.bottom - 55 || e.clientY < box.top + 52) e.stopPropagation()
        }}
        onVolumeChange={sound} onPlaying={sound} onPause={sound}
        onEnded={() => { onSound(false); setManual(false) }}
        onTimeUpdate={e => {
          // Keep the decoded frame in place. Seeking or reloading can clear it on mobile.
          if (seconds && !controls && e.currentTarget.currentTime >= seconds) e.currentTarget.pause()
        }} />
      {!controls && <button className="ny-film-open" aria-label="Открыть управление видео"
        onPointerDown={e => { press.current = { x: e.clientX, y: e.clientY } }}
        onPointerCancel={() => { press.current = null }}
        onClick={e => {
          const point = press.current
          if (!e.detail || (point && Math.hypot(e.clientX - point.x, e.clientY - point.y) < 12)) watch(false)
        }} />}
    </div>
    {seconds && <button className="ny-whole" onClick={() => watch(true)}>↻ Целиком</button>}
  </>
}

function WinterStamp() {
  return <svg className="ny-stamp" viewBox="0 0 154 90" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
    <g transform="rotate(8 110 43)">
      <rect x="79" y="6" width="64" height="74" strokeDasharray="2.8 2.8" strokeWidth="3" />
      <rect x="83" y="10" width="56" height="66" rx="1" />
      <path d="M84 64q14-6 28-2t26-2M87 54l7-10-4 1 4-8-2 1 5-11 5 11-2-1 4 8-4-1 3 6m-6 0v11m6-10 14-13 15 13-4-1v12m-22-12v11m6-2v-7h4v7m5-7h4v4h-4zM125 44v-6h3v9"/>
      <path d="M118 19a8 8 0 1 0 10 10q-11 2-10-10ZM106 23v6m-3-3h6m19 4v5m-2-3h4"/>
    </g>
    <g opacity=".66">
      <circle cx="73" cy="58" r="25"/><circle cx="73" cy="58" r="21"/>
      <path d="M3 50C18 40 33 60 49 50M3 56C18 46 33 66 48 56M3 62C18 52 33 72 48 62M3 68C18 58 33 78 50 68"/>
      <path d="M74 67c-17-10-12-21-2-13 6-12 17-3 2 13Z"/>
    </g>
  </svg>
}

type OpenPhoto = { shot: Shot; src: string }

function Print({ page: { first, second }, assets, onSound, reveal, opening, selected, choose, inspect, warm, upcoming }: Playback & {
  warm: (shot?: Shot) => void; upcoming?: Shot
  selected?: Shot; choose: (shot: Shot) => void; inspect: (photo: OpenPhoto) => void
  page: Page; reveal?: string; opening: boolean
}) {
  const a = useAsset(first.mediaId, assets)
  const b = useAsset(second?.mediaId ?? '', assets)
  // Wait for this print to mount before replacing the prefetched pair.
  // The outgoing page is still visible during the turn.
  useEffect(() => { warm(upcoming) }, [upcoming, warm])
  const [switched, flip] = useState(false)
  const show = selected ? selected === second : switched
  const [ready, loaded] = useState(false)

  const reduce = useReducedMotion()
  const video = second?.kind === 'video'
  // The paired clip is hidden behind the still for several seconds. Start
  // its decoder after the page turn, or immediately on a manual switch.
  const [prepareVideo, setPrepareVideo] = useState(false)
  useEffect(() => {
    if (!video || prepareVideo || reduce) return
    const timer = window.setTimeout(() => setPrepareVideo(true), opening ? 1250 : 500)
    return () => clearTimeout(timer)
  }, [video, prepareVideo, reduce, opening])
  const failed = a.failed ? a : b.failed ? b : null
  useEffect(() => {
    if (!ready || !second || selected || reduce || show || !b.src) return
    const timer = window.setTimeout(() => flip(true), opening ? 5200 : 3900)
    return () => window.clearTimeout(timer)
  }, [ready, second, selected, reduce, show, b.src, opening])
  return <figure className={reveal ? 'ny-last-print' : Math.max(first.caption.length, second?.caption.length ?? 0) > 140 ? 'ny-long-print' : ''}>
    <div className="ny-negative" data-film={show && video}>
      {failed && <button className="ny-retry" onClick={failed.retry}>Загрузить ещё раз</button>}
      {!a.src && !failed && <span>Загружаем…</span>}
      {[first, second].map((item, index) => {
        const src = index ? b.src : a.src
        if (!src || !item) return null
        const active = show === !!index
        if (index && video && !active && !prepareVideo && !selected) return null
        return <div key={index} className="ny-exposure" inert={!active} data-active={active}>
          {/* Both views share one object URL. CSS backgrounds can force a
              synchronous full-resolution decode during the page turn. */}
          {item.kind === 'image' && <img className="ny-photo-backdrop" alt="" aria-hidden draggable={false} decoding="async" src={src} />}
          {item.kind === 'video'
            ? <Film src={src} active={active} seconds={item.previewSeconds} zoomPercent={item.zoomPercent} onSound={onSound} />
            : <button className="ny-open-photo" aria-label="Открыть фото на весь экран" onClick={() => {
              choose(item)
              inspect({ shot: item, src })
            }}>
              <img alt={item.label || first.label || 'Снимок из альбома'} draggable={false} decoding="async" src={src} onLoad={() => { if (!index) loaded(true) }} />
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>
              </svg>
            </button>}
        </div>
      })}
      {second && <button className="ny-flip" disabled={!b.src} aria-pressed={show}
        aria-label={show ? 'К первому фото' : video ? 'Включить видео' : 'Ко второму фото'}
        onPointerDown={e => e.stopPropagation()} onClick={() => choose(show ? first : second)}>
        <Icon name={video && !show ? 'play' : 'memory'} size={17} />
        {video ? show ? 'Фото' : 'Видео' : show ? '2 / 2' : '1 / 2'}
      </button>}
    </div>
    <figcaption aria-live="polite">
      <WinterStamp />
      <div className="ny-print-text">
        {[first, second].map((item, index) => {
          if (!item) return null
          const label = item.label || first.label
          return <div key={index} aria-hidden={show !== !!index}>
            {label && <small>{label}</small>}
            <span>{item.caption || first.caption || (label ? '' : '♡')}</span>
          </div>
        })}
      </div>
      {reveal && <strong>{reveal} <i aria-hidden>♥</i></strong>}
    </figcaption>
  </figure>
}

function Mini({ shot, assets }: { shot: Shot; assets?: Assets }) {
  const { src } = useAsset(shot.mediaId, assets, true)
  return <div className="ny-mini">{src && <img alt="" decoding="async" src={src} />}</div>
}

function Future({ gift, assets, onComplete }: { gift: Gift; assets?: Assets; onComplete: () => void }) {
  const press = useRef<{ x: number; y: number } | null>(null)
  const photos = gift.album.filter(s => s.kind === 'image').slice(-10)
  // Keep the last portrait above the blank print, clear of the inscription.
  if (photos.length > 2) photos.splice(1, 0, ...photos.splice(-1))
  return <div className="ny-table">
    <div aria-hidden className="ny-scatter">
      {photos.map((shot, i) => <Mini key={i} shot={shot} assets={assets} />)}
    </div>
    <figure className="ny-new-print">
      <div><span>✦</span>2027<em>♡</em></div>
      <figcaption>{gift.albumFuture}</figcaption>
      <button className="ny-close-print" aria-label="Закрыть альбом и вернуться к ёлке"
        onPointerDown={e => { press.current = { x: e.clientX, y: e.clientY } }}
        onPointerCancel={() => { press.current = null }}
        onClick={e => {
          const point = press.current
          if (!e.detail || (point && Math.hypot(e.clientX - point.x, e.clientY - point.y) < 12)) onComplete()
        }} />
    </figure>
  </div>
}

export function Album({ gift, assets, onSound, onComplete, warm }: Playback & { gift: Gift; onComplete: () => void; warm: (shot?: Shot) => void }) {
  const cue = useCue()
  const list = pages(gift.album)
  const [i, set] = useState(0)
  const [selected, choose] = useState<Shot>()
  const [photo, inspect] = useState<OpenPhoto>()
  const [direction, dir] = useState(0)
  const reduce = useReducedMotion()
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-240, 240], [-12, 12])
  const future = !!list.length && i === list.length
  const last = i === list.length - 1
  const max = list.length - (gift.albumFuture ? 0 : 1)
  function move(delta: number) {
    if (!delta || i + delta < 0 || i + delta > max) return
    choose(undefined)
    buzz(9)
    cue('paper')
    dir(Math.sign(delta))
    set(i + delta)
  }
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (photo || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.target instanceof HTMLVideoElement) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      move(event.key === 'ArrowLeft' ? -1 : 1)
    }
  })
  useEffect(() => {
    const handle = (event: KeyboardEvent) => key(event)
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  const returnToTree = <button className={future ? 'ny-gold' : 'ny-link'} onClick={onComplete}>Вернуться к ёлке <b>→</b></button>
  if (!list.length) return <><p>Здесь появятся фотографии и видео из редактора.</p>{returnToTree}</>
  return <>
    <div className="ny-stack">
      <AnimatePresence mode="wait" custom={direction}>
        <motion.div key={i} className="ny-turn" custom={direction} variants={{
          start: d => ({ opacity: 0, transform: reduce ? 'none' : d
            ? `translate(0px,0px) rotate(${d * 4}deg) scale(.94)`
            : 'translate(0px,-70px) rotate(-16deg) scale(.25)' }),
          exit: d => reduce ? { opacity: 0 } : {
            transform: `translate(${-d * 350}px,0px) rotate(${-d * 20}deg) scale(1)`, opacity: 0, transition: { duration: .32 },
          },
        }} initial="start" exit="exit" animate={{ transform: 'translate(0px,0px) rotate(0deg) scale(1)', opacity: 1 }}
          transition={{ duration: reduce ? .1 : direction ? .35 : .82, delay: direction || reduce ? 0 : .28, ease: [.18,.76,.26,1] }}>
          <motion.div style={{ x, rotate: reduce ? 0 : rotate, touchAction: 'pan-y' }}
            drag={max ? 'x' : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={reduce ? 0 : .6}
            dragMomentum={false} onDragEnd={(_, info) => {
              if (Math.abs(info.offset.x) > 46 && Math.abs(info.offset.x) > Math.abs(info.offset.y)) move(-Math.sign(info.offset.x))
            }}>
            {future ? <Future gift={gift} assets={assets} onComplete={onComplete} /> :
              <Print warm={warm} upcoming={list[i + 1]?.first} selected={selected} choose={choose} inspect={inspect} page={list[i]} assets={assets} onSound={onSound} opening={!direction} reveal={last ? gift.albumReveal : undefined} />}
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
    {max > 0 && <div className="ny-row">
      <button aria-label="Предыдущий кадр" disabled={!i} onClick={() => move(-1)}><Icon name="back" size={20}/></button>
      {future ? returnToTree : <>
        <span className={list.length > 8 ? undefined : 'ny-sr'} aria-live="polite">{i + 1} / {list.length}</span>
        {list.length <= 8 && <div className="ny-thread" role="group" aria-label="Воспоминания">
          {list.map(({ first }, n) => <button key={n} aria-label={first.label || 'Кадр ' + (n + 1)}
            aria-current={i === n ? 'step' : undefined} onClick={() => move(n - i)}>
            {i === n ? <Icon name="love" size={17} fill="currentColor"/> : <i/>}
          </button>)}
        </div>}
      </>}
      <button aria-label={last && gift.albumFuture ? 'Открыть снимок на 2027 год' : 'Следующий кадр'} disabled={i === max} onClick={() => move(1)}><Icon name="back" size={20}/></button>
    </div>}
    {future ? <button className="ny-link" onClick={() => move(-i)}>Сначала</button> : returnToTree}
    {photo && <PhotoView initial={photo} assets={assets} photos={gift.album.filter(s => s.kind === 'image')} onClose={shot => {
      inspect(undefined)
      const target = list.findIndex(page => page.first === shot || page.second === shot)
      move(target - i)
      choose(shot)
    }} />}
  </>
}
