import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { observePage } from '../app/coverage'

// Эффекты на слова: новое сообщение с ключевой фразой один раз запускает сцену на весь экран.
// Срабатывают только на свежие сообщения (свои и входящие), история при открытии чата их не повторяет.

export type EffectKind = 'hearts' | 'kisses' | 'float' | 'confetti' | 'fireworks' | 'hugs'

const rules: [RegExp, EffectKind][] = [
  [/с\s+новым\s+год|новогод|с\s+рождеств/i, 'fireworks'],
  [/с\s+дн[её]м\s+рожд|поздравляю|ура+\b|урааа|с\s+праздник/i, 'confetti'],
  [/скучаю|соскучил/i, 'float'],
  [/целую|поцелу|чмок/i, 'kisses'],
  [/обнима|обнимаш/i, 'hugs'],
  [/люблю|обожаю|любимая|любимый|love you|❤️❤️❤️/i, 'hearts'],
]

export function effectFor(text: string): EffectKind | null {
  for (const [re, kind] of rules) if (re.test(text)) return kind
  return null
}

const glyphs: Partial<Record<EffectKind, string[]>> = {
  hearts: ['❤️', '💕', '💖', '💗', '💓'],
  kisses: ['💋', '😘', '💋', '💕'],
  float: ['💗', '🤍', '💞', '🩷'],
  hugs: ['🤗', '🫂', '💞', '🧸'],
}
const confettiColors = ['#f2a6c8', '#c9618f', '#ffd36e', '#a9d8ff', '#c7a4f0', '#ff9a8b', '#ffffff']

type P = { x: number; y: number; vx: number; vy: number; s: number; r: number; vr: number; g: string; font?: string; life: number; max: number; color: string; w: number; h: number }

export function EffectLayer({ effect, onDone }: { effect: { kind: EffectKind; id: number } | null; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })

  useEffect(() => {
    if (!effect || reduce) return
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]
    const { kind } = effect
    const parts: P[] = []
    const base = (): P => ({ x: 0, y: 0, vx: 0, vy: 0, s: 1, r: 0, vr: 0, g: '', life: 0, max: 4, color: '', w: 0, h: 0 })

    if (kind === 'hearts' || kind === 'kisses' || kind === 'hugs') {
      for (let i = 0; i < 46; i++)
        parts.push({ ...base(), x: rnd(0, w), y: rnd(-h * 0.9, -20), vy: rnd(140, 260), vx: rnd(-20, 20), s: rnd(22, 40), r: rnd(-0.4, 0.4), vr: rnd(-1, 1), g: pick(glyphs[kind]!), max: 4.5 })
    } else if (kind === 'float') {
      for (let i = 0; i < 34; i++)
        parts.push({ ...base(), x: rnd(0, w), y: h + rnd(10, h * 0.7), vy: -rnd(90, 170), vx: rnd(-10, 10), s: rnd(20, 36), r: rnd(-0.3, 0.3), vr: rnd(-0.6, 0.6), g: pick(glyphs.float!), max: 5 })
    } else if (kind === 'confetti') {
      for (let i = 0; i < 160; i++) {
        const left = i % 2 === 0
        parts.push({ ...base(), x: left ? -10 : w + 10, y: h * rnd(0.55, 0.85), vx: (left ? 1 : -1) * rnd(180, 460), vy: -rnd(420, 820), r: rnd(0, 6), vr: rnd(-10, 10), color: pick(confettiColors), w: rnd(6, 11), h: rnd(9, 16), max: 4.2 })
      }
    } else {
      // Салют: несколько вспышек по очереди.
      for (let b = 0; b < 6; b++) {
        const cx = rnd(w * 0.15, w * 0.85)
        const cy = rnd(h * 0.15, h * 0.5)
        const color = pick(confettiColors)
        for (let i = 0; i < 46; i++) {
          const a = (i / 46) * Math.PI * 2
          const sp = rnd(120, 240)
          parts.push({ ...base(), x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, life: -b * 0.45, max: 1.8, s: rnd(2, 3.4) })
        }
      }
    }

    // Keep the original timeline behind an opaque viewer, including delayed bursts.
    // Skip only painting, so a particle can still cross back into the frame.
    let visible = true
    const stop = observePage(shown => { visible = shown })
    const outside = (p: P, margin: number) => !visible ||
      p.x < -margin || p.y < -margin || p.x > w + margin || p.y > h + margin
    let painted = false
    let raf = 0
    let last = performance.now()
    let elapsed = 0
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      elapsed += dt
      if (painted) ctx.clearRect(0, 0, w, h)
      painted = false
      let alive = 0
      let burstColor = ''
      let burstAlpha = -1
      for (const p of parts) {
        p.life += dt
        if (p.life < 0 || p.life > p.max) continue
        alive++
        const fade = Math.min(1, (p.max - p.life) / 0.6, p.life / 0.15)
        if (kind === 'confetti') {
          p.vy += 900 * dt
          p.vx *= 1 - dt * 1.2
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.r += p.vr * dt
          // Half the diagonal of the largest rotated 11 × 16 strip, plus antialiasing.
          if (outside(p, 11)) continue
          ctx.save()
          ctx.globalAlpha = Math.max(0, fade)
          ctx.translate(p.x, p.y)
          ctx.rotate(p.r)
          ctx.scale(1, Math.cos(p.r * 2))
          ctx.fillStyle = p.color
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
          ctx.restore()
        } else if (kind === 'fireworks') {
          p.vy += 140 * dt
          p.vx *= 1 - dt * 1.6
          p.vy *= 1 - dt * 1.6
          p.x += p.vx * dt
          p.y += p.vy * dt
          if (outside(p, p.s + 1)) continue
          // A burst shares its paint. Keep individual arcs and blending order.
          if (burstAlpha !== fade) ctx.globalAlpha = burstAlpha = fade
          if (burstColor !== p.color) ctx.fillStyle = burstColor = p.color
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2)
          ctx.fill()
        } else {
          p.x += (p.vx + Math.sin(p.life * 2 + p.s) * 24) * dt
          p.y += p.vy * dt
          p.r += p.vr * dt
          if (outside(p, 2 * p.s)) continue
          ctx.save()
          ctx.globalAlpha = Math.max(0, fade)
          ctx.translate(p.x, p.y)
          ctx.rotate(p.r)
          ctx.font = p.font ??= `${p.s}px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif`
          ctx.fillText(p.g, 0, 0)
          ctx.restore()
        }
        painted = true
      }
      if (alive || elapsed < 0.5) raf = requestAnimationFrame(frame)
      else done.current()
    }
    raf = requestAnimationFrame(frame)
    return () => {
      stop()
      cancelAnimationFrame(raf)
      // Discard the full-screen backing store even if the detached node survives a GC cycle.
      canvas.width = 0
    }
  }, [effect, reduce])

  return effect && !reduce ? <canvas ref={ref} className="effect-layer" aria-hidden /> : null
}
