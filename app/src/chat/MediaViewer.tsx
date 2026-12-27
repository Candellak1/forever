import { coverPage } from '../app/coverage'
import { useAttachment } from './useAttachment'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useBack } from '../app/back'
import { Icon } from '../ui/Icons'
import { time } from './time'
import './viewer.css'

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Фото или видео на весь экран. Касание прячет и показывает панели,
 * смахивание вниз закрывает. У видео внизу тонкая полоса прогресса, её можно тянуть.
 */
export function MediaViewer({ kind, src, originalId, author, at, inlineVideo, gallery, onClose }: {
  kind: 'photo' | 'video'
  src: string
  originalId?: string
  author: string
  at: number | string
  inlineVideo?: HTMLVideoElement
  gallery?: { index: number; count: number; onSelect: (index: number) => void; retry?: () => void }
  onClose: () => void
}) {
  useBack(true, onClose)
  const original = useAttachment({ mediaId: originalId })
  const download = originalId ? original.src : src || undefined
  const [decoded, setDecoded] = useState('')
  useEffect(() => {
    if (!original.src) return
    let disposed = false
    const image = new Image()
    const url = original.src
    image.src = url
    const ready = () => { if (!disposed) setDecoded(url) }
    void image.decode().then(ready, ready)
    return () => { disposed = true }
  }, [original.src])
  const [chrome, setChrome] = useState(true)
  const [closing, setClosing] = useState(false)
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (closing || dragging) return
    let release: (() => void) | undefined
    const timer = window.setTimeout(() => { release = coverPage() }, 260)
    return () => {
      window.clearTimeout(timer)
      release?.()
    }
  }, [closing, dragging])
  const shade = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ id: number; x: number; y: number; dx: number; dy: number; axis?: 'x' | 'y' } | null>(null)
  const multiple = gallery && gallery.count > 1
  const canPrev = gallery && gallery.index > 0
  const canNext = gallery && gallery.index < gallery.count - 1
  const [direction, setDirection] = useState(0)
  const step = (delta: number) => {
    if (!gallery || closing || !(delta < 0 ? canPrev : canNext)) return
    setDirection(delta)
    gallery.onSelect(gallery.index + delta)
  }
  const closingTimer = useRef(0)
  const dragFrame = useRef(0)
  useEffect(() => () => {
    window.clearTimeout(closingTimer.current)
    cancelAnimationFrame(dragFrame.current)
  }, [])
  const close = () => {
    if (closingTimer.current) return
    setClosing(true)
    closingTimer.current = window.setTimeout(onClose, 180)
  }

  const actions = useRef({ close, step, multiple })
  useEffect(() => { actions.current = { close, step, multiple } })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') actions.current.close()
      if (!actions.current.multiple || event.altKey || event.metaKey || event.ctrlKey) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        actions.current.step(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [])

  // Фиксируем направление жеста, чтобы диагональный свайп не закрыл альбом.
  const onDown = (event: ReactPointerEvent) => {
    if ((event.target as HTMLElement).closest('button, a, .viewer-seek')) return
    if (!event.isPrimary || event.button !== 0 || closing) return
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 }
    if (multiple) event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onMove = (event: ReactPointerEvent) => {
    const state = swipe.current
    const element = stage.current
    if (!state || state.id !== event.pointerId || !element) return
    state.dx = event.clientX - state.x
    state.dy = Math.max(0, event.clientY - state.y)
    if (!state.axis) {
      if (multiple && Math.abs(state.dx) >= 6 && Math.abs(state.dx) > state.dy) state.axis = 'x'
      else if (state.dy >= 6) state.axis = 'y'
      else return
      setDragging(true)
    }
    if (dragFrame.current) return
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = 0
      element.style.transition = 'none'
      if (state.axis === 'x') {
        const allowed = state.dx < 0 ? canNext : canPrev
        element.style.translate = `${state.dx * (allowed ? 1 : .18)}px 0`
        return
      }
      element.style.translate = `0 ${state.dy}px`
      if (shade.current) shade.current.style.opacity = String(Math.max(0.2, 1 - state.dy / 400))
    })
  }
  const onUp = (event: ReactPointerEvent) => {
    const state = swipe.current
    const element = stage.current
    if (!state || state.id !== event.pointerId || !element) return
    swipe.current = null
    cancelAnimationFrame(dragFrame.current)
    dragFrame.current = 0
    setDragging(false)
    element.style.transition = ''
    if (event.type !== 'pointercancel' && state.axis === 'y' && state.dy > 110) return close()
    element.style.translate = ''
    shade.current?.removeAttribute('style')
    if (event.type === 'pointercancel') return
    if (state.axis === 'x' && Math.abs(state.dx) >= Math.min(60, element.clientWidth * .15)) {
      step(state.dx < 0 ? 1 : -1)
    } else if (!state.axis && kind === 'photo') setChrome(value => !value)
  }

  return createPortal(
    <div className={`media-viewer ${chrome ? '' : 'bare'} ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true"
      aria-label={kind === 'photo' ? 'Фото' : 'Видео'}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className="viewer-shade" ref={shade} />
      <header className="viewer-top">
        <button type="button" className="viewer-btn" aria-label="Закрыть" onClick={close}><Icon name="back" /></button>
        <div className="viewer-title">
          <b>{author}</b>
          <span>{typeof at === 'string' ? at : `${new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} в ${time(at)}`}</span>
        </div>
        {original.failed ? <button className="viewer-btn" aria-label="Повторить загрузку оригинала" onClick={original.retry}>↻</button> :
        <a className="viewer-btn" aria-disabled={!download} href={download} download={kind === 'photo' ? 'forever-photo.jpg' : 'forever-video'} aria-label="Сохранить">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" />
          </svg>
        </a>}
      </header>
      {multiple && <div className="viewer-gallery" inert={!chrome}>
        <button type="button" className="viewer-btn" disabled={!canPrev} aria-label="Предыдущее фото" onClick={() => step(-1)}><Icon name="back" size={20} /></button>
        <span aria-live="polite" aria-atomic="true">{gallery.index + 1} / {gallery.count}</span>
        <button type="button" className="viewer-btn" disabled={!canNext} aria-label="Следующее фото" onClick={() => step(1)}><Icon name="back" size={20} /></button>
      </div>}
      <div key={gallery?.index} ref={stage} className={`viewer-stage${direction ? ' sliding' : ''}`}>
        {gallery && !src
          ? gallery.retry
            ? <button className="viewer-retry" onClick={gallery.retry}>Повторить загрузку</button>
            : <span role="status">Загрузка…</span>
          : kind === 'photo'
            ? <img className={direction < 0 ? 'from-left' : undefined}
                src={decoded && decoded === original.src ? decoded : src}
                alt={typeof at === 'string' ? 'Фото из воспоминания' : 'Фото из переписки'} draggable={false} />
            : <ViewerVideo src={src} chrome={chrome} onChrome={setChrome} inlineVideo={inlineVideo} />}
      </div>
    </div>,
    document.body,
  )
}

function ViewerVideo({ src, chrome, onChrome, inlineVideo }: { src: string; chrome: boolean; onChrome: (value: boolean) => void; inlineVideo?: HTMLVideoElement }) {
  const video = useRef<HTMLVideoElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const [paused, setPaused] = useState(true)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const seeking = useRef<number | null>(null)
  const hide = useRef(0)

  // Панели сами уходят через пару секунд воспроизведения.
  const wake = (show = true) => {
    window.clearTimeout(hide.current)
    if (show) onChrome(true)
    hide.current = window.setTimeout(() => { if (!video.current?.paused) onChrome(false) }, 2600)
  }

  useEffect(() => {
    const element = video.current
    if (!element) return
    if (element.getAttribute('src') !== src) element.src = src
    if (inlineVideo) {
      element.muted = inlineVideo.muted
      if (!inlineVideo.ended) element.currentTime = inlineVideo.currentTime
    }
    void element.play().catch(() => setPaused(true))
    return () => {
      window.clearTimeout(hide.current)
      element.pause()
      if (inlineVideo?.isConnected && element.readyState >= 1) {
        inlineVideo.currentTime = element.ended ? 0 : element.currentTime
      }
      element.removeAttribute('src')
      element.load()
    }
  }, [src, inlineVideo])

  useEffect(() => {
    const element = video.current
    if (!element || paused) return
    let frame = 0
    // Полоса двигается плавно, а не раз в четверть секунды, как timeupdate.
    const tick = () => {
      if (element.duration && bar.current && seeking.current === null) {
        bar.current.style.scale = `${element.currentTime / element.duration} 1`
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [src, paused])

  const toggle = () => {
    const element = video.current
    if (!element) return
    if (element.paused) {
      if (element.ended) element.currentTime = 0
      void element.play()
      wake()
    } else {
      element.pause()
      window.clearTimeout(hide.current)
      onChrome(true)
    }
  }

  const seekTo = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = video.current
    if (!element?.duration) return
    const box = event.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    seeking.current = ratio
    if (bar.current) bar.current.style.scale = `${ratio} 1`
    element.currentTime = ratio * element.duration
    setCurrent(element.currentTime)
  }

  return (
    <>
      <video ref={video} src={src} playsInline preload="auto"
        onClick={toggle}
        onPlay={() => { setPaused(false); wake(false) }}
        onPause={() => setPaused(true)}
        onEnded={() => { setPaused(true); onChrome(true) }}
        onLoadedMetadata={event => setDuration(event.currentTarget.duration)}
        onTimeUpdate={event => {
          const player = event.currentTarget
          setCurrent(Math.floor(player.currentTime))
          if (player.paused && player.duration && bar.current) bar.current.style.scale = `${player.currentTime / player.duration} 1`
        }} />
      {paused && (
        <button type="button" className="viewer-play" aria-label="Смотреть" onClick={toggle}>
          <Icon name="play" size={30} />
        </button>
      )}
      <div className={`viewer-bottom ${chrome ? '' : 'thin'}`}>
        <div className="viewer-times" aria-hidden><span>{clock(current)}</span><span>{clock(duration)}</span></div>
        <div className="viewer-seek" role="slider" aria-label="Перемотка" aria-valuemin={0} aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)} tabIndex={0}
          onKeyDown={event => {
            const element = video.current
            if (!element) return
            if (event.key === 'ArrowRight') element.currentTime += 5
            if (event.key === 'ArrowLeft') element.currentTime -= 5
          }}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); window.clearTimeout(hide.current); seekTo(event) }}
          onPointerMove={event => { if (seeking.current !== null) seekTo(event) }}
          onPointerUp={() => { seeking.current = null; if (!video.current?.paused) wake(false) }}
          onPointerCancel={() => { seeking.current = null }}>
          <span className="viewer-track"><span ref={bar} className="viewer-fill" /></span>
        </div>
      </div>
    </>
  )
}
