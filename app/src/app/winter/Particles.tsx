import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'

export function Particles() {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx || reduce) return
    let w = 0, h = 0, frame = 0, last = 0, next = 0
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      const scale = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = w * scale
      canvas.height = h * scale
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    const rand = Math.random
    let sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = []
    function draw(t: number) {
      frame = requestAnimationFrame(draw)
      if (!w || !h || !ctx || t - last < 16) return
      const dt = Math.min(.045, (t - last) / 1000)
      last = t
      ctx.clearRect(0, 0, w, h)
      if (t >= next) {
        const x = w * (.14 + rand() * .72), y = h * (.09 + rand() * .23)
        const color = ['#ffc79d', '#fff2bd', '#ff96ae'][Math.floor(rand() * 3)]
        for (let i = 0; i < 68; i++) {
          const a = i * Math.PI / 34, speed = (52 + rand() * 115) * Math.min(1, w / 390)
          sparks.push({ x, y, vx: Math.sin(a) * speed, vy: Math.cos(a) * speed, color, life: .8 + rand() * .7 })
        }
        next = t + 680 + rand() * 620
      }
      ctx.globalCompositeOperation = 'lighter'
      for (const p of sparks) {
        ctx.globalAlpha = Math.min(1, p.life)
        ctx.lineWidth = 1.65
        ctx.strokeStyle = p.color
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vx *= Math.exp(-dt * .55)
        p.vy += (72 - p.vy * .55) * dt
        p.life -= dt
        ctx.lineTo(p.x + p.vx * .046, p.y + p.vy * .046)
        ctx.stroke()
      }
      sparks = sparks.filter(p => p.life > 0)
    }
    frame = requestAnimationFrame(draw)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [reduce])
  return <canvas ref={ref} aria-hidden />
}
