import { observePage } from '../coverage'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { currentSeason, type SeasonKind } from '../season'

// Бесконечный сезонный фон на canvas: снег, лепестки, светлячки, листья или сердечки и мерцающие искорки.
// Засыпает, когда вкладка скрыта. При уменьшении движения или выключенном «Живом фоне» — один статичный кадр.
// gust: каждое новое значение даёт короткий вихрь от центра (раскрытие коробочки).

type Bit = { path?: Path2D; x: number; y: number; r: number; vy: number; vx: number; sway: number; phase: number; a: number; rot: number; spin: number; tone: number }
type Spark = { x: number; y: number; s: number; phase: number; speed: number }

function glowSprite(core: string, glow: string) {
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

function petal(r: number) {
  const ctx = new Path2D()
  ctx.moveTo(0, -r)
  ctx.bezierCurveTo(r * 0.9, -r * 0.6, r * 0.7, r * 0.7, 0, r)
  ctx.bezierCurveTo(-r * 0.7, r * 0.7, -r * 0.9, -r * 0.6, 0, -r)
  return ctx
}

function leaf(r: number) {
  const ctx = new Path2D()
  ctx.moveTo(0, -r * 1.3)
  ctx.quadraticCurveTo(r * 1.1, 0, 0, r * 1.3)
  ctx.quadraticCurveTo(-r * 1.1, 0, 0, -r * 1.3)
  return ctx
}

function heart(r: number) {
  const ctx = new Path2D()
  ctx.moveTo(0, r * 0.9)
  ctx.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.7, -r * 1.4, 0, -r * 0.45)
  ctx.bezierCurveTo(r * 0.7, -r * 1.4, r * 1.6, -r * 0.2, 0, r * 0.9)
  return ctx
}

const palette = {
  light: {
    petals: ['#f7b3cd', '#ffd3e3', '#f2a0c0', '#fbe2ec'],
    leaves: ['#e59a7c', '#d97f6e', '#e8b48d', '#c96f84'],
    hearts: ['#e48db3', '#f2a9c8', '#c96f9c'],
    spark: 'rgba(195,107,139,',
  },
  dark: {
    petals: ['#f6a9c8', '#ffcfe1', '#e58fb5', '#ffe3ee'],
    leaves: ['#e7a27f', '#d98472', '#f0c193', '#d77d95'],
    hearts: ['#f29bc2', '#ffc2dc', '#d86f9f'],
    spark: 'rgba(255,214,234,',
  },
}

export function Ambient({ gust = 0, density = 1, kind, live = true }: { gust?: number; density?: number; kind?: SeasonKind; live?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const gustRef = useRef(0)
  const reduce = useReducedMotion()
  const still = Boolean(reduce) || !live

  useEffect(() => {
    if (gust) gustRef.current = 1
  }, [gust])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dark = document.documentElement.dataset.theme === 'dark'
    const season = currentSeason()
    const type = kind ?? season.kind
    const colors = dark ? palette.dark : palette.light
    const snowImg = type === 'snow' && (dark ? glowSprite('rgba(255,250,253,.95)', 'rgba(255,190,222,.35)') : glowSprite('rgba(255,255,255,1)', 'rgba(236,160,195,.45)'))
    const flyImg = type === 'fireflies' && (dark ? glowSprite('rgba(255,244,214,1)', 'rgba(255,186,140,.5)') : glowSprite('rgba(255,250,235,1)', 'rgba(240,150,120,.55)'))
    let w = 0
    let h = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      if (w && w === canvas.clientWidth && h === canvas.clientHeight) return
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    const fall = type !== 'fireflies'
    const make = (anywhere: boolean): Bit => {
      const r = type === 'snow' ? rnd(1.2, 4.2) : type === 'fireflies' ? rnd(2.4, 4.4) : rnd(3.2, 6.5)
      const speed = type === 'snow' ? 10 + r * 9 : type === 'fireflies' ? 0 : 14 + r * 3
      return {
        x: rnd(0, w),
        y: anywhere || !fall ? rnd(0, h) : rnd(-40, -8),
        r,
        path: type === 'petals' ? petal(r) : type === 'leaves' ? leaf(r) : type === 'hearts' ? heart(r) : undefined,
        vy: speed,
        vx: 0,
        sway: type === 'fireflies' ? rnd(10, 26) : rnd(8, 26),
        phase: rnd(0, Math.PI * 2),
        a: type === 'snow' ? rnd(0.55, 1) : rnd(0.65, 0.95),
        rot: rnd(0, Math.PI * 2),
        spin: rnd(-1.4, 1.4),
        tone: Math.floor(rnd(0, 4)),
      }
    }
    const per = { snow: 8000, petals: 16000, fireflies: 22000, leaves: 20000, hearts: 18000 }[type]
    const boost = season.festive ? 1.4 : 1
    const count = Math.round(Math.min(80, ((w * h) / per) * density * boost))
    const bits = Array.from({ length: count }, () => make(true))
    const makeSpark = (): Spark => ({ x: rnd(0.06, 0.94) * w, y: rnd(0.05, 0.9) * h, s: rnd(2.5, 6), phase: rnd(0, Math.PI * 2), speed: rnd(0.5, 1.2) })
    const sparks = Array.from({ length: Math.round(12 * density * boost) }, makeSpark)
    const baseSpeed = (b: Bit) => (type === 'snow' ? 10 + b.r * 9 : type === 'fireflies' ? 0 : 14 + b.r * 3)

    const sparkColors: string[] = []
    const drawBit = (b: Bit) => {
      if (snowImg) {
        ctx.globalAlpha = b.a
        const size = b.r * 4
        ctx.drawImage(snowImg, b.x - size / 2, b.y - size / 2, size, size)
        return
      }
      if (flyImg) {
        ctx.globalAlpha = b.a * (0.35 + 0.65 * Math.max(0, Math.sin(b.phase * 1.7)))
        const size = b.r * 6
        ctx.drawImage(flyImg, b.x - size / 2, b.y - size / 2, size, size)
        return
      }
      ctx.globalAlpha = b.a
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(b.rot)
      if (type === 'petals') {
        ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(b.phase)))
        ctx.fillStyle = colors.petals[b.tone % colors.petals.length]
        ctx.fill(b.path!)
      } else if (type === 'leaves') {
        ctx.scale(0.45 + 0.55 * Math.abs(Math.cos(b.phase)), 1)
        ctx.fillStyle = colors.leaves[b.tone % colors.leaves.length]
        ctx.fill(b.path!)
        ctx.globalAlpha *= 0.5
        ctx.fillRect(-0.4, -b.r * 1.1, 0.8, b.r * 2.2)
      } else {
        ctx.fillStyle = colors.hearts[b.tone % colors.hearts.length]
        ctx.fill(b.path!)
      }
      ctx.restore()
    }

    let raf = 0
    let last = performance.now()
    const frame = (t: number) => {
      const dt = still ? 0 : Math.min(0.05, (t - last) / 1000)
      last = t
      ctx.clearRect(0, 0, w, h)
      if (gustRef.current === 1) {
        gustRef.current = 0.99
        for (const b of bits) {
          const dx = b.x - w / 2
          const dy = b.y - h * 0.48
          const d = Math.max(40, Math.hypot(dx, dy))
          b.vx += (dx / d) * 260
          b.vy -= (dy / d) * 160 + 60
        }
      }
      // Only opening a gift changes a particle's velocity. The normal sky
      // starts at terminal speed, including after each respawn.
      const disturbed = gustRef.current !== 0
      for (const b of bits) {
        b.phase += dt * 0.9
        if (b.path) b.rot += dt * b.spin
        if (disturbed) {
          b.vx *= 1 - dt * 1.6
          if (fall) b.vy += (baseSpeed(b) - b.vy) * dt * 1.2
          else b.vy *= 1 - dt * 1.6
        }
        if (fall) {
          b.x += (b.vx + Math.sin(b.phase) * b.sway * 0.6) * dt
          b.y += b.vy * dt
          if (b.y > h + 16 || b.x < -30 || b.x > w + 30) Object.assign(b, make(false))
        } else {
          b.x += (b.vx + Math.sin(b.phase * 0.7) * b.sway * 0.5) * dt
          b.y += (b.vy + Math.cos(b.phase * 0.5) * b.sway * 0.4) * dt
          if (b.y < -20 || b.y > h + 20 || b.x < -20 || b.x > w + 20) Object.assign(b, make(true))
        }
        const margin = b.r * (flyImg ? 3 : 2) + 1
        if (b.x > -margin && b.y > -margin && b.x < w + margin && b.y < h + margin) drawBit(b)
      }
      ctx.globalAlpha = 1
      for (const s of sparks) {
        s.phase += dt * s.speed * 1.4
        const a = still ? 0.6 : Math.max(0, Math.sin(s.phase))
        if (s.phase > Math.PI * 2) Object.assign(s, makeSpark(), { phase: 0 })
        if (!a) continue
        const alpha = Math.round(a * 750)
        ctx.fillStyle = sparkColors[alpha] ??= `${colors.spark}${(alpha / 1000).toFixed(3)})`
        star(ctx, s.x, s.y, s.s * (0.6 + a * 0.4))
      }
      if (!still) raf = requestAnimationFrame(frame)
    }

    const start = () => {
      cancelAnimationFrame(raf)
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    const onVisible = (visible: boolean) => {
      if (!visible) cancelAnimationFrame(raf)
      else if (!still) start()
    }
    const onVisibility = () => onVisible(!document.hidden)
    const onResize = () => {
      resize()
      if (still) frame(last)
    }
    window.addEventListener('resize', onResize)
    // The call's own sky is above the page, so it remains animated.
    const call = canvas.closest('.forever-call')
    const stop = call ? undefined : observePage(onVisible)
    if (call) {
      document.addEventListener('visibilitychange', onVisibility)
      onVisibility()
    }
    if (still) frame(last)
    return () => {
      cancelAnimationFrame(raf)
      stop?.()
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
      // Release full-screen backing storage when switching screens/themes.
      canvas.width = 0
    }
  }, [still, density, kind])

  return <canvas ref={ref} className="ambient" aria-hidden />
}
