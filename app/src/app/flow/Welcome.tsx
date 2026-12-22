import { coverPage } from '../coverage'
import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LOOP_PATH, MARK_HEART_PATH } from '../../brand/Brand'
import './flow.css'

const ease = [0.22, 0.62, 0.3, 1] as const

// Доля контура, которая прорисовывается: как в видео, петля чуть не замыкается снизу справа.
const SPLASH_DRAWN = 0.93
const HEART_TRANSFORM = 'translate(80 56) scale(0.82) translate(-80 -45)'

type Flight = { x: number; y: number; scale: number; ox: string; oy: string }

// Заставка Infinity: контур прорисовывается от центра, на пересечении появляется сердце, затем надпись.
// Раскадровка по видео владельца: 0–850 мс петля от центра (левая, затем правая), 600–950 forever.,
// 850–1050 сердце, 1100–1450 подпись. После первого открытия ниже проявляется фраза о доме.
// В конце фон растворяется, а сердце перелетает на своё место между аватарами в «Мы».
// Нажатие пропускает.
export function SplashScreen({ onDone, first = false }: { onDone: () => void; first?: boolean }) {
  const reduce = useReducedMotion()
  const heartRef = useRef<SVGPathElement>(null)
  const overlayRef = useRef<SVGSVGElement>(null)
  const [leaving, setLeaving] = useState(false)
  const [flight, setFlight] = useState<Flight | null>(null)

  useLayoutEffect(() => {
    if (!leaving) return coverPage()
  }, [leaving])

  const leave = useCallback(() => {
    if (leaving) return
    setLeaving(true)
    const from = heartRef.current?.getBoundingClientRect()
    const box = overlayRef.current?.getBoundingClientRect()
    const to = document.querySelector('[data-home-heart] svg')?.getBoundingClientRect()
    if (reduce || !from || !box || !to || !to.width) {
      window.setTimeout(onDone, reduce ? 200 : 450)
      return
    }
    const fx = from.left + from.width / 2
    const fy = from.top + from.height / 2
    setFlight({
      x: to.left + to.width / 2 - fx,
      y: to.top + to.height / 2 - fy,
      scale: to.width / from.width,
      ox: `${fx - box.left}px`,
      oy: `${fy - box.top}px`,
    })
    window.setTimeout(onDone, 950)
  }, [leaving, onDone, reduce])

  useEffect(() => {
    const t = window.setTimeout(leave, reduce ? 600 : first ? 4400 : 2300)
    return () => window.clearTimeout(t)
  }, [leave, reduce, first])

  const fade = { opacity: leaving ? 0 : 1 }

  return (
    <motion.main className="flow-screen splash-screen" onClick={leave} exit={{ opacity: 0, transition: { duration: 0.25 } }} aria-label="forever. You. Me. Always.">
      <motion.div className="splash-bg" animate={fade} transition={{ duration: 0.7, delay: leaving ? 0.15 : 0 }} />
      <div className="splash-mark">
        <motion.svg viewBox="0 0 160 110" width={190} aria-hidden animate={fade} transition={{ duration: 0.35 }}>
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
        </motion.svg>
        {/* сердце отдельным слоем, чтобы улететь в дом */}
        <motion.div
          className="splash-heart"
          style={{ originX: flight?.ox ?? '50%', originY: flight?.oy ?? '50%' }}
          animate={flight ? { x: flight.x, y: flight.y, scale: flight.scale } : { x: 0, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 90, damping: 15, mass: 0.9 }}
        >
          <svg ref={overlayRef} viewBox="0 0 160 110" width={190} aria-hidden>
            <g transform={HEART_TRANSFORM}>
              <motion.path
                ref={heartRef}
                d={MARK_HEART_PATH}
                fill="var(--heart)"
                style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }}
                initial={reduce ? false : { scale: 0, opacity: 0 }}
                animate={leaving ? { scale: 1, opacity: 1, fill: 'var(--heart-solid)' } : { scale: [0, 1.2, 1], opacity: 1 }}
                transition={leaving ? { duration: 0.6 } : { delay: 0.85, duration: 0.4, ease }}
              />
            </g>
          </svg>
        </motion.div>
      </div>
      <motion.div className="splash-text" animate={fade} transition={{ duration: 0.35 }}>
        <motion.p className="splash-word" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.5, ease }}>
          forever.
        </motion.p>
        <motion.p className="splash-tag" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.45, ease }}>
          YOU. ME. ALWAYS.
        </motion.p>
        {first && (
          <motion.p className="splash-quote" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.75, duration: 0.9, ease }}>
            Дом — это не всегда место.
            <br />
            Иногда это человек.
          </motion.p>
        )}
      </motion.div>
    </motion.main>
  )
}
