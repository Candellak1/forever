import { motion } from 'motion/react'
import { useState } from 'react'
import { SolidHeart, Wordmark } from '../brand/Brand'
import { Icon, type IconName } from '../ui/Icons'
import { me, partner } from './data'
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

function Avatar({ name, tone }: { name: string; tone: string }) {
  return (
    <figure className="home-avatar">
      <span className="ring" style={{ background: tone }}>
        <Icon name="user" size={34} />
      </span>
      <figcaption>{name}</figcaption>
    </figure>
  )
}

export function HomeScreen({
  nav = 'classic',
  glass = false,
  withNav = true,
  onSettings,
  onLove,
}: {
  nav?: NavVariant
  glass?: boolean
  withNav?: boolean
  onSettings?: () => void
  onLove?: () => void
}) {
  return (
    <div className={`home-shell ${glass ? 'glass' : ''}`}>
      <header className="home-head">
        <Wordmark size={32} />
        <button className="icon-btn" aria-label="Настройки" onClick={onSettings}>
          <Icon name="settings" size={22} />
        </button>
      </header>

      <main className="home-main">
        <section className="hero" aria-label="Наш маленький мир">
          <div className="pair">
            <Avatar name={me.name} tone="var(--avatar-a)" />
            <span className="hero-heart" data-home-heart>
              <SolidHeart size={46} />
            </span>
            <Avatar name={partner.name} tone="var(--avatar-b)" />
          </div>
          <p className="hero-kicker">Наш маленький мир</p>
          <p className="motto brand-italic">Вместе навсегда</p>
          <p className="hero-line">Неважно где. Главное — друг у друга.</p>
        </section>

        <div className="duo">
          <article className="mini-card">
            <Icon name="love" size={22} />
            <small>Настроение Миры</small>
            <strong>Хочется обнять</strong>
          </article>
          <article className="mini-card">
            <Icon name="plans" size={22} />
            <small>Наша история</small>
            <strong>С каждым днём ближе</strong>
          </article>
        </div>

        <button className="love-btn" onClick={onLove}>
          <Icon name="love" size={20} /> Послать немного любви
        </button>
      </main>

      {withNav && <TabBar variant={nav} glass={glass} />}
    </div>
  )
}
