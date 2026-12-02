import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import emojiMap from './emoji-map.json'

// Реакции. Анимации — Noto Animated Emoji (Google, CC BY 4.0), файлы лежат в public/emoji.
export const QUICK_REACTIONS = ['❤️', '🥰', '😘', '🤗', '😂', '🥺']
export const ALL_REACTIONS = Object.keys(emojiMap).filter((e) => !QUICK_REACTIONS.includes(e))

const codes = emojiMap as Record<string, string>
const cache = new Map<string, Promise<unknown>>()
function loadAnim(code: string) {
  if (!cache.has(code)) cache.set(code, fetch(`${import.meta.env.BASE_URL}emoji/${code}.json`).then((r) => (r.ok ? r.json() : Promise.reject())))
  return cache.get(code)!
}

/** Эмодзи с анимацией. loop — постоянно (панель реакций), иначе один раз при появлении. */
export function AnimatedEmoji({ emoji, size = 28, loop = false, play = true }: { emoji: string; size?: number; loop?: boolean; play?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const code = codes[emoji]
  useEffect(() => {
    if (!code || !ref.current || reduce || !play) return
    let anim: ReturnType<typeof lottie.loadAnimation> | undefined
    let dead = false
    loadAnim(code)
      .then((data) => {
        if (dead || !ref.current) return
        ref.current.classList.add('ready')
        anim = lottie.loadAnimation({ container: ref.current, renderer: 'svg', loop, autoplay: true, animationData: structuredClone(data) })
      })
      .catch(() => undefined)
    return () => {
      dead = true
      anim?.destroy()
    }
  }, [code, loop, reduce, play])
  return (
    <span className="anim-emoji" style={{ width: size, height: size, fontSize: size * 0.82 }} role="img" aria-label={emoji}>
      <span ref={ref} className="anim-emoji-canvas" />
      <span className="anim-emoji-fallback" aria-hidden>
        {emoji}
      </span>
    </span>
  )
}

/** Полный список реакций, открывается стрелкой вниз. */
export function ReactionPicker({ onPick, selected }: { onPick: (e: string) => void; selected?: string }) {
  return (
    <motion.div
      className="reaction-picker"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
    >
      <div className="reaction-grid">
        {ALL_REACTIONS.map((e, i) => (
          <motion.button
            key={e}
            className={selected === e ? 'on' : ''}
            aria-label={`Поставить ${e}`}
            onClick={() => onPick(e)}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.012 * i }}
            whileTap={{ scale: 1.3 }}
          >
            <AnimatedEmoji emoji={e} size={32} loop />
          </motion.button>
        ))}
      </div>
    </motion.div>
  )
}

/** Эффект при постановке реакции: крупная анимированная реакция поднимается над сообщением, вокруг — искорки. */
export function ReactionBurst({ emoji }: { emoji: string }) {
  const reduce = useReducedMotion()
  if (reduce) return null
  const sparks = Array.from({ length: 7 }, (_, i) => {
    const a = (-160 + i * 23) * (Math.PI / 180)
    return { x: Math.cos(a) * 46, y: Math.sin(a) * 46 - 10 }
  })
  return (
    <span className="reaction-burst" aria-hidden>
      <motion.span className="burst-main" initial={{ scale: 0.3, y: 10, opacity: 0 }} animate={{ scale: [0.3, 1.25, 1], y: -38, opacity: [0, 1, 1, 0] }} transition={{ duration: 1.5, times: [0, 0.25, 0.8, 1] }}>
        <AnimatedEmoji emoji={emoji} size={64} />
      </motion.span>
      {sparks.map((s, i) => (
        <motion.span key={i} className="burst-spark" initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }} animate={{ x: s.x, y: s.y, scale: 1, opacity: [0, 1, 0] }} transition={{ duration: 0.8, delay: 0.1 + i * 0.02 }}>
          {emoji}
        </motion.span>
      ))}
    </span>
  )
}
