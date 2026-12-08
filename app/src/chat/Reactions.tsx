import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import emojiMap from './emoji-map.json'
import { Emoji } from './appleEmoji'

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

export function MessageReactions({ reactions, meId, heartReplay, onReact }: {
  reactions: Record<string, string[]>
  meId: string
  heartReplay: number
  onReact: (emoji: string) => void
}) {
  const rail = useRef<HTMLDivElement>(null)
  const previous = useRef({ reactions, heartReplay })
  const reduce = useReducedMotion()
  const entries = Object.entries(reactions)

  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { reactions, heartReplay }
    if (reduce || document.hidden) return
    for (const badge of rail.current?.querySelectorAll<HTMLButtonElement>('[data-reaction]') ?? []) {
      const emoji = badge.dataset.reaction!
      const added = reactions[emoji].some(member => !before.reactions[emoji]?.includes(member))
      if (added || (emoji === '❤️' && heartReplay !== before.heartReplay)) pulseBadge(badge)
    }
  }, [reactions, heartReplay, reduce])

  if (!entries.length) return null
  return (
    <div
      className="message-reactions"
      ref={rail}
      onPointerDown={event => event.stopPropagation()}
      onPointerUp={event => event.stopPropagation()}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation() }}
    >
      {entries.map(([emoji, who]) => (
        <button
          key={emoji}
          type="button"
          className="message-reaction"
          data-reaction={emoji}
          aria-label={`Реакция ${emoji}${who.length > 1 ? `, ${who.length}` : ''}`}
          aria-pressed={who.includes(meId)}
          onClick={event => {
            event.stopPropagation()
            onReact(emoji)
          }}
        >
          <span className="message-reaction-disc" aria-hidden />
          <span className="message-reaction-symbol" aria-hidden><Emoji ch={emoji} /></span>
          {who.length > 1 && <small aria-hidden>{who.length}</small>}
        </button>
      ))}
    </div>
  )
}

function pulseBadge(badge: HTMLButtonElement) {
  const symbol = badge.querySelector('.message-reaction-symbol')!
  const disc = badge.querySelector('.message-reaction-disc')!
  for (const element of [symbol, disc]) element.getAnimations().forEach(animation => animation.cancel())
  symbol.animate([
    { transform: 'scale(.45) rotate(-12deg)', offset: 0 },
    { transform: 'scale(2.5) rotate(8deg)', offset: .19 },
    { transform: 'scale(1.9) rotate(-7deg)', offset: .39 },
    { transform: 'scale(2.25) rotate(5deg)', offset: .60 },
    { transform: 'scale(1.16) rotate(-3deg)', offset: .88 },
    { transform: 'scale(1) rotate(0deg)', offset: 1 },
  ], { duration: 1500, easing: 'ease-in-out' })
  disc.animate([
    { opacity: 0, transform: 'scale(.65)', offset: 0 },
    { opacity: 0, transform: 'scale(.65)', offset: .76 },
    { opacity: 1, transform: 'scale(1.1)', offset: .93 },
    { opacity: 1, transform: 'scale(1)', offset: 1 },
  ], { duration: 1500 })
}
