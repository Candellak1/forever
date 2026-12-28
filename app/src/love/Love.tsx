import { useVoiceDraft } from '../app/useVoiceDraft'
import { VoiceDraftControls } from '../app/VoiceDraftControls'
import { useAttachment, useObjectUrl } from '../chat/useAttachment'
import { buzz } from '../app/haptics'
import { doneField, doneText, finishInput } from '../app/finishInput'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useBack } from '../app/back'
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sendMessage, useChat, type ChatMsg } from '../data/chat'
import { senderCaption, type ProfileName } from '../data/nameCases'
import { markSeen, useSeen } from '../data/seen'
import { Icon } from '../ui/Icons'
import { gestureById, gestures, openWhenTopics, type Gesture } from './gestures'
import { LOOP_PATH } from '../brand/Brand'
import { Scene } from './scenes'
import { closeGesture, pinsStore, playGesture, readingStore, showStore, togglePin } from './store'
import './love.css'


// ——— Сцена на весь экран ———
export const GestureOverlay = memo(function GestureOverlay() {
  const show = showStore.use()
  const reduce = useReducedMotion()
  useEffect(() => {
    if (!show) return
    buzz([30, 60, 30])
    const id = window.setTimeout(closeGesture, reduce ? 2600 : 4600)
    return () => window.clearTimeout(id)
  }, [show, reduce])
  const g = show ? gestureById(show.id) : null
  const letter = show?.id === 'openwhen'
  const title = letter ? (show?.from ? 'Тебе письмо' : 'Письмо отправлено') : (g?.title ?? '')
  const phrase = letter ? `Открой, когда ${show?.topic ?? '…'}` : show?.text
  const sender = show?.from ? senderCaption(show.from) : undefined
  return createPortal(
    <AnimatePresence>
      {/* Keep one backdrop and one rotating light field during a crossfade. */}
      {show && (
        <motion.div key="backdrop" className="gesture-backdrop" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.45 } }}>
          {!reduce && <div className="gesture-rays" />}
        </motion.div>
      )}
      {show && g && (
        <motion.div key={show.key} className="gesture-overlay" role="status" aria-label={sender ? `${title}, ${sender}` : title} onClick={closeGesture} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.45 } }}>
          {!reduce && <Shockwave />}
          {!reduce && <Burst glyphs={g.burst} />}
          <motion.div className="gesture-stage" initial={reduce ? false : { scale: 0.4, y: 40, rotate: -6 }} animate={{ scale: 1, y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 13 }}>
            <div className="gesture-glow" aria-hidden />
            <Scene id={g.id} play />
          </motion.div>
          <p className="gesture-big-title brand-italic" aria-hidden>
            {Array.from(title.matchAll(/\S+/gu), ({ 0: word, index }) => (
              <Fragment key={index}>
                {index > 0 && ' '}
                <span className="gesture-word">
                  {Array.from(word, (ch, i) => (
                    <span key={i} style={{ animationDelay: 450 + (index + i) * 35 + 'ms' }}>{ch}</span>
                  ))}
                </span>
              </Fragment>
            ))}
          </p>
          {phrase && (
            <motion.p className="gesture-big-phrase" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.6 }}>
              {phrase}
            </motion.p>
          )}
          {sender && (
            <motion.p className="gesture-big-from" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.5 }}>
              {sender}
            </motion.p>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
})

function Shockwave() {
  return (
    <div className="gesture-shock" aria-hidden>
      {[0, 0.18, 0.36].map((d) => (
        <motion.i key={d} initial={{ scale: 0.2, opacity: 0.7 }} animate={{ scale: 3.4, opacity: 0 }} transition={{ duration: 1.3, delay: 0.15 + d, ease: [0.16, 0.8, 0.3, 1] }} />
      ))}
    </div>
  )
}

// The flight eases twice (outward, then upward). Spin and opacity share
// one easing over the entire flight. Build these paths once for every sign.
const burstPaths = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.2
  const radius = 120 + ((i * 37) % 90)
  const x = Math.cos(angle) * radius
  const y = Math.sin(angle) * radius * 0.8
  const turn = x / 8
  return {
    size: 18 + ((i * 7) % 20),
    delay: 250 + (i % 5) * 50,
    flight: [
      { translate: '0px 0px', scale: '0.3', easing: 'ease-out' },
      { translate: `${x}px ${y}px`, scale: '1', offset: 0.22, easing: 'ease-out' },
      { translate: `${x * 1.1}px ${y - 260}px`, scale: '0.9' },
    ],
    spin: [
      { rotate: '0deg', opacity: 0 },
      { rotate: `${turn * 0.22}deg`, opacity: 1, offset: 0.22 },
      { rotate: `${turn}deg`, opacity: 0 },
    ],
  }
})

function Burst({ glyphs }: { glyphs: string[] }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = root.current!
    const start = performance.now()
    const animations: Animation[] = []
    // Leave the opening frames to the illustration. All particles are still
    // invisible here. Subtract preparation time to keep their original cues.
    const timer = window.setTimeout(() => {
      const elapsed = performance.now() - start
      burstPaths.forEach((path, i) => {
        const part = node.children[i]
        const timing = { duration: 3200, delay: path.delay - elapsed, fill: 'both' } as const
        animations.push(part.animate(path.flight, timing), part.animate(path.spin, { ...timing, easing: 'ease-out' }))
      })
    }, 90)
    return () => {
      window.clearTimeout(timer)
      animations.forEach(a => a.cancel())
    }
  }, [])
  return (
    <div ref={root} className="gesture-burst" aria-hidden>
      {burstPaths.map((path, i) => (
        <span key={i} style={{ fontSize: path.size }}>
          {glyphs[i % glyphs.length] === '♾️'
            ? <svg viewBox="0 0 160 110" width="1em"><path d={LOOP_PATH} fill="none" stroke="var(--heart)" strokeWidth="14" strokeLinecap="round" /></svg>
            : glyphs[i % glyphs.length]}
        </span>
      ))}
    </div>
  )
}

// ——— Каталог: нажатие — предпросмотр, зажатие — закрепить или открепить ———
function GestureCardButton({ g, i, onPick, pinned }: { g: Gesture; i: number; onPick: (g: Gesture) => void; pinned: boolean }) {
  const [menu, setMenu] = useState(false)
  const timer = useRef(0)
  const held = useRef(false)
  return (
    <div className="love-card-wrap">
      <motion.button
        className={`love-card ${pinned ? 'pinned' : ''}`}
        onPointerDown={() => {
          held.current = false
          timer.current = window.setTimeout(() => {
            held.current = true
            buzz(12)
            setMenu(true)
          }, 450)
        }}
        onPointerUp={() => window.clearTimeout(timer.current)}
        onPointerLeave={() => window.clearTimeout(timer.current)}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenu(true)
        }}
        onClick={() => {
          if (held.current) return
          buzz(8)
          onPick(g)
        }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        whileTap={{ scale: 0.9, rotate: i % 2 ? 2 : -2 }}
        transition={{ delay: i * 0.03, duration: 0.35, type: 'spring', stiffness: 420, damping: 20 }}
      >
        {pinned && <span className="love-pin" aria-label="Закреплено">★</span>}
        <span className="love-card-art">
          <Scene id={g.id} />
        </span>
        <span className="love-card-title">{g.title}</span>
      </motion.button>
      <AnimatePresence>
        {menu && (
          <>
            <motion.div className="love-menu-scrim" onClick={() => setMenu(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.button
              className="love-menu"
              onClick={() => {
                togglePin(g.id)
                buzz(10)
                setMenu(false)
              }}
              initial={{ opacity: 0, scale: 0.6, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ type: 'spring', stiffness: 500, damping: 26 }}
            >
              {pinned ? '☆ Открепить' : '★ Закрепить'}
            </motion.button>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

export const GestureGrid = memo(function GestureGrid({ onPick, compact = false }: { onPick: (g: Gesture) => void; compact?: boolean }) {
  const pins = pinsStore.use()
  const pinned = pins.map((id) => gestures.find((g) => g.id === id)).filter((g): g is Gesture => Boolean(g))
  const rest = gestures.filter((g) => !pins.includes(g.id))
  return (
    <>
      <AnimatePresence initial={false}>
        {pinned.length > 0 && (
          <motion.section className="love-pinned" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            {!compact && <h2 className="section-h">Избранное</h2>}
            <div className={`love-grid ${compact ? 'compact' : ''}`}>
              {pinned.map((g, i) => (
                <GestureCardButton key={g.id} g={g} i={i} onPick={onPick} pinned />
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      {pinned.length > 0 && !compact && <h2 className="section-h">Все знаки</h2>}
      <div className={`love-grid ${compact ? 'compact' : ''}`}>
        {rest.map((g, i) => (
          <GestureCardButton key={g.id} g={g} i={i} onPick={onPick} pinned={false} />
        ))}
      </div>
      <p className="love-tip">Зажми знак, чтобы закрепить его наверху.</p>
    </>
  )
})

function Preview({ g, onBack, onSent }: { g: Gesture; onBack?: () => void; onSent: () => void }) {
  const [replay, setReplay] = useState(0)
  const [text, setText] = useState(g.phrase)
  const [sending, setSending] = useState(false)
  const send = () => {
    finishInput()
    if (sending) return
    setSending(true)
    buzz(20)
    // Сцена улетает вверх, затем сообщение уходит и сцена раскрывается на весь экран.
    window.setTimeout(() => {
      sendMessage({ kind: 'gesture', gesture: g.id, text: text.trim().slice(0, 140) })
      onSent()
    }, 260)
  }
  return (
    <div className="love-preview">
      <motion.button className="love-preview-art" aria-label="Посмотреть ещё раз" onClick={() => setReplay((r) => r + 1)} whileTap={{ scale: 0.94 }} animate={sending ? { y: -120, scale: 0.4, opacity: 0 } : { y: 0, scale: 1, opacity: 1 }} transition={sending ? { duration: 0.28, ease: 'easeIn' } : { type: 'spring', stiffness: 300, damping: 20 }}>
        <Scene key={replay} id={g.id} play />
      </motion.button>
      <h2 className="love-preview-title brand-italic">{g.title}</h2>
      <label className="love-phrase">
        <span className="sr-only">Подпись</span>
        <textarea {...doneText} rows={2} value={text} maxLength={140} onChange={(e) => setText(e.target.value)} placeholder="Добавь пару слов" />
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
        <motion.button className="pill-btn" onClick={send} whileTap={{ scale: 0.92 }}>
          Отправить ♡
        </motion.button>
      </div>
    </div>
  )
}

function Sheet({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: React.ReactNode; className?: string }) {
  useBack(true, onClose)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className={`sheet-panel love-sheet ${className}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </motion.section>
    </motion.div>,
    document.body,
  )
}

// Шторка: из «Любви» сразу предпросмотр, из чата — сначала выбор.
export function LoveSheet({ start, onClose, onSent }: { start?: Gesture; onClose: () => void; onSent?: () => void }) {
  const [picked, setPicked] = useState<Gesture | null>(start ?? null)
  return (
    <Sheet title={picked ? 'Отправить' : 'Знаки внимания'} onClose={onClose}>
      {/* При открытии из каталога анимация самой сцены должна запускаться сразу. */}
      <AnimatePresence mode="wait" initial={Boolean(start)}>
        <motion.div key={picked?.id ?? 'grid'} initial={start ? false : { opacity: 0, x: picked ? 30 : -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: picked ? -30 : 30 }} transition={{ duration: 0.2 }}>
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
    </Sheet>
  )
}

// ——— Огонёк любви ———
// Зажми и держи — огонёк разгорается. Когда разгорится полностью, он отправляется: вспыхивает у вас обоих.
const FLAME_HOLD = 1400

function lastFlame(messages: ChatMsg[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.kind !== 'gesture' || m.gesture !== 'flame' || m.deleted) continue
    const date = new Date(m.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    return { author: m.author, date }
  }
}

export function FlameCard({ onSent }: { onSent?: () => void }) {
  const chat = useChat()
  const reduce = useReducedMotion()
  const button = useRef<HTMLButtonElement>(null)
  const [charging, setCharging] = useState(false)
  const reset = useRef(0)
  const [hint, setHint] = useState('')
  const raf = useRef(0)
  const startAt = useRef(0)
  const messages = chat.messages
  const last = useMemo(() => lastFlame(messages), [messages])
  const lastSender = last?.author === chat.me.id ? 'от тебя' : senderCaption(chat.partner)

  // Update just the ring and glow while holding. React owns the text.
  const clearCharge = () => {
    button.current?.style.setProperty('--charge', '0')
    setCharging(false)
  }
  const stop = () => {
    cancelAnimationFrame(raf.current)
    if (startAt.current) {
      startAt.current = 0
      clearCharge()
    }
  }
  const start = () => {
    if (startAt.current) return
    window.clearTimeout(reset.current)
    setHint('')
    startAt.current = performance.now()
    setCharging(true)
    buzz(10)
    const tick = () => {
      const p = Math.min(1, (performance.now() - startAt.current) / FLAME_HOLD)
      button.current?.style.setProperty('--charge', String(p))
      if (p >= 1) {
        startAt.current = 0
        buzz([20, 40, 60])
        sendMessage({ kind: 'gesture', gesture: 'flame', text: 'Наш огонёк горит' })
        reset.current = window.setTimeout(clearCharge, 300)
        onSent?.()
        return
      }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => {
    cancelAnimationFrame(raf.current)
    window.clearTimeout(reset.current)
  }, [])

  return (
    <section className="flame-card pane">
      <button
        className="flame-button"
        aria-label="Огонёк любви. Зажми и держи, чтобы раздуть"
        ref={button}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          start()
        }}
        onPointerUp={() => {
          if (startAt.current) setHint('Держи, пока огонёк не разгорится')
          stop()
        }}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault()
            start()
          }
        }}
        onKeyUp={stop}
      >
        <svg className="flame-ring" viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="46" pathLength={1} />
        </svg>
        <span className={`flame-art ${reduce ? '' : 'flicker'}`}>
          <Scene id="flame" />
        </span>
      </button>
      <div className="flame-text">
        <b>Огонёк любви</b>
        <span>{hint || (charging ? 'Разгорается…' : 'Зажми и держи — огонёк вспыхнет у вас обоих')}</span>
        {last && <small>Последний огонёк · {lastSender} · {last.date}</small>}
      </div>
    </section>
  )
}

// ——— Открой, когда… ———
function useLetters(messages: ChatMsg[], me: string) {
  return useMemo(() => {
    const mine: ChatMsg[] = []
    const forMe: ChatMsg[] = []
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.kind !== 'gesture' || m.gesture !== 'openwhen' || m.deleted) continue
      const list = m.author === me ? mine : forMe
      list.push(m)
    }
    return { mine, forMe }
  }, [messages, me])
}

export function OpenWhenCard() {
  const [open, setOpen] = useState(false)
  const chat = useChat()
  const letters = useLetters(chat.messages, chat.me.id)
  const sealed = letters.forMe.length
  return (
    <>
      <motion.button className="openwhen-card pane" onClick={() => setOpen(true)} whileTap={{ scale: 0.97 }}>
        <span className="openwhen-art">
          <Scene id="openwhen" />
        </span>
        <span className="flame-text">
          <b>Открой, когда…</b>
          <span>Запечатай письмо или голосовое на особый случай.</span>
          {sealed > 0 && <small>Писем для тебя: {sealed}</small>}
        </span>
      </motion.button>
      <AnimatePresence>
        {open && <OpenWhenSheet key="letters" onClose={() => setOpen(false)} partner={chat.partner} {...letters} />}
      </AnimatePresence>
    </>
  )
}

function LetterRow({ m, from }: { m: ChatMsg; from?: ProfileName }) {
  const opened = useSeen('letter:' + m.id) || !from
  return (
    <button className={`letter-row ${opened ? 'opened' : 'sealed'}`} onClick={() => openLetter(m, from)}>
      <span className="letter-row-icon" aria-hidden>
        {opened ? '💌' : '✉️'}
      </span>
      <span>
        <b>Открой, когда {m.topic ?? '…'}</b>
        <small>{from ? `${opened ? 'Открыто' : 'Запечатано'} · ${senderCaption(from)}` : 'Отправлено тобой'}</small>
      </span>
    </button>
  )
}

export function openLetter(m: ChatMsg, from?: ProfileName) {
  if (from) markSeen('letter:' + m.id)
  const { mediaId, pendingBlob, localUrl, mediaRemoved } = m
  const audio = mediaId || pendingBlob || localUrl || mediaRemoved ? { mediaId, pendingBlob, localUrl, mediaRemoved } : undefined
  readingStore.set({ id: m.id, topic: m.topic ?? '…', text: m.text, from, audio })
}

function OpenWhenSheet({ onClose, partner, mine, forMe }: {
  onClose: () => void
  partner: ProfileName
  mine: ChatMsg[]
  forMe: ChatMsg[]
}) {
  const [tab, setTab] = useState<'inbox' | 'write'>(forMe.length ? 'inbox' : 'write')
  const [topic, setTopic] = useState(openWhenTopics[0])
  const [own, setOwn] = useState('')
  const [text, setText] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const [error, setError] = useState('')
  const voice = useVoiceDraft(setAudio, setError)
  const preview = useObjectUrl(audio)
  const canSend = voice.seconds === null && Boolean(text.trim() || audio)
  const finalTopic = (own.trim() || topic).replace(/^когда\s+/i, '')
  const send = () => {
    finishInput()
    if (!canSend) return
    buzz([15, 30, 15])
    sendMessage({ kind: 'gesture', gesture: 'openwhen', topic: finalTopic, text: text.trim().slice(0, 2000), blob: audio ?? undefined })
    onClose()
  }
  return (
    <Sheet title="Открой, когда…" onClose={onClose}>
      <nav className="profile-tabs openwhen-tabs" aria-label="Письма">
        {(
          [
            ['inbox', `Мне${forMe.length ? ` · ${forMe.length}` : ''}`],
            ['write', 'Написать'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} disabled={voice.seconds !== null} onClick={() => setTab(id)}>
            {tab === id && <motion.span layoutId="ow-tab" className="profile-tab-pill" />}
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {tab === 'inbox' ? (
        <div className="letter-list">
          {forMe.length === 0 && <p className="profile-empty">Пока писем нет. Когда {partner.name} запечатает письмо, оно появится здесь.</p>}
          {forMe.map((m) => (
            <LetterRow key={m.id} m={m} from={partner} />
          ))}
          {mine.length > 0 && <h3 className="profile-month">Твои письма</h3>}
          {mine.map((m) => (
            <LetterRow key={m.id} m={m} />
          ))}
        </div>
      ) : (
        <div className="letter-write">
          <p className="love-hint">Выбери повод. Письмо придёт запечатанным и откроется по нажатию.</p>
          <div className="topic-chips">
            {openWhenTopics.map((t) => (
              <button key={t} aria-pressed={!own && topic === t} onClick={() => (setTopic(t), setOwn(''))}>
                когда {t}
              </button>
            ))}
          </div>
          <label className="love-phrase">
            <span className="sr-only">Свой повод</span>
            <input {...doneField} value={own} maxLength={50} onChange={(e) => setOwn(e.target.value)} placeholder="Свой повод: когда…" />
          </label>
          <label className="letter-text">
            <span className="sr-only">Письмо</span>
            <textarea {...doneText} value={text} maxLength={2000} rows={4} onChange={(e) => setText(e.target.value)} placeholder="Напиши письмо или запиши голосовое…" />
          </label>
          {audio ? (
            <div className="letter-voice">
              <audio controls src={preview} aria-label="Прослушать запись" />
              <button className="icon-btn" aria-label="Убрать запись" onClick={() => setAudio(null)}><Icon name="close" /></button>
            </div>
          ) : <VoiceDraftControls voice={voice} />}
          {error && <p className="set-error" role="alert">{error}</p>}
          <motion.button className="pill-btn" disabled={!canSend} onClick={send} whileTap={{ scale: 0.94 }}>
            Запечатать и отправить
          </motion.button>
        </div>
      )}
    </Sheet>
  )
}

function LetterAudio({ audio }: { audio: Pick<ChatMsg, 'mediaId' | 'pendingBlob' | 'localUrl' | 'mediaRemoved'> }) {
  const { src, failed, retry } = useAttachment(audio)
  if (audio.mediaRemoved) return <p>Запись удалена</p>
  if (failed) return <button className="quiet-link" onClick={retry}>Загрузить запись ещё раз</button>
  if (!src) return <p role="status">Загружаем голосовое…</p>
  return <div className="letter-voice"><audio controls src={src} aria-label="Голосовое послание" /></div>
}

// Чтение письма: печать ломается, конверт раскрывается, письмо проявляется.
export function LetterReader() {
  const reading = readingStore.use()
  useBack(Boolean(reading), () => readingStore.set(null))
  const reduce = useReducedMotion()
  return createPortal(
    <AnimatePresence>
      {reading && (
        <motion.div className="letter-reader" role="dialog" aria-label={`Открой, когда ${reading.topic}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => readingStore.set(null)}>
          <motion.div className="letter-reader-env" initial={{ scale: 0.8, opacity: 0 }} animate={reduce ? { opacity: 0 } : { scale: [0.8, 1, 1], opacity: [0, 1, 0], y: [0, 0, 60] }} transition={{ duration: 1.3, times: [0, 0.4, 1] }}>
            <Scene id="openwhen" play />
          </motion.div>
          <motion.article className="letter-paper" onClick={(e) => e.stopPropagation()} initial={{ y: 60, opacity: 0, rotate: -2 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ delay: reduce ? 0 : 0.9, type: 'spring', stiffness: 140, damping: 18 }}>
            <p className="letter-paper-topic brand-italic">Открой, когда {reading.topic}</p>
            {reading.text && <p className="letter-paper-text">{reading.text}</p>}
            {reading.audio && <LetterAudio key={reading.id} audio={reading.audio} />}
            {reading.from && <p className="letter-paper-from brand-italic">{senderCaption(reading.from)} ♡</p>}
            <button className="quiet-link" onClick={() => readingStore.set(null)}>
              Закрыть
            </button>
          </motion.article>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ——— Карточка знака в чате ———
export function GestureCard({ m, from }: { m: ChatMsg; from?: ProfileName }) {
  const g = gestureById(m.gesture)
  const down = useRef(0)
  const letter = g.id === 'openwhen'
  const opened = useSeen('letter:' + m.id) || !from
  return (
    <button
      type="button"
      className={`gesture-inline ${letter && !opened ? 'sealed' : ''}`}
      aria-label={letter ? `Письмо: открой, когда ${m.topic ?? '…'}` : `${g.title}. Посмотреть ещё раз`}
      onPointerDown={() => {
        down.current = performance.now()
      }}
      onClick={(e) => {
        e.stopPropagation()
        // Долгое нажатие открывает меню сообщения — тогда сцену не повторяем.
        if (performance.now() - down.current > 400) return
        if (letter) openLetter(m, from)
        else playGesture(g.id, m.text, from)
      }}
    >
      <span className="gesture-art">
        <Scene id={g.id} />
      </span>
      <span>
        <b className="gesture-title">{letter ? 'Открой, когда…' : g.title}</b>
        <span className="gesture-phrase">{letter ? `${m.topic ?? ''}${!opened ? ' · нажми, чтобы открыть' : ''}` : m.text}</span>
      </span>
    </button>
  )
}
