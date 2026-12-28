import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { Particles } from './Particles'
import cabin from './cabin.webp'
import { Lights } from './Lights'
import { InfinityMark } from '../../brand/Brand'

// The cabin and each snow layer share a vanishing point at the doorway.
// Project the flakes independently so nearby ones pass the viewer on entry.
export function Snow({ approaching }: { approaching: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const travel = useRef<number | null>(null)
  useEffect(() => {
    travel.current = approaching ? performance.now() : null
  }, [approaching])
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const soft = document.createElement('canvas')
    soft.width = soft.height = 64
    const paint = soft.getContext('2d')!
    const light = paint.createRadialGradient(32,32,0,32,32,32)
    light.addColorStop(0, '#fff8ec')
    light.addColorStop(1, '#ffe6d400')
    paint.fillStyle = light
    paint.fillRect(0,0,64,64)
    const random = Math.random
    const snow = Array.from({ length: 142 }, () => ({
      x: random() * 1.2 - .6, y: random() * 1.2 - .88,
      z: .18 + random() ** .65 * 1.72, speed: .027 + random() * .025,
      angle: random() * 6.28, radius: .6 + random() * 1.1,
    }))
    let w = 0, h = 0, last = 0, frame = 0
    const resize = () => {
      if (w === canvas.clientWidth && h === canvas.clientHeight) return
      w = canvas.clientWidth
      h = canvas.clientHeight
      const ratio = Math.min(1.5, window.devicePixelRatio || 1, Math.sqrt(640000 / (w*h)))
      canvas.width = w * ratio
      canvas.height = h * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw)
      if (!w || !h || t - last < 12) return
      // The room and the flash completely cover the outside by this point.
      if (travel.current !== null && t - travel.current > 1310) return
      const dt = Math.min(.05, (t - last) / 1000)
      last = t
      const phase = travel.current === null ? 0 : Math.max(0, Math.min(1, (t - travel.current) / 1600))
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
          ctx.drawImage(soft, x - r * 2, y - r * 2, r * 4, r * 4)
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

// Only the outside painting gates the reveal. Never wait for the full album
// or hold the door closed if the connection is slow.
export function Signature() {
  const [ready, show] = useState(false)
  useEffect(() => {
    const art = new Image()
    let alive = true
    const reveal = () => { if (alive) show(true) }
    const timer = window.setTimeout(reveal, 2400)
    // Avoid first-use fallback font lookup at the envelope and album reveal.
    for (const font of ['400 18px Lora', 'italic 400 20px Lora', '500 26px Caveat', '700 32px Caveat']) {
      void document.fonts.load(font, 'Год 2027').catch(() => {})
    }
    art.src = cabin
    void art.decode().then(reveal, reveal)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [])
  return <div className={'ny-signature-sky' + (ready ? ' ready' : '')} aria-hidden>
    <InfinityMark width={51} />
  </div>
}

export function Exterior({ entering, final, burst }: { entering: boolean; final: boolean; burst: boolean }) {
  const reduce = useReducedMotion()
  return <div className={'ny-outside' + (entering ? ' entering' : '') + (final ? ' evening' : '')} aria-hidden>
    <div className="ny-view" style={{ backgroundImage: 'url(' + cabin + ')' }}>
      <div className="ny-glow" />
      {!final && <>
        <Lights />
        <div className="ny-chimney"><i /><i /><i /></div>
        {entering && <>
          <div className="ny-threshold"><i style={{ backgroundImage: 'url(' + cabin + ')' }} /></div>
          <div className="ny-spill" />
        </>}
      </>}
    </div>
    {!final && <i className="ny-shooting" />}
    {burst ? <Particles /> : !reduce && <Snow approaching={entering} />}
  </div>
}
