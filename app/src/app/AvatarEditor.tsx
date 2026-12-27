import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { encodePhoto } from '../chat/preparePhoto'
import { useObjectUrl } from '../chat/useAttachment'
import { Icon } from '../ui/Icons'
import { useBack } from './back'
import './avatar-editor.css'

type Point = { x: number; y: number }
type Frame = Point & { width: number; height: number; size: number }
const center = { x: .5, y: .5 }
const maxZoom = 4
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))

function initialFrame(width: number, height: number): Frame {
  const size = Math.min(width, height)
  return { width, height, size, x: (width - size) / 2, y: (height - size) / 2 }
}

// Store the visible square in original image pixels. Keep the point under the
// fingers stationary while scaling, until the crop reaches an edge.
function move(frame: Frame, from: Point, to: Point, factor = 1): Frame {
  const limit = Math.min(frame.width, frame.height)
  const size = Math.max(limit / maxZoom, Math.min(limit, frame.size / factor))
  return {
    ...frame, size,
    x: clamp(frame.x + from.x * frame.size - to.x * size, frame.width - size),
    y: clamp(frame.y + from.y * frame.size - to.y * size, frame.height - size),
  }
}

function gesture(points: Map<number, Point>) {
  const [a, b] = points.values()
  if (!b) return { ...a, distance: 0 }
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
}

export function AvatarEditor({ file, busy, error, onClose, onSave }: {
  file: File
  busy: boolean
  error: string
  onClose: () => void
  onSave: (photo: Promise<Blob>) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const src = useObjectUrl(file)
  const [frame, setFrame] = useState<Frame>()
  const [failed, setFailed] = useState(false)
  const zoom = frame ? Math.min(frame.width, frame.height) / frame.size : 1
  const style = frame && {
    width: `${100 * frame.width / frame.size}%`, height: `${100 * frame.height / frame.size}%`,
    left: `${-100 * frame.x / frame.size}%`, top: `${-100 * frame.y / frame.size}%`,
  }

  useBack(true, onClose)
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    modal.focus()
    return () => modal.close()
  }, [])

  function track(e: PointerEvent<HTMLDivElement>) {
    if (!frame || busy) return
    const points = pointers.current
    const start = e.type === 'pointerdown'
    if (start ? e.button !== 0 || points.size >= 2 : !points.has(e.pointerId)) return
    const rect = e.currentTarget.getBoundingClientRect()
    const point = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
    if (start) {
      e.currentTarget.setPointerCapture(e.pointerId)
      points.set(e.pointerId, point)
      return
    }
    const before = gesture(points)
    points.set(e.pointerId, point)
    const after = gesture(points)
    const scale = before.distance && after.distance ? after.distance / before.distance : 1
    setFrame(f => f && move(f, before, after, scale))
  }

  function adjust(value: number) {
    if (frame) setFrame(move(frame, center, center, value / zoom))
  }

  return (
    <dialog className="avatar-editor" ref={dialog} aria-labelledby="avatar-title"
      onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); onClose() }}>
      <header>
        <h2 id="avatar-title" className="brand-italic">Фото профиля</h2>
        <button type="button" className="round-glass" disabled={busy} onClick={onClose} aria-label="Отмена"><Icon name="close" /></button>
      </header>
      <p id="avatar-hint">Перемещай фото и меняй масштаб двумя пальцами или ползунком.</p>
      <div className="avatar-crop" tabIndex={0} role="group" aria-label="Положение фото" aria-describedby="avatar-hint"
        onPointerDown={track} onPointerMove={track}
        onLostPointerCapture={e => pointers.current.delete(e.pointerId)}
        onKeyDown={e => {
          if (!frame || busy || !e.key.startsWith('Arrow')) return
          e.preventDefault()
          const x = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
          const y = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
          setFrame(move(frame, { x: 0, y: 0 }, { x: x * .03, y: y * .03 }))
        }}>
        {src && <img src={src} style={style} ref={image} alt="" draggable={false}
          onLoad={({ currentTarget: img }) => {
            if (!img.naturalWidth || !img.naturalHeight) setFailed(true)
            else setFrame(initialFrame(img.naturalWidth, img.naturalHeight))
          }}
          onError={() => setFailed(true)} />}
      </div>
      <div className="avatar-zoom">
        <button type="button" aria-label="Уменьшить" disabled={busy || zoom <= 1} onClick={() => adjust(zoom - .25)}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden><path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
        <input type="range" min="1" max={maxZoom} step=".01" value={zoom} disabled={busy || !frame}
          style={{ backgroundSize: `${100 * (zoom - 1) / (maxZoom - 1)}% 5px, 100% 5px` }}
          aria-label="Масштаб" aria-valuetext={`${Math.round(zoom * 100)} %`} onChange={e => adjust(e.currentTarget.valueAsNumber)} />
        <button type="button" aria-label="Увеличить" disabled={busy || !frame || zoom >= maxZoom} onClick={() => adjust(zoom + .25)}><Icon name="plus" /></button>
      </div>
      {frame && <div className="avatar-previews">
        <figure><span><img src={src} style={style} alt="" /></span><figcaption>На главной</figcaption></figure>
        <figure><span><img src={src} style={style} alt="" /></span><figcaption>В чате</figcaption></figure>
      </div>}
      {(error || failed) && <p className="set-error" role="alert">{failed ? 'Не удалось открыть фото. Попробуй JPEG, PNG или WebP.' : error}</p>}
      <footer>
        <button type="button" className="quiet-link" disabled={busy || !frame}
          onClick={() => frame && setFrame(initialFrame(frame.width, frame.height))}>Сбросить</button>
        <button type="button" className="pill-btn" disabled={busy || !frame}
          onClick={() => { if (frame && image.current) onSave(encodePhoto(image.current, 512, frame)) }}>
          {busy ? 'Сохраняем…' : 'Сохранить'}
        </button>
      </footer>
    </dialog>
  )
}
