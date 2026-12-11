import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { InfinityMark } from '../../brand/Brand'
import { useGiftContent } from '../privateGift'
import { useAttachment } from '../../chat/useAttachment'
import { Ambient } from './Ambient'
import './flow.css'

// Первое открытие по ссылке получательницы.
// Коробочка открывается за три касания: подпрыгивает → лента ослабевает → крышка слетает.
// Из коробочки поднимается конверт с сургучной печатью. Касание ломает печать, письмо
// проявляется слово за словом, подпись прорисовывается. «В наш дом ♡» ведёт к заставке Infinity.

type Stage = 0 | 1 | 2 | 3
type Phase = 'box' | 'rise' | 'envelope' | 'opening' | 'letter'

const ease = [0.22, 0.62, 0.3, 1] as const
const buzz = (ms: number) => navigator.vibrate?.(ms)

// Коробочка из макета: те же пропорции, светлая лента и бант из двух петель, разделены на части для анимации.
function Box({ stage }: { stage: Stage }) {
  const reduce = useReducedMotion()
  const still = Boolean(reduce)
  const idle = stage < 3 && !still
  const loose = stage >= 2
  const open = stage === 3

  const jump = { y: [0, 5, -38, 0, -7, 0], scaleY: [1, 0.86, 1.07, 0.9, 1.03, 1], scaleX: [1, 1.09, 0.95, 1.07, 0.99, 1] }
  const shake = { rotate: [0, -7, 6, -5, 4, -2, 0], y: [0, -3, 0, -2, 0] }
  const action = still ? {} : stage === 1 ? jump : stage === 2 ? shake : stage === 3 ? { y: [0, 6, 0], scaleY: [1, 0.92, 1] } : {}

  return (
    <svg viewBox="-20 -70 220 220" className="gift-box" aria-hidden>
      <defs>
        <linearGradient id="gb-base" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E19BBB" />
          <stop offset="1" stopColor="#CF7FA3" />
        </linearGradient>
        <linearGradient id="gb-lid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F2BDD5" />
          <stop offset="1" stopColor="#E6A3C3" />
        </linearGradient>
        <linearGradient id="gb-beam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFF6FA" stopOpacity="0.95" />
          <stop offset="1" stopColor="#FFF6FA" stopOpacity="0" />
        </linearGradient>
        <filter id="gb-soft" x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>

      {/* свет изнутри после раскрытия */}
      <motion.path
        d="M34 64 L146 64 L196 -70 L-16 -70 Z"
        fill="url(#gb-beam)"
        initial={{ opacity: 0 }}
        animate={open ? { opacity: still ? 0.6 : [0, 1, 0.65] } : { opacity: 0 }}
        transition={{ duration: 1.2, delay: 0.15 }}
      />

      <motion.ellipse
        cx="90"
        cy="139"
        rx="65"
        ry="7"
        fill="#B86A92"
        opacity={0.2}
        animate={still ? {} : stage === 1 ? { scaleX: [1, 1.06, 0.62, 1, 0.92, 1] } : idle ? { scaleX: [1, 0.92, 1] } : {}}
        transition={stage === 1 ? { duration: 0.85, times: [0, 0.14, 0.45, 0.7, 0.85, 1] } : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* лёгкое бесконечное покачивание, пока подарок ждёт */}
      <motion.g animate={idle ? { y: [0, -5, 0], rotate: [0, -0.8, 0, 0.8, 0] } : { y: 0, rotate: 0 }} transition={{ duration: 3.2, repeat: idle ? Infinity : 0, ease: 'easeInOut' }} style={{ originX: 0.5, originY: 1 }}>
        <motion.g animate={action} transition={{ duration: stage === 2 ? 0.7 : 0.85, ease: 'easeOut', times: stage === 1 ? [0, 0.14, 0.45, 0.7, 0.85, 1] : undefined }} style={{ originX: 0.5, originY: 1 }}>
          {/* основание */}
          <rect x="30" y="62" width="120" height="72" rx="7" fill="url(#gb-base)" />
          <rect x="118" y="62" width="32" height="72" rx="7" fill="#9E4C74" opacity="0.08" />
          <rect x="80" y="62" width="20" height="72" fill="#FBE4EF" />

          {/* полоска света между крышкой и основанием, когда лента ослабла */}
          <motion.rect x="32" y="60" width="116" height="5" rx="2.5" fill="#FFF4F9" filter="url(#gb-soft)" initial={{ opacity: 0 }} animate={loose && !open ? { opacity: still ? 0.9 : [0.4, 1, 0.4] } : { opacity: 0 }} transition={{ duration: 1.4, repeat: loose && !open && !still ? Infinity : 0 }} />

          {/* крышка с бантом */}
          <motion.g
            style={{ originX: 0.5, originY: 1 }}
            animate={
              open
                ? still
                  ? { opacity: 0 }
                  : { y: [-5, -34, -150], x: [0, -6, -38], rotate: [-2, -12, -30], opacity: [1, 1, 0] }
                : loose
                  ? { y: -5, rotate: -2 }
                  : { y: 0, rotate: 0 }
            }
            transition={open ? { duration: 1.05, delay: 0.12, times: [0, 0.3, 1], ease: 'easeOut' } : { type: 'spring', stiffness: 260, damping: 12 }}
          >
            <rect x="25" y="50" width="130" height="22" rx="5" fill="url(#gb-lid)" />
            <rect x="80" y="50" width="20" height="22" fill="#FFF0F6" />
            <rect x="32" y="53" width="40" height="4" rx="2" fill="#fff" opacity="0.4" />

            <g fill="none" stroke="#BA5F8A" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
              {/* хвостики ленты */}
              <motion.path d="M88 51 Q83 60 77 70" style={{ originX: 1, originY: 0 }} animate={open ? { rotate: 40, y: 30, opacity: 0 } : loose ? { rotate: 14 } : { rotate: 0 }} transition={{ type: 'spring', stiffness: 180, damping: 10 }} />
              <motion.path d="M92 51 Q97 60 103 70" style={{ originX: 0, originY: 0 }} animate={open ? { rotate: -40, y: 30, opacity: 0 } : loose ? { rotate: -14 } : { rotate: 0 }} transition={{ type: 'spring', stiffness: 180, damping: 10 }} />
              {/* петли банта */}
              <motion.path
                d="M90 49C35 47 44 10 67 28C77 35 86 44 90 49"
                style={{ originX: 1, originY: 1 }}
                animate={open ? { x: -60, y: -70, rotate: -140, opacity: 0 } : loose ? { rotate: -24, y: 5, scaleY: 0.86 } : idle ? { rotate: [0, -4, 0] } : { rotate: 0 }}
                transition={open ? { duration: 0.9, ease: 'easeOut' } : loose ? { type: 'spring', stiffness: 170, damping: 9 } : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              />
              <motion.path
                d="M90 49C145 47 136 10 113 28C103 35 94 44 90 49"
                style={{ originX: 0, originY: 1 }}
                animate={open ? { x: 60, y: -70, rotate: 140, opacity: 0 } : loose ? { rotate: 24, y: 5, scaleY: 0.86 } : idle ? { rotate: [0, 4, 0] } : { rotate: 0 }}
                transition={open ? { duration: 0.9, ease: 'easeOut' } : loose ? { type: 'spring', stiffness: 170, damping: 9 } : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              />
            </g>
            <motion.ellipse cx="90" cy="49" rx="6.5" ry="5.5" fill="#A94F7A" animate={open ? { scale: 0, opacity: 0 } : { scale: 1 }} />
          </motion.g>
        </motion.g>
      </motion.g>
    </svg>
  )
}

const HEART = 'M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z'

// Сердечки и искры, разлетающиеся из центра.
function Burst({ count = 18, spread = 360, from = -90, distance = 120, small = false }: { count?: number; spread?: number; from?: number; distance?: number; small?: boolean }) {
  const items = Array.from({ length: count }, (_, i) => {
    const a = (from - spread / 2 + (spread / count) * (i + 0.5) + ((i * 37) % 11) - 5) * (Math.PI / 180)
    const d = distance * (0.7 + ((i * 53) % 10) / 22)
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: (small ? 8 : 12) + (i % 4) * (small ? 2 : 4), delay: (i % 5) * 0.03, heart: i % 3 !== 2 }
  })
  return (
    <div className="burst" aria-hidden>
      {items.map((h, i) => (
        <motion.svg
          key={i}
          viewBox="0 0 60 60"
          width={h.s}
          height={h.s}
          initial={{ x: 0, y: 0, scale: 0.2, opacity: 0, rotate: 0 }}
          animate={{ x: h.x, y: h.y + 30, scale: 1, opacity: [0, 1, 1, 0], rotate: (i % 2 ? 1 : -1) * 25 }}
          transition={{ duration: 1.5, delay: h.delay, ease: [0.16, 0.8, 0.3, 1] }}
        >
          {h.heart ? (
            <path d={HEART} fill={i % 2 ? 'var(--heart)' : 'var(--accent)'} />
          ) : (
            <path d="M30 2Q30 30 58 30Q30 30 30 58Q30 30 2 30Q30 30 30 2Z" fill="var(--gift-spark)" />
          )}
        </motion.svg>
      ))}
    </div>
  )
}

// Конверт с сургучной печатью. Клапан переворачивается в два приёма, чтобы письмо прошло поверх него.
function Envelope({ opening }: { opening: boolean }) {
  const reduce = useReducedMotion()
  const [flapBack, setFlapBack] = useState(false)
  const t = reduce ? 0.01 : 1

  return (
    <svg viewBox="0 -130 300 330" className="envelope" aria-hidden>
      <defs>
        <linearGradient id="env-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--env-front-a)" />
          <stop offset="1" stopColor="var(--env-front-b)" />
        </linearGradient>
        <clipPath id="seal-l">
          <rect x="100" y="70" width="50" height="90" />
        </clipPath>
        <clipPath id="seal-r">
          <rect x="150" y="70" width="50" height="90" />
        </clipPath>
        <clipPath id="env-inside">
          <rect x="0" y="-130" width="300" height="312" />
        </clipPath>
      </defs>

      <rect x="0" y="0" width="300" height="200" rx="14" fill="var(--env-back)" />

      {flapBack && (
        <motion.path
          d="M0 14Q0 0 14 0H286Q300 0 300 14L160 112Q150 119 140 112Z"
          fill="var(--env-flap)"
          style={{ originX: 0.5, originY: 0 }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: -1 }}
          transition={{ duration: 0.32 * t, ease: 'easeOut' }}
        />
      )}

      {/* лист внутри: поднимается после раскрытия */}
      <g clipPath="url(#env-inside)">
        <motion.g initial={{ y: 0 }} animate={opening ? { y: -118 } : { y: 0 }} transition={{ delay: 0.75 * t, duration: 0.7 * t, ease }}>
          <rect x="24" y="18" width="252" height="176" rx="8" fill="var(--paper)" />
          <g stroke="var(--paper-line)" strokeWidth="2" strokeLinecap="round">
            <path d="M52 52H200" />
            <path d="M52 76H248" />
            <path d="M52 100H232" />
            <path d="M52 124H180" />
          </g>
          <path d="M226 46c-5-4-9-7-9-11 0-6 7-7 9-2 2-5 9-4 9 2 0 4-4 7-9 11Z" fill="var(--heart)" />
        </motion.g>
      </g>

      {/* передний карман */}
      <path d="M0 92L150 152L300 92V186Q300 200 286 200H14Q0 200 0 186Z" fill="url(#env-front)" />
      <path d="M2 196L126 128M298 196L174 128" stroke="var(--env-crease)" strokeWidth="2" strokeLinecap="round" />

      {!flapBack && (
        <motion.path
          d="M0 14Q0 0 14 0H286Q300 0 300 14L160 112Q150 119 140 112Z"
          fill="var(--env-flap)"
          stroke="var(--env-crease)"
          strokeWidth="1.5"
          style={{ originX: 0.5, originY: 0 }}
          animate={opening ? { scaleY: 0 } : { scaleY: 1 }}
          transition={{ delay: 0.35 * t, duration: 0.26 * t, ease: 'easeIn' }}
          onAnimationComplete={() => opening && setFlapBack(true)}
        />
      )}

      {/* сургучная печать: пульсирует, пока ждёт касания, и раскалывается на две половинки */}
      {!flapBack && (
        <motion.g animate={opening || reduce ? { scale: 1 } : { scale: [1, 1.07, 1] }} transition={{ duration: 1.8, repeat: opening ? 0 : Infinity, ease: 'easeInOut' }} style={{ originX: 0.5, originY: 0.5 }}>
          {(['l', 'r'] as const).map((side) => (
            <motion.g
              key={side}
              clipPath={`url(#seal-${side})`}
              style={{ originX: 0.5, originY: 0.5 }}
              animate={opening ? { x: side === 'l' ? -18 : 18, y: 46, rotate: side === 'l' ? -32 : 32, opacity: 0 } : { x: 0, y: 0, rotate: 0, opacity: 1 }}
              transition={{ duration: 0.55 * t, ease: 'easeIn' }}
            >
              <path
                d="M150 88c8 0 11 4 17 5 6 2 9 8 8 14-1 5 2 9 0 14-3 6-9 7-13 11-5 4-8 5-12 5s-8-2-13-5c-4-3-10-5-12-11-2-5 1-9 0-14 0-6 3-12 9-14 6-1 9-5 16-5Z"
                fill="var(--seal)"
              />
              <circle cx="150" cy="112" r="16" fill="none" stroke="var(--seal-ring)" strokeWidth="2" />
              <path d="M150 121c-6-5-11-8-11-13 0-7 8-8 11-3 3-5 11-4 11 3 0 5-5 8-11 13Z" fill="var(--seal-heart)" />
            </motion.g>
          ))}
        </motion.g>
      )}
    </svg>
  )
}

// Письмо: слова проявляются по очереди, подпись прорисовывается пером. Касание показывает всё сразу.
function LetterPhoto({ mediaId }: { mediaId: string }) {
  const { src } = useAttachment({ mediaId })
  return src ? (
    <motion.figure className="letter-photo" initial={{ opacity: 0, rotate: -6, scale: 0.9 }} animate={{ opacity: 1, rotate: -2.5, scale: 1 }} transition={{ delay: 0.4, type: 'spring', stiffness: 120, damping: 14 }}>
      <img src={src} alt="" />
    </motion.figure>
  ) : null
}

function LetterCard({ onHome }: { onHome: () => void }) {
  const gift = useGiftContent()
  const reduce = useReducedMotion()
  const [instant, setInstant] = useState(Boolean(reduce))
  const [timerDone, setTimerDone] = useState(false)
  const done = instant || timerDone
  const step = 0.045
  const paragraphs = gift.letter.map((p, pi) => {
    const before = gift.letter.slice(0, pi).reduce((n, q) => n + q.split(/\s+/).filter(Boolean).length, 0)
    const words = p.split(/\s+/).filter(Boolean).map((w, wi) => ({ w, i: before + wi }))
    return { words, pause: pi * 0.35 }
  })
  const total = paragraphs.reduce((n, p) => n + p.words.length, 0)
  const wordDelay = (i: number, pause: number) => (instant ? 0 : 0.55 + i * step + pause)
  const signDelay = instant ? 0 : 0.55 + total * step + paragraphs.length * 0.35 + 0.1

  useEffect(() => {
    if (instant) return
    const id = window.setTimeout(() => setTimerDone(true), (signDelay + 1.2) * 1000)
    return () => window.clearTimeout(id)
  }, [instant, signDelay])

  return (
    <motion.div className="letter-wrap" initial={{ opacity: 0, y: -40, scale: 0.88 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 120, damping: 17 }}>
      <article className="letter" onClick={() => setInstant(true)} aria-live="polite">
        <motion.h1 className="brand-italic letter-title" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: instant ? 0 : 0.25, duration: 0.6 }}>
          {gift.title}
        </motion.h1>
        {gift.photoMediaId && <LetterPhoto mediaId={gift.photoMediaId} />}
        {paragraphs.map((p, pi) => (
          <p key={pi} className="letter-p">
            {p.words.map(({ w, i }) => (
              <Fragment key={i}>
              <motion.span
                className="letter-word"
                initial={{ opacity: 0, y: 5, filter: 'blur(5px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: wordDelay(i, p.pause), duration: instant ? 0.2 : 0.55, ease }}
              >
                {w}
              </motion.span>{' '}
              </Fragment>
            ))}
          </p>
        ))}
        <motion.p
          className="brand-italic letter-sign"
          initial={{ clipPath: 'inset(0 100% 0 0)' }}
          animate={{ clipPath: 'inset(0 0% 0 0)' }}
          transition={{ delay: signDelay, duration: instant ? 0.2 : 1.1, ease: 'easeInOut' }}
        >
          {gift.signature}
          <motion.span className="letter-sign-heart" initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.3, 1], opacity: 1 }} transition={{ delay: signDelay + (instant ? 0.1 : 1.05), duration: 0.5 }}>
            ♡
          </motion.span>
        </motion.p>
        <div className="letter-mark" aria-hidden>
          <InfinityMark width={54} />
        </div>
      </article>
      <AnimatePresence>
        {done && (
          <motion.button className="pill-btn" onClick={onHome} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
            В наш дом ♡
          </motion.button>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

const buttonLabels = ['Открыть свой подарок ♡', 'Ещё разок ♡', 'Открыть ♡', 'Открыть ♡']
const hints = ['Коснись коробочки', 'Кажется, там что-то есть…', 'Ещё чуть-чуть…', '']

export function GiftFlow({ onDone, onSkip }: { onDone: () => void; onSkip: () => void }) {
  const gift = useGiftContent()
  const reduce = useReducedMotion()
  const [stage, setStage] = useState<Stage>(0)
  const [phase, setPhase] = useState<Phase>('box')
  const [gust, setGust] = useState(0)
  const lock = useRef(0)
  const timers = useRef<number[]>([])
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, reduce ? Math.min(ms, 200) : ms))
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const tap = () => {
    const now = performance.now()
    if (stage === 3 || now < lock.current) return
    lock.current = now + (reduce ? 50 : 480)
    const next = (stage + 1) as Stage
    setStage(next)
    buzz(next === 3 ? 30 : 12)
    if (next === 3) {
      setGust((g) => g + 1)
      later(900, () => setPhase('rise'))
      later(1900, () => setPhase('envelope'))
    }
  }

  const openEnvelope = () => {
    if (phase !== 'envelope') return
    buzz(20)
    setPhase('opening')
    later(1650, () => setPhase('letter'))
  }

  const showBox = phase === 'box'
  const showEnvelope = phase === 'rise' || phase === 'envelope' || phase === 'opening'

  return (
    <main className="flow-screen gift-scene">
      <div className="gift-glow" aria-hidden />
      <Ambient gust={gust} />

      <AnimatePresence mode="wait">
        {showBox && (
          <motion.section key="box" className="gift-stage" exit={{ opacity: 0, y: 60, transition: { duration: 0.6, ease: 'easeIn' } }}>
            <motion.header className="gift-head" initial={{ opacity: 0, y: -10 }} animate={stage === 3 ? { opacity: 0, y: -16 } : { opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>
              <h1 className="brand-italic gift-title">{gift.title}</h1>
              <p className="gift-lead">{gift.lead}</p>
            </motion.header>

            <motion.button
              className="box-stage"
              onClick={tap}
              aria-label={stage < 3 ? `Коробочка с подарком. Коснись ещё ${3 - stage} раза` : 'Подарок открыт'}
              initial={{ opacity: 0, scale: 0.85, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 120, damping: 14, delay: 0.15 }}
            >
              <Box stage={stage} />
              {stage > 0 && stage < 3 && !reduce && <Burst key={stage} count={7} spread={150} distance={80} small />}
              {stage === 3 && !reduce && <Burst count={22} distance={150} />}
            </motion.button>

            <motion.div className="gift-bottom" animate={stage === 3 ? { opacity: 0 } : { opacity: 1 }} transition={{ duration: 0.4 }}>
              <div className="gift-progress" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <motion.svg key={i} viewBox="0 0 60 60" width={16} height={16} animate={{ scale: i < stage ? [1, 1.45, 1] : 1 }} transition={{ duration: 0.4 }}>
                    <path d={HEART} className={i < stage ? 'on' : ''} />
                  </motion.svg>
                ))}
              </div>
              <AnimatePresence mode="wait">
                <motion.p key={stage} className="gift-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }}>
                  {hints[stage]}
                </motion.p>
              </AnimatePresence>
              <button className="pill-btn" onClick={tap}>
                {buttonLabels[stage]}
              </button>
              <button className="quiet-link" onClick={onSkip}>
                Сразу в дом
              </button>
            </motion.div>
          </motion.section>
        )}

        {showEnvelope && (
          <motion.section
            key="envelope"
            className="gift-stage envelope-stage"
            exit={{ opacity: 0, y: 90, transition: { duration: 0.5, ease: 'easeIn' } }}
          >
            <motion.button
              className="envelope-btn"
              onClick={openEnvelope}
              aria-label="Открыть письмо"
              disabled={phase !== 'envelope'}
              initial={{ y: 150, scale: 0.34, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 70, damping: 14 }}
            >
              <Envelope opening={phase === 'opening'} />
            </motion.button>
            <motion.p className="gift-hint" initial={{ opacity: 0 }} animate={{ opacity: phase === 'envelope' ? 1 : 0 }} transition={{ duration: 0.5 }}>
              Коснись печати ♡
            </motion.p>
          </motion.section>
        )}

        {phase === 'letter' && (
          <motion.section key="letter" className="gift-stage letter-stage">
            <LetterCard onHome={onDone} />
          </motion.section>
        )}
      </AnimatePresence>
    </main>
  )
}
