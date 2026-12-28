import { sampleCurve } from './curve'
import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import { LOOP_PATH, MARK_HEART_PATH } from '../../brand/Brand'
import { useCue } from './score'

// The final burst settles on the exact curve used by the home splash.
const markAt = sampleCurve(LOOP_PATH)
const shells = [
  [.75, .27, .23], [1.32, .74, .19], [2.28, .52, .31],
  [3.47, .18, .16], [3.78, .81, .29], [4.67, .5, .21], [6.15, .5, .245],
]
const colors = ['#ffcc7b', '#fc879f', '#ffefbe', '#f8a6ce', '#ffad68', '#ffdb91', '#fff0b7']
const unit = (v: number) => Math.max(0, Math.min(1, v))

export function Particles() {
  const ref = useRef<HTMLCanvasElement>(null)
  const path = useRef<SVGPathElement>(null)
  const reduce = useReducedMotion()
  const cue = useCue()
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    const line = path.current!
    if (!ctx || reduce) return
    const bursts = shells.map(([time, x, y], i) => {
      const finale = i === shells.length - 1
      const count = finale ? 170 : 76
      const points = Array.from({ length: count }, (_, n) => {
        const a = Math.PI * 2 * n / count
        const speed = (.51 + .49 * Math.random()) * (n % 3 ? 1 : .73)
        const target = finale ? markAt(n / count) : { x: 80, y: 55 }
        return { dx: Math.cos(a) * speed, dy: Math.sin(a) * speed, target, flicker: n * 8.67 }
      })
      return { time, x, y, finale, points, color: colors[i], heard: false }
    })
    let w = 0, h = 0, frame = 0, previous = 0, elapsed = 0
    function resize() {
      if (w === canvas.clientWidth && h === canvas.clientHeight) return
      w = canvas.clientWidth
      h = canvas.clientHeight
      const dpr = Math.min(1.75, window.devicePixelRatio || 1, Math.sqrt(900000 / (w*h)))
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    function draw(now: number) {
      if (!ctx) return
      const t = elapsed += previous ? Math.min(.09, (now - previous) / 1000) : 0
      previous = now
      ctx.clearRect(0, 0, w, h)
      if (t > 10.1) return
      frame = requestAnimationFrame(draw)
      const size = Math.min(w, h * .65)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      for (const b of bursts) {
        const age = t - b.time
        if (age < -.72 || age > (b.finale ? 3.9 : 2.4)) continue
        const x = w * b.x, y = h * b.y
        if (age < 0) {
          const launch = 1 - (1 + age / .72) ** 2
          const tail = ctx.createLinearGradient(x, y, x, h * .58)
          tail.addColorStop(0, b.color)
          tail.addColorStop(1, '#ffc99900')
          ctx.strokeStyle = tail
          ctx.lineWidth = 2
          ctx.globalAlpha = .9
          ctx.beginPath()
          ctx.moveTo(x + (.5 * w - x) * launch, y + (.58 * h - y) * launch)
          ctx.lineTo(x + (.5 * w - x) * Math.min(1,launch + .15), y + (.58 * h - y) * Math.min(1,launch + .15))
          ctx.stroke()
          continue
        }
        if (!b.heard) { b.heard = true; if (b.time !== 3.78) cue('burst') }
        const radius = size * (b.finale ? .42 : .32)
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
        glow.addColorStop(0, b.color)
        glow.addColorStop(1, b.color + '00')
        ctx.globalAlpha = .6 * Math.exp(-age * 3)
        ctx.fillStyle = glow
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
        const spread = radius * (1 - Math.exp(-age * 2.35))
        const trace = radius * .22 * Math.exp(-age * 2.2)
        const drop = size * .046 * age * age
        const u = b.finale ? unit((age - .72) / 1.94) : 0
        const blend = u * u * (3 - 2 * u)
        const fade = b.finale ? unit(3.9 - age) : unit((2.3 - age) / 1.6)
        const scale = size * .76 / 160
        ctx.strokeStyle = b.color
        ctx.fillStyle = '#fff6db'
        for (const p of b.points) {
          const px = x + p.dx * spread * (1 - blend) + (p.target.x - 80) * scale * blend
          const py = y + (p.dy * spread + drop) * (1 - blend) + (p.target.y - 55) * scale * blend
          ctx.globalAlpha = fade * (.71 + .28 * Math.sin(age * 11 + p.flicker))
          ctx.lineWidth = b.finale ? 2.15 : 1.6
          ctx.beginPath()
          ctx.moveTo(px, py)
          ctx.lineTo(px - p.dx * trace, py - p.dy * trace - (1 - blend) * age * 3)
          ctx.stroke()
          ctx.fillRect(px - .8, py - .8, 1.6, 1.6)
        }
      }
      if (t >= 8.34 && line.parentElement!.style.opacity !== '1') line.parentElement!.style.opacity = String(unit((t - 8.34) / .64))
    }
    frame = requestAnimationFrame(draw)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [reduce, cue])
  return <>
    <canvas ref={ref} aria-hidden />
    <svg className="ny-sky-mark" viewBox="0 0 160 110" aria-hidden style={{ opacity: reduce ? 1 : 0 }}>
      <defs><linearGradient id="ny-loop-foil"><stop stopColor="#ffe7a4" /><stop offset=".52" stopColor="#fff5ce" /><stop offset="1" stopColor="#ff93ac" /></linearGradient></defs>
      <path ref={path} d={LOOP_PATH} fill="none" stroke="url(#ny-loop-foil)" strokeWidth="3" />
      <path d={MARK_HEART_PATH} fill="#ff91a2" stroke="#fff1ce" strokeWidth="1.2" />
    </svg>
  </>
}
