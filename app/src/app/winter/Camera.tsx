import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import { Particles } from './Particles'
import cabin from './cabin.webp'

// The cabin and each snow layer share a vanishing point at the doorway.
// Project the flakes independently so nearby ones pass the viewer on entry.
function Snow({ approaching }: { approaching: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const travel = useRef<number | null>(null)
  useEffect(() => {
    travel.current = approaching ? performance.now() : null
  }, [approaching])
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const random = Math.random
    const snow = Array.from({ length: 142 }, () => ({
      x: random() * 1.2 - .6, y: random() * 1.2 - .88,
      z: .18 + random() ** .65 * 1.72, speed: .027 + random() * .025,
      angle: random() * 6.28, radius: .6 + random() * 1.1,
    }))
    let w = 0, h = 0, last = 0, frame = 0
    const resize = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * ratio
      canvas.height = h * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw)
      if (!w || !h || t - last < 16) return
      const dt = Math.min(.05, (t - last) / 1000)
      last = t
      const phase = travel.current === null ? 0 : Math.max(0, Math.min(1, (t - travel.current) / 1250))
      const camera = 1.28 * phase ** 2
      ctx.clearRect(0, 0, w, h)
      for (const f of snow) {
        f.y += dt * f.speed / f.z
        f.x += dt * (.012 + .027 * Math.sin(t * .001 + f.angle)) / f.z
        if (f.y > .38) { f.y = -.8; f.x = random() - .5 }
        if (f.x > .6) f.x -= 1.2
        if (f.x < -.6) f.x += 1.2
        const depth = f.z - camera
        if (depth < .06) continue
        const scale = f.z / depth
        const x = w * (.5 + scale * f.x), y = h * (.675 + scale * f.y)
        if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue
        const r = Math.min(24, f.radius / depth)
        ctx.globalAlpha = (.52 + .24 * Math.sin(f.angle + t * .001)) * Math.min(1, depth * 2.2)
        if (r > 2.4) {
          const light = ctx.createRadialGradient(x, y, 0, x, y, r * 2)
          light.addColorStop(0, '#fff8ec')
          light.addColorStop(1, '#ffe6d400')
          ctx.fillStyle = light
          ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4)
        } else {
          ctx.fillStyle = '#fff6e8'
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    frame = requestAnimationFrame(draw)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [])
  return <canvas aria-hidden ref={ref} />
}

export function Exterior({ entering, final, burst }: { entering: boolean; final: boolean; burst: boolean }) {
  const reduce = useReducedMotion()
  return <div className={'ny-outside' + (entering ? ' entering' : '') + (final ? ' evening' : '')} aria-hidden>
    <div className="ny-view" style={{ backgroundImage: 'url(' + cabin + ')' }}>
      <div className="ny-glow" />
      {entering && <div className="ny-threshold" />}
    </div>
    {!final && <i className="ny-shooting" />}
    {!reduce && (burst ? <Particles /> : <Snow approaching={entering} />)}
  </div>
}
