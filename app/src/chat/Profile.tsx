import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatMsg } from '../data/chat'
import { Icon } from '../ui/Icons'
import { AttachmentDialog } from './Attachment'
import { FileBubble } from './Picker'
import { useAttachment } from './useAttachment'
import { VoiceBubble } from './Voice'
import './profile.css'

// Профиль собеседника из шапки чата: всё, чем вы делились, по вкладкам.
// Фото и кружки — сеткой по месяцам, файлы и голосовые — списком. Касание ведёт к сообщению в чате.

type Tab = 'media' | 'files' | 'voice'
const tabs: { id: Tab; label: string }[] = [
  { id: 'media', label: 'Медиа' },
  { id: 'files', label: 'Файлы' },
  { id: 'voice', label: 'Голосовые' },
]
const empty: Record<Tab, string> = {
  media: 'Здесь появятся фото и видеокружки из вашей переписки.',
  files: 'Здесь появятся файлы, которыми вы поделитесь.',
  voice: 'Здесь появятся ваши голосовые.',
}

function useVisible<T extends Element>() {
  const ref = useRef<T>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { rootMargin: '200px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, visible] as const
}

function MediaTile({ m, onOpen }: { m: ChatMsg; onOpen: () => void }) {
  const [ref, visible] = useVisible<HTMLButtonElement>()
  const { src, failed } = useAttachment(m, visible)
  const circle = m.kind === 'circle'
  return (
    <button ref={ref} className={`media-tile ${circle ? 'is-circle' : ''}`} onClick={onOpen} aria-label={circle ? 'Видеокружок' : 'Фото'}>
      {src && !failed ? (
        circle ? (
          <video src={src + '#t=0.1'} muted playsInline preload="metadata" />
        ) : (
          <img src={src} alt="" loading="lazy" />
        )
      ) : (
        <span className="media-tile-wait" aria-hidden />
      )}
      {circle && (
        <span className="media-tile-badge" aria-hidden>
          <Icon name="play" size={14} />
          {m.duration ? `0:${String(Math.round(m.duration)).padStart(2, '0')}` : ''}
        </span>
      )}
    </button>
  )
}

function PhotoViewer({ m, onClose }: { m: ChatMsg; onClose: () => void }) {
  const { src } = useAttachment(m)
  return (
    <AttachmentDialog title="Фото" onClose={onClose}>
      {src ? <img className="attachment-preview" src={src} alt="Фото из переписки" /> : <span className="attachment-inline">Загружаем фото…</span>}
    </AttachmentDialog>
  )
}

const monthTitle = (at: number) => {
  const d = new Date(at)
  const title = d.toLocaleDateString('ru-RU', { month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
  return title.charAt(0).toUpperCase() + title.slice(1)
}
const dayTime = (at: number) => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function byMonth(list: ChatMsg[]) {
  const groups: { title: string; items: ChatMsg[] }[] = []
  for (const m of [...list].reverse()) {
    const title = monthTitle(m.createdAt)
    if (groups.at(-1)?.title === title) groups.at(-1)!.items.push(m)
    else groups.push({ title, items: [m] })
  }
  return groups
}

export function ChatProfile({ name, status, messages, meId, onClose, onShow }: {
  name: string
  status: ReactNode
  messages: ChatMsg[]
  meId: string
  onClose: () => void
  onShow: (id: string) => void
}) {
  const [tab, setTab] = useState<Tab>('media')
  const [photo, setPhoto] = useState<ChatMsg | null>(null)
  const lists: Record<Tab, ChatMsg[]> = {
    media: messages.filter((m) => (m.kind === 'photo' || m.kind === 'circle') && (m.mediaId || m.localUrl)),
    files: messages.filter((m) => m.kind === 'file'),
    voice: messages.filter((m) => m.kind === 'voice'),
  }
  const groups = byMonth(lists[tab])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <motion.section
      className="chat-profile"
      role="dialog"
      aria-label={`Профиль: ${name}`}
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', stiffness: 340, damping: 36 }}
    >
      <header className="profile-bar">
        <button className="icon-btn" aria-label="Назад к чату" onClick={onClose}>
          <Icon name="back" />
        </button>
      </header>

      <div className="profile-scroll">
        <div className="profile-hero">
          <motion.span className="profile-avatar" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.12, type: 'spring', stiffness: 260, damping: 18 }}>
            {Array.from(name.trim())[0]?.toUpperCase()}
          </motion.span>
          <h2 className="profile-name brand-italic">{name}</h2>
          <div className="profile-status">{status}</div>
        </div>

        <nav className="profile-tabs" aria-label="Что показать">
          {tabs.map((t) => (
            <button key={t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
              {tab === t.id && <motion.span layoutId="profile-tab" className="profile-tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <span>{t.label}</span>
              {lists[t.id].length > 0 && <small>{lists[t.id].length}</small>}
            </button>
          ))}
        </nav>

        <AnimatePresence mode="wait">
          <motion.div key={tab} className="profile-list" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
            {groups.length === 0 && <p className="profile-empty">{empty[tab]}</p>}
            {groups.map((g) => (
              <section key={g.title}>
                <h3 className="profile-month">{g.title}</h3>
                {tab === 'media' ? (
                  <div className="media-grid">
                    {g.items.map((m) => (
                      <MediaTile key={m.id} m={m} onOpen={() => (m.kind === 'photo' ? setPhoto(m) : onShow(m.id))} />
                    ))}
                  </div>
                ) : (
                  <div className="profile-rows pane">
                    {g.items.map((m) => (
                      <div key={m.id} className={`profile-row ${tab}`}>
                        {tab === 'files' ? <FileBubble message={m} /> : <VoiceBubble m={m} />}
                        <button className="profile-row-meta" onClick={() => onShow(m.id)}>
                          {m.author === meId ? 'Ты' : name}, {dayTime(m.createdAt)}
                          <Icon name="back" size={14} style={{ transform: 'rotate(180deg)' }} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
      {photo && <PhotoViewer m={photo} onClose={() => setPhoto(null)} />}
    </motion.section>
  )
}
