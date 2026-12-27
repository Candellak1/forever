import { motion } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { shapeNames, type CircleShape } from '../screens/data'
import { animatePage } from '../app/coverage'

const CAT_HEAD = 'M.1 .5C.1 .34 .13 .21 .18 .11Q.21 .05 .25 .09L.36 .21Q.5 .17 .64 .21L.75 .09Q.79 .05 .82 .11C.87 .21 .9 .34 .9 .5C.9 .73 .72 .87 .5 .87C.28 .87 .1 .73 .1 .5Z'

// Контур каждой формы одной линией — по нему бежит светящаяся полоса прогресса. Начало — сверху.
export const shapeOutline: Record<string, string> = {
  circle: 'M.5 .01C.77 .01 .99 .23 .99 .5S.77 .99 .5 .99 .01 .77 .01 .5 .23 .01 .5 .01Z',
  heart: 'M.5 .17C.53 .09 .6 .03 .7 .03 .84 .03 .98 .13 .98 .31 .98 .55 .78 .74 .5 .93 .22 .74 .02 .55 .02 .31 .02 .13 .16 .03 .3 .03 .4 .03 .47 .09 .5 .17Z',
  cloud: 'M.23 .82A.2 .2 0 0 1 .21 .42 .24 .24 0 0 1 .67 .32 .17 .17 0 0 1 .89 .48 .18 .18 0 0 1 .8 .82Z',
  cat: 'M.5 .19Q.57 .19 .64 .21L.75 .09Q.79 .05 .82 .11C.87 .21 .9 .34 .9 .5C.9 .73 .72 .87 .5 .87C.28 .87 .1 .73 .1 .5C.1 .34 .13 .21 .18 .11Q.21 .05 .25 .09L.36 .21Q.43 .19 .5 .19Z',
  star: 'M.5 .02L.65 .34 .99 .39 .74 .64 .8 .98 .5 .82 .2 .98 .26 .64 .01 .39 .35 .34Z',
  square: 'M.5 .04H.81Q.96 .04 .96 .19V.81Q.96 .96 .81 .96H.19Q.04 .96 .04 .81V.19Q.04 .04 .19 .04Z',
}

// Формы видеокружка в единицах 0..1. Каждая форма — объединение простых фигур.
function ShapeParts({ shape, t }: { shape: CircleShape; t?: string }) {
  switch (shape) {
    case 'heart':
      return (
        <path transform={t} d="M.5 .93C.22 .74 .02 .55 .02 .31 .02 .13 .16 .03 .3 .03 .4 .03 .47 .09 .5 .17 .53 .09 .6 .03 .7 .03 .84 .03 .98 .13 .98 .31 .98 .55 .78 .74 .5 .93Z" />
      )
    case 'flower': {
      const petals = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2
        return <circle key={i} transform={t} cx={0.5 + Math.cos(a) * 0.27} cy={0.5 + Math.sin(a) * 0.27} r={0.215} />
      })
      return (
        <>
          {petals}
          <circle transform={t} cx=".5" cy=".5" r=".3" />
        </>
      )
    }
    case 'cat':
      // Голова с острыми ушками и усами по бокам (по образцу владельца).
      return (
        <>
          <path transform={t} d={CAT_HEAD} />
          <path transform={t} d="M.125 .455L.03 .46A.022 .022 0 0 0 .03 .504L.125 .5Z" />
          <path transform={t} d="M.1097 .5155L.0147 .5655A.022 .022 0 0 0 .0353 .6045L.1303 .5545Z" />
          <path transform={t} d="M.875 .455L.97 .46A.022 .022 0 0 1 .97 .504L.875 .5Z" />
          <path transform={t} d="M.8903 .5155L.9853 .5655A.022 .022 0 0 1 .9647 .6045L.8697 .5545Z" />
        </>
      )
    case 'cloud':
      return <path transform={t} d="M.23 .82a.2 .2 0 0 1-.02-.4.24 .24 0 0 1 .46-.1.17 .17 0 0 1 .22 .16A.18 .18 0 0 1 .8 .82Z" />
    case 'star':
      return <polygon transform={t} points=".5,.02 .65,.34 .99,.39 .74,.64 .8,.98 .5,.82 .2,.98 .26,.64 .01,.39 .35,.34" />
    case 'square':
      return <rect transform={t} x=".04" y=".04" width=".92" height=".92" rx=".15" />
    default:
      return <circle transform={t} cx=".5" cy=".5" r=".5" />
  }
}

export function ShapeBadge({ shape }: { shape: CircleShape }) {
  return <svg viewBox="0 0 1 1" width="19" height="19" aria-hidden><ShapeParts shape={shape} /></svg>
}

export function VideoFrame({ shape, children, shadow = false }: { shape: CircleShape; children: ReactNode; shadow?: boolean }) {
  const clip = useId().replace(/:/g, '')
  return (
    <div className="video-frame">
      <svg className="video-frame-defs" width="0" height="0" aria-hidden>
        <defs>
          <clipPath id={clip} clipPathUnits="objectBoundingBox"><ShapeParts shape={shape} /></clipPath>
        </defs>
      </svg>
      {shadow && <div className="camera-shadow" aria-hidden><div style={{ clipPath: `url(#${clip})` }} /></div>}
      <div className="video-frame-content" style={{ clipPath: `url(#${clip})` }}>{children}</div>
    </div>
  )
}

export function ShapedVideo({
  shape,
  size = 200,
  label,
}: {
  shape: CircleShape
  size?: number
  label?: string
}) {
  const id = useId().replace(/:/g, '')
  const pad = 0.045
  return (
    <svg viewBox="0 0 1 1" width={size} height={size} role="img" aria-label={label ?? `Видеосообщение, форма «${shapeNames[shape]}»`} className="shaped-video">
      <defs>
        <clipPath id={`clip-${id}`} clipPathUnits="userSpaceOnUse">
          <ShapeParts shape={shape} t={`translate(${pad} ${pad}) scale(${1 - pad * 2})`} />
        </clipPath>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F7D3DF" />
          <stop offset="1" stopColor="#E3B5CC" />
        </linearGradient>
        <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--heart)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      {/* мягкий ободок формы в цвете темы */}
      <g fill={`url(#ring-${id})`}>
        <ShapeParts shape={shape} />
      </g>
      <g clipPath={`url(#clip-${id})`}>
        <rect width="1" height="1" fill={`url(#sky-${id})`} />
        <circle cx=".7" cy=".3" r=".12" fill="#FCE6DC" />
        <path d="M0 .66.24 .4.47 .62.66 .46 1 .7V1H0Z" fill="#B78DAA" />
        <path d="M0 .8.3 .6.58 .78.82 .62 1 .74V1H0Z" fill="#8F6B8E" />
      </g>
    </svg>
  )
}

// Мягко светящаяся полоса по контуру формы: прогресс записи или просмотра (0..1).
// Двигаем обе линии напрямую, без покадровой перерисовки компонента.
export function ShapeProgress({ shape, read, paused = false, recording = false, className = '' }: { shape: CircleShape; read: () => number; paused?: boolean; recording?: boolean; className?: string }) {
  const lines = useRef<SVGPathElement[]>([])
  const reader = useRef(read)
  useEffect(() => {
    reader.current = read
  })
  useEffect(() => {
    let previous = -1
    // Длину контура считаем сами: на части телефонов pathLength даёт неточную полосу.
    const total = lines.current[0]?.getTotalLength() ?? 1
    const draw = () => {
      const p = Math.max(0, Math.min(1, reader.current()))
      if (p === previous) return
      previous = p
      const dash = `${p * total} ${total + 1}`
      for (const line of lines.current) line?.setAttribute('stroke-dasharray', dash)
    }
    if (paused) return draw()
    if (recording) {
      // The camera covers the chat. Its own indicator stays live at camera cadence.
      draw()
      const timer = window.setInterval(draw, 1000 / 30)
      return () => clearInterval(timer)
    }
    return animatePage(draw)
  }, [paused, shape, recording])
  const d = shapeOutline[shape] ?? shapeOutline.circle
  return (
    <svg className={`shape-progress ${className}`} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
      <path className="glow" ref={(el) => { if (el) lines.current[0] = el }} d={d} strokeDasharray="0 2" />
      <path className="line" ref={(el) => { if (el) lines.current[1] = el }} d={d} strokeDasharray="0 2" />
    </svg>
  )
}

// Перемотка на паузе: по контуру формы выезжает полоска, на месте остановки — кружок-ползунок.
// Ползунок тянется пальцем вдоль контура, кружок перематывается туда, где его отпустили.
const INSET = 0.07
const SCALE = 1 - INSET * 2
export function ShapeScrubber({ shape, progress, onSeek }: { shape: CircleShape; progress: number; onSeek: (p: number) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const geo = useRef<SVGPathElement>(null)
  const [samples, setSamples] = useState<{ x: number; y: number }[]>([])
  const [total, setTotal] = useState(0)
  const dragging = useRef(false)
  const d = shapeOutline[shape] ?? shapeOutline.circle
  useLayoutEffect(() => {
    const path = geo.current
    if (!path) return
    const total = path.getTotalLength()
    const list = Array.from({ length: 241 }, (_, i) => path.getPointAtLength((i / 240) * total))
    // Точки контура читаются из DOM после отрисовки пути.
    // oxlint-disable-next-line react/set-state-in-effect
    setSamples(list.map((pt) => ({ x: INSET + pt.x * SCALE, y: INSET + pt.y * SCALE })))
    setTotal(total)
  }, [d])
  const knob = samples[Math.round(Math.max(0, Math.min(1, progress)) * 240)]
  const seekTo = (clientX: number, clientY: number) => {
    const el = svg.current
    const ctm = el?.getScreenCTM()
    if (!el || !ctm || !samples.length) return
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
    let best = 0
    let bestDist = Infinity
    samples.forEach((s, i) => {
      const dist = (s.x - pt.x) ** 2 + (s.y - pt.y) ** 2
      if (dist < bestDist) {
        bestDist = dist
        best = i
      }
    })
    onSeek(best / 240)
  }
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  return (
    <motion.svg ref={svg} className="shape-scrub" viewBox="0 0 1 1" aria-hidden initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3 }}>
      <path ref={geo} d={d} fill="none" stroke="none" />
      <g transform={`translate(${INSET} ${INSET}) scale(${SCALE})`}>
        {total > 0 && <path className="scrub-track" d={d} style={{ strokeDasharray: `${total + 0.01} ${total + 0.01}`, ['--len' as string]: `${total + 0.01}` }} />}
        {total > 0 && <path className="scrub-done" d={d} strokeDasharray={`${Math.max(0, Math.min(1, progress)) * total} ${total + 1}`} />}
      </g>
      {knob && (
        <motion.circle
          className="scrub-knob"
          cx={knob.x}
          cy={knob.y}
          r={0.034}
          initial={{ r: 0 }}
          animate={{ r: 0.034 }}
          transition={{ delay: 0.25, type: 'spring', stiffness: 500, damping: 22 }}
          onPointerDown={(e) => {
            stop(e)
            dragging.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => dragging.current && seekTo(e.clientX, e.clientY)}
          onPointerUp={(e) => {
            stop(e)
            dragging.current = false
          }}
          onClick={stop}
        />
      )}
    </motion.svg>
  )
}

// Контур формы целиком: мягко пульсирует вокруг непросмотренного кружка.
export function ShapeHalo({ shape }: { shape: CircleShape }) {
  return (
    <svg className="shape-halo" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
      <path d={shapeOutline[shape] ?? shapeOutline.circle} />
    </svg>
  )
}

