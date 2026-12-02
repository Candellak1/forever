import { motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'
import { LOOP_PATH, MARK_HEART_PATH } from '../../brand/Brand'
import './flow.css'

const ease = [0.22, 0.62, 0.3, 1] as const

// Приветственная брендовая карточка (по макету 01): знак, forever., подпись и фраза о доме.
export function WelcomeScreen({ onEnter }: { onEnter: () => void }) {
  return (
    <main className="flow-screen welcome-screen">
      <motion.section className="welcome-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7 }}>
        <svg viewBox="0 0 160 110" width={150} aria-hidden>
          <path d={LOOP_PATH} fill="none" stroke="var(--loop)" strokeWidth={6} strokeLinecap="round" />
          <path d={MARK_HEART_PATH} fill="var(--heart)" />
        </svg>
        <p className="wordmark welcome-word">forever.</p>
        <p className="welcome-tag">You. Me. Always.</p>
        <hr />
        <motion.p className="welcome-quote" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.6, ease }}>
          Дом — это не всегда место. Иногда это человек.
        </motion.p>
        <motion.p className="welcome-small" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7, duration: 0.6 }}>
          Создано с любовью. Только для нас.
        </motion.p>
      </motion.section>
      <motion.button className="pill-btn" onClick={onEnter} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.5, ease }}>
        Войти в наш дом
      </motion.button>
    </main>
  )
}

// Доля контура, которая прорисовывается: как в видео, петля чуть не замыкается снизу справа.
const SPLASH_DRAWN = 0.93

// Заставка Infinity: контур прорисовывается от центра, на пересечении появляется сердце, затем надпись.
// Раскадровка по видео владельца: 0–850 мс петля от центра (левая, затем правая), 600–950 forever.,
// 850–1050 сердце, 1100–1450 подпись. Нажатие пропускает.
export function SplashScreen({ onDone }: { onDone: () => void }) {
  const reduce = useReducedMotion()
  useEffect(() => {
    const t = window.setTimeout(onDone, reduce ? 500 : 2300)
    return () => window.clearTimeout(t)
  }, [onDone, reduce])
  return (
    <motion.main
      className="flow-screen splash-screen"
      onClick={onDone}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      aria-label="forever. You. Me. Always."
    >
      <svg viewBox="0 0 160 110" width={190} aria-hidden>
        <motion.path
          d={LOOP_PATH}
          fill="none"
          stroke="var(--loop)"
          strokeWidth={8}
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: SPLASH_DRAWN }}
          transition={{ duration: 0.85, ease: [0.45, 0.05, 0.35, 1] }}
        />
        <g transform="translate(80 56) scale(0.82) translate(-80 -45)">
          <motion.path
            d={MARK_HEART_PATH}
            fill="var(--heart)"
            style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }}
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: [0, 1.2, 1], opacity: 1 }}
            transition={{ delay: 0.85, duration: 0.4, ease }}
          />
        </g>
      </svg>
      <motion.p className="splash-word" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.5, ease }}>
        forever.
      </motion.p>
      <motion.p className="splash-tag" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.45, ease }}>
        YOU. ME. ALWAYS.
      </motion.p>
    </motion.main>
  )
}
