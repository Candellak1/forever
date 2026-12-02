import { motion } from 'motion/react'
import { useState } from 'react'
import { SolidHeart, Wordmark } from '../brand/Brand'
import { Icon, type IconName } from '../ui/Icons'
import { me, partner } from './data'
import './home.css'

export type NavVariant = 'classic' | 'capsule' | 'bloom'

const tabs: { id: string; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Мы', icon: 'home' },
  { id: 'chat', label: 'Чат', icon: 'chat' },
  { id: 'love', label: 'Любовь', icon: 'love' },
  { id: 'memory', label: 'Память', icon: 'memory' },
  { id: 'plans', label: 'Планы', icon: 'plans' },
]

export function TabBar({ variant, glass }: { variant: NavVariant; glass?: boolean }) {
  const [active, setActive] = useState('home')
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
            {t.id === 'chat' && <span className="badge" aria-label="2 новых">2</span>}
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

export function HomeScreen({ nav = 'classic', glass = false }: { nav?: NavVariant; glass?: boolean }) {
  return (
    <div className={`home-shell ${glass ? 'glass' : ''}`}>
      <header className="home-head">
        <Wordmark size={32} />
        <button className="icon-btn" aria-label="Настройки">
          <Icon name="settings" size={22} />
        </button>
      </header>

      <main className="home-main">
        <section className="hero" aria-label="Наш маленький мир">
          <div className="pair">
            <Avatar name={me.name} tone="var(--avatar-a)" />
            <span className="hero-heart">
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

        <button className="love-btn">
          <Icon name="love" size={20} /> Послать немного любви
        </button>
      </main>

      <TabBar variant={nav} glass={glass} />
    </div>
  )
}
