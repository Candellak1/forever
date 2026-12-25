import { doneText, finishInput } from './finishInput'
import { AnimatePresence, motion } from 'motion/react'
import { useBack } from './back'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DraftPhoto } from './DraftPhoto'
import { preparePhoto } from '../chat/preparePhoto'
import { useMemoryVoice } from './useMemoryVoice'
import { useAttachment, useObjectUrl } from '../chat/useAttachment'
import { addMemory, memoryKind, type MemoryKind, removeMemory, useChat, type ChatMsg, type Memory } from '../data/chat'
import { Icon } from '../ui/Icons'
import { GiftBox } from '../ui/Illustrations'
import { PageHead } from './Sections'
import { OurSection } from './Boxes'
import './memory.css'

// «Память»: общий скрапбук пары. Альбомы и короткие записи на полароидах, видны обоим.
// Удаление из Памяти не удаляет сообщение в чате.

const localDate = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const niceDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

type Shot = { mediaId?: string; localUrl?: string; kind: MemoryKind }
const labels = { photo: 'Фото', video: 'Видео', audio: 'Аудио' }

function shotsOf(m: Memory): Shot[] {
  const ids = m.mediaIds ?? (m.mediaId ? [m.mediaId] : [])
  const urls = m.localUrls ?? (m.localUrl ? [m.localUrl] : [])
  const files = ids.length ? ids : urls
  return files.map((_, i) => ({ mediaId: ids[i], localUrl: urls[i], kind: m.mediaKinds?.[i] ?? 'photo' }))
}

function MediaArt({ kind }: { kind: 'video' | 'audio' }) {
  return (
    <span className={`memory-art ${kind}`}>
      <Icon name={kind === 'video' ? 'video' : 'mic'} size={30} />
      {kind === 'audio' && <span className="memory-wave" aria-hidden>
        {[5, 10, 7, 18, 12, 24, 10, 6, 14, 21, 12, 17, 7, 10, 5].map((height, i) => <i key={i} style={{ height }} />)}
      </span>}
      <span>{labels[kind]}</span>
    </span>
  )
}

function Playback({ kind, src }: { kind: 'video' | 'audio'; src: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="memory-unsupported">Этот файл не воспроизводится в браузере. <a href={src} download>Скачать</a></span>
  return kind === 'video'
    ? <video playsInline controls preload="metadata" src={src} onError={() => setFailed(true)} />
    : <audio controls preload="metadata" src={src} onError={() => setFailed(true)} />
}

function MemoryPlayer({ shot }: { shot: Shot }) {
  const { src, failed, retry } = useAttachment(shot)
  if (failed) return <button className="polaroid-wait" onClick={retry}>Повторить</button>
  if (!src || shot.kind === 'photo') return <span className="polaroid-wait" />
  return (
    <span className="memory-player">
      {shot.kind === 'audio' && <MediaArt kind="audio" />}
      <Playback kind={shot.kind} src={src} />
    </span>
  )
}

function MemoryPhoto({ shot, cover = false }: { shot: Shot; cover?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(!cover)
  useEffect(() => {
    if (!cover || !ref.current?.parentElement) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '400px' })
    observer.observe(ref.current.parentElement)
    return () => observer.disconnect()
  }, [cover])
  const { src, failed, retry } = useAttachment(shot, near, cover)
  if (failed) return <button className="polaroid-wait" onClick={retry}>Повторить</button>
  return src ? <img src={src} alt="" loading="lazy" draggable={false} /> : <span ref={ref} className="polaroid-wait" style={near ? undefined : { animationPlayState: 'paused' }} />
}

function Polaroid({ m, i, onOpen }: { m: Memory; i: number; onOpen: () => void }) {
  const shots = shotsOf(m)
  const hasMedia = shots.length > 0
  const tilt = [-2.2, 1.6, -1, 2.4, -1.8, 1][i % 6]
  return (
    <motion.button
      id={`memory-${m.id}`}
      className={`polaroid ${hasMedia ? '' : 'note'} ${shots.length > 1 ? 'stack' : ''}`}
      style={{ rotate: tilt }}
      onClick={onOpen}
      initial={{ opacity: 0, y: 20, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileTap={{ scale: 0.95, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 20, delay: Math.min(i, 8) * 0.04 }}
      layout
      aria-label={hasMedia ? `${m.text || niceDate(m.date)}, вложений: ${shots.length}` : undefined}
    >
      <span className="tape" aria-hidden />
      {hasMedia ? (
        <span className="polaroid-photo">
          {shots[0].kind === 'photo' ? <MemoryPhoto cover shot={shots[0]} /> : <MediaArt kind={shots[0].kind} />}
          {shots.length > 1 && <span className="polaroid-count" aria-hidden><Icon name="memory" size={13} />{shots.length}</span>}
        </span>
      ) : (
        <span className="polaroid-note brand-italic">{m.text}</span>
      )}
      {hasMedia && m.text && <span className="polaroid-caption">{m.text}</span>}
      <span className="polaroid-date">{niceDate(m.date)}</span>
    </motion.button>
  )
}

/** Плеер монтируется только на активном слайде. */
function ShotCarousel({ shots }: { shots: Shot[] }) {
  const photosOnly = shots.every(shot => shot.kind === 'photo')
  const track = useRef<HTMLSpanElement>(null)
  const [index, setIndex] = useState(0)
  const onScroll = (element: HTMLSpanElement) => {
    const slide = Math.round(element.scrollLeft / Math.max(1, element.clientWidth))
    setIndex(Math.max(0, Math.min(shots.length - 1, slide)))
  }
  const go = (next: number) => {
    const element = track.current
    if (!element) return
    element.scrollTo({ left: next * element.clientWidth, behavior: 'smooth' })
  }
  return (
    <span className={`polaroid-photo carousel ${shots[index]?.kind}`}>
      <span ref={track} className="carousel-track" onScroll={(e) => onScroll(e.currentTarget)}>
        {shots.map((shot, n) => (
          <span key={shot.mediaId ?? n} className="carousel-slide">
            {shot.kind === 'photo'
              ? Math.abs(index - n) <= 1 && <MemoryPhoto shot={shot} />
              : index === n ? <MemoryPlayer shot={shot} /> : <MediaArt kind={shot.kind} />}
          </span>
        ))}
      </span>
      {shots.length > 1 && (
        <>
          {index > 0 && <button type="button" className="carousel-arrow prev" aria-label={photosOnly ? 'Предыдущее фото' : 'Предыдущее вложение'} onClick={() => go(index - 1)}><Icon name="back" size={18} /></button>}
          {index < shots.length - 1 && <button type="button" className="carousel-arrow next" aria-label={photosOnly ? 'Следующее фото' : 'Следующее вложение'} onClick={() => go(index + 1)}><Icon name="back" size={18} /></button>}
          <span className="carousel-dots" aria-label={`${labels[shots[index].kind]} ${index + 1} из ${shots.length}`}>
            {shots.map((_, n) => <i key={n} className={n === index ? 'on' : ''} />)}
          </span>
        </>
      )}
    </span>
  )
}

const MAX_SHOTS = 10
const MAX_BYTES = 25 * 1024 * 1024
const playable = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'video/mp4', 'video/webm', 'video/quicktime']
const aliases: Record<string, string> = { 'audio/x-m4a': 'audio/mp4', 'audio/x-wav': 'audio/wav', 'audio/mp3': 'audio/mpeg' }

async function prepareMemoryFile(file: File) {
  if (!file.size) throw new Error('В выбранном файле нет данных.')
  if (file.size > MAX_BYTES) throw new Error('Размер каждого файла — до 25 МБ.')
  if (file.type.startsWith('image/')) return preparePhoto(file)
  const mime = file.type.split(';')[0]
  const type = aliases[mime] ?? mime
  if (!playable.includes(type)) throw new Error('Выбери фото, видео MP4, MOV, WebM или звук MP3, M4A, WAV, OGG, WebM.')
  return file.slice(0, file.size, type)
}

function DraftPlayer({ blob }: { blob: Blob }) {
  const src = useObjectUrl(blob)
  const kind = memoryKind(blob)
  return src && kind !== 'photo' ? <div className="memory-review"><Playback kind={kind} src={src} /></div> : null
}

type Draft = { id: number; blob: Blob }

function AddMemory({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const nextId = useRef(0)
  const [files, setFiles] = useState<Draft[]>([])
  const [review, setReview] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [date, setDate] = useState(localDate())
  const [busy, setBusy] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [upload, setUpload] = useState(0)
  const [error, setError] = useState('')
  const voice = useMemoryVoice(blob => {
    if (blob.size > MAX_BYTES) return setError('Запись больше 25 МБ. Попробуй записать покороче.')
    const id = nextId.current++
    setFiles(list => [...list, { id, blob }])
    setReview(id)
  }, setError)
  const locked = busy || preparing || voice.seconds !== null
  const preview = files.find(item => item.id === review)
  const choose = async (selected: File[]) => {
    if (!selected.length || locked) return
    setPreparing(true)
    setReview(null)
    const room = MAX_SHOTS - files.length
    setError(selected.length > room ? `В альбоме может быть до ${MAX_SHOTS} файлов. Остальные можно добавить в новое воспоминание.` : '')
    const added: Draft[] = []
    for (const file of selected.slice(0, room)) {
      if (!input.current) return
      try {
        const blob = await prepareMemoryFile(file)
        added.push({ id: nextId.current++, blob })
      } catch (e) {
        setError(e instanceof Error && e.message ? e.message : 'Не удалось открыть файл')
      }
    }
    setFiles(list => [...list, ...added])
    setPreparing(false)
  }
  const save = async () => {
    finishInput()
    if (locked || (!files.length && !text.trim())) return
    setBusy(true)
    setReview(null)
    setError('')
    try {
      const id = await addMemory({ blobs: files.map(p => p.blob), text: text.trim(), date, onUpload: setUpload })
      onSaved(id)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось сохранить. Проверь связь и попробуй ещё раз.')
      setBusy(false)
    }
  }
  return (
    <Sheet title="Новое воспоминание" onClose={onClose}>
      <div className="memory-form">
        {files.length === 0 ? (
          <button className="memory-pick" disabled={locked} onClick={() => input.current?.click()}>
            <span>
              <Icon name="memory" size={30} />
              Добавить фото, видео или аудио
              <small>До 10 файлов по 25 МБ каждый</small>
            </span>
          </button>
        ) : (
          <>
            <div className="memory-shots">
              {files.map(({ id, blob }, n) => {
                const kind = memoryKind(blob)
                return (
                  <motion.span key={id} className="memory-shot" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} layout>
                    {kind === 'photo' ? <DraftPhoto blob={blob} alt={`Фото ${n + 1}`} /> : (
                      <button className="memory-inspect" disabled={locked} aria-label={`${labels[kind]} ${n + 1}`} aria-pressed={review === id} onClick={() => setReview(review === id ? null : id)}>
                        <MediaArt kind={kind} />
                      </button>
                    )}
                    {n === 0 && <small className="memory-cover">Обложка</small>}
                    <button className="memory-remove" disabled={locked} aria-label={`Убрать ${labels[kind].toLowerCase()} ${n + 1}`} onClick={() => setFiles(list => list.filter(p => p.id !== id))}><Icon name="close" size={14} /></button>
                  </motion.span>
                )
              })}
              {files.length < MAX_SHOTS && (
                <button type="button" className="memory-shot add" disabled={locked} onClick={() => input.current?.click()} aria-label="Добавить ещё файлы">
                  <Icon name="plus" size={24} />
                </button>
              )}
            </div>
            <small className="memory-capacity">В альбоме {files.length} из {MAX_SHOTS} · до 25 МБ на файл</small>
            {preview && <DraftPlayer key={preview.id} blob={preview.blob} />}
          </>
        )}
        <input hidden ref={input} type="file" accept="image/*,video/*,audio/*" multiple disabled={locked} onChange={(e) => { const selected = Array.from(e.target.files ?? []); e.target.value = ''; void choose(selected) }} />
        {voice.seconds !== null ? (
          <div className="memory-recording">
            <button className="icon-btn" aria-label="Отменить запись" onClick={voice.cancel}><Icon name="close" /></button>
            {voice.seconds < 0 ? 'Ждём доступа к микрофону…' : (
              <>
                <span>{Math.floor(voice.seconds / 60)}:{String(voice.seconds % 60).padStart(2, '0')} / 5:00</span>
                <button className="memory-record" onClick={voice.stop}>Завершить</button>
              </>
            )}
          </div>
        ) : files.length < MAX_SHOTS && (
          <button className="memory-record" disabled={locked} onClick={() => { finishInput(); setReview(null); void voice.start() }}>
            <Icon name="mic" size={20} />Записать голосовое
          </button>
        )}
        <label className="memory-field">
          <span>Подпись</span>
          <textarea disabled={busy} {...doneText} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Что это был за день?" />
        </label>
        <label className="memory-field">
          <span>Дата</span>
          <input disabled={busy} type="date" value={date} max={localDate()} onChange={(e) => setDate(e.target.value || localDate())} />
        </label>
        {error && (
          <p className="set-error" role="alert">
            {error}
          </p>
        )}
        <motion.button className="pill-btn" disabled={locked || (!files.length && !text.trim())} onClick={() => void save()} whileTap={{ scale: 0.95 }}>
          {preparing ? 'Готовим файлы…' : busy ? (files.length > 1 ? `Сохраняем ${upload + 1} из ${files.length}…` : 'Сохраняем…') : 'Сохранить в Память'}
        </motion.button>
        <p className="love-hint">Видно вам обоим.</p>
      </div>
    </Sheet>
  )
}

function Viewer({ m, onClose }: { m: Memory; onClose: () => void }) {
  useBack(true, onClose)
  const chat = useChat()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const shots = shotsOf(m)
  const hasMedia = shots.length > 0
  const author = m.author === chat.me.id ? chat.me : chat.partner
  const attribution = author.gender === 'f'
    ? `добавила ${author.name}`
    : author.gender === 'm' ? `добавил ${author.name}` : `Автор · ${author.name}`
  return createPortal(
    <motion.div className="memory-viewer" role="dialog" aria-label="Воспоминание" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.article className={`polaroid big ${hasMedia ? '' : 'note'}`} onClick={(e) => e.stopPropagation()} initial={{ scale: 0.8, rotate: -4, y: 30 }} animate={{ scale: 1, rotate: 0, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 20 }}>
        <span className="tape" aria-hidden />
        {hasMedia ? (
          <ShotCarousel shots={shots} />
        ) : (
          <span className="polaroid-note brand-italic">{m.text}</span>
        )}
        {hasMedia && m.text && <p className="polaroid-caption">{m.text}</p>}
        <p className="polaroid-date">
          {niceDate(m.date)} · {attribution}
        </p>
        {error && (
          <p className="set-error" role="alert">
            {error}
          </p>
        )}
        <div className="viewer-actions">
          {confirm ? (
            <>
              <span className="viewer-ask">Убрать из Памяти? В чате ничего не удалится.</span>
              <button className="quiet-link" onClick={() => setConfirm(false)}>
                Оставить
              </button>
              <button
                className="quiet-link danger"
                onClick={() =>
                  void removeMemory(m.id)
                    .then(onClose)
                    .catch(() => setError('Не получилось убрать. Проверь связь.'))
                }
              >
                Убрать
              </button>
            </>
          ) : (
            <>
              <button className="quiet-link" onClick={() => setConfirm(true)}>
                Убрать из Памяти
              </button>
              <button className="pill-btn small" onClick={onClose}>
                Закрыть
              </button>
            </>
          )}
        </div>
      </motion.article>
    </motion.div>,
    document.body,
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useBack(true, onClose)
  return createPortal(
    <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="sheet-panel glass-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </motion.section>
    </motion.div>,
    document.body,
  )
}

export function MemorySection({ onOpenGift }: { onOpenGift: () => void }) {
  const chat = useChat()
  const saved = useRef<string | null>(null)
  const revealSaved = () => {
    if (!saved.current) return
    const card = document.getElementById(`memory-${saved.current}`)
    saved.current = null
    card?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<Memory | null>(null)
  const items = [...chat.memories].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)))
  return (
    <div className="page memory-page">
      <PageHead title="Память" sub="Ваши альбомы и заметки о важном." />
      <div className="memory-top">
        <motion.button className="memory-gift pane" onClick={onOpenGift} whileTap={{ scale: 0.97 }}>
          <GiftBox width={78} />
          <span>
            <b>Первый подарок</b>
            <small>Открыть ещё раз</small>
          </span>
        </motion.button>
        <motion.button className="memory-add" onClick={() => setAdding(true)} whileTap={{ scale: 0.95 }}>
          <Icon name="plus" size={26} />
          <span>Добавить</span>
        </motion.button>
      </div>

      <OurSection />
      <h2 className="section-h">Воспоминания</h2>

      {items.length === 0 ? (
        <div className="memory-empty pane">
          <div className="empty-polaroids" aria-hidden>
            <span />
            <span />
          </div>
          <b>Здесь будут ваши воспоминания</b>
          <p>Собери фото, видео и голосовые в альбом или напиши пару слов о дне. Сюда же можно сохранить сообщение из чата.</p>
          <button className="pill-btn small" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> Первое воспоминание
          </button>
        </div>
      ) : (
        <div className="memory-grid">
          {items.map((m, i) => (
            <Polaroid key={m.id} m={m} i={i} onOpen={() => setOpen(m)} />
          ))}
        </div>
      )}
      <AnimatePresence onExitComplete={revealSaved}>
        {adding && <AddMemory key="add" onClose={() => setAdding(false)} onSaved={id => {
          saved.current = id
          setAdding(false)
        }} />}
      </AnimatePresence>
      <AnimatePresence>{open && <Viewer key="view" m={open} onClose={() => setOpen(null)} />}</AnimatePresence>
    </div>
  )
}

export async function saveMessageToMemory(m: ChatMsg) {
  const attachment = ['photo', 'video', 'circle', 'voice'].includes(m.kind)
  const mediaId = attachment ? m.mediaId : undefined
  const blob = attachment && !mediaId
    ? m.pendingBlob ?? (m.localUrl ? await fetch(m.localUrl).then(r => r.blob()) : undefined)
    : undefined
  const text = m.text || (m.kind === 'voice' ? 'Голосовое из чата' : m.kind === 'circle' ? 'Кружок из чата' : '')
  await addMemory({ mediaId, blob, text, date: localDate(new Date(m.createdAt)), messageId: m.id })
}
