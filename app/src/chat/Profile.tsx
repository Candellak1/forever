import { useOpaqueSlide } from '../app/coverage'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ChatMsg } from '../data/chat'
import { hasSeen } from '../data/seen'
import { Icon } from '../ui/Icons'
import { MediaViewer } from './MediaViewer'
import { FileBubble } from './Picker'
import { useVideoFrame } from './useVideoFrame'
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

// Share observers across rows. Start large video sources only on screen.
const nearby = new WeakMap<Element, IntersectionObserver>()
const onscreen = new WeakMap<Element, IntersectionObserver>()
const listeners = new WeakMap<Element, (visible: boolean) => void>()

function useVisible<T extends Element>(preload = true) {
  const ref = useRef<T>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    const root = el?.closest('.profile-scroll')
    if (!el || !root) return
    const observers = preload ? nearby : onscreen
    let observer = observers.get(root)
    if (!observer) {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting)
      }, { root, rootMargin: preload ? '200px 0px' : '0px' })
      observers.set(root, observer)
    }
    listeners.set(el, setVisible)
    observer.observe(el)
    return () => {
      observer.unobserve(el)
      listeners.delete(el)
    }
  }, [preload])
  return [ref, visible] as const
}

function ProfileRow({ m, author, pinned, onVoice, onShow }: {
  m: ChatMsg
  author: string
  pinned: boolean
  onVoice: (id: string) => void
  onShow: (id: string) => void
}) {
  const [ref, near] = useVisible<HTMLDivElement>()
  return (
    <div ref={ref} className={`profile-row ${m.kind === 'file' ? 'files' : 'voice'}`}>
      {m.kind === 'file' ? <FileBubble message={m} enabled={near} /> : <VoiceBubble m={m} enabled={near || pinned} onVoice={onVoice} />}
      <button className="profile-row-meta" onClick={() => onShow(m.id)}>
        {author}, {dayTime(m.createdAt)}
        <Icon name="back" size={14} style={{ transform: 'rotate(180deg)' }} />
      </button>
    </div>
  )
}

// Each tile needs a full authenticated source for its first frame. Limit this
// work to two tiles, and remove queued work immediately on scroll or tab exit.
const parallelVideos = 2
const videoJobs: Array<() => void> = []
function scheduleVideo(start: () => void) {
  videoJobs.push(start)
  if (videoJobs.length <= parallelVideos) start()
  return () => {
    const index = videoJobs.indexOf(start)
    videoJobs.splice(index, 1)
    if (index < parallelVideos) videoJobs[parallelVideos - 1]?.()
  }
}

function TileVideo({ m }: { m: ChatMsg }) {
  const { poster, snapshot, ready } = useVideoFrame(m.mediaId)
  const [started, setStarted] = useState(false)
  const [fallback, setFallback] = useState(false)
  const { src, failed } = useAttachment(m, started && !ready)
  const done = ready || failed || fallback
  useEffect(() => {
    if (!done) return scheduleVideo(() => setStarted(true))
  }, [done])
  useEffect(() => {
    // A native preview may work even when the codec cannot seek or draw.
    if (!src || done) return
    const timer = window.setTimeout(() => setFallback(true), 2000)
    return () => window.clearTimeout(timer)
  }, [src, done])
  if (poster) return <img src={poster} alt="" />
  return src ? <video src={src + '#t=0.1'} muted playsInline preload="metadata"
    onError={() => setFallback(true)} onSeeked={event => snapshot(event.currentTarget)} />
    : <span className="media-tile-wait" aria-hidden />
}

function TilePhoto({ m }: { m: ChatMsg }) {
  const { src } = useAttachment(m, true, true)
  return src ? <img src={src} alt="" loading="lazy" /> : <span className="media-tile-wait" aria-hidden />
}

function MediaTile({ m, onOpen }: { m: ChatMsg; onOpen: () => void }) {
  const circle = m.kind === 'circle'
  const moving = circle || m.kind === 'video'
  const [ref, visible] = useVisible<HTMLButtonElement>(!moving)
  return (
    <button ref={ref} className={`media-tile ${circle ? 'is-circle' : ''}`} onClick={onOpen} aria-label={circle ? 'Видеокружок' : m.kind === 'video' ? 'Видео' : 'Фото'}>
      {visible && (moving ? <TileVideo key={m.mediaId} m={m} /> : <TilePhoto m={m} />)}
      {moving && (
        <span className="media-tile-badge" aria-hidden>
          <Icon name="play" size={14} />
          {m.duration ? `0:${String(Math.round(m.duration)).padStart(2, '0')}` : ''}
        </span>
      )}
    </button>
  )
}

function PhotoViewer({ m, author, onClose }: { m: ChatMsg; author: string; onClose: () => void }) {
  const { src } = useAttachment(m)
  if (!src) return null
  return <MediaViewer kind={m.kind === 'video' ? 'video' : 'photo'} src={src} author={author} at={m.createdAt} onClose={onClose} />
}

const monthTitle = (at: number) => {
  const d = new Date(at)
  const title = d.toLocaleDateString('ru-RU', { month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
  return title.charAt(0).toUpperCase() + title.slice(1)
}
const dayTime = (at: number) => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function byMonth(list: ChatMsg[]) {
  const groups: { title: string; items: ChatMsg[] }[] = []
  let month = -1
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]
    const date = new Date(m.createdAt)
    const key = date.getFullYear() * 12 + date.getMonth()
    if (month !== key) groups.push({ title: monthTitle(m.createdAt), items: [] })
    groups.at(-1)!.items.push(m)
    month = key
  }
  return groups
}

export function ChatProfile({ name, avatarMediaId, status, messages, meId, onClose, onShow }: {
  name: string
  avatarMediaId?: string | null
  status: ReactNode
  messages: ChatMsg[]
  meId: string
  onClose: () => void
  onShow: (id: string) => void
}) {
  const onEntered = useOpaqueSlide()
  const [tab, setTab] = useState<Tab>('media')
  const [photo, setPhoto] = useState<ChatMsg | null>(null)
  const lists = useMemo(() => {
    const result: Record<Tab, ChatMsg[]> = { media: [], files: [], voice: [] }
    for (const m of messages) {
      if (m.deleted) continue
      if (m.kind === 'file') result.files.push(m)
      else if (m.kind === 'voice') result.voice.push(m)
      else if ((m.kind === 'photo' || m.kind === 'video' || m.kind === 'circle') &&
        (m.mediaId || m.localUrl || m.pendingBlob)) result.media.push(m)
    }
    return result
  }, [messages])
  const groups = useMemo(() => byMonth(lists[tab]), [lists, tab])
  // Profile order is newest first. Keep both the player and its next unheard
  // recording ready even when the user scrolls past them during playback.
  const [voiceId, setVoiceId] = useState('')
  const playingIndex = tab === 'voice' && voiceId ? lists.voice.findIndex(m => m.id === voiceId) : -1
  let nextVoice: ChatMsg | undefined
  for (let i = playingIndex - 1; i >= 0; i--) {
    const m = lists.voice[i]
    if (m.author !== meId && m.mediaId && !m.mediaRemoved && !hasSeen(m.id)) {
      nextVoice = m
      break
    }
  }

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
      onAnimationComplete={onEntered}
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
          <ProfileAvatar className="profile-avatar" member={{ name, avatarMediaId }} />
          <h2 className="profile-name brand-italic">{name}</h2>
          <div className="profile-status">{status}</div>
        </div>

        <nav className="profile-tabs" aria-label="Что показать">
          {tabs.map((t) => (
            <button key={t.id} aria-pressed={tab === t.id} onClick={() => { if (tab !== t.id) setVoiceId(''); setTab(t.id) }}>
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
                      <MediaTile key={m.id} m={m} onOpen={() => (m.kind === 'circle' ? onShow(m.id) : setPhoto(m))} />
                    ))}
                  </div>
                ) : (
                  <div className="profile-rows pane">
                    {g.items.map((m) => (
                      <ProfileRow key={m.id} m={m} author={m.author === meId ? 'Ты' : name}
                        pinned={m.id === voiceId || m.id === nextVoice?.id} onVoice={setVoiceId} onShow={onShow} />
                    ))}
                  </div>
                )}
              </section>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
      {photo && <PhotoViewer m={photo} author={photo.author === meId ? 'Вы' : name} onClose={() => setPhoto(null)} />}
    </motion.section>
  )
}
