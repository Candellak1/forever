import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { sendMessage } from '../data/chat'
import { Icon } from '../ui/Icons'
import { gestureById, gestures, type Gesture, type GestureId } from './gestures'
import { Scene } from './scenes'
import './love.css'

// ——— Показ знака на весь экран ———
// Срабатывает у отправителя сразу и у получателя, если сообщение пришло, пока приложение открыто.
// Нажатие на карточку в чате проигрывает сцену ещё раз.
type Show = { key: number; id: GestureId; text: string; from?: string }
let current: Show | null = null
const listeners = new Set<() => void>()
export function playGesture(id: string | undefined, text: string, from?: string) {
  current = { key: Date.now(), id: gestureById(id).id, text, from }
  listeners.forEach((l) => l())
}
function closeGesture() {
  current = null
  listeners.forEach((l) => l())
}
const useShow = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )

export function GestureOverlay() {
  const show = useShow()
  const reduce = useReducedMotion()
  useEffect(() => {
    if (!show) return
    navigator.vibrate?.([30, 60, 30])
    const id = window.setTimeout(closeGesture, reduce ? 2600 : 4200)
    return () => window.clearTimeout(id)
  }, [show, reduce])
  const g = show ? gestureById(show.id) : null
  return createPortal(
    <AnimatePresence>
      {show && g && (
        <motion.div key={show.key} className="gesture-overlay" role="status" aria-label={`${g.title}${show.from ? `, от ${show.from}` : ''}`} onClick={closeGesture} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.45 } }}>
          {!reduce && <Burst glyphs={g.burst} />}
          <motion.div className="gesture-stage" initial={{ scale: 0.7, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 16 }}>
            <Scene id={g.id} play />
          </motion.div>
          <motion.p className="gesture-big-title brand-italic" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.5 }}>
            {g.title}
          </motion.p>
          {show.text && (
            <motion.p className="gesture-big-phrase" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8, duration: 0.5 }}>
              {show.text}
            </motion.p>
          )}
          {show.from && (
            <motion.p className="gesture-big-from" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1, duration: 0.5 }}>
              от {show.from}
            </motion.p>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Burst({ glyphs }: { glyphs: string[] }) {
  const items = Array.from({ length: 18 }, (_, i) => ({
    g: glyphs[i % glyphs.length],
    x: ((i * 53) % 100) - 50,
    delay: (i % 6) * 0.18,
    size: 20 + ((i * 7) % 18),
    drift: ((i * 31) % 40) - 20,
  }))
  return (
    <div className="gesture-burst" aria-hidden>
      {items.map((it, i) => (
        <motion.span
          key={i}
          style={{ left: `calc(50% + ${it.x}vw)`, fontSize: it.size }}
          initial={{ y: 0, x: 0, opacity: 0, scale: 0.6 }}
          animate={{ y: '-105vh', x: it.drift, opacity: [0, 1, 1, 0], scale: 1, rotate: it.drift }}
          transition={{ duration: 3.4, delay: 0.3 + it.delay, ease: 'easeOut' }}
        >
          {it.g}
        </motion.span>
      ))}
    </div>
  )
}

// ——— Каталог и предпросмотр ———
export function GestureGrid({ onPick, compact = false }: { onPick: (g: Gesture) => void; compact?: boolean }) {
  return (
    <div className={`love-grid ${compact ? 'compact' : ''}`}>
      {gestures.map((g, i) => (
        <motion.button key={g.id} className="love-card" onClick={() => onPick(g)} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03, duration: 0.35 }}>
          <span className="love-card-art">
            <Scene id={g.id} />
          </span>
          <span className="love-card-title">{g.title}</span>
        </motion.button>
      ))}
    </div>
  )
}

function Preview({ g, onBack, onSent }: { g: Gesture; onBack?: () => void; onSent: () => void }) {
  const [replay, setReplay] = useState(0)
  const [text, setText] = useState(g.phrase)
  const send = () => {
    const phrase = text.trim().slice(0, 140)
    sendMessage({ kind: 'gesture', gesture: g.id, text: phrase })
    onSent()
  }
  return (
    <div className="love-preview">
      <button className="love-preview-art" aria-label="Посмотреть ещё раз" onClick={() => setReplay((r) => r + 1)}>
        <Scene key={replay} id={g.id} play />
      </button>
      <h2 className="love-preview-title brand-italic">{g.title}</h2>
      <label className="love-phrase">
        <span className="sr-only">Подпись</span>
        <input value={text} maxLength={140} onChange={(e) => setText(e.target.value)} placeholder="Добавь пару слов" />
      </label>
      <p className="love-hint">Предпросмотр видишь только ты. После отправки анимация покажется у вас обоих, если вы оба в приложении.</p>
      <div className="love-actions">
        {onBack && (
          <button className="quiet-link" onClick={onBack}>
            Назад
          </button>
        )}
        <button className="quiet-link" onClick={() => setReplay((r) => r + 1)}>
          Повторить
        </button>
        <button className="pill-btn" onClick={send}>
          Отправить ♡
        </button>
      </div>
    </div>
  )
}

// Шторка: из «Любви» сразу предпросмотр, из чата — сначала выбор.
export function LoveSheet({ start, onClose, onSent }: { start?: Gesture; onClose: () => void; onSent?: () => void }) {
  const [picked, setPicked] = useState<Gesture | null>(start ?? null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section
        ref={panel}
        className="sheet-panel love-sheet"
        role="dialog"
        aria-label={picked ? picked.title : 'Знаки внимания'}
        onClick={(e) => e.stopPropagation()}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      >
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <h2>{picked ? 'Отправить' : 'Знаки внимания'}</h2>
          <button className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={picked?.id ?? 'grid'} initial={{ opacity: 0, x: picked ? 30 : -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: picked ? -30 : 30 }} transition={{ duration: 0.2 }}>
            {picked ? (
              <Preview
                g={picked}
                onBack={start ? undefined : () => setPicked(null)}
                onSent={() => {
                  onClose()
                  onSent?.()
                }}
              />
            ) : (
              <GestureGrid compact onPick={setPicked} />
            )}
          </motion.div>
        </AnimatePresence>
      </motion.section>
    </motion.div>,
    document.body,
  )
}

// Карточка знака в чате: статичный последний кадр, нажатие проигрывает сцену ещё раз.
export function GestureCard({ gesture, text, from }: { gesture?: string; text: string; from?: string }) {
  const g = gestureById(gesture)
  const down = useRef(0)
  return (
    <button
      type="button"
      className="gesture-inline"
      aria-label={`${g.title}. Посмотреть ещё раз`}
      onPointerDown={() => {
        down.current = performance.now()
      }}
      onClick={(e) => {
        e.stopPropagation()
        // Долгое нажатие открывает меню сообщения — тогда сцену не повторяем.
        if (performance.now() - down.current > 400) return
        playGesture(g.id, text, from)
      }}
    >
      <span className="gesture-art">
        <Scene id={g.id} />
      </span>
      <span>
        <b className="gesture-title">{g.title}</b>
        {text && <span className="gesture-phrase">{text}</span>}
      </span>
    </button>
  )
}
