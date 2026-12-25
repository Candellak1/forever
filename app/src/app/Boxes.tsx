import { doneField, doneText, finishInput } from './finishInput'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { DraftPhoto } from './DraftPhoto'
import { preparePhoto } from '../chat/preparePhoto'
import { useAttachment } from '../chat/useAttachment'
import { deleteBox, saveBox, useChat, type Box, type BoxKind } from '../data/chat'
import { Icon } from '../ui/Icons'
import { Sheet } from './Memory'
import './boxes.css'

// «Наше»: универсальные блоки, которые пара заполняет сама.
// Дата со счётчиком, фраза и общее фото. Всё видно обоим и меняется у обоих сразу.

const DAY = 86_400_000
const today0 = () => {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  return now.getTime()
}
/** Сколько дней прошло с даты (отрицательно — если дата впереди). */
export const daysSince = (iso: string) => Math.round((today0() - new Date(iso + 'T00:00:00').getTime()) / DAY)

export function dayWord(n: number) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return 'дней'
  if (b === 1) return 'день'
  if (b >= 2 && b <= 4) return 'дня'
  return 'дней'
}

const longDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

/** Ближайший повод: круглое число дней или годовщина — что раньше. */
function nextOccasion(iso: string) {
  const n = daysSince(iso)
  if (n < 0) return null
  const round = n < 100 ? 100 : (Math.floor(n / 100) + 1) * 100
  const start = new Date(iso + 'T00:00:00')
  const now = new Date(today0())
  let years = now.getFullYear() - start.getFullYear()
  const anniversary = new Date(start)
  anniversary.setFullYear(start.getFullYear() + years)
  if (anniversary.getTime() <= now.getTime()) {
    years += 1
    anniversary.setFullYear(start.getFullYear() + years)
  }
  const toAnniversary = Math.round((anniversary.getTime() - now.getTime()) / DAY)
  const toRound = round - n
  if (toAnniversary <= toRound) return `${years} ${years === 1 ? 'год' : years < 5 ? 'года' : 'лет'} — через ${toAnniversary} ${dayWord(toAnniversary)}`
  return `${round} ${dayWord(round)} — через ${toRound} ${dayWord(toRound)}`
}

/** Короткая строка для главного: «412 дней вместе». */
export function counterLine(box: Box) {
  const n = daysSince(box.date!)
  if (n === 0) return `Сегодня · ${box.title || 'наш день'}`
  if (n < 0) return `Через ${-n} ${dayWord(n)} · ${box.title}`
  const title = box.title.trim()
  return /^вместе$/i.test(title) || !title ? `${n} ${dayWord(n)} вместе` : `${n} ${dayWord(n)} · ${title}`
}

function BoxPhoto({ box }: { box: Box }) {
  const { src } = useAttachment(box, Boolean(box.mediaId || box.localUrl))
  return src ? <img src={src} alt="" draggable={false} /> : <span className="polaroid-wait" />
}

// ——— Редактор блока ———
type Draft = { id?: string; kind: BoxKind; title: string; text: string; date: string; featured: boolean }
const kindTitle: Record<BoxKind, [string, string]> = {
  date: ['Новая дата', 'Дата'],
  phrase: ['Новая фраза', 'Фраза'],
  photo: ['Наше фото', 'Наше фото'],
}

export function BoxEditor({ start, onClose }: { start: Draft; onClose: () => void }) {
  const chat = useChat()
  const existing = chat.boxes.find((b) => b.id === start.id)
  const [draft, setDraft] = useState(start)
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }))
  const ready = draft.kind === 'date' ? Boolean(draft.date) : draft.kind === 'phrase' ? Boolean(draft.text.trim()) : Boolean(photo || existing?.mediaId || existing?.localUrl)

  const save = async () => {
    finishInput()
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      await saveBox({ id: draft.id, kind: draft.kind, title: draft.title.trim(), text: draft.text.trim(), date: draft.kind === 'date' ? draft.date : undefined, featured: draft.featured, photo: photo ?? undefined })
      onClose()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось сохранить')
      setBusy(false)
    }
  }

  return (
    <Sheet title={kindTitle[draft.kind][existing ? 1 : 0]} onClose={onClose}>
      <div className="memory-form box-form">
        {draft.kind === 'photo' && (
          <button type="button" className={`memory-pick ${photo || existing ? 'has' : ''}`} onClick={() => input.current?.click()}>
            {photo ? <DraftPhoto blob={photo} alt="Выбранное фото" /> : existing ? <BoxPhoto box={existing} /> : (
              <span><Icon name="camera" size={28} />Выбрать фото<small>ваше любимое общее фото</small></span>
            )}
          </button>
        )}
        <input hidden ref={input} type="file" accept="image/*" onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            const blob = await preparePhoto(file)
            setPhoto(blob)
          } catch {
            setError('Не удалось открыть фото')
          }
        }} />
        {draft.kind === 'phrase' && (
          <label className="memory-field">
            <span>Фраза</span>
            <textarea {...doneText} rows={3} maxLength={600} value={draft.text} placeholder="Наша фраза, шутка или словечко" onChange={(e) => patch({ text: e.target.value })} />
          </label>
        )}
        <label className="memory-field">
          <span>{draft.kind === 'date' ? 'Название' : draft.kind === 'phrase' ? 'Чьи слова или когда (по желанию)' : 'Подпись (по желанию)'}</span>
          <input {...doneField} value={draft.kind === 'photo' ? draft.text : draft.title} maxLength={80}
            placeholder={draft.kind === 'date' ? 'Вместе, Первая встреча, Знакомство…' : draft.kind === 'phrase' ? 'Алёнушка, весна 2025' : 'Наш лучший день'}
            onChange={(e) => (draft.kind === 'photo' ? patch({ text: e.target.value }) : patch({ title: e.target.value }))} />
        </label>
        {draft.kind === 'date' && (
          <label className="memory-field">
            <span>Дата</span>
            <input type="date" value={draft.date} onChange={(e) => patch({ date: e.target.value })} />
          </label>
        )}
        {draft.kind !== 'photo' && (
          <label className="set-row box-feature">
            <span>
              <b>{draft.kind === 'date' ? 'Счётчик на главном' : 'Показывать на главном'}</b>
              <small>{draft.kind === 'date' ? 'Под вашими аватарами: «412 дней вместе»' : 'Вместо строчки под «Вместе навсегда»'}</small>
            </span>
            <input type="checkbox" className="set-switch" checked={draft.featured} onChange={(e) => patch({ featured: e.target.checked })} />
          </label>
        )}
        {error && <p className="set-error" role="alert">{error}</p>}
        <motion.button className="pill-btn" disabled={!ready || busy} onClick={() => void save()} whileTap={{ scale: 0.95 }}>
          {busy ? 'Сохраняем…' : 'Сохранить'}
        </motion.button>
        {existing && (confirm ? (
          <div className="box-confirm">
            <span>Убрать этот блок у вас обоих?</span>
            <button type="button" className="quiet-link" onClick={() => setConfirm(false)}>Оставить</button>
            <button type="button" className="quiet-link danger" onClick={() => void deleteBox(existing.id).then(onClose, () => setError('Не получилось убрать'))}>Убрать</button>
          </div>
        ) : (
          <button type="button" className="quiet-link" onClick={() => setConfirm(true)}>Убрать</button>
        ))}
        <p className="love-hint">Видно вам обоим.</p>
      </div>
    </Sheet>
  )
}

export const draftFor = (kind: BoxKind, box?: Box): Draft => box
  ? { id: box.id, kind, title: box.title, text: box.text, date: box.date ?? '', featured: box.featured }
  : { kind, title: kind === 'date' ? '' : '', text: '', date: '', featured: false }

// ——— Карточки ———
function DateCard({ box, onOpen, i }: { box: Box; onOpen: () => void; i: number }) {
  const n = daysSince(box.date!)
  const next = nextOccasion(box.date!)
  return (
    <motion.button type="button" className={`box-date pane ${box.featured ? 'featured' : ''}`} onClick={onOpen}
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }} whileTap={{ scale: 0.96 }}>
      <small className="box-date-title">{box.title || 'Наша дата'}{box.featured && <span aria-label="на главном"> ♡</span>}</small>
      <span className="box-date-count brand-italic">{n === 0 ? 'Сегодня' : Math.abs(n).toLocaleString('ru-RU')}</span>
      <small className="box-date-unit">{n === 0 ? 'наш день ♡' : n > 0 ? dayWord(n) : `${dayWord(n)} до`}</small>
      <small className="box-date-when">{n >= 0 ? 'с ' : ''}{longDate(box.date!)}</small>
      {next && <small className="box-date-next">{next}</small>}
    </motion.button>
  )
}

function AddTile({ label, onClick, wide }: { label: string; onClick: () => void; wide?: boolean }) {
  return (
    <motion.button type="button" className={`box-add ${wide ? 'wide' : ''}`} onClick={onClick} whileTap={{ scale: 0.96 }}>
      <Icon name="plus" size={22} />
      <span>{label}</span>
    </motion.button>
  )
}

/** Общее фото и памятные даты со счётчиками в «Памяти». */
export function OurSection() {
  const { boxes } = useChat()
  const [editing, setEditing] = useState<Draft | null>(null)
  const dates = boxes.filter((b) => b.kind === 'date' && b.date).sort((a, b) => (a.date! < b.date! ? -1 : 1))
  const photo = [...boxes].reverse().find((b) => b.kind === 'photo')
  return (
    <section className="our" aria-labelledby="our-photo-title">
      <h2 id="our-photo-title" className="section-h">Наше фото</h2>
      {photo ? (
        <motion.button type="button" className="polaroid our-photo" aria-label={photo.text || 'Изменить общее фото'} onClick={() => setEditing(draftFor('photo', photo))} whileTap={{ scale: 0.97 }}>
          <span className="tape" aria-hidden />
          <span className="polaroid-photo"><BoxPhoto box={photo} /></span>
          {photo.text && <span className="polaroid-caption">{photo.text}</span>}
        </motion.button>
      ) : (
        <button type="button" className="our-photo-empty" onClick={() => setEditing(draftFor('photo'))}>
          <span className="our-photo-frame" aria-hidden><Icon name="camera" size={30} /></span>
          <b>Ваше общее фото</b>
          <small>Самое любимое — оно будет обложкой «Памяти»</small>
        </button>
      )}
      <div className="our-dates">
        {dates.map((box, i) => <DateCard key={box.id} box={box} i={i} onOpen={() => setEditing(draftFor('date', box))} />)}
        <AddTile label={dates.length ? 'Ещё дата' : 'Добавить дату'} onClick={() => setEditing({ ...draftFor('date'), featured: !dates.some((d) => d.featured) })} />
      </div>
      {!dates.length && <p className="our-hint">Знакомство, первая встреча, день, когда стали парой — счётчик посчитает дни сам.</p>}
      <AnimatePresence>{editing && <BoxEditor key="edit" start={editing} onClose={() => setEditing(null)} />}</AnimatePresence>
    </section>
  )
}

/** «Наши словечки» в «Любви»: фразы и шутки, понятные только вам двоим. */
export function PhrasesSection() {
  const chat = useChat()
  const [editing, setEditing] = useState<Draft | null>(null)
  const phrases = chat.boxes.filter((b) => b.kind === 'phrase').sort((a, b) => b.createdAt - a.createdAt)
  return (
    <section className="our" aria-label="Наши словечки">
      <h2 className="section-h">Наши словечки</h2>
      <div className="our-phrases">
        {phrases.map((box, i) => (
          <motion.button key={box.id} type="button" className={`box-phrase pane ${box.featured ? 'featured' : ''}`} onClick={() => setEditing(draftFor('phrase', box))}
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }} whileTap={{ scale: 0.97 }}>
            <span className="box-phrase-mark brand-italic" aria-hidden>“</span>
            <span className="box-phrase-text brand-italic">{box.text}</span>
            <small>{box.title || (box.author === chat.me.id ? chat.me.name : chat.partner.name)}{box.featured ? ' · на главном ♡' : ''}</small>
          </motion.button>
        ))}
        <AddTile wide label={phrases.length ? 'Ещё словечко' : 'Добавить вашу фразу'} onClick={() => setEditing(draftFor('phrase'))} />
      </div>
      <AnimatePresence>{editing && <BoxEditor key="edit" start={editing} onClose={() => setEditing(null)} />}</AnimatePresence>
    </section>
  )
}

/** Круглая дата сегодня: каждые 100 дней и годовщина. Для проверки — ?milestone=1. */
export function milestoneToday(box: Box): string | null {
  const n = daysSince(box.date!)
  if (new URLSearchParams(location.search).get('milestone') === '1') return `Сегодня ${n} ${dayWord(n)} ♡`
  if (n <= 0) return null
  const start = new Date(box.date + 'T00:00:00')
  const now = new Date(today0())
  const years = now.getFullYear() - start.getFullYear()
  if (years > 0 && now.getMonth() === start.getMonth() && now.getDate() === start.getDate()) {
    return `Сегодня ${years} ${years === 1 ? 'год' : years < 5 ? 'года' : 'лет'} вместе ♡`
  }
  if (n % 100 === 0) return `Сегодня ${n.toLocaleString('ru-RU')} ${dayWord(n)} вместе ♡`
  return null
}

const PARTICLES = Array.from({ length: 34 }, (_, i) => {
  const angle = (-90 + (Math.random() - 0.5) * 150) * (Math.PI / 180)
  const distance = 90 + Math.random() * 170
  return {
    dx: Math.cos(angle) * distance,
    dy: Math.sin(angle) * distance,
    rot: (Math.random() - 0.5) * 140,
    delay: Math.random() * 0.35 + (i % 3) * 0.08,
    size: 10 + Math.random() * 12,
    kind: i % 5 === 0 ? 'spark' : 'heart',
    hue: ['#f6a3c7', '#e8789f', '#ffd7a8', '#c9a2f2', '#ff8fb3'][i % 5],
  }
})

/** Сердечки и искорки вылетают из счётчика и медленно опадают. */
function Celebration({ burst }: { burst: number }) {
  return (
    <span key={burst} className="milestone-burst" aria-hidden>
      {PARTICLES.map((p, i) => (
        <span key={i} className={`milestone-bit ${p.kind}`}
          style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--rot': `${p.rot}deg`, '--size': `${p.size}px`, '--hue': p.hue, animationDelay: `${p.delay}s` } as React.CSSProperties}>
          {p.kind === 'heart' ? '♥' : '✦'}
        </span>
      ))}
    </span>
  )
}

const CELEBRATED = 'forever.milestone.seen'

/** Строка-счётчик под аватарами на главном. Без даты — тихое приглашение её добавить. */
export function HomeCounter() {
  const { boxes } = useChat()
  const [editing, setEditing] = useState<Draft | null>(null)
  const featured = boxes.find((b) => b.kind === 'date' && b.featured && b.date)
  const milestone = featured ? milestoneToday(featured) : null
  // Праздник проигрывается сам один раз за день на этом устройстве — когда уйдёт заставка. Касание повторяет его.
  const [burst, setBurst] = useState(0)
  const seenKey = featured && milestone ? `${featured.id}:${new Date(today0()).toISOString().slice(0, 10)}` : ''
  useEffect(() => {
    if (!seenKey) return
    try {
      if (localStorage.getItem(CELEBRATED) === seenKey && new URLSearchParams(location.search).get('milestone') !== '1') return
    } catch { /* без хранилища праздник просто покажется ещё раз */ }
    const timer = window.setInterval(() => {
      if (document.querySelector('.splash-screen, .gift-screen, .settings-screen')) return
      window.clearInterval(timer)
      try { localStorage.setItem(CELEBRATED, seenKey) } catch { /* см. выше */ }
      window.setTimeout(() => setBurst((b) => b + 1), 400)
    }, 250)
    return () => window.clearInterval(timer)
  }, [seenKey])
  return (
    <>
      {featured && milestone ? (
        <button type="button" className="home-counter milestone" onClick={() => setBurst((b) => b + 1)} aria-label={milestone}>
          <span aria-hidden>✦</span> {milestone}
          {burst > 0 && <Celebration burst={burst} />}
        </button>
      ) : featured ? (
        <button type="button" className="home-counter" onClick={() => setEditing(draftFor('date', featured))}>
          <span aria-hidden>♡</span> {counterLine(featured)}
        </button>
      ) : (
        <button type="button" className="home-counter empty" onClick={() => setEditing({ ...draftFor('date'), title: 'Вместе', featured: true })}>
          <Icon name="plus" size={14} /> Ваша дата — посчитаем дни вместе
        </button>
      )}
      <AnimatePresence>{editing && <BoxEditor key="edit" start={editing} onClose={() => setEditing(null)} />}</AnimatePresence>
    </>
  )
}

/** Фраза, отмеченная «на главном», заменяет строчку под девизом. */
export function useHomePhrase() {
  const { boxes } = useChat()
  return boxes.find((b) => b.kind === 'phrase' && b.featured)?.text
}
