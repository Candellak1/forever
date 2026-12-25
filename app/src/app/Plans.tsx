import { doneField, doneText, finishInput } from './finishInput'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { deletePlan, saveMeeting, savePlan, useChat, type Plan } from '../data/chat'
import { Icon } from '../ui/Icons'
import { Sheet } from './Memory'
import { PageHead } from './Sections'
import './memory.css'

// «Планы»: общие даты пары. Без напоминаний — только спокойный отсчёт.

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const daysUntil = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date()
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86400000)
}
const plural = (n: number, one: string, few: string, many: string) => {
  const a = Math.abs(n) % 100
  const b = a % 10
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many
}
const dayLabel = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })
const monthLabel = (iso: string) => {
  const d = new Date(iso + 'T12:00:00')
  const s = d.toLocaleDateString('ru-RU', { month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
const until = (days: number) => (days === 0 ? 'Сегодня' : days === 1 ? 'Завтра' : `через ${days} ${plural(days, 'день', 'дня', 'дней')}`)

function meetingLabel(days: number) {
  if (days === 0) return 'Встреча сегодня'
  if (days === 1) return 'Встреча завтра'
  return `${days} ${plural(days, 'день', 'дня', 'дней')} до встречи`
}

function MeetingEditor({ saved, today, onClose }: { saved: string | null; today: string; onClose: () => void }) {
  const [date, setDate] = useState(saved ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const valid = date >= today && date.length === 10
  const save = async (value: string | null) => {
    finishInput()
    setBusy(true)
    setError(false)
    try {
      await saveMeeting(value)
      onClose()
    } catch {
      setError(true)
      setBusy(false)
    }
  }

  return (
    <Sheet title="До встречи" onClose={onClose}>
      <form className="memory-form" onSubmit={e => {
        e.preventDefault()
        if (valid && !busy) void save(date)
      }}>
        <label className="memory-field">
          <span>Дата встречи</span>
          <input {...doneField} type="date" required min={today} max="9999-12-31" value={date}
            onChange={e => { setDate(e.target.value); setConfirm(false) }} />
        </label>
        <p className="love-hint">{valid ? meetingLabel(daysUntil(date)) + '. ' : ''}Отсчёт увидите вы оба на вкладке «Мы».</p>
        {error && <p className="set-error" role="alert">Не удалось сохранить дату. Проверь связь и попробуй ещё раз.</p>}
        <motion.button type="submit" className="pill-btn" disabled={!valid || busy} whileTap={{ scale: 0.96 }}>
          {saved ? 'Сохранить' : 'Добавить отсчёт'}
        </motion.button>
        {saved && (confirm ? (
          <div className="viewer-actions">
            <span className="viewer-ask">Убрать отсчёт у вас обоих?</span>
            <button type="button" className="quiet-link" onClick={() => setConfirm(false)}>Оставить</button>
            <button type="button" className="quiet-link danger" disabled={busy} onClick={() => void save(null)}>Убрать</button>
          </div>
        ) : (
          <button type="button" className="quiet-link danger" disabled={busy} onClick={() => setConfirm(true)}>Убрать отсчёт</button>
        ))}
      </form>
    </Sheet>
  )
}

export function MeetingCountdown({ home = false }: { home?: boolean }) {
  const { meetingDate } = useChat()
  const [editing, setEditing] = useState(false)
  const [today, setToday] = useState(todayIso)
  useEffect(() => {
    let timer: number
    const refresh = () => {
      window.clearTimeout(timer)
      setToday(todayIso())
      const midnight = new Date().setHours(24, 0, 0, 0)
      timer = window.setTimeout(refresh, midnight - Date.now() + 50)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const active = meetingDate && meetingDate >= today ? meetingDate : null
  if (home && !active && !editing) return null
  return (
    <>
      {home ? active && (
        <button type="button" className="home-counter meeting-chip" onClick={() => setEditing(true)}>
          <Icon name="plans" size={16} /> {meetingLabel(daysUntil(active))}
        </button>
      ) : (
        <button type="button" className="meeting-row pane" onClick={() => setEditing(true)}>
          <span className="meeting-icon"><Icon name="plans" size={23} /></span>
          <span>
            <b>{active ? meetingLabel(daysUntil(active)) : 'До встречи'}</b>
            <small>{active ? new Date(active + 'T12:00:00').toLocaleDateString('ru-RU', { dateStyle: 'long' }) : 'Выбрать дату для отсчёта на главной'}</small>
          </span>
          <Icon name={active ? 'edit' : 'plus'} size={20} />
        </button>
      )}
      <AnimatePresence>
        {editing && <MeetingEditor saved={active} today={today} onClose={() => setEditing(false)} />}
      </AnimatePresence>
    </>
  )
}

function PlanEditor({ plan, onClose }: { plan?: Plan; onClose: () => void }) {
  const [title, setTitle] = useState(plan?.title ?? '')
  const [date, setDate] = useState(plan?.date ?? todayIso())
  const [note, setNote] = useState(plan?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      onClose()
    } catch {
      setError('Не получилось сохранить. Проверь связь и попробуй ещё раз.')
      setBusy(false)
    }
  }
  return (
    <Sheet title={plan ? 'План' : 'Новый план'} onClose={onClose}>
      <form
        className="memory-form"
        onSubmit={(e) => {
          e.preventDefault()
          finishInput()
          if (title.trim()) void run(() => savePlan({ id: plan?.id, title: title.trim(), date, note: note.trim() }))
        }}
      >
        <label className="memory-field">
          <span>Что</span>
          <input {...doneField} autoFocus={!plan} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Например, ужин у моря" />
        </label>
        <label className="memory-field">
          <span>Когда</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || todayIso())} />
        </label>
        <label className="memory-field">
          <span>Заметка</span>
          <textarea {...doneText} rows={3} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Необязательно" />
        </label>
        {error && (
          <p className="set-error" role="alert">
            {error}
          </p>
        )}
        <motion.button type="submit" className="pill-btn" disabled={busy || !title.trim()} whileTap={{ scale: 0.95 }}>
          {plan ? 'Сохранить' : 'Добавить план'}
        </motion.button>
        {plan &&
          (confirm ? (
            <div className="viewer-actions">
              <span className="viewer-ask">Удалить план у вас обоих?</span>
              <button type="button" className="quiet-link" onClick={() => setConfirm(false)}>
                Оставить
              </button>
              <button type="button" className="quiet-link danger" onClick={() => void run(() => deletePlan(plan.id))}>
                Удалить
              </button>
            </div>
          ) : (
            <button type="button" className="quiet-link danger" onClick={() => setConfirm(true)}>
              Удалить план
            </button>
          ))}
        <p className="love-hint">Видно вам обоим. Напоминаний не будет — только отсчёт.</p>
      </form>
    </Sheet>
  )
}

export function PlansSection() {
  const chat = useChat()
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)
  const [showPast, setShowPast] = useState(false)
  const sorted = [...chat.plans].sort((a, b) => a.date.localeCompare(b.date))
  const upcoming = sorted.filter((p) => daysUntil(p.date) >= 0)
  const past = sorted.filter((p) => daysUntil(p.date) < 0).reverse()
  const [next, ...rest] = upcoming
  const groups: { title: string; items: Plan[] }[] = []
  for (const p of rest) {
    const t = monthLabel(p.date)
    if (groups.at(-1)?.title === t) groups.at(-1)!.items.push(p)
    else groups.push({ title: t, items: [p] })
  }
  const days = next ? daysUntil(next.date) : 0

  return (
    <div className="page plans-page">
      <PageHead title="Планы" sub="Общие даты и задумки." />
      <MeetingCountdown />
      {next ? (
        <motion.button className="plan-hero pane" onClick={() => setEditing(next)} whileTap={{ scale: 0.98 }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
          <small>Ближайшее</small>
          <b className="brand-italic">{next.title}</b>
          <span className="plan-count">
            {days > 1 ? (
              <>
                <em>{days}</em> {plural(days, 'день', 'дня', 'дней')}
              </>
            ) : (
              <em className="word">{until(days)}</em>
            )}
          </span>
          <span className="plan-date">{dayLabel(next.date)}</span>
          {next.note && <span className="plan-note">{next.note}</span>}
        </motion.button>
      ) : (
        <div className="memory-empty pane">
          <span className="plan-empty-icon" aria-hidden>
            <Icon name="plans" size={34} />
          </span>
          <b>Что запланируем?</b>
          <p>Добавьте поездку, свидание или праздник. Здесь появится отсчёт до ближайшего события.</p>
        </div>
      )}

      <motion.button className="add-plan" onClick={() => setEditing('new')} whileTap={{ scale: 0.97 }}>
        <Icon name="plus" size={20} /> Добавить план
      </motion.button>

      {groups.map((g) => (
        <section key={g.title} className="plan-group">
          <h2 className="section-h">{g.title}</h2>
          <div className="plan-list pane">
            {g.items.map((p) => (
              <button key={p.id} className="plan-row" onClick={() => setEditing(p)}>
                <span className="plan-day">
                  <b>{new Date(p.date + 'T12:00:00').getDate()}</b>
                  <small>{new Date(p.date + 'T12:00:00').toLocaleDateString('ru-RU', { weekday: 'short' })}</small>
                </span>
                <span className="plan-row-text">
                  <b>{p.title}</b>
                  {p.note && <small>{p.note}</small>}
                </span>
                <span className="pulse-chip">{until(daysUntil(p.date))}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      {past.length > 0 && (
        <section className="plan-group">
          <button className="past-toggle" onClick={() => setShowPast((v) => !v)} aria-expanded={showPast}>
            Прошедшие · {past.length}
            <Icon name="back" size={16} style={{ transform: showPast ? 'rotate(90deg)' : 'rotate(-90deg)' }} />
          </button>
          <AnimatePresence initial={false}>
            {showPast && (
              <motion.div className="plan-list pane past" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                {past.map((p) => (
                  <button key={p.id} className="plan-row" onClick={() => setEditing(p)}>
                    <span className="plan-row-text">
                      <b>{p.title}</b>
                      <small>{dayLabel(p.date)}</small>
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      <AnimatePresence>{editing && <PlanEditor key={editing === 'new' ? 'new' : editing.id} plan={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}</AnimatePresence>
    </div>
  )
}
