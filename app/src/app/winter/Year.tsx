import { useCue } from './score'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { useReducedMotion } from 'motion/react'
import { dayWord } from '../Boxes'
import { buzz } from '../haptics'
import { Snow } from './Camera'
import type { Gift } from './model'
import '@fontsource/caveat/cyrillic-700.css'
import '@fontsource/caveat/latin-700.css'
import iceTexture from './frost.webp'
import './year.css'

// Draw the rim once. The only canvas work during a stroke is erasing a soft trail.
function frostRim(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width, h = canvas.height
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, w, h)
  const ice = ctx.createRadialGradient(w / 2, h * .44, 0, w / 2, h * .44, h * .62)
  ice.addColorStop(0, '#9ccaff00')
  ice.addColorStop(.58, '#b8deff16')
  ice.addColorStop(1, '#ebfaffae')
  ctx.fillStyle = ice
  ctx.fillRect(0, 0, w, h)
  const feather = (x: number, y: number, angle: number, length: number, level: number) => {
    const dx = Math.cos(angle) * length, dy = Math.sin(angle) * length
    ctx.moveTo(x, y)
    ctx.lineTo(x + dx, y + dy)
    if (!level) return
    for (let n = 1; n <= 6; n++) {
      const t = n / 8
      for (const sign of [-1, 1]) {
        feather(x + t * dx, y + t * dy, angle + sign * .78, length * (.4 - .34 * t), level - 1)
      }
    }
  }
  ctx.lineWidth = 1.15
  for (const side of [-1, 1]) {
    for (let i = 0; i < 22; i++) {
      ctx.beginPath()
      const a = i * .72 + side * .21
      const x = side < 0 ? 0 : w
      feather(x, h * (1 - i / 27), -Math.PI / 2 - side * (.72 + .52 * Math.cos(a)), 68 + 53 * Math.sin(2 * a), 2)
      ctx.strokeStyle = i % 2 ? '#f0faff78' : '#cbe4ff5c'
      ctx.stroke()
    }
  }
}

type Stroke = {
  id: number
  box: DOMRect
  x: number
  y: number
  moved: boolean
}

function cover(canvas: HTMLCanvasElement, texture: HTMLImageElement, flipped: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width, h = canvas.height
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  if (texture.naturalWidth) {
    if (flipped) ctx.setTransform(-1, 0, 0, 1, w, 0)
    ctx.drawImage(texture, 0, 0, w, h)
  } else {
    // Keep the words hidden even if the image is still loading.
    const fog = ctx.createRadialGradient(w / 2, h * .41, 0, w / 2, h * .41, h * .56)
    fog.addColorStop(0, '#566990')
    fog.addColorStop(1, '#c6e7f8')
    ctx.fillStyle = fog
    ctx.fillRect(0, 0, w, h)
  }
  ctx.restore()
  ctx.globalCompositeOperation = 'destination-out'
}

function makeBrush() {
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 192
  const ctx = stamp.getContext('2d')!
  const brush = ctx.createRadialGradient(96, 96, 0, 96, 96, 96)
  brush.addColorStop(.58, '#000')
  brush.addColorStop(.86, '#0004')
  brush.addColorStop(1, '#0000')
  ctx.fillStyle = brush
  ctx.fillRect(0, 0, 192, 192)
  return stamp
}

// Interpolate sparse touch events. No layout reads or new gradients while moving.
function wipe(canvas: HTMLCanvasElement, stamp: HTMLCanvasElement, stroke: Stroke, x: number, y: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { box } = stroke
  const scaleX = canvas.width / box.width, scaleY = canvas.height / box.height
  const r = canvas.width * .165
  const dx = (x - stroke.x) * scaleX, dy = (y - stroke.y) * scaleY
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * .35)))
  for (let i = stroke.moved ? 1 : 0; i <= steps; i++) {
    ctx.drawImage(stamp, (stroke.x - box.left) * scaleX + dx * i / steps - r,
      (stroke.y - box.top) * scaleY + dy * i / steps - r, 2 * r, 2 * r)
  }
  stroke.moved = true
  stroke.x = x
  stroke.y = y
}

export function Year({ gift, onComplete }: { gift: Gift; onComplete: () => void }) {
  const lines = gift.yearLines ?? []
  // Calendar days at New Year, independent of DST and the viewer's time zone.
  const days = gift.yearStart ? (Date.UTC(2027, 0, 1) - Date.parse(gift.yearStart)) / 86400000 : gift.stats.days
  const count = lines.length + (days > 0 ? 1 : 0)
  const [page, setPage] = useState(0)
  const [phase, setPhase] = useState<'frozen' | 'wiping' | 'wiped' | 'tapped'>('frozen')
  const open = phase === 'wiped' || phase === 'tapped'
  const stroke = useRef<Stroke | null>(null)
  const dragged = useRef(false)
  const brush = useRef<HTMLCanvasElement | null>(null)
  const texture = useRef<HTMLImageElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const last = page >= count - 1
  const counter = page === lines.length && days > 0
  const phrase = lines[page] || '2026'
  const split = phrase.indexOf(' | ')
  const lead = split < 0 ? phrase : phrase.slice(0, split)
  const accent = split < 0 ? '' : phrase.slice(split + 3)
  const since = gift.yearStart && days > 0
    ? new Date(gift.yearStart).toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
    : ''
  const rim = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (rim.current) frostRim(rim.current)
    brush.current = makeBrush()
    texture.current = new Image()
    texture.current.src = iceTexture
  }, [])
  useLayoutEffect(() => {
    const layer = canvas.current!, image = texture.current!
    const paint = () => cover(layer, image, page % 2 === 1)
    paint()
    if (!image.complete) image.onload = () => { if (!stroke.current?.moved) paint() }
    return () => { image.onload = null }
  }, [page])
  const cue = useCue()
  function go(next: number) {
    if (next === page || next < 0 || next >= count) return
    stroke.current = null
    setPhase('frozen')
    setPage(next)
    buzz(8)
  }
  function reveal() {
    setPhase(current => current === 'wiping' ? 'wiped' : 'tapped')
    cue('bell')
    buzz(last ? [12, 45, 16] : 8)
  }
  function advance() {
    if (!open) reveal()
    else if (last) onComplete()
    else go(page + 1)
  }
  function cancel(e: PointerEvent<HTMLButtonElement>) {
    if (stroke.current?.id !== e.pointerId) return
    stroke.current = null
    if (!open) {
      cover(canvas.current!, texture.current!, page % 2 === 1)
      setPhase('frozen')
    }
  }
  return <>
    <header className="ny-story-title"><span className="ny-kicker">2026</span><h2>Наш год</h2></header>
    <button className="ny-window" data-phase={open ? 'open' : phase} data-tapped={phase === 'tapped'} data-counter={counter}
      aria-label={!open ? 'Стереть иней' : last ? 'Закончить историю и вернуться к ёлке' : 'Следующая фраза'}
      onClick={e => {
        if (dragged.current && e.detail) return
        advance()
      }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        dragged.current = false
        e.currentTarget.setPointerCapture(e.pointerId)
        stroke.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
          box: canvas.current!.getBoundingClientRect() }
      }}
      onPointerMove={e => {
        const drag = stroke.current
        if (!drag || drag.id !== e.pointerId) return
        if (!dragged.current && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return
        dragged.current = true
        if (open) return
        if (!drag.moved) setPhase('wiping')
        wipe(canvas.current!, brush.current!, drag, e.clientX, e.clientY)
      }}
      onPointerUp={e => {
        const drag = stroke.current
        if (drag?.id !== e.pointerId) return
        stroke.current = null
        // Some browsers also dispatch a click at the end of the drag.
        if (drag.moved) reveal()
      }}
      onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <span className="ny-window-view" aria-hidden>
        <span className="ny-glow" />
        {!reduce && phase !== 'frozen' && <Snow approaching={false} />}
      </span>
      <canvas ref={rim} width="680" height="1040" className="ny-frost" aria-hidden />
      <svg className="ny-constellation" viewBox="0 0 160 60" fill="none" aria-hidden>
        <path className="ny-heart-ink" pathLength="1" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4"
          d="M92 49C63 38 51 24 61 14C69 6 79 15 81 27C82 10 101 4 103 18C105 29 89 40 77 48C71 51 68 51 70 48"/>
        <path fill="currentColor" d="M30 22q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11m98-6q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11"/>
        <circle cx="45" cy="18" r="1.7" fill="currentColor"/><circle cx="115" cy="42" r="1.7" fill="currentColor"/>
      </svg>
      <span className="ny-window-copy" key={page} data-long={lead.length > 39 || phrase.length > 59} aria-hidden>
        {counter ? <>
          <strong>{days.toLocaleString('ru-RU')}</strong>
          <span>{dayWord(days)} вместе</span>
          {since && <small>с {since}</small>}
        </> : <>
          <span>{lead}</span>
          {accent && <em data-size={accent.length > 24 ? 'small' : accent.length > 14 ? 'medium' : 'large'}>{accent}</em>}
        </>}
        <svg className="ny-ink" viewBox="0 0 176 18" fill="none" aria-hidden>
          <path pathLength="1" d="M4 13Q75 -1 172 9Q105 6 52 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
        </svg>
      </span>
      <canvas ref={canvas} width="800" height="1220" className="ny-mist" aria-hidden />
    </button>
    <span className="ny-sr" role="status" aria-atomic="true">{open && (counter
      ? days + ' ' + dayWord(days) + ' вместе ' + since : [lead, accent].join(' '))}</span>
    {count > 1 && <div className="ny-year-steps" role="group" aria-label="Страницы истории">
      {Array.from({ length: count }, (_, n) =>
        <button key={n} aria-label={'Страница ' + (n + 1)} aria-current={page === n ? 'step' : undefined}
          onClick={() => go(n)}><span aria-hidden>✦</span></button>)}
    </div>}
    {open && last
      ? <button className="ny-gold" onClick={onComplete}>Вернуться к ёлке <b>→</b></button>
      : <button className="ny-uncover" onClick={advance}>
        {open ? 'Коснись окна, чтобы листать дальше' : phase === 'wiping' ? 'Отпусти, чтобы открыть окно' : 'Проведи по стеклу, чтобы стереть иней'}
      </button>}
    {open && last && count > 1 ? <button className="ny-link" onClick={() => go(0)}>Сначала</button> :
      (!open || !last) && <button className="ny-link" onClick={onComplete}>Вернуться к ёлке <b>→</b></button>}
  </>
}
