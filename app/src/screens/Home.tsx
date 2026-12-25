import { buzz, nativeSwitch } from '../app/haptics'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { currentPrefs } from '../app/prefs'
import { useBack } from '../app/back'
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GlossyHeart, SOLID_HEART_PATH, SolidHeart, Wordmark } from '../brand/Brand'
import { Sky } from '../app/Sky'
import { dayTime, greeting } from '../app/season'
import { MeetingCountdown } from '../app/Plans'
import { HomeCounter, HomePhrase } from '../app/Boxes'
import { AnimatedEmoji } from '../chat/Reactions'
import { sendTouch, setMood, useChat } from '../data/chat'
import { moodInfo, moods, type MoodId } from '../data/moods'
import { Icon, type IconName } from '../ui/Icons'
import { me as demoMe, partner as demoPartner } from './data'
import './home.css'

export type NavVariant = 'classic' | 'capsule' | 'bloom'

export type TabId = 'home' | 'chat' | 'love' | 'memory' | 'plans'

const tabs: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Мы', icon: 'home' },
  { id: 'chat', label: 'Чат', icon: 'chat' },
  { id: 'love', label: 'Любовь', icon: 'love' },
  { id: 'memory', label: 'Память', icon: 'memory' },
  { id: 'plans', label: 'Планы', icon: 'plans' },
]

export function TabBar({
  variant,
  glass,
  active: activeProp,
  onChange,
  unread = 2,
}: {
  variant: NavVariant
  glass?: boolean
  active?: TabId
  onChange?: (t: TabId) => void
  unread?: number
}) {
  const [localActive, setLocalActive] = useState<TabId>('home')
  const active = activeProp ?? localActive
  const setActive = (t: TabId) => {
    if (t !== active) buzz(7)
    if (onChange) onChange(t)
    else setLocalActive(t)
  }
  return (
    <nav className={`tabbar nav-${variant} ${glass ? 'glass' : ''}`} aria-label="Разделы">
      {tabs.map((t) => {
        const on = t.id === active
        return (
          <button key={t.id} className={`tab ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => setActive(t.id)}>
            {on && variant !== 'classic' && (
              <motion.span layoutId={`tab-pill-${variant}`} className="tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />
            )}
            <Icon name={t.icon} size={24} />
            <span className="tab-label">{t.label}</span>
            {t.id === 'chat' && unread > 0 && (
              <span className="badge" aria-label={`Новых: ${unread}`}>
                {unread}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}

const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '♡'
const HEART = 'M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z'

function Avatar({ name, photo, side, live }: { name: string; photo?: string; side: 'a' | 'b'; live: boolean }) {
  return (
    <figure className={`home-avatar ${side}`}>
      <span className={`avatar-orbit ${live ? 'spin' : ''}`}>
        <span className={`avatar-face ${side}`}>{photo ? <img src={photo} alt="" /> : <span className="avatar-initial">{initial(name)}</span>}</span>
      </span>
      <figcaption>{name}</figcaption>
    </figure>
  )
}

const HeartArtwork = memo(GlossyHeart)
const burst = Array.from({ length: 9 }, (_, i) => {
  const a = (-90 + (i - 4) * 22) * (Math.PI / 180)
  const d = 50 + (i % 3) * 12
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: 10 + (i % 3) * 3 }
})

const HINT_KEY = 'forever.touch.hinted'

// Сердце между двумя. Короткое нажатие — всплеск сердечек. Если зажать — «Касание»:
// у второго в этот момент сердце бьётся на экране. Ничего не сохраняется и не уведомляет.
function TouchHeart({ partnerName, onActive }: { partnerName: string; onActive: (on: boolean) => void }) {
  const reduce = useReducedMotion()
  const chat = useChat()
  const [holding, setHolding] = useState(false)
  const [beats, setBeats] = useState(0)
  const [hinted, setHinted] = useState(() => localStorage.getItem(HINT_KEY) === '1')
  const timer = useRef(0)
  const held = useRef(false)
  const receiving = chat.partnerTouch
  const active = holding || receiving

  useEffect(() => onActive(active), [active, onActive])

  const useSwitch = nativeSwitch && currentPrefs().haptics
  const Heart = useSwitch ? 'span' : 'button'
  const label = 'Сердце. Зажми, чтобы коснуться'

  // Повторяющийся ритм доступен только с Vibration API.
  useEffect(() => {
    if (!receiving) return
    buzz([70, 120, 70])
    const id = window.setInterval(() => buzz([70, 120, 70]), 1100)
    return () => {
      window.clearInterval(id)
      buzz(0)
    }
  }, [receiving])

  const start = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      held.current = true
      setHolding(true)
      sendTouch(true)
      buzz([22, 85, 32])
      if (!hinted) {
        setHinted(true)
        try {
          localStorage.setItem(HINT_KEY, '1')
        } catch {
          /* подсказка покажется ещё раз */
        }
      }
    }, 260)
  }
  const stop = (tap: boolean) => {
    window.clearTimeout(timer.current)
    if (held.current) {
      held.current = false
      setHolding(false)
      sendTouch(false)
    } else if (tap) {
      buzz([14, 65, 22])
      setBeats((b) => b + 1)
    }
  }
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    if (held.current) sendTouch(false)
  }, [])

  const online = chat.mode === 'demo' || chat.partnerOnline
  const note = receiving
    ? `${partnerName} касается тебя ♡`
    : holding
      ? online
        ? `${partnerName} чувствует твоё касание`
        : `${partnerName} сейчас не здесь — касание не дойдёт`
      : hinted
        ? ''
        : 'Зажми сердце, чтобы коснуться'

  return (
    <>
      <Heart
        className={`hero-heart ${active ? 'active' : ''}`}
        data-home-heart
        aria-label={useSwitch ? undefined : label}
        onPointerDown={start}
        onPointerUp={() => stop(true)}
        onPointerLeave={() => stop(false)}
        onPointerCancel={() => stop(false)}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault()
            start()
          }
        }}
        onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && stop(true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {useSwitch && <input className="heart-switch" type="checkbox" {...{ switch: '' }} role="button" aria-label={label} />}
        {active && !reduce && (
          <span className="touch-waves" aria-hidden>
            {[0, 0.55, 1.1].map((delay) => (
              <svg key={delay} viewBox="0 0 60 60" style={{ animationDelay: `${delay}s` }}>
                <path d={SOLID_HEART_PATH} />
              </svg>
            ))}
          </span>
        )}
        <motion.span key={beats} className="hero-heart-beat" animate={beats ? { scale: [1, 1.35, 0.95, 1.12, 1] } : {}} transition={{ duration: 0.7 }}>
          <HeartArtwork size={56} />
        </motion.span>
        <AnimatePresence>
          {beats > 0 && !reduce && (
            <span key={beats} className="heart-burst" aria-hidden>
              {burst.map((h, i) => (
                <motion.svg
                  key={i}
                  viewBox="0 0 60 60"
                  width={h.s}
                  height={h.s}
                  initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
                  animate={{ x: h.x, y: h.y, opacity: [0, 1, 0], scale: 1 }}
                  transition={{ duration: 1, delay: i * 0.02, ease: 'easeOut' }}
                >
                  <path d={HEART} fill="var(--heart)" />
                </motion.svg>
              ))}
            </span>
          )}
        </AnimatePresence>
      </Heart>
      <p className="touch-note" aria-live="polite">
        <AnimatePresence mode="wait">
          {note && (
            <motion.span key={note} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.25 }}>
              {note}
            </motion.span>
          )}
        </AnimatePresence>
      </p>
    </>
  )
}

function ago(at: number) {
  const min = Math.max(0, Math.round((Date.now() - at) / 60000))
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин`
  return `${Math.floor(min / 60)} ч`
}

// Выбор своего настроения. Видно обоим, через сутки исчезает само.
function MoodSheet({ current, onClose }: { current: MoodId | null; onClose: () => void }) {
  useBack(true, onClose)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const selected = grid.current?.querySelector<HTMLElement>('.on')
    if (selected && grid.current) grid.current.scrollTop = selected.offsetTop - grid.current.offsetTop - grid.current.clientHeight / 2 + selected.clientHeight / 2
  }, [])
  const [picked, setPicked] = useState<MoodId | null>(current)
  const [error, setError] = useState('')
  const choose = async (id: MoodId | null) => {
    setPicked(id)
    setError('')
    buzz(10)
    try {
      await setMood(id)
      window.setTimeout(onClose, id ? 650 : 200)
    } catch {
      setPicked(current)
      setError('Не получилось сохранить. Проверь связь и попробуй ещё раз.')
    }
  }
  return (
    <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section
        className="sheet-panel mood-sheet"
        role="dialog"
        aria-label="Моё настроение"
        onClick={(e) => e.stopPropagation()}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      >
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <h2>Моё настроение</h2>
          <button className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div ref={grid} className="mood-grid" role="radiogroup" aria-label="Настроение">
          {moods.map((m) => {
            const on = picked === m.id
            return (
              <button key={m.id} role="radio" aria-checked={on} className={`mood-tile ${on ? 'on' : ''}`} onClick={() => choose(m.id)}>
                <AnimatedEmoji key={on ? 'on' : 'off'} emoji={m.emoji} size={38} play={on} />
                <span>{m.label}</span>
              </button>
            )
          })}
        </div>
        {error && (
          <p className="mood-error" role="alert">
            {error}
          </p>
        )}
        <p className="mood-note">Видно вам обоим. Через сутки настроение исчезнет само.</p>
        {current && (
          <button className="quiet-link mood-clear" onClick={() => choose(null)}>
            Убрать настроение
          </button>
        )}
      </motion.section>
    </motion.div>
  )
}

export type HomeLast = { text: string; time: string; mine: boolean } | null

export function HomeScreen({
  nav = 'classic',
  glass = false,
  live = true,
  withNav = true,
  meName = demoMe.name,
  partnerName = demoPartner.name,
  last = { text: 'Как спалось?', time: '10:29', mine: false },
  unread = 0,
  updateCard,
  hasUpdate,
  onSettings,
  onLove,
  onChat,
}: {
  nav?: NavVariant
  glass?: boolean
  live?: boolean
  withNav?: boolean
  meName?: string
  partnerName?: string
  last?: HomeLast
  unread?: number
  updateCard?: ReactNode
  hasUpdate?: boolean
  onSettings?: () => void
  onLove?: () => void
  onChat?: () => void
}) {
  const chat = useChat()
  const [touching, setTouching] = useState(false)
  const [moodOpen, setMoodOpen] = useState(false)
  const theirs = chat.moods[chat.partner.id]
  const mine = chat.moods[chat.me.id]
  const theirMood = moodInfo(theirs)
  const myMood = moodInfo(mine)

  return (
    <div className={`home-shell ${glass ? 'glass' : ''}`}>
      <Sky live={live} />
      <header className="home-head">
        <Wordmark size={32} />
        <button className="icon-btn home-gear" aria-label="Настройки" onClick={onSettings}>
          <Icon name="settings" size={22} />
          {hasUpdate && <span className="update-dot" aria-hidden="true" />}
        </button>
      </header>

      <main className={updateCard ? 'home-main with-release' : 'home-main'}>
        <p className="home-greet">
          {greeting[dayTime()]}, {meName}
        </p>
        {updateCard}

        <section className={`hero pane ${touching ? 'touching' : ''}`} aria-label={`${meName} и ${partnerName}`}>
          <div className="pair">
            <Avatar name={meName} side="a" live={live} />
            <TouchHeart partnerName={partnerName} onActive={setTouching} />
            <Avatar name={partnerName} side="b" live={live} />
          </div>
          <p className="motto brand-italic">Вместе навсегда</p>
          <HomePhrase />
          <div className="home-counters">
            <HomeCounter />
            <MeetingCountdown home />
          </div>
        </section>

        <section className="pulse pane" aria-label="Сейчас в доме">
          {theirMood && theirs && (
            <div className="pulse-row">
              <span className="pulse-emoji">
                <AnimatedEmoji key={theirs.at} emoji={theirMood.emoji} size={34} />
              </span>
              <span className="pulse-text">
                <small>{partnerName}</small>
                <strong>{theirMood.label}</strong>
              </span>
              <span className="pulse-time">{ago(theirs.at)}</span>
            </div>
          )}
          <button className="pulse-row" onClick={() => setMoodOpen(true)}>
            <span className={myMood ? 'pulse-emoji' : 'pulse-icon'}>
              {myMood && mine ? <AnimatedEmoji key={mine.at} emoji={myMood.emoji} size={34} /> : <Icon name="love" size={20} />}
            </span>
            <span className="pulse-text">
              <small>Моё настроение</small>
              <strong>{myMood ? myMood.label : 'Поделиться настроением'}</strong>
            </span>
            {myMood && <span className="pulse-chip">Изменить</span>}
          </button>
          <button className="pulse-row" onClick={onChat}>
            <span className="pulse-icon">
              <Icon name="chat" size={20} />
            </span>
            <span className="pulse-text">
              <small>{partnerName}</small>
              <strong className="pulse-last">{last ? `${last.mine ? 'Ты: ' : ''}${last.text}` : 'Напиши первое сообщение ♡'}</strong>
            </span>
            {unread > 0 ? (
              <span className="pulse-badge" aria-label={`Новых: ${unread}`}>
                {unread}
              </span>
            ) : (
              last && <span className="pulse-time">{last.time}</span>
            )}
          </button>
        </section>

        <button className="love-btn" onClick={onLove}>
          <Icon name="love" size={20} /> Послать немного любви
        </button>
      </main>

      {createPortal(<AnimatePresence>{moodOpen && <MoodSheet current={myMood ? (mine?.id ?? null) : null} onClose={() => setMoodOpen(false)} />}</AnimatePresence>, document.body)}
      {withNav && <TabBar variant={nav} glass={glass} />}
    </div>
  )
}

// Касание, пока открыт другой раздел: маленькая плашка сверху с бьющимся сердцем.
export function TouchToast({ name }: { name: string }) {
  useEffect(() => {
    const id = window.setInterval(() => buzz([70, 120, 70]), 1100)
    buzz([70, 120, 70])
    return () => {
      window.clearInterval(id)
      buzz(0)
    }
  }, [])
  return (
    <motion.div className="touch-toast" role="status" initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -80, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}>
      <span className="touch-toast-heart">
        <SolidHeart size={22} />
      </span>
      {name} касается тебя
    </motion.div>
  )
}
