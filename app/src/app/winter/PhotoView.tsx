import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { Icon } from '../../ui/Icons'
import { useBack } from '../back'
import { useAsset, type Assets, type Shot } from './model'

type Point = { x: number; y: number }
const center = { x: 0, y: 0 }
const fit = { ...center, scale: 1 }

function Picture({ shot, initialSrc, assets, step, close }: {
  shot: Shot; initialSrc?: string; assets?: Assets; step: (delta: number) => void; close: () => void
}) {
  const file = useAsset(initialSrc ? '' : shot.mediaId, assets)
  const src = initialSrc || file.src
  const image = useRef<HTMLImageElement>(null)
  const fingers = useRef(new Map<number, Point>())
  const start = useRef<Point | null>(null)
  const tap = useRef<{ time: number; point: Point } | null>(null)
  const view = useRef(fit)
  const [zoomed, zoom] = useState(false)

  // Scale about the fingers' midpoint. Clamp against the fitted image, including letterboxing.
  function transform(scale: number, from = center, to = from) {
    const node = image.current
    if (!node?.naturalWidth) return
    const width = node.clientWidth, height = node.clientHeight
    const base = Math.min(width / node.naturalWidth, height / node.naturalHeight)
    const previous = view.current
    scale = Math.max(1, Math.min(5, scale))
    function axis(key: keyof Point, original: number, screen: number) {
      const bound = Math.max(0, (base * original * scale - screen) / 2)
      const offset = to[key] + (previous[key] - from[key]) * scale / previous.scale
      return Math.max(-bound, Math.min(bound, offset))
    }
    const x = axis('x', node.naturalWidth, width), y = axis('y', node.naturalHeight, height)
    view.current = { x, y, scale }
    node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')'
    if ((previous.scale > 1) !== (scale > 1)) zoom(scale > 1)
  }
  useLayoutEffect(() => {
    const reset = () => { fingers.current.clear(); transform(1) }
    window.addEventListener('resize', reset)
    return () => window.removeEventListener('resize', reset)
  }, [])
  function point(e: PointerEvent) {
    return { x: e.clientX - e.currentTarget.clientWidth / 2, y: e.clientY - e.currentTarget.clientHeight / 2 }
  }
  function move(e: PointerEvent) {
    const points = fingers.current
    const old = points.get(e.pointerId)
    if (!old) return
    const next = point(e)
    points.set(e.pointerId, next)
    if (points.size === 1) {
      if (view.current.scale > 1) transform(view.current.scale, old, next)
      return
    }
    const other = [...points.values()].find(p => p !== next)!
    const distance = (p: Point) => Math.hypot(p.x - other.x, p.y - other.y)
    const mid = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 })
    transform(view.current.scale * distance(next) / Math.max(1, distance(old)), mid(old), mid(next))
  }
  function end(e: PointerEvent) {
    if (!fingers.current.delete(e.pointerId) || !start.current) return
    const last = point(e)
    const dx = last.x - start.current.x, dy = last.y - start.current.y
    start.current = null
    if (e.type === 'pointercancel') return
    if (Math.hypot(dx, dy) < 10) {
      const previous = tap.current
      if (previous && e.timeStamp - previous.time < 340 && Math.hypot(last.x - previous.point.x, last.y - previous.point.y) < 36) {
        transform(view.current.scale > 1 ? 1 : 2.5, last)
        tap.current = null
      } else tap.current = { time: e.timeStamp, point: last }
    } else if (view.current.scale === 1) {
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) step(-Math.sign(dx))
      else if (dy > 85 && dy > Math.abs(dx)) close()
    }
  }
  return <>
    <div className="ny-glass-photo" onPointerDown={e => {
      if (e.button !== 0 || fingers.current.size >= 2) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const p = point(e)
      fingers.current.set(e.pointerId, p)
      start.current = fingers.current.size === 1 ? p : null
      if (!start.current) tap.current = null
    }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {src ? <img ref={image} alt={shot.label || 'Фото из альбома'} draggable={false} src={src} /> :
        file.failed ? <button onPointerDown={e => e.stopPropagation()} onClick={file.retry}>Загрузить ещё раз</button> : 'Загружаем…'}
    </div>
    <button className="ny-scale-photo" aria-label={zoomed ? 'Вернуть масштаб' : 'Приблизить фото'} onClick={() => transform(zoomed ? 1 : 2.5)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
        <circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6"/>{!zoomed && <path d="M10 7v6"/>}
      </svg>
    </button>
  </>
}

export function PhotoView({ photos, initial, assets, onClose }: {
  photos: Shot[]; initial: { shot: Shot; src: string }; assets?: Assets; onClose: (shot: Shot) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, select] = useState(() => photos.indexOf(initial.shot))
  const shot = photos[index]
  const close = () => onClose(shot)
  useBack(true, close)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  function step(delta: number) {
    if (photos[index + delta]) select(index + delta)
  }
  return <dialog ref={dialog} className="ny-photo-view" aria-label="Фото на весь экран"
    onCancel={e => { e.preventDefault(); close() }} onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
    }}>
    <button className="ny-close-photo" aria-label="Закрыть фото" onClick={close}><Icon name="close"/></button>
    <Picture key={index} shot={shot} assets={assets} initialSrc={shot === initial.shot ? initial.src : undefined} step={step} close={close} />
    {photos.length > 1 && <div className="ny-photo-nav">
      <button aria-label="Предыдущее фото" disabled={!index} onClick={() => step(-1)}><Icon name="back" size={19}/></button>
      <span aria-live="polite">{index + 1} / {photos.length}</span>
      <button aria-label="Следующее фото" disabled={index === photos.length - 1} onClick={() => step(1)}><Icon name="back" size={19}/></button>
    </div>}
  </dialog>
}
