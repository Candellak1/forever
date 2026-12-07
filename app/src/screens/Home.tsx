import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { LOOP_PATH, SolidHeart, Wordmark } from '../brand/Brand'
import { Ambient } from '../app/flow/Ambient'
import { useTheme } from '../app/prefs'
import { dayTime, greeting } from '../app/season'
import { Icon, type IconName } from '../ui/Icons'
import { homeDemo, me as demoMe, partner as demoPartner } from './data'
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
  const setActive = (t: TabId) => (onChange ? onChange(t) : setLocalActive(t))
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

// Живое небо дома: цвет по времени суток, медленно плывущие пятна света (их размывает стекло)
// и сезонные частицы. Без «Живого фона» остаётся спокойный статичный градиент.
function HomeSky({ live }: { live: boolean }) {
  const theme = useTheme()
  return (
    <div className="home-sky" data-time={dayTime()} aria-hidden>
      <span className="sky-blob b1" />
      <span className="sky-blob b2" />
      <span className="sky-blob b3" />
      {live && <Ambient key={theme} density={0.5} />}
    </div>
  )
}

const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '♡'

function Avatar({ name, photo, side }: { name: string; photo?: string; side: 'a' | 'b' }) {
  return (
    <span className={`thread-avatar ${side}`}>
      {photo ? <img src={photo} alt="" /> : <span className="avatar-initial">{initial(name)}</span>}
    </span>
  )
}

// Однократное появление нити при первом показе дома за запуск.
let threadDrawn = false

// Главный образ дома: фирменная бесконечность, в петлях — двое, на пересечении — сердце.
// По нити бесконечно бежит огонёк. Нажатие на сердце — маленький всплеск сердечек.
function Thread({ meName, partnerName, live }: { meName: string; partnerName: string; live: boolean }) {
  const reduce = useReducedMotion()
  const [intro] = useState(() => {
    const first = !threadDrawn && !reduce
    threadDrawn = true
    return first
  })
  const [beats, setBeats] = useState(0)
  const heartBurst = Array.from({ length: 9 }, (_, i) => {
    const a = (-90 + (i - 4) * 22) * (Math.PI / 180)
    const d = 46 + (i % 3) * 12
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: 10 + (i % 3) * 3 }
  })

  return (
    <div className="thread">
      <svg className="thread-svg" viewBox="0 0 160 110" aria-hidden>
        <defs>
          <linearGradient id="thread-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--thread-a)" />
            <stop offset="0.5" stopColor="var(--thread-b)" />
            <stop offset="1" stopColor="var(--thread-a)" />
          </linearGradient>
          <filter id="thread-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.6" />
          </filter>
        </defs>
        <motion.path
          d={LOOP_PATH}
          fill="none"
          stroke="url(#thread-grad)"
          strokeWidth={3.2}
          strokeLinecap="round"
          initial={intro ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.3, ease: [0.45, 0.05, 0.35, 1] }}
        />
        {live && !reduce && (
          <g className="thread-run">
            <path d={LOOP_PATH} pathLength={1} fill="none" stroke="var(--thread-spark)" strokeWidth={5} strokeLinecap="round" filter="url(#thread-glow)" />
            <path d={LOOP_PATH} pathLength={1} fill="none" stroke="var(--thread-spark)" strokeWidth={2} strokeLinecap="round" />
          </g>
        )}
      </svg>

      <motion.div className="thread-slot a" initial={intro ? { scale: 0.6, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.35, type: 'spring', stiffness: 160, damping: 16 }}>
        <Avatar name={meName} side="a" />
      </motion.div>
      <motion.div className="thread-slot b" initial={intro ? { scale: 0.6, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.6, type: 'spring', stiffness: 160, damping: 16 }}>
        <Avatar name={partnerName} side="b" />
      </motion.div>

      <button className="hero-heart" data-home-heart aria-label="Сердце" onClick={() => setBeats((b) => b + 1)}>
        <motion.span key={beats} className="hero-heart-beat" animate={beats ? { scale: [1, 1.35, 0.95, 1.12, 1] } : {}} transition={{ duration: 0.7 }}>
          <SolidHeart size={40} />
        </motion.span>
        <AnimatePresence>
          {beats > 0 && !reduce && (
            <span key={beats} className="heart-burst" aria-hidden>
              {heartBurst.map((h, i) => (
                <motion.svg
                  key={i}
                  viewBox="0 0 60 60"
                  width={h.s}
                  height={h.s}
                  initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
                  animate={{ x: h.x, y: h.y, opacity: [0, 1, 0], scale: 1 }}
                  transition={{ duration: 1, delay: i * 0.02, ease: 'easeOut' }}
                >
                  <path d="M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z" fill="var(--heart)" />
                </motion.svg>
              ))}
            </span>
          )}
        </AnimatePresence>
      </button>

      <p className="thread-name a">{meName}</p>
      <p className="thread-name b">{partnerName}</p>
    </div>
  )
}

export type HomeLast = { text: string; time: string; mine: boolean } | null

function daysUntil(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const today = new Date()
  const target = new Date(y, m - 1, d)
  return Math.round((target.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000)
}

function untilText(days: number) {
  if (days === 0) return 'сегодня'
  if (days === 1) return 'завтра'
  const n = days % 100
  const word = n % 10 === 1 && n !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n) ? 'дня' : 'дней'
  return `через ${days} ${word}`
}

export function HomeScreen({
  nav = 'classic',
  glass = false,
  live = true,
  withNav = true,
  meName = demoMe.name,
  partnerName = demoPartner.name,
  last = { text: 'Как спалось?', time: '10:29', mine: false },
  unread = 0,
  onSettings,
  onLove,
  onChat,
  onPlans,
}: {
  nav?: NavVariant
  glass?: boolean
  live?: boolean
  withNav?: boolean
  meName?: string
  partnerName?: string
  last?: HomeLast
  unread?: number
  onSettings?: () => void
  onLove?: () => void
  onChat?: () => void
  onPlans?: () => void
}) {
  const plan = homeDemo.nextPlan
  const days = daysUntil(plan.date)
  return (
    <div className={`home-shell ${glass ? 'glass' : ''}`}>
      <HomeSky live={live} />
      <header className="home-head">
        <Wordmark size={32} />
        <button className="icon-btn home-gear" aria-label="Настройки" onClick={onSettings}>
          <Icon name="settings" size={22} />
        </button>
      </header>

      <main className="home-main">
        <p className="home-greet">
          {greeting[dayTime()]}, {meName}
        </p>

        <section className="hero" aria-label={`${meName} и ${partnerName}`}>
          <Thread meName={meName} partnerName={partnerName} live={live} />
          <p className="motto brand-italic">Вместе навсегда</p>
          <p className="hero-line">Неважно где. Главное — друг у друга.</p>
        </section>

        <section className="pulse pane" aria-label="Сейчас в доме">
          <div className="pulse-row">
            <span className="pulse-icon">
              <Icon name="love" size={20} />
            </span>
            <span className="pulse-text">
              <small>Настроение</small>
              <strong>{homeDemo.mood}</strong>
            </span>
            <span className="pulse-who" aria-label={partnerName}>
              {initial(partnerName)}
            </span>
          </div>
          {days >= 0 && (
            <button className="pulse-row" onClick={onPlans}>
              <span className="pulse-icon">
                <Icon name="plans" size={20} />
              </span>
              <span className="pulse-text">
                <small>Ближайшее</small>
                <strong>{plan.title}</strong>
              </span>
              <span className="pulse-chip">{untilText(days)}</span>
            </button>
          )}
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

      {withNav && <TabBar variant={nav} glass={glass} />}
    </div>
  )
}
