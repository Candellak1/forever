import { coverPage } from '../app/coverage'
import { motion } from 'motion/react'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icons'
import { useObjectUrl, useAttachment } from './useAttachment'
import type { ChatMsg } from '../data/chat'
import { preparePhoto } from './preparePhoto'
import { Emoji } from './appleEmoji'
import { TonePicker } from './TonePicker'
import { hasTones, toneBase, useEmojiTones } from './useEmojiTones'

export type Item = { blob: Blob; name: string; previewVideo?: Blob; duration?: number; kind: 'file' | 'photo' | 'video' }

const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm']

// Длительность видео до отправки — чтобы она была видна в чате сразу.
function videoLength(blob: Blob) {
  return new Promise<number | undefined>(resolve => {
    const url = URL.createObjectURL(blob)
    const probe = document.createElement('video')
    const done = (value?: number) => { URL.revokeObjectURL(url); resolve(value && Number.isFinite(value) ? value : undefined) }
    probe.preload = 'metadata'
    probe.onloadedmetadata = () => done(probe.duration)
    probe.onerror = () => done()
    window.setTimeout(() => done(), 4000)
    probe.src = url
  })
}

export function FileBubble({ message, enabled = true }: { message: ChatMsg; enabled?: boolean }) {
  const { src, failed, retry } = useAttachment(message, enabled)
  if (failed) return <button onClick={retry}>Загрузить повторно</button>
  return <a className="file-link" href={src} download={message.text}><Icon name="clip" />{message.text}</a>
}

export function Thumbnail({ item, remove }: { item: Item; remove: () => void }) {
  const src = useObjectUrl(item.blob)
  return <div className="thumb">
    {item.kind === 'photo' ? <img src={src} alt="Предпросмотр фото" />
      : item.kind === 'video' ? <><video src={src && src + '#t=0.1'} muted playsInline preload="metadata" aria-label="Предпросмотр видео" /><span className="thumb-play" aria-hidden><Icon name="play" size={14} /></span></>
      : <span>{item.name}</span>}
    <button aria-label="Убрать вложение" onClick={remove}><Icon name="close" size={16} /></button>
  </div>
}

// Камера на весь экран внутри приложения. Если браузер не дал камеру — системная съёмка.
function CameraView({ capture, fallback, onClose }: { capture: (file: File) => void; fallback: () => void; onClose: () => void }) {
  useLayoutEffect(coverPage, [])
  const video = useRef<HTMLVideoElement>(null)
  const [failed, fail] = useState(false)
  const [front, flip] = useState(false)
  const [ready, setReady] = useState(false)
  const leave = useRef({ fallback, onClose })
  useEffect(() => {
    leave.current = { fallback, onClose }
  })
  useEffect(() => {
    let closed = false
    let stream: MediaStream | undefined
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: front ? 'user' : 'environment', width: { ideal: 1920 } } })
        if (closed) stream.getTracks().forEach(track => track.stop())
        else if (video.current) video.current.srcObject = stream
      } catch {
        if (!closed) {
          fail(true)
          leave.current.onClose()
          leave.current.fallback()
        }
      }
    }
    void open()
    return () => {
      closed = true
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [front])
  function snap() {
    const view = video.current
    if (!view?.videoWidth) return
    const frame = document.createElement('canvas')
    frame.width = view.videoWidth
    frame.height = view.videoHeight
    const ctx = frame.getContext('2d')
    if (front && ctx) {
      ctx.translate(frame.width, 0)
      ctx.scale(-1, 1)
    }
    ctx?.drawImage(view, 0, 0)
    frame.toBlob(blob => {
      if (blob) capture(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
      else fallback()
      onClose()
    }, 'image/jpeg', .94)
  }
  return <div className="camera-full" role="dialog" aria-label="Камера">
    <video className={front ? 'mirrored' : ''} muted playsInline autoPlay ref={video} onPlaying={() => setReady(true)} />
    <div className="shutter">
      <button aria-label="Закрыть камеру" onClick={onClose}><Icon name="close" /></button>
      <button aria-label="Снять фото" disabled={!ready && !failed} onClick={failed ? fallback : snap}><span /></button>
      <button aria-label="Сменить камеру" onClick={() => { setReady(false); flip(!front) }}>
        <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2"/><path d="M20 4v4h-4M4 20v-4h4"/></svg>
      </button>
    </div>
  </div>
}

// Меню скрепки: снять камерой, выбрать фото и видео или файл. Галерею и файлы открывает система телефона.
export function AttachMenu({ add, busy, onBusy, error }: {
  add: (item: Item) => void; busy: boolean; onBusy: (busy: boolean) => void; error: (message: string) => void
}) {
  const photos = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const [shooting, setShooting] = useState(false)
  async function choose(input: HTMLInputElement | null, original = false, shot?: File) {
    const list = shot ? [shot] : Array.from(input?.files ?? [])
    if (input) input.value = ''
    onBusy(true)
    try {
      for (const file of list) {
        if (!file.size || file.size > 25 * 1024 * 1024) {
          error('Выбери непустой файл до 25 МБ')
          continue
        }
        try {
          // Видео из галереи уходит видеосообщением, если формат играет в браузере; иначе — файлом.
          if (!original && VIDEO_TYPES.includes(file.type)) {
            add({ blob: file, kind: 'video', name: '', previewVideo: file, duration: await videoLength(file) })
            continue
          }
          const asFile = original || file.type.startsWith('video/')
          const blob = asFile ? file.slice(0, file.size, 'application/octet-stream') : await preparePhoto(file)
          const item: Item = { blob, kind: asFile ? 'file' : 'photo', name: asFile ? file.name : '', previewVideo: !original && file.type.startsWith('video/') ? file : undefined }
          add(item)
        } catch { error('Не удалось открыть фото') }
      }
    } finally { onBusy(false) }
  }
  const options = [
    { id: 'camera', label: 'Камера', note: 'Снять фото', run: () => setShooting(true),
      icon: <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2l1.6-2h5.8L16.5 6h2A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5Z"/><circle cx="12" cy="13" r="3.6"/></svg> },
    { id: 'photos', label: 'Фото и видео', note: 'Из галереи', run: () => photos.current?.click(),
      icon: <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 5-5 3 3 3.5-4L20 16"/></svg> },
    { id: 'file', label: 'Файл', note: 'Документ или музыка', run: () => files.current?.click(),
      icon: <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg> },
  ]
  return <div className="picker attach-menu">
    <input hidden ref={photos} type="file" multiple accept="image/*,video/*" onChange={e => void choose(e.target)} />
    <input hidden ref={camera} type="file" capture="environment" accept="image/*" onChange={e => void choose(e.target)} />
    <input hidden ref={files} type="file" multiple onChange={e => void choose(e.target, true)} />
    {options.map((o, i) => (
      <motion.button key={o.id} className={`attach-option ${o.id}`} disabled={busy} onClick={o.run}
        initial={{ opacity: 0, y: 14, scale: .92 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: i * .05, type: 'spring', stiffness: 380, damping: 26 }}>
        <span className="attach-icon">{o.icon}</span>
        <b>{o.label}</b>
        <small>{o.note}</small>
      </motion.button>
    ))}
    {shooting && createPortal(
      <CameraView capture={file => void choose(null, false, file)} fallback={() => camera.current?.click()} onClose={() => setShooting(false)} />,
      document.body)}
  </div>
}

type EmojiGroup = { title: string; list: [string, string][] }
let emojiData: Promise<EmojiGroup[]> | undefined
const loadEmoji = () => (emojiData ??= import('./emoji-data.json').then((m) => m.default as EmojiGroup[]))

// Значки вкладок по порядку групп из emoji-data.json.
const tabIcons = ['😊', '👋', '🐻', '🍓', '🏠', '⚽', '💡', '💟', '🏳️']
const RECENT_KEY = 'forever.recent'
const RECENT_REACTIONS_KEY = 'forever.recentReactions'
const starter = '❤️ 🥰 😘 🤗 🥺 😂 🫶 💕 😍 🥹 😭 😳 🙏 🤍 ✨ 🌷'

type EmojiPickerProps =
  | { insert: (value: string) => void }
  | { react: (value: string) => void; selected?: string }

// Общий каталог Apple для клавиатуры и реакций.
export const EmojiPicker = memo(function EmojiPicker(props: EmojiPickerProps) {
  const tones = useEmojiTones()
  const isReaction = 'react' in props
  const recentKey = isReaction ? RECENT_REACTIONS_KEY : RECENT_KEY
  const searchLabel = isReaction ? 'Найти реакцию' : 'Найти эмодзи'
  // Сетка остаётся на месте до закрытия, даже при нескольких нажатиях подряд.
  const [recent] = useState(() => {
    try { return localStorage.getItem(recentKey) || starter } catch { return starter }
  })
  const nextRecent = useRef(recent.split(' ').filter(Boolean))
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null)
  const [active, setActive] = useState(0)
  const [query, setQuery] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const sections = useRef<(HTMLElement | null)[]>([])
  const jumping = useRef(0)

  useEffect(() => {
    let alive = true
    void loadEmoji().then((g) => alive && setGroups(g)).catch(() => undefined)
    return () => { alive = false }
  }, [])

  // Вкладка следует за прокруткой.
  useEffect(() => {
    const root = scroller.current
    if (!root || !groups || query) return
    const observer = new IntersectionObserver((entries) => {
      if (performance.now() < jumping.current) return
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (top) setActive(Number((top.target as HTMLElement).dataset.index))
    }, { root, rootMargin: '0px 0px -75% 0px' })
    sections.current.forEach((el) => el && observer.observe(el))
    return () => observer.disconnect()
  }, [groups, query])

  const pick = (emoji: string) => {
    if (isReaction) props.react(emoji)
    else props.insert(emoji)
    nextRecent.current = [emoji, ...nextRecent.current.filter(ch => toneBase(ch) !== toneBase(emoji))].slice(0, 32)
    try { localStorage.setItem(recentKey, nextRecent.current.join(' ')) } catch { /* приватный режим */ }
  }
  const jump = (i: number) => {
    setActive(i)
    setQuery('')
    jumping.current = performance.now() + 600
    requestAnimationFrame(() => sections.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const all: [string, string][] = [['Недавние', recent], ...(groups ?? []).map((g): [string, string] => [g.title, ''])]
  const q = query.trim().toLowerCase()
  const found = q && groups ? groups.flatMap((g) => g.list.filter(([emoji, names]) => emoji.includes(q) || names.includes(q))).slice(0, 160) : []
  const grid = (list: string[]) => (
    <div className="emoji-grid">
      {list.map((ch, i) => {
        const emoji = tones.display(ch)
        return <button key={ch + i} type="button" aria-label={isReaction ? `Поставить ${emoji}` : emoji}
          data-tone={hasTones(emoji) ? emoji : undefined}
          aria-description={hasTones(emoji) ? 'Удерживай или нажми стрелку вниз для выбора оттенка' : undefined}
          aria-pressed={isReaction ? props.selected === emoji : undefined} onClick={() => pick(emoji)}>
          <Emoji ch={emoji} large />
        </button>
      })}
    </div>
  )

  return <TonePicker onPick={emoji => { tones.choose(emoji); pick(emoji) }}>
    <div className="emoji-top">
      <label className="emoji-search">
        <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="8" cy="8" r="6"/><path d="m16.5 16.5-4.3-4.3"/></svg>
        <span className="sr-only">{searchLabel}</span>
        <input type="search" value={query} placeholder={searchLabel} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {!isReaction && <button className="emoji-erase" aria-label="Стереть" onClick={() => props.insert('')}>
        <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d="M8.5 5H20a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H8.5L2.5 12Z"/><path d="m11 9 6 6m0-6-6 6"/></svg>
      </button>}
    </div>
    <nav className="emoji-tabs" aria-label="Категории">
      {all.map(([title], i) => (
        <button key={title} aria-label={title} aria-pressed={!q && i === active} onClick={() => jump(i)}>
          {!q && i === active && <motion.span layoutId="emoji-tab" className="emoji-tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span>{i ? <Emoji ch={tabIcons[i - 1]} size={24} large /> : <Icon name="clock" size={20} />}</span>
        </button>
      ))}
    </nav>
    <div className="emoji-scroll" ref={scroller}>
      {q ? (
        found.length ? <section><strong>Найдено</strong>{grid(found.map(([e]) => e))}</section> : <p className="emoji-empty">Ничего не нашлось. Попробуй другое слово: «сердце», «кот», «смех».</p>
      ) : (
        <>
          <section data-index={0} ref={(el) => { sections.current[0] = el }}>
            <strong>Недавние</strong>
            {grid(recent.split(' ').filter(Boolean))}
          </section>
          {groups ? groups.map((g, i) => (
            <section key={g.title} data-index={i + 1} ref={(el) => { sections.current[i + 1] = el }} className="emoji-section">
              <strong>{g.title}</strong>
              {grid(g.list.map(([e]) => e))}
            </section>
          )) : <p className="emoji-empty">Загружаем эмодзи…</p>}
        </>
      )}
    </div>
  </TonePicker>
})
