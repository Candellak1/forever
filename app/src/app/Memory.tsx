import { doneText, finishInput } from './finishInput'
import { AnimatePresence, motion } from 'motion/react'
import { useBack } from './back'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DraftPhoto } from './DraftPhoto'
import { preparePhoto } from '../chat/preparePhoto'
import { useAttachment } from '../chat/useAttachment'
import { addMemory, removeMemory, useChat, type ChatMsg, type Memory } from '../data/chat'
import { Icon } from '../ui/Icons'
import { GiftBox } from '../ui/Illustrations'
import { PageHead } from './Sections'
import { OurSection } from './Boxes'
import './memory.css'

// «Память»: общий скрапбук пары. Фото и короткие записи на полароидах, видны обоим.
// Удаление из Памяти не удаляет сообщение в чате.

const today = () => new Date().toISOString().slice(0, 10)
const niceDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

type Shot = { mediaId?: string; localUrl?: string }
// Все фото воспоминания: обложка и остальные. Старые записи хранят одно фото.
const shotsOf = (m: Memory): Shot[] => {
  if (m.mediaIds?.length) return m.mediaIds.map((mediaId) => ({ mediaId }))
  if (m.localUrls?.length) return m.localUrls.map((localUrl) => ({ localUrl }))
  return m.mediaId || m.localUrl ? [{ mediaId: m.mediaId, localUrl: m.localUrl }] : []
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
  const photo = shots.length > 0
  const tilt = [-2.2, 1.6, -1, 2.4, -1.8, 1][i % 6]
  return (
    <motion.button
      className={`polaroid ${photo ? '' : 'note'} ${shots.length > 1 ? 'stack' : ''}`}
      style={{ rotate: tilt }}
      onClick={onOpen}
      initial={{ opacity: 0, y: 20, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileTap={{ scale: 0.95, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 20, delay: Math.min(i, 8) * 0.04 }}
      layout
      aria-label={shots.length > 1 ? `Воспоминание, фото: ${shots.length}` : undefined}
    >
      <span className="tape" aria-hidden />
      {photo ? (
        <span className="polaroid-photo">
          <MemoryPhoto cover shot={shots[0]} />
          {shots.length > 1 && <span className="polaroid-count" aria-hidden><Icon name="memory" size={13} />{shots.length}</span>}
        </span>
      ) : (
        <span className="polaroid-note brand-italic">{m.text}</span>
      )}
      {photo && m.text && <span className="polaroid-caption">{m.text}</span>}
      <span className="polaroid-date">{niceDate(m.date)}</span>
    </motion.button>
  )
}

/** Листалка фото внутри большого полароида: свайп по горизонтали и точки снизу. */
function ShotCarousel({ shots }: { shots: Shot[] }) {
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
    <span className="polaroid-photo carousel">
      <span ref={track} className="carousel-track" onScroll={(e) => onScroll(e.currentTarget)}>
        {shots.map((shot, n) => (
          <span key={shot.mediaId ?? shot.localUrl ?? n} className="carousel-slide">
            {Math.abs(index - n) <= 1 && <MemoryPhoto shot={shot} />}
          </span>
        ))}
      </span>
      {shots.length > 1 && (
        <>
          {index > 0 && <button type="button" className="carousel-arrow prev" aria-label="Предыдущее фото" onClick={() => go(index - 1)}><Icon name="back" size={18} /></button>}
          {index < shots.length - 1 && <button type="button" className="carousel-arrow next" aria-label="Следующее фото" onClick={() => go(index + 1)}><Icon name="back" size={18} /></button>}
          <span className="carousel-dots" aria-label={`Фото ${index + 1} из ${shots.length}`}>
            {shots.map((_, n) => <i key={n} className={n === index ? 'on' : ''} />)}
          </span>
        </>
      )}
    </span>
  )
}

const MAX_SHOTS = 10

function AddMemory({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const nextId = useRef(0)
  const [photos, setPhotos] = useState<{ id: number; blob: Blob }[]>([])
  const [text, setText] = useState('')
  const [date, setDate] = useState(today())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choose = async (files: File[]) => {
    if (!files.length) return
    setError('')
    const room = MAX_SHOTS - photos.length
    if (files.length > room) setError(`В одно воспоминание помещается до ${MAX_SHOTS} фото`)
    const added: typeof photos = []
    for (const file of files.slice(0, Math.max(0, room))) {
      // The form may have closed while decoding the previous file.
      if (!input.current) return
      try {
        const blob = await preparePhoto(file)
        added.push({ id: nextId.current++, blob })
      } catch (e) {
        setError(e instanceof Error && e.message ? e.message : 'Не удалось открыть фото')
      }
    }
    setPhotos((list) => [...list, ...added])
  }
  const remove = (id: number) => {
    setPhotos((list) => list.filter((p) => p.id !== id))
  }
  const save = async () => {
    finishInput()
    if (busy || (!photos.length && !text.trim())) return
    setBusy(true)
    setError('')
    try {
      await addMemory({ blobs: photos.map((p) => p.blob), text: text.trim(), date })
      onClose()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось сохранить. Проверь связь и попробуй ещё раз.')
      setBusy(false)
    }
  }
  return (
    <Sheet title="Новое воспоминание" onClose={onClose}>
      <div className="memory-form">
        {photos.length === 0 ? (
          <button className="memory-pick" onClick={() => input.current?.click()}>
            <span>
              <Icon name="camera" size={28} />
              Добавить фото
              <small>можно сразу несколько — или просто напиши пару слов ниже</small>
            </span>
          </button>
        ) : (
          <div className="memory-shots">
            {photos.map((p, n) => (
              <motion.span key={p.id} className="memory-shot" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} layout>
                <DraftPhoto blob={p.blob} alt={`Фото ${n + 1}`} />
                {n === 0 && <small className="memory-cover">Обложка</small>}
                <button type="button" aria-label={`Убрать фото ${n + 1}`} onClick={() => remove(p.id)}><Icon name="close" size={14} /></button>
              </motion.span>
            ))}
            {photos.length < MAX_SHOTS && (
              <button type="button" className="memory-shot add" onClick={() => input.current?.click()} aria-label="Добавить ещё фото">
                <Icon name="plus" size={24} />
              </button>
            )}
          </div>
        )}
        <input hidden ref={input} type="file" accept="image/*" multiple onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void choose(files) }} />
        <label className="memory-field">
          <span>Подпись</span>
          <textarea {...doneText} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Что это был за день?" />
        </label>
        <label className="memory-field">
          <span>Дата</span>
          <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} />
        </label>
        {error && (
          <p className="set-error" role="alert">
            {error}
          </p>
        )}
        <motion.button className="pill-btn" disabled={busy || (!photos.length && !text.trim())} onClick={() => void save()} whileTap={{ scale: 0.95 }}>
          {busy ? 'Сохраняем…' : 'Сохранить в Память'}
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
  const photo = shots.length > 0
  const author = m.author === chat.me.id ? chat.me : chat.partner
  const attribution = author.gender === 'f'
    ? `добавила ${author.name}`
    : author.gender === 'm' ? `добавил ${author.name}` : `Автор · ${author.name}`
  return createPortal(
    <motion.div className="memory-viewer" role="dialog" aria-label="Воспоминание" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.article className={`polaroid big ${photo ? '' : 'note'}`} onClick={(e) => e.stopPropagation()} initial={{ scale: 0.8, rotate: -4, y: 30 }} animate={{ scale: 1, rotate: 0, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 20 }}>
        <span className="tape" aria-hidden />
        {photo ? (
          <ShotCarousel shots={shots} />
        ) : (
          <span className="polaroid-note brand-italic">{m.text}</span>
        )}
        {photo && m.text && <p className="polaroid-caption">{m.text}</p>}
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
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<Memory | null>(null)
  const items = [...chat.memories].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)))
  return (
    <div className="page memory-page">
      <PageHead title="Память" sub="Ваши фото и моменты. Всё, что хочется сохранить." />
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
          <p>Добавь фото или пару слов о дне, который хочется запомнить. Ещё можно сохранить сообщение из чата: долгое нажатие → «Сохранить в Память».</p>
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
      <AnimatePresence>{adding && <AddMemory key="add" onClose={() => setAdding(false)} />}</AnimatePresence>
      <AnimatePresence>{open && <Viewer key="view" m={open} onClose={() => setOpen(null)} />}</AnimatePresence>
    </div>
  )
}

// Сохранение сообщения из чата: текст и фото переносятся в Память.
export async function saveMessageToMemory(m: ChatMsg) {
  const photo = m.kind === 'photo' && m.mediaId ? m.mediaId : undefined
  // В демо у фото нет серверного файла — берём локальную копию.
  const blob = m.kind === 'photo' && !m.mediaId
    ? m.pendingBlob ?? (m.localUrl ? await fetch(m.localUrl).then(r => r.blob()) : undefined)
    : undefined
  const label: Record<string, string> = { voice: 'Голосовое из чата', circle: 'Кружок из чата', file: m.text }
  const text = m.kind === 'text' || m.kind === 'gesture' ? m.text : m.kind === 'photo' ? '' : (label[m.kind] ?? '')
  await addMemory({ mediaId: photo, blob, text, date: new Date(m.createdAt).toISOString().slice(0, 10), messageId: m.id })
}
