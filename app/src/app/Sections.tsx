import { motion } from 'motion/react'
import { Wordmark } from '../brand/Brand'
import { Icon } from '../ui/Icons'
import { GiftBox } from '../ui/Illustrations'
import { setPrefs, usePrefs, type ThemePref } from './prefs'
import { useChat } from '../data/chat'
import { PushSettings } from './PushSettings'

// Разделы пока заполнены основной частью: состав уточним после просмотра.

function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <header className="page-head">
      <Wordmark size={26} />
      <h1 className="brand-italic page-title">{title}</h1>
      {sub && <p className="page-sub">{sub}</p>}
    </header>
  )
}

const gestures = [
  ['🫂', 'Обнимашки'],
  ['💋', 'Поцелуй'],
  ['💗', 'Сердцебиение'],
  ['🌷', 'Цветочек'],
  ['🧸', 'Мишутка'],
  ['🌙', 'Сладких снов'],
  ['☀️', 'Моё солнышко'],
  ['💌', 'Признание'],
  ['🦋', 'Бабочки'],
  ['🎁', 'Сюрприз'],
  ['✨', 'Волшебство'],
  ['♾️', 'Навсегда'],
]

export function LoveSection() {
  return (
    <div className="page">
      <PageHead title="Любовь" sub="Выбери, что отправить. Сначала увидишь, как это выглядит." />
      <div className="gesture-grid">
        {gestures.map(([e, name]) => (
          <button key={name} className="gesture-tile">
            <span className="gesture-emoji" aria-hidden>
              {e}
            </span>
            {name}
          </button>
        ))}
      </div>
      <h2 className="section-h">Особенное</h2>
      <div className="list-cards">
        {[
          ['Огонёк любви', 'Зажечь маленький огонёк — он светится у вас обоих'],
          ['Открой, когда…', 'Письма на разные случаи'],
          ['Побудь со мной', 'Позвать провести немного времени вместе'],
          ['Сладких снов', 'Пожелание спокойной ночи'],
        ].map(([t, d]) => (
          <article key={t} className="list-card">
            <b>{t}</b>
            <span>{d}</span>
          </article>
        ))}
      </div>
    </div>
  )
}

export function MemorySection({ onOpenGift }: { onOpenGift: () => void }) {
  return (
    <div className="page">
      <PageHead title="Память" sub="Самое дорогое, что вы решили сохранить." />
      <button className="memory-gift" onClick={onOpenGift}>
        <GiftBox width={96} />
        <span>
          <b>Первый подарок</b>
          <small>Открыть ещё раз</small>
        </span>
      </button>
      <div className="empty">
        <Icon name="bookmark" size={28} />
        <p>Здесь пока пусто</p>
        <small>Сохраняй сообщения, фото и голосовые из чата — долгое нажатие → «Сохранить в Память».</small>
      </div>
    </div>
  )
}

export function PlansSection() {
  return (
    <div className="page">
      <PageHead title="Планы" sub="Общие даты и задумки." />
      <article className="plan-next">
        <small>Ближайшее</small>
        <b>Встреча</b>
        <span>через 6 дней · 14 декабря</span>
      </article>
      <div className="list-cards">
        <article className="list-card">
          <b>Новый год вместе</b>
          <span>31 декабря</span>
        </article>
      </div>
      <button className="add-btn">
        <Icon name="plus" size={20} /> Добавить план
      </button>
    </div>
  )
}

const themes: { id: ThemePref; label: string }[] = [
  { id: 'system', label: 'Авто' },
  { id: 'light', label: 'Rose Milk' },
  { id: 'dark', label: 'Midnight Rose' },
]

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const prefs = usePrefs()
  const { mode } = useChat()
  return (
    <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section
        className="sheet-panel"
        role="dialog"
        aria-label="Настройки"
        onClick={(e) => e.stopPropagation()}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      >
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <h2>Настройки</h2>
          <button className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <p className="set-label">Оформление</p>
        <div className="segmented" role="radiogroup" aria-label="Тема">
          {themes.map((t) => (
            <button key={t.id} role="radio" aria-checked={prefs.theme === t.id} className={prefs.theme === t.id ? 'on' : ''} onClick={() => setPrefs({ theme: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="toggle-row">
          <span>
            <b>Стекло</b>
            <small>Полупрозрачные панели с размытием и бликом</small>
          </span>
          <input type="checkbox" checked={prefs.glass} onChange={(e) => setPrefs({ glass: e.target.checked })} />
        </label>
        <label className="toggle-row">
          <span>
            <b>Живой фон</b>
            <small>Небо по времени суток, снег, лепестки, светлячки или листья по сезону</small>
          </span>
          <input type="checkbox" checked={prefs.live} onChange={(e) => setPrefs({ live: e.target.checked })} />
        </label>
        <label className="toggle-row">
          <span>
            <b>Эффекты на слова</b>
            <small>«Люблю» — сердечки, «скучаю» — летящие сердца, «с Новым годом» — салют</small>
          </span>
          <input type="checkbox" checked={prefs.effects} onChange={(e) => setPrefs({ effects: e.target.checked })} />
        </label>
        <label className="toggle-row">
          <span>
            <b>Сообщать о прослушивании</b>
            <small>Когда ты включаешь голосовое, у отправителя появляется ♥ вместо галочек</small>
          </span>
          <input type="checkbox" checked={prefs.heard} onChange={(e) => setPrefs({ heard: e.target.checked })} />
        </label>
        {mode === 'server' && <PushSettings />}
      </motion.section>
    </motion.div>
  )
}
