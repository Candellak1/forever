import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

// Бесконечный фон сцены подарка: мягкий снег (декабрь–февраль) и мерцающие искорки.
// Рисуется на canvas, засыпает, когда вкладка скрыта. При уменьшении движения — один статичный кадр.
// gust: каждое новое значение даёт короткий вихрь от центра (раскрытие коробочки).

type Flake = { x: number; y: number; r: number; vy: number; vx: number; sway: number; phase: number; a: number }
type Spark = { x: number; y: number; s: number; phase: number; speed: number }

function sprite(core: string, glow: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  grad.addColorStop(0, core)
  grad.addColorStop(0.35, core)
  grad.addColorStop(0.6, glow)
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 32, 32)
  return c
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath()
  ctx.moveTo(x, y - s)
  ctx.quadraticCurveTo(x, y, x + s, y)
  ctx.quadraticCurveTo(x, y, x, y + s)
  ctx.quadraticCurveTo(x, y, x - s, y)
  ctx.quadraticCurveTo(x, y, x, y - s)
  ctx.fill()
}

export function Ambient({ gust = 0 }: { gust?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const gustRef = useRef(0)
  const reduce = useReducedMotion()

  useEffect(() => {
    if (gust) gustRef.current = 1
  }, [gust])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dark = document.documentElement.dataset.theme === 'dark'
    const month = new Date().getMonth()
    const snowy = month === 11 || month <= 1
    const flakeImg = dark ? sprite('rgba(255,250,253,.95)', 'rgba(255,190,222,.35)') : sprite('rgba(255,255,255,1)', 'rgba(236,160,195,.45)')
    const sparkColor = dark ? 'rgba(255,214,234,' : 'rgba(195,107,139,'
    let w = 0
    let h = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    const makeFlake = (anywhere: boolean): Flake => {
      const r = rnd(1.2, 4.2)
      return { x: rnd(0, w), y: anywhere ? rnd(0, h) : rnd(-40, -8), r, vy: 10 + r * 9, vx: 0, sway: rnd(8, 22), phase: rnd(0, Math.PI * 2), a: rnd(0.55, 1) }
    }
    const makeSpark = (): Spark => ({ x: rnd(0.06, 0.94) * w, y: rnd(0.05, 0.9) * h, s: rnd(2.5, 6), phase: rnd(0, Math.PI * 2), speed: rnd(0.5, 1.2) })
    const count = Math.round(Math.min(70, (w * h) / (snowy ? 8000 : 26000)))
    const flakes = Array.from({ length: count }, () => makeFlake(true))
    const sparks = Array.from({ length: 12 }, makeSpark)

    let raf = 0
    let last = performance.now()
    const draw = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      ctx.clearRect(0, 0, w, h)
      if (gustRef.current === 1) {
        gustRef.current = 0.99
        for (const f of flakes) {
          const dx = f.x - w / 2
          const dy = f.y - h * 0.48
          const d = Math.max(40, Math.hypot(dx, dy))
          f.vx += (dx / d) * 260
          f.vy -= (dy / d) * 160 + 60
        }
      }
      for (const f of flakes) {
        f.phase += dt * 0.9
        f.vx *= 1 - dt * 1.6
        f.vy += (10 + f.r * 9 - f.vy) * dt * 1.2
        f.x += (f.vx + Math.sin(f.phase) * f.sway * 0.6) * dt
        f.y += f.vy * dt
        if (f.y > h + 12 || f.x < -30 || f.x > w + 30) Object.assign(f, makeFlake(false))
        const size = f.r * 4
        ctx.globalAlpha = f.a
        ctx.drawImage(flakeImg, f.x - size / 2, f.y - size / 2, size, size)
      }
      ctx.globalAlpha = 1
      for (const s of sparks) {
        s.phase += dt * s.speed * 1.4
        const a = Math.max(0, Math.sin(s.phase))
        if (s.phase > Math.PI * 2) Object.assign(s, makeSpark(), { phase: 0 })
        ctx.fillStyle = `${sparkColor}${(a * 0.75).toFixed(3)})`
        star(ctx, s.x, s.y, s.s * (0.6 + a * 0.4))
      }
      if (!reduce) raf = requestAnimationFrame(draw)
    }

    const start = () => {
      cancelAnimationFrame(raf)
      last = performance.now()
      raf = requestAnimationFrame(draw)
    }
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : !reduce && start())
    const onResize = () => {
      resize()
      if (reduce) draw(last)
    }
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVisibility)
    if (reduce) draw(last)
    else start()
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [reduce])

  return <canvas ref={ref} className="ambient" aria-hidden />
}
