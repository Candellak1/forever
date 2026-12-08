import { AnimatePresence, motion } from 'motion/react'
import { useBack } from './back'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { preparePhoto } from '../chat/preparePhoto'
import { useAttachment } from '../chat/useAttachment'
import { addMemory, removeMemory, useChat, type ChatMsg, type Memory } from '../data/chat'
import { Icon } from '../ui/Icons'
import { GiftBox } from '../ui/Illustrations'
import { PageHead } from './Sections'
import './memory.css'

// «Память»: общий скрапбук пары. Фото и короткие записи на полароидах, видны обоим.
// Удаление из Памяти не удаляет сообщение в чате.

const today = () => new Date().toISOString().slice(0, 10)
const niceDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

function MemoryPhoto({ m }: { m: Memory }) {
  const { src, failed, retry } = useAttachment(m as unknown as ChatMsg, Boolean(m.mediaId || m.localUrl))
  if (failed) return <button className="polaroid-wait" onClick={retry}>Повторить</button>
  return src ? <img src={src} alt="" loading="lazy" /> : <span className="polaroid-wait" />
}

function Polaroid({ m, i, onOpen }: { m: Memory; i: number; onOpen: () => void }) {
  const photo = Boolean(m.mediaId || m.localUrl)
  const tilt = [-2.2, 1.6, -1, 2.4, -1.8, 1][i % 6]
  return (
    <motion.button
      className={`polaroid ${photo ? '' : 'note'}`}
      style={{ rotate: tilt }}
      onClick={onOpen}
      initial={{ opacity: 0, y: 20, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileTap={{ scale: 0.95, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 20, delay: Math.min(i, 8) * 0.04 }}
      layout
    >
      <span className="tape" aria-hidden />
      {photo ? (
        <span className="polaroid-photo">
          <MemoryPhoto m={m} />
        </span>
      ) : (
        <span className="polaroid-note brand-italic">{m.text}</span>
      )}
      {photo && m.text && <span className="polaroid-caption">{m.text}</span>}
      <span className="polaroid-date">{niceDate(m.date)}</span>
    </motion.button>
  )
}

function AddMemory({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null)
  const [text, setText] = useState('')
  const [date, setDate] = useState(today())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choose = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      const blob = await preparePhoto(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не удалось открыть фото')
    }
  }
  const save = async () => {
    if (busy || (!photo && !text.trim())) return
    setBusy(true)
    setError('')
    try {
      await addMemory({ blob: photo?.blob, text: text.trim(), date })
      onClose()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось сохранить. Проверь связь и попробуй ещё раз.')
      setBusy(false)
    }
  }
  return (
    <Sheet title="Новое воспоминание" onClose={onClose}>
      <div className="memory-form">
        <button className={`memory-pick ${photo ? 'has' : ''}`} onClick={() => input.current?.click()}>
          {photo ? (
            <img src={photo.url} alt="Выбранное фото" />
          ) : (
            <span>
              <Icon name="camera" size={28} />
              Добавить фото
              <small>или просто напиши пару слов ниже</small>
            </span>
          )}
        </button>
        <input hidden ref={input} type="file" accept="image/*" onChange={(e) => void choose(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
        <label className="memory-field">
          <span>Подпись</span>
          <textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Что это был за день?" />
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
        <motion.button className="pill-btn" disabled={busy || (!photo && !text.trim())} onClick={() => void save()} whileTap={{ scale: 0.95 }}>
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
  const photo = Boolean(m.mediaId || m.localUrl)
  const who = m.author === chat.me.id ? chat.me.name : chat.partner.name
  return createPortal(
    <motion.div className="memory-viewer" role="dialog" aria-label="Воспоминание" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.article className={`polaroid big ${photo ? '' : 'note'}`} onClick={(e) => e.stopPropagation()} initial={{ scale: 0.8, rotate: -4, y: 30 }} animate={{ scale: 1, rotate: 0, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 20 }}>
        <span className="tape" aria-hidden />
        {photo ? (
          <span className="polaroid-photo">
            <MemoryPhoto m={m} />
          </span>
        ) : (
          <span className="polaroid-note brand-italic">{m.text}</span>
        )}
        {photo && m.text && <p className="polaroid-caption">{m.text}</p>}
        <p className="polaroid-date">
          {niceDate(m.date)} · добавил(а) {who}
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
  const blob = m.kind === 'photo' && !m.mediaId && m.localUrl ? await fetch(m.localUrl).then((r) => r.blob()) : undefined
  const label: Record<string, string> = { voice: 'Голосовое из чата', circle: 'Кружок из чата', file: m.text }
  const text = m.kind === 'text' || m.kind === 'gesture' ? m.text : m.kind === 'photo' ? '' : (label[m.kind] ?? '')
  await addMemory({ mediaId: photo, blob, text, date: new Date(m.createdAt).toISOString().slice(0, 10), messageId: m.id })
}
