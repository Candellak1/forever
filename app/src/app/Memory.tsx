import { doneText, finishInput } from './finishInput'
import { AnimatePresence, motion } from 'motion/react'
import { useBack } from './back'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DraftPhoto } from './DraftPhoto'
import { MediaViewer } from '../chat/MediaViewer'
import { albumPhotos } from './albumPhoto'
import { useVoiceDraft } from './useVoiceDraft'
import { VoiceDraftControls } from './VoiceDraftControls'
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
const calendar = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
function memoryDate({ date, endDate }: Memory) {
  const start = new Date(date + 'T12:00:00')
  if (!endDate || endDate <= date) return calendar.format(start)
  const end = new Date(endDate + 'T12:00:00')
  return calendar.formatRange?.(start, end) ?? `${calendar.format(start)} – ${calendar.format(end)}`
}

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

function ExpandButton({ kind, onClick }: { kind: 'photo' | 'video'; onClick: () => void }) {
  return (
    <button type="button" className={`memory-expand ${kind}`} onClick={onClick}
      aria-label={kind === 'photo' ? 'Открыть фото на весь экран' : 'Открыть видео на весь экран'}>
      <span><Icon name="expand" size={19} /></span>
    </button>
  )
}

function Playback({ kind, src, album }: { kind: 'video' | 'audio'; src: string; album?: Memory }) {
  const [failed, setFailed] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const [expanded, setExpanded] = useState<HTMLVideoElement>()
  if (failed) return <span className="memory-unsupported">Этот файл не воспроизводится в браузере. <a href={src} download>Скачать</a></span>
  return kind === 'video'
    ? <>
        <video ref={video} playsInline controls preload="metadata" src={src} onError={() => setFailed(true)} />
        {album && <ExpandButton kind="video" onClick={() => {
          video.current?.pause()
          setExpanded(video.current ?? undefined)
        }} />}
        {album && expanded && <MediaViewer kind="video" src={src} author={album.text || 'Воспоминание'}
          at={memoryDate(album)} inlineVideo={expanded} onClose={() => setExpanded(undefined)} />}
      </>
    : <audio controls preload="metadata" src={src} onError={() => setFailed(true)} />
}

function MemoryPlayer({ shot, album }: { shot: Shot; album: Memory }) {
  const { src, failed, retry } = useAttachment(shot)
  if (failed) return <button className="polaroid-wait" onClick={retry}>Повторить</button>
  if (!src || shot.kind === 'photo') return <span className="polaroid-wait" />
  return (
    <span className="memory-player">
      {shot.kind === 'audio' && <MediaArt kind="audio" />}
      <Playback kind={shot.kind} src={src} album={album} />
    </span>
  )
}

type PhotoSource = { src?: string; retry?: () => void }

function MemoryPhoto({ shot, cover = false, onExpand, onSource }: {
  shot: Shot
  cover?: boolean
  onExpand?: () => void
  onSource?: (source: PhotoSource) => void
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(!cover)
  useEffect(() => {
    if (!cover || !ref.current?.parentElement) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '400px' })
    observer.observe(ref.current.parentElement)
    return () => observer.disconnect()
  }, [cover])
  const { src, failed, retry } = useAttachment(shot, near, cover)
  // Один URL для слайда и просмотра на весь экран, в том числе при медленной загрузке.
  useLayoutEffect(() => {
    onSource?.({ src, retry: failed ? retry : undefined })
  }, [onSource, src, failed, retry])
  if (failed) return <button className="polaroid-wait" onClick={retry}>Повторить</button>
  if (!src) return <span ref={ref} className="polaroid-wait" style={near ? undefined : { animationPlayState: 'paused' }} />
  return <>
    <img src={src} alt="" loading="lazy" decoding="async" draggable={false} />
    {onExpand && <ExpandButton kind="photo" onClick={onExpand} />}
  </>
}

const Polaroid = memo(function Polaroid({ m, i, onOpen }: { m: Memory; i: number; onOpen: (id: string) => void }) {
  const shots = shotsOf(m)
  const hasMedia = shots.length > 0
  const tilt = [-2.2, 1.6, -1, 2.4, -1.8, 1][i % 6]
  return (
    <motion.button
      id={`memory-${m.id}`}
      className={`polaroid ${hasMedia ? '' : 'note'} ${shots.length > 1 ? 'stack' : ''}`}
      style={{ rotate: tilt }}
      onClick={() => onOpen(m.id)}
      initial={{ opacity: 0, y: 20, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileTap={{ scale: 0.95, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 20, delay: Math.min(i, 8) * 0.04 }}
      aria-label={hasMedia ? `${m.text ? m.text + ', ' : ''}${memoryDate(m)}, вложений: ${shots.length}` : undefined}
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
      <span className="polaroid-date">{memoryDate(m)}</span>
    </motion.button>
  )
})

/** Плеер монтируется только на активном слайде. */
function ShotCarousel({ shots, album }: { shots: Shot[]; album: Memory }) {
  const track = useRef<HTMLSpanElement>(null)
  const [position, setIndex] = useState(0)
  const [fullIndex, setFullIndex] = useState<number | null>(null)
  const [source, setSource] = useState<PhotoSource>({})
  const photos = shots.flatMap((shot, n) => shot.kind === 'photo' ? [n] : [])
  const index = fullIndex ?? Math.min(position, shots.length - 1)
  const photoIndex = photos.indexOf(index)
  const photosOnly = photos.length === shots.length
  // В полноэкранном режиме соседями становятся снимки даже через видео и голосовые.
  const nearPhoto = (n: number) => fullIndex === null
    ? Math.abs(index - n) <= 1
    : Math.abs(photoIndex - photos.indexOf(n)) <= 1
  const closePhoto = () => {
    setIndex(index)
    setFullIndex(null)
    setSource({})
    const element = track.current
    if (element) element.scrollTo({ left: index * element.clientWidth, behavior: 'instant' })
  }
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
    <span className={`polaroid-photo carousel ${shots[index]?.kind}`} inert={fullIndex !== null}>
      <span ref={track} className="carousel-track" onScroll={(e) => onScroll(e.currentTarget)}>
        {shots.map((shot, n) => (
          <span key={shot.mediaId ?? n} className="carousel-slide">
            {shot.kind === 'photo'
              ? nearPhoto(n) &&
                <MemoryPhoto shot={shot} onExpand={index === n ? () => setFullIndex(n) : undefined}
                  onSource={fullIndex === n ? setSource : undefined} />
              : index === n ? <MemoryPlayer shot={shot} album={album} /> : <MediaArt kind={shot.kind} />}
          </span>
        ))}
      </span>
      {fullIndex !== null && <MediaViewer kind="photo" src={source.src ?? ''} author={album.text || 'Воспоминание'}
        at={memoryDate(album)} onClose={closePhoto} gallery={{
          index: photoIndex, count: photos.length, retry: source.retry,
          onSelect: next => setFullIndex(photos[next]),
        }} />}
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

async function prepareMemoryFile(file: File, photos: ReturnType<typeof albumPhotos>): Promise<Omit<Draft, 'id'>> {
  if (!file.size) throw new Error('В выбранном файле нет данных.')
  if (file.size > MAX_BYTES) throw new Error('Размер каждого файла — до 25 МБ.')
  if (file.type.startsWith('image/')) return photos.prepare(file)
  const mime = file.type.split(';')[0]
  const type = aliases[mime] ?? mime
  if (!playable.includes(type)) throw new Error('Выбери фото, видео MP4, MOV, WebM или звук MP3, M4A, WAV, OGG, WebM.')
  return { blob: file.slice(0, file.size, type) }
}

function DraftPlayer({ blob }: { blob: Blob }) {
  const src = useObjectUrl(blob)
  const kind = memoryKind(blob)
  return src && kind !== 'photo' ? <div className="memory-review"><Playback kind={kind} src={src} /></div> : null
}

type Draft = { id: number; blob: Blob; preview?: Blob }

function MemoryEditor({ album, onClose, onSaved }: { album?: Memory; onClose: () => void; onSaved: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const nextId = useRef(0)
  const [files, setFiles] = useState<Draft[]>([])
  const [review, setReview] = useState<number | null>(null)
  const saved = useMemo(() => album ? shotsOf(album) : [], [album])
  const count = saved.length + files.length
  const [text, setText] = useState(album?.text ?? '')
  const [date, setDate] = useState(album?.date ?? localDate())
  const [period, setPeriod] = useState(Boolean(album?.endDate))
  const [end, setEnd] = useState(album?.endDate ?? '')
  const today = localDate()
  const dateError = !date || (period && !end) ? (period ? 'Укажи обе даты' : 'Укажи дату')
    : date > today || (period && end > today) ? 'Выбери прошедший день или сегодня'
    : period && end < date ? 'Конец периода не может быть раньше начала' : ''
  const endDate = period && end !== date ? end : undefined
  const unchanged = album && !files.length && text.trim() === album.text && date === album.date && endDate === album.endDate
  const [busy, setBusy] = useState(false)
  const batch = useRef<AbortController | null>(null)
  useEffect(() => () => batch.current?.abort(), [])
  const [preparing, setPreparing] = useState(0)
  const [upload, setUpload] = useState(0)
  const [error, setError] = useState('')
  const voice = useVoiceDraft(blob => {
    const id = nextId.current++
    setFiles(list => [...list, { id, blob }])
    setReview(id)
  }, setError)
  const locked = busy || preparing > 0 || voice.seconds !== null
  const canSave = !locked && !dateError && !unchanged && (count > 0 || !!text.trim())
  const preview = files.find(item => item.id === review)
  const choose = async (selected: File[]) => {
    if (!selected.length || locked) return
    if (batch.current) return
    const controller = batch.current = new AbortController()
    const photos = albumPhotos(controller.signal)
    const room = MAX_SHOTS - count
    const queue = selected.slice(0, room)
    setPreparing(queue.length)
    setReview(null)
    setError(selected.length > room ? `В альбоме может быть до ${MAX_SHOTS} файлов. Остальные можно добавить в новое воспоминание.` : '')
    try {
      for (const file of queue) {
        if (controller.signal.aborted) break
        try {
          const item = await prepareMemoryFile(file, photos)
          if (controller.signal.aborted) break
          const id = nextId.current++
          setFiles(list => [...list, { id, ...item }])
        } catch (e) {
          if (controller.signal.aborted) break
          setError(e instanceof Error && e.message ? e.message : 'Не удалось открыть файл')
        }
        setPreparing(left => left - 1)
      }
    } finally {
      photos.stop()
      batch.current = null
    }
  }
  const save = async () => {
    finishInput()
    if (!canSave) return
    setBusy(true)
    setReview(null)
    setError('')
    try {
      const id = await addMemory({ album, blobs: files.map(p => p.blob), text: text.trim(), date, endDate, onUpload: setUpload })
      onSaved(id)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось сохранить. Проверь связь и попробуй ещё раз.')
      setBusy(false)
    }
  }
  return (
    <Sheet title={album ? 'Дополнить альбом' : 'Новое воспоминание'} onClose={onClose}>
      <div className="memory-form">
        {count === 0 && !preparing ? (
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
              {saved.map((shot, n) => (
                <span key={shot.mediaId ?? `saved-${n}`} className="memory-shot">
                  {shot.kind === 'photo' ? <MemoryPhoto cover shot={shot} /> : <MediaArt kind={shot.kind} />}
                  {n === 0 && <small className="memory-cover">Обложка</small>}
                </span>
              ))}
              {files.map(({ id, blob, preview }, index) => {
                const n = saved.length + index
                const kind = memoryKind(blob)
                return (
                  <motion.span key={id} className="memory-shot" initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: .18 }}>
                    {kind === 'photo' ? <DraftPhoto blob={preview ?? blob} alt={`Фото ${n + 1}`} /> : (
                      <button className="memory-inspect" disabled={locked} aria-label={`${labels[kind]} ${n + 1}`} aria-pressed={review === id} onClick={() => setReview(review === id ? null : id)}>
                        <MediaArt kind={kind} />
                      </button>
                    )}
                    {n === 0 && <small className="memory-cover">Обложка</small>}
                    <button className="memory-remove" disabled={locked} aria-label={`Убрать ${labels[kind].toLowerCase()} ${n + 1}`} onClick={() => setFiles(list => list.filter(p => p.id !== id))}><Icon name="close" size={14} /></button>
                  </motion.span>
                )
              })}
              {Array.from({ length: preparing }, (_, n) =>
                <span key={'pending-' + n} className="memory-shot memory-pending" aria-hidden="true"><Icon name="memory" size={24} /></span>)}
              {count + preparing < MAX_SHOTS && (
                <button type="button" className="memory-shot add" disabled={locked} onClick={() => input.current?.click()} aria-label="Добавить ещё файлы">
                  <Icon name="plus" size={24} />
                </button>
              )}
            </div>
            <small className="memory-capacity" role="status">{preparing
              ? `Подготовка файлов · осталось ${preparing}`
              : `В альбоме ${count} из ${MAX_SHOTS} · до 25 МБ на файл`}</small>
            {preview && <DraftPlayer key={preview.id} blob={preview.blob} />}
          </>
        )}
        <input hidden ref={input} type="file" accept="image/*,video/*,audio/*" multiple disabled={locked} onChange={(e) => { const selected = Array.from(e.target.files ?? []); e.target.value = ''; void choose(selected) }} />
        {count + preparing < MAX_SHOTS && <VoiceDraftControls voice={voice} disabled={locked} beforeStart={() => setReview(null)} />}
        <label className="memory-field">
          <span>Подпись</span>
          <textarea disabled={busy} {...doneText} rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Например, выходные у моря" />
        </label>
        <div className="memory-mode" role="group" aria-label="Даты воспоминания">
          <button type="button" disabled={busy} aria-pressed={!period} onClick={() => setPeriod(false)}>Один день</button>
          <button type="button" disabled={busy} aria-pressed={period} onClick={() => {
            setPeriod(true)
            if (!end) setEnd(today)
          }}>Период</button>
        </div>
        <div className="memory-dates">
          <label className="memory-field">
            <span>{period ? 'Начало' : 'Дата'}</span>
            <input disabled={busy} type="date" value={date} max={today} onChange={e => setDate(e.target.value)} />
          </label>
          {period && <label className="memory-field">
            <span>Конец</span>
            <input disabled={busy} type="date" value={end} min={date} max={today} onChange={e => setEnd(e.target.value)} />
          </label>}
        </div>
        {dateError && <p className="set-error" role="alert">{dateError}</p>}
        {error && (
          <p className="set-error" role="alert">
            {error}
          </p>
        )}
        <motion.button className="pill-btn" disabled={!canSave} onClick={() => void save()} whileTap={{ scale: 0.95 }}>
          {preparing ? 'Готовим файлы…' : busy ? (files.length > 1 ? `Сохраняем ${upload + 1} из ${files.length}…` : 'Сохраняем…') : album ? 'Сохранить изменения' : 'Сохранить в Память'}
        </motion.button>
        <p className="love-hint">Видно вам обоим.</p>
      </div>
    </Sheet>
  )
}

function Viewer({ m, onEdit, onClose }: { m: Memory; onEdit: () => void; onClose: () => void }) {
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
          <ShotCarousel shots={shots} album={m} />
        ) : (
          <span className="polaroid-note brand-italic">{m.text}</span>
        )}
        {hasMedia && m.text && <p className="polaroid-caption">{m.text}</p>}
        <p className="polaroid-date">
          {memoryDate(m)} · {attribution}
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
              <button className="memory-extend" onClick={onEdit}>
                <Icon name="plus" size={18} /> Дополнить альбом
              </button>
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

export function MemorySection({ onOpenGift, onWinter }: { onOpenGift: () => void; onWinter?: () => void }) {
  const chat = useChat()
  const saved = useRef<string | null>(null)
  const revealSaved = () => {
    if (!saved.current) return
    const card = document.getElementById(`memory-${saved.current}`)
    saved.current = null
    card?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  const [editor, setEditor] = useState<{ album?: Memory } | null>(null)
  const [openId, setOpenId] = useState<string>()
  const open = chat.memories.find(m => m.id === openId)
  const items = useMemo(() => [...chat.memories].sort((a, b) =>
    (b.endDate ?? b.date).localeCompare(a.endDate ?? a.date) || b.createdAt - a.createdAt), [chat.memories])
  return (
    <div className="page memory-page">
      <PageHead title="Память" sub="Общие альбомы, заметки и важные даты." />
      <div className={onWinter ? "memory-top with-winter" : "memory-top"}>
        <motion.button className="memory-gift pane" onClick={onOpenGift} whileTap={{ scale: 0.97 }}>
          <GiftBox width={78} />
          <span>
            <b>Первый подарок</b>
            <small>Открыть ещё раз</small>
          </span>
        </motion.button>
        {onWinter && <motion.button className="ny-memory memory-gift pane" onClick={onWinter} whileTap={{ scale: .97 }}>
          <span className="ny-souvenir" aria-hidden="true">✦</span>
          <span><b>Ещё один год с тобой</b><small>Новый год · 2027</small></span>
        </motion.button>}
        <motion.button className="memory-add" onClick={() => setEditor({})} whileTap={{ scale: 0.95 }}>
          <Icon name="plus" size={26} />
          <span>Новый альбом</span>
        </motion.button>
      </div>

      <h2 className="section-h">Воспоминания{items.length > 0 && <span className="memory-total">{items.length}</span>}</h2>

      {items.length === 0 ? (
        <div className="memory-empty pane">
          <div className="empty-polaroids" aria-hidden>
            <span />
            <span />
          </div>
          <b>Здесь будут ваши воспоминания</b>
          <p>Собери фото, видео и голосовые за день или за целую поездку. Для каждого события можно создать свой альбом.</p>
          <button className="pill-btn small" onClick={() => setEditor({})}>
            <Icon name="plus" size={18} /> Первое воспоминание
          </button>
        </div>
      ) : (
        <div className="memory-grid">
          {items.map((m, i) => (
            <Polaroid key={m.id} m={m} i={i} onOpen={setOpenId} />
          ))}
          <button type="button" className="memory-another" onClick={() => setEditor({})}>
            <Icon name="plus" size={24} /> Ещё воспоминание
          </button>
        </div>
      )}
      <OurSection />
      <AnimatePresence onExitComplete={revealSaved}>
        {editor && <MemoryEditor key="add" album={editor.album} onClose={() => setEditor(null)} onSaved={id => {
          saved.current = id
          setEditor(null)
        }} />}
      </AnimatePresence>
      <AnimatePresence>{open && <Viewer key={open.id} m={open} onClose={() => setOpenId(undefined)} onEdit={() => {
        setOpenId(undefined)
        setEditor({ album: open })
      }} />}</AnimatePresence>
    </div>
  )
}

export async function saveMessageToMemory(m: ChatMsg) {
  const attachment = ['photo', 'video', 'circle', 'voice'].includes(m.kind) || (m.kind === 'gesture' && m.gesture === 'openwhen')
  const mediaId = attachment ? m.mediaId : undefined
  const blob = attachment && !mediaId
    ? m.pendingBlob ?? (m.localUrl ? await fetch(m.localUrl).then(r => r.blob()) : undefined)
    : undefined
  const text = m.text || (m.kind === 'voice' ? 'Голосовое из чата' : m.kind === 'circle' ? 'Кружок из чата' : '')
  await addMemory({ mediaId, blob, text, date: localDate(new Date(m.createdAt)), messageId: m.id })
}
