import { useRef, useState } from 'react'
import { Icon } from '../ui/Icons'
import { useObjectUrl, useAttachment } from './useAttachment'
import type { ChatMsg } from '../data/chat'
import { preparePhoto } from './preparePhoto'

export type Item = { blob: Blob; name: string; kind: 'file' | 'photo' }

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

export function MediaPicker({ add, busy, onBusy, error }: {
  add: (item: Item) => void; busy: boolean; onBusy: (busy: boolean) => void; error: (message: string) => void
}) {
  const photos = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  async function choose(input: HTMLInputElement, original = false) {
    const list = Array.from(input.files ?? [])
    input.value = ''
    onBusy(true)
    try {
      for (const file of list) {
        if (!file.size || file.size > 25 * 1024 * 1024) {
          error('Выбери непустой файл до 25 МБ')
          continue
        }
        try {
          const blob = original ? file.slice(0, file.size, 'application/octet-stream') : await preparePhoto(file)
          add({ blob, kind: original ? 'file' : 'photo', name: original ? file.name : '' })
        } catch { error('Не удалось открыть фото') }
      }
    } finally { onBusy(false) }
  }
  return <div className="picker media-picker">
    <input hidden ref={photos} type="file" multiple accept="image/*" onChange={e => void choose(e.target)} />
    <input hidden ref={camera} type="file" capture="environment" accept="image/*" onChange={e => void choose(e.target)} />
    <input hidden ref={files} type="file" multiple onChange={e => void choose(e.target, true)} />
    <button disabled={busy} onClick={() => camera.current?.click()}><Icon name="camera" />Камера</button>
    <button disabled={busy} onClick={() => photos.current?.click()}><svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="3" width="20" height="18" rx="5"/><circle cx="8" cy="9" r="2"/><path d="m3 18 5-4 3 2 5-6 6 7"/></svg>Фото</button>
    <button disabled={busy} onClick={() => files.current?.click()}><Icon name="clip" />Файлы</button>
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
