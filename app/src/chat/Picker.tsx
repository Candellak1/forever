import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icons'
import { useObjectUrl, useAttachment } from './useAttachment'
import type { ChatMsg } from '../data/chat'
import { preparePhoto } from './preparePhoto'

export type Item = { blob: Blob; name: string; previewVideo?: Blob; kind: 'file' | 'photo' }

export function FileBubble({ message }: { message: ChatMsg }) {
  const { src, failed, retry } = useAttachment(message)
  if (failed) return <button onClick={retry}>Загрузить повторно</button>
  return <a className="file-link" href={src} download={message.text}><Icon name="clip" />{message.text}</a>
}

export function Thumbnail({ item, remove }: { item: Item; remove: () => void }) {
  const src = useObjectUrl(item.blob)
  return <div className="thumb">
    {item.kind === 'photo' ? <img src={src} alt="Предпросмотр фото" /> : <span>{item.name}</span>}
    <button aria-label="Убрать вложение" onClick={remove}><Icon name="close" size={16} /></button>
  </div>
}

// Камера на весь экран внутри приложения. Если браузер не дал камеру — системная съёмка.
function CameraView({ capture, fallback, onClose }: { capture: (file: File) => void; fallback: () => void; onClose: () => void }) {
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

const groups = [
  ['Эмоции', '😀 😃 😄 😁 😆 🥹 😅 😂 🤣 🥲 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😋 😜 🤪 🤗 🤔 🫣 🫠 🥺 😭 😳 😱 😔 😡 😴'],
  ['Любовь', '❤️ 🩷 🧡 💛 💚 🩵 💙 💜 🤍 🖤 💕 💞 💓 💗 💖 💘 💝 💌 💋 🫶 💍'],
  ['Жесты', '👋 🤚 ✌️ 🤞 🫰 🤟 👍 👎 👏 🙌 🙏 🤝 💪 🫂 🫶 👐 🫡'],
  ['Природа', '🐱 🐶 🐻 🦊 🐼 🐰 🦋 🌷 🌹 🌸 🌻 🌿 🍀 🌙 ✨ ☀️ 🌈 ⭐️ ❄️ 🌊 ☁️'],
]
export function EmojiPicker({ insert }: { insert: (value: string) => void }) {
  const [recent, setRecent] = useState(() => {
    try { return localStorage.getItem('forever.recent') || '' } catch { return '' }
  })
  const [active, setActive] = useState(0)
  const sections = [['Недавние', recent || '❤️ 🙏 🫶 🥰 💕 😘 😍 🥹 🥺 😭 😳 😱 🤍 🤗'], ...groups]
  return <div className="picker emoji-picker">
    <nav>{sections.map(([title, list], i) => <button key={title} aria-label={title} aria-pressed={i === active} onClick={() => setActive(i)}>{i ? list.split(' ')[0] : <Icon name="clock" />}</button>)}
      <button aria-label="Стереть" onClick={() => insert('')}>⌫</button></nav>
    <div className="emoji-scroll" key={active}>{sections.slice(active).map(([title, list]) => <section key={title}>
      <strong>{title}</strong><div>{list.split(' ').map(emoji => <button key={emoji} onClick={() => {
        insert(emoji)
        const next = [...new Set([emoji, ...recent.split(' ').filter(Boolean)])].slice(0, 21).join(' ')
        setRecent(next)
        try { localStorage.setItem('forever.recent', next) } catch { /* private browsing */ }
      }}>{emoji}</button>)}</div>
    </section>)}</div>
  </div>
}
