import { albumFiles, albumHandle, pickAlbum } from './gallery'
import { useEffect, useRef, useState } from 'react'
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

function PhotoCamera({ capture, fallback }: { capture: (file: File) => void; fallback: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [expanded, expand] = useState(false)
  const [failed, fail] = useState(false)
  const [front, flip] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let closed = false
    let stream: MediaStream | undefined
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: front ? 'user' : 'environment', width: { ideal: 1920 } } })
        if (closed) stream.getTracks().forEach(track => track.stop())
        else if (video.current) video.current.srcObject = stream
      } catch { if (!closed) fail(true) }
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
    frame.getContext('2d')?.drawImage(view, 0, 0)
    frame.toBlob(blob => {
      if (blob) capture(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
      else fallback()
      expand(false)
    }, 'image/jpeg', .94)
  }
  return <div className={expanded ? 'lens expanded' : 'lens'}>
    <video muted playsInline autoPlay ref={video} onPlaying={() => setReady(true)} />
    {!expanded ? <button aria-label="Камера" onClick={() => failed ? fallback() : expand(true)}><Icon name="camera" /></button> :
      <div className="shutter">
        <button aria-label="Закрыть камеру" onClick={() => expand(false)}><Icon name="close" /></button>
        <button aria-label="Снять фото" disabled={!ready && !failed} onClick={failed ? fallback : snap}><Icon name="camera" /></button>
        <button aria-label="Сменить камеру" onClick={() => { setReady(false); flip(!front) }}>↻</button>
      </div>}
  </div>
}

function Tile({ item, index, toggle }: { item: Item; index: number; toggle: () => void }) {
  const src = useObjectUrl(item.blob)
  return <button className="gallery-tile" aria-label="Выбрать снимок" aria-pressed={index >= 0} onClick={toggle}>
    <img src={src} alt="" /><b>{index >= 0 ? index + 1 : ''}</b>
  </button>
}

function AlbumTile({ file, index, select }: { file: File; index: number; select: () => void }) {
  const src = useObjectUrl(file)
  return <button className="gallery-tile" aria-label={file.name} aria-pressed={index >= 0} onClick={select}>
    {file.type.startsWith('video/') ? <video muted playsInline preload="metadata" src={src && src + '#t=0.1'} /> : <img loading="lazy" src={src} alt="" />}
    <b>{index >= 0 ? index + 1 : ''}</b>
  </button>
}

export function MediaPicker({ folderFiles, setFolderFiles, add, busy, onBusy, error, recent, items, toggle }: {
  folderFiles: File[]; setFolderFiles: (files: File[]) => void
  recent: Item[]; items: Item[]; toggle: (item: Item) => void
  add: (item: Item) => void; busy: boolean; onBusy: (busy: boolean) => void; error: (message: string) => void
}) {
  const [album, setAlbum] = useState<File[]>(folderFiles)
  const directory = useRef<HTMLInputElement>(null)
  const [limit, setLimit] = useState(30)
  const [selected, setSelected] = useState(new Map<File, Item>())
  useEffect(() => {
    let closed = false
    if (pickAlbum) void albumHandle().then(async folder => {
      if (!folder || await folder.queryPermission() !== 'granted') return
      const files = await albumFiles(folder)
      if (!closed) setAlbum(files)
    }).catch(() => undefined)
    return () => { closed = true }
  }, [])
  async function connect() {
    if (!pickAlbum) return directory.current?.click()
    try {
      const folder = await pickAlbum()
      const files = await albumFiles(folder)
      setAlbum(files)
      await albumHandle(folder)
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) error('Выбери доступную папку с фото')
    }
  }
  const photos = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const music = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  async function choose(input: HTMLInputElement, original = false, shot?: File) {
    const list = shot ? [shot] : Array.from(input.files ?? [])
    input.value = ''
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
          const item: Item = { blob, kind: asFile ? 'file' : 'photo', name: asFile ? file.name : '' }
          if (shot && album.includes(shot)) setSelected(previous => new Map(previous).set(file, item))
          add(item)
        } catch { error('Не удалось открыть фото') }
      }
    } finally { onBusy(false) }
  }
  return <div className="picker media-picker">
    <input hidden ref={photos} type="file" multiple accept="image/*,video/*" onChange={e => void choose(e.target)} />
    <input hidden ref={camera} type="file" capture="environment" accept="image/*" onChange={e => void choose(e.target)} />
    <input hidden ref={files} type="file" multiple onChange={e => void choose(e.target, true)} />
    <input hidden ref={music} type="file" accept="audio/*" multiple onChange={e => void choose(e.target, true)} />
    {!pickAlbum && <input hidden type="file" multiple ref={element => {
      directory.current = element
      element?.setAttribute('webkitdirectory', '')
    }} onChange={event => {
      const files = Array.from(event.target.files ?? []).filter(file => /^(image|video)\//.test(file.type))
      files.sort((a, b) => b.lastModified - a.lastModified)
      setFolderFiles(files)
      setAlbum(files)
    }} />}
    <button className="folder-choice" onClick={connect}>{album.length ? 'Сменить папку' : 'Подключить папку'}</button>
    <div className="gallery-grid">
      <PhotoCamera capture={file => void choose(camera.current!, false, file)} fallback={() => camera.current?.click()} />
      {album.slice(0, limit).map((file, i) => {
        const item = selected.get(file)
        return <AlbumTile key={i} file={file} index={item ? items.indexOf(item) : -1} select={() => {
          if (busy) return
          if (item) toggle(item)
          else void choose(photos.current!, false, file)
        }} />
      })}
      {album.length > limit && <button onClick={() => setLimit(limit + 30)}>Ещё</button>}
      {recent.filter(item => !Array.from(selected.values()).includes(item)).map((item, i) => <Tile key={i} item={item} index={items.indexOf(item)} toggle={() => toggle(item)} />)}
    </div>
    <nav>
      <button disabled={busy} onClick={() => photos.current?.click()}><svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="3" width="18" height="16" rx="4"/><path d="m3 16 5-5 3 3 4-5 5 6"/></svg>Медиа</button>
      <button disabled={busy} onClick={() => files.current?.click()}><Icon name="clip" size={21}/>Файл</button>
      <button disabled={busy} onClick={() => music.current?.click()}><span>♫</span>Музыка</button>
    </nav>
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
