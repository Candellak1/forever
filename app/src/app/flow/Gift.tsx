import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { gift } from '../privateGift'
import './flow.css'

// Коробочка из макета, разделённая на крышку и основание для анимации открытия.
function Box({ open }: { open: boolean }) {
  const reduce = useReducedMotion()
  return (
    <svg viewBox="0 0 180 150" width={190} className="gift-box" aria-hidden>
      <motion.ellipse
        cx="90"
        cy="139"
        rx="65"
        ry="7"
        fill="#D79AB7"
        opacity={0.22}
        animate={reduce || open ? {} : { rx: [65, 60, 65] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.g animate={reduce || open ? {} : { y: [0, -4, 0] }} transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}>
        {/* основание */}
        <rect x="30" y="62" width="120" height="72" rx="7" fill="#D98BAC" />
        <rect x="80" y="62" width="20" height="72" fill="#FBE4EF" />
        {/* крышка с бантом */}
        <motion.g
          style={{ originX: '90px', originY: '60px' }}
          animate={open ? { y: -46, rotate: -14, opacity: reduce ? 0 : 1 } : { y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 160, damping: 14 }}
        >
          <rect x="25" y="50" width="130" height="22" rx="5" fill="#EBADCA" />
          <rect x="80" y="50" width="20" height="22" fill="#FBE4EF" />
          <path d="M90 49C35 47 44 10 67 28C77 35 86 44 90 49C145 47 136 10 113 28C103 35 94 44 90 49Z" fill="none" stroke="#BA5F8A" strokeWidth="6" />
        </motion.g>
      </motion.g>
      <g fill="#C77AA3">
        <path d="M16 31L19 38L26 41L19 44L16 51L13 44L6 41L13 38Z" />
        <path d="M160 14L163 21L170 24L163 27L160 34L157 27L150 24L157 21Z" />
        <circle cx="151" cy="95" r="3" />
        <circle cx="17" cy="101" r="2" />
      </g>
    </svg>
  )
}

function HeartBurst() {
  const hearts = Array.from({ length: 9 }, (_, i) => {
    const a = (-150 + i * 15) * (Math.PI / 180)
    const d = 90 + (i % 3) * 24
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: 12 + (i % 3) * 5, delay: i * 0.03 }
  })
  return (
    <div className="burst" aria-hidden>
      {hearts.map((h, i) => (
        <motion.svg
          key={i}
          viewBox="0 0 60 60"
          width={h.s}
          height={h.s}
          initial={{ x: 0, y: 0, scale: 0.2, opacity: 0 }}
          animate={{ x: h.x, y: h.y, scale: 1, opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.3, delay: 0.15 + h.delay, ease: [0.22, 0.62, 0.3, 1] }}
        >
          <path d="M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z" fill={i % 2 ? 'var(--heart)' : 'var(--accent)'} />
        </motion.svg>
      ))}
    </div>
  )
}

// Первый экран по ссылке получательницы: коробочка, обращение, «Открыть свой подарок ♡» и «Сразу в дом».
export function GiftScreen({ onOpened, onSkip }: { onOpened: () => void; onSkip: () => void }) {
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()
  const openGift = () => {
    setOpen(true)
    window.setTimeout(onOpened, reduce ? 150 : 1500)
  }
  return (
    <main className="flow-screen gift-screen">
      <motion.section
        className="gift-card"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 0.62, 0.3, 1] }}
      >
        <div className="box-stage">
          <Box open={open} />
          {open && !reduce && <HeartBurst />}
        </div>
        <h1 className="brand-italic gift-title">{gift.title}</h1>
        <p className="gift-lead">{gift.lead}</p>
        <AnimatePresence>
          {!open && (
            <motion.div className="gift-actions" exit={{ opacity: 0, y: 8 }}>
              <button className="pill-btn" onClick={openGift}>
                Открыть свой подарок ♡
              </button>
              <button className="quiet-link" onClick={onSkip}>
                Сразу в дом
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
    </main>
  )
}

// Письмо после раскрытия коробочки. Чтение без таймера.
export function LetterScreen({ onNext }: { onNext: () => void }) {
  return (
    <main className="flow-screen letter-screen">
      <motion.article
        className="letter"
        initial={{ opacity: 0, y: 60, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 120, damping: 18 }}
      >
        <p className="brand-italic letter-title">{gift.title}</p>
        {gift.letter.map((p, i) => (
          <p key={i} className="letter-p">
            {p}
          </p>
        ))}
        <p className="brand-italic letter-sign">{gift.signature}</p>
      </motion.article>
      <motion.button className="pill-btn" onClick={onNext} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
        Дальше ♡
      </motion.button>
    </main>
  )
}
