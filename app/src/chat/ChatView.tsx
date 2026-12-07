import { Calls } from './Calls'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  deleteMessage,
  editMessage,
  markRead,
  observeOpenChat,
  retrySend,
  sendMessage,
  signalTyping,
  toggleReaction,
  togglePin,
  useChat,
  type ChatMsg,
} from '../data/chat'
import { Icon } from '../ui/Icons'
import { HugBears } from '../ui/Illustrations'
import { TypingHearts } from '../screens/Chat'
import { CircleBubble, CircleComposer } from './Circle'
import { VoiceBubble, VoiceButton } from './Voice'
import { PhotoBubble } from './Attachment'
import { ReactionBurst, ReactionPicker, QUICK_REACTIONS } from './Reactions'
import '../screens/chat.css'
import './live.css'
import { AttachMenu, EmojiPicker, FileBubble, Thumbnail, type Item } from './Picker'
import { ChatProfile } from './Profile'
import type { QuickCircle } from './Circle'
import { EffectLayer, effectFor, type EffectKind } from './Effects'
import { Sky } from '../app/Sky'
import { usePrefs } from '../app/prefs'
import { dayLabel, lastSeenLabel, time } from './time'
import './picker.css'

function messageLabel(message: ChatMsg) {
  if (message.deleted) return 'Сообщение удалено'
  if (message.kind === 'voice') return 'Голосовое сообщение'
  if (message.kind === 'photo') return 'Фото'
  if (message.kind === 'circle') return 'Видеокружок'
  return message.text || 'Сообщение'
}

function LastSeen({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: number
    const update = () => {
      const current = Date.now()
      setNow(current)
      const elapsed = Math.max(0, current - at)
      const untilMinute = 60_000 - (elapsed < 6 * 3600_000 ? elapsed : current) % 60_000
      timer = window.setTimeout(update, untilMinute)
    }
    update()
    return () => window.clearTimeout(timer)
  }, [at])
  return <span>{lastSeenLabel(at, now)}</span>
}

function ReadMark({ m, partnerId }: { m: ChatMsg; partnerId: string }) {
  if (m.status === 'queued')
    return (
      <span className="st" aria-label="Ожидает сети">
        <Icon name="clock" size={13} />
      </span>
    )
  if (m.status === 'sending')
    return (
      <span className="st sending" aria-label="Отправляется">
        <Icon name="clock" size={13} />
      </span>
    )
  if (m.status === 'error') return null
  if (m.readBy.includes(partnerId))
    return (
      <span className="st read" aria-label="Прочитано">
        <svg viewBox="0 0 60 60" width="13" height="13" aria-hidden>
          <path d="M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z" fill="currentColor" />
        </svg>
      </span>
    )
  return (
    <span className="st" aria-label="Отправлено">
      <Icon name="check" size={14} />
    </span>
  )
}

type Sheet = { kind: 'delete' | 'details'; msg: ChatMsg } | null

export function ChatView({ onBack, onSaveToMemory }: { onBack: () => void; onSaveToMemory?: (m: ChatMsg) => void }) {
  useEffect(observeOpenChat, [])
  useEffect(() => () => signalTyping(false), [])
  const chat = useChat()
  const { me, partner } = chat
  const visible = useMemo(() => chat.messages.filter((m) => !m.hidden), [chat.messages])
  const pinned = visible.find((m) => m.pinned && !m.deleted)

  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null)
  const [editing, setEditing] = useState<ChatMsg | null>(null)
  const [menuFor, setMenuFor] = useState<ChatMsg | null>(null)
  const [selecting, setSelecting] = useState<Set<string> | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [toast, setToast] = useState('')
  const [bursts, setBursts] = useState<{ id: number; msgId: string; emoji: string }[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState<'emoji' | 'media' | null>(null)
  const [circle, setCircle] = useState<false | 'studio' | 'quick'>(false)
  const quickCircle = useRef<QuickCircle | null>(null)
  const circleHold = useRef<{ x: number; y: number; timer: number; on: boolean; locked: boolean } | null>(null)
  const [profile, setProfile] = useState(false)
  const prefs = usePrefs()
  // Свежие сообщения (появившиеся после открытия чата) появляются с анимацией и могут запустить эффект.
  const [openedAt] = useState(() => Date.now() - 1500)
  const [effect, setEffect] = useState<{ kind: EffectKind; id: number } | null>(null)
  const played = useRef(new Set<string>())
  useEffect(() => {
    if (!prefs.effects) return
    for (const m of visible) {
      const key = m.opId ?? m.id
      if (m.createdAt < openedAt || m.kind !== 'text' || m.deleted || played.current.has(key)) continue
      played.current.add(key)
      const kind = effectFor(m.text)
      if (kind) setEffect({ kind, id: Date.now() })
    }
  }, [visible, openedAt, prefs.effects])

  const updateDraft = (value: string) => {
    if (value === draft) return
    setDraft(value)
    signalTyping(Boolean(value))
  }

  const historyRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const nearBottom = useRef(true)
  const [showDown, setShowDown] = useState(false)

  // Держим прокрутку внизу, если человек и так читал последние сообщения.
  useLayoutEffect(() => {
    const el = historyRef.current
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight
  }, [visible.length, chat.partnerTyping])
  useEffect(() => {
    markRead()
  }, [visible.length])

  const onScroll = () => {
    const el = historyRef.current
    if (!el) return
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    setShowDown(!nearBottom.current)
  }
  const toBottom = () => historyRef.current?.scrollTo({ top: historyRef.current.scrollHeight, behavior: 'smooth' })

  const flash = (t: string) => {
    setToast(t)
    window.setTimeout(() => setToast(''), 1800)
  }

  const submit = () => {
    const text = draft.trim()
    if (busy) return
    if (!editing && items.length) {
      nearBottom.current = true
      for (const item of items) sendMessage({ kind: item.kind, blob: item.blob, text: item.name, replyTo: replyTo?.id })
      setItems([])
      setReplyTo(null)
      setPanel(null)
    }
    if (!text) return
    if (editing) {
      void editMessage(editing.id, text)
      setEditing(null)
    } else {
      nearBottom.current = true
      sendMessage({ kind: 'text', text, replyTo: replyTo?.id })
      setReplyTo(null)
    }
    setDraft('')
    signalTyping(false)
    inputRef.current?.focus()
  }

  const react = (m: ChatMsg, emoji: string) => {
    const adding = !m.reactions[emoji]?.includes(me.id)
    void toggleReaction(m.id, emoji)
    if (adding) setBursts((b) => [...b, { id: Date.now(), msgId: m.id, emoji }])
  }

  const byId = (id?: string) => (id ? chat.messages.find((m) => m.id === id) : undefined)
  const scrollToMsg = (id: string) => document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  const menuActions = (m: ChatMsg) => {
    const mine = m.author === me.id
    const list: { icon: Parameters<typeof Icon>[0]['name']; label: string; run: () => void; danger?: boolean }[] = [
      { icon: 'reply', label: 'Ответить', run: () => (setReplyTo(m), setEditing(null), inputRef.current?.focus()) },
      { icon: 'bookmark', label: m.pinned ? 'Открепить' : 'Закрепить', run: () => void togglePin(m.id) },
    ]
    if (mine && m.kind === 'text') list.push({ icon: 'edit', label: 'Изменить', run: () => (setEditing(m), setReplyTo(null), setDraft(m.text), inputRef.current?.focus()) })
    if (m.text) list.push({ icon: 'copy', label: 'Копировать', run: () => void copy(m.text) })
    list.push({ icon: 'love', label: 'Сохранить в Память', run: () => (onSaveToMemory?.(m), flash('Сохранено в Память ♡')) })
    list.push({ icon: 'check', label: 'Выбрать', run: () => setSelecting(new Set([m.id])) })
    list.push({ icon: 'clock', label: 'Подробнее', run: () => setSheet({ kind: 'details', msg: m }) })
    list.push({ icon: 'close', label: 'Удалить', run: () => setSheet({ kind: 'delete', msg: m }), danger: true })
    return list
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      flash('Скопировано')
    } catch {
      flash('Не удалось скопировать')
    }
  }

  const activity = chat.partnerActivity
  const activityText = activity
    ? `${activity.phase === 'recording' ? 'записывает' : 'отправляет'} ${activity.kind === 'circle' ? 'видеосообщение' : 'голосовое'}`
    : chat.partnerTyping ? 'печатает' : ''
  const status =
    chat.authError ??
    (chat.connection === 'offline' ? 'нет связи — отправим позже' : chat.connection === 'connecting' ? 'подключаемся…' : chat.partnerOnline ? 'в сети' : '')

  const statusLine = activityText ? (
    <span className="typing-line">
      {activityText} <TypingHearts />
    </span>
  ) : !status && chat.partnerLastSeen ? (
    <LastSeen at={chat.partnerLastSeen} />
  ) : (
    <span>{status || ' '}</span>
  )

  let lastDay = ''
  return (
    <div className="chat-shell live">
      <Sky live={prefs.live} density={0.35} className="in-chat" />
      <EffectLayer effect={effect} onDone={() => setEffect(null)} />

      <header className="chat-head">
        {selecting ? (
          <>
            <button className="icon-btn" aria-label="Отменить выбор" onClick={() => setSelecting(null)}>
              <Icon name="close" />
            </button>
            <div className="who">
              <b>Выбрано: {selecting.size}</b>
            </div>
            <button
              className="icon-btn"
              aria-label="Копировать выбранное"
              onClick={() => {
                void copy(visible.filter((m) => selecting.has(m.id) && m.text).map((m) => m.text).join('\n'))
                setSelecting(null)
              }}
            >
              <Icon name="copy" />
            </button>
            <button
              className="icon-btn"
              aria-label="Удалить выбранное у меня"
              onClick={() => {
                selecting.forEach((id) => void deleteMessage(id, 'me'))
                setSelecting(null)
                flash('Удалено у вас')
              }}
            >
              <Icon name="close" />
            </button>
          </>
        ) : (
          <>
            <button className="icon-btn" aria-label="Назад" onClick={onBack}>
              <Icon name="back" />
            </button>
            <button className="who-btn" aria-label={`Профиль: ${partner.name}`} onClick={() => setProfile(true)}>
            <span className="head-avatar">{Array.from(partner.name.trim())[0]?.toUpperCase()}</span>
            <div className="who">
              <b>{partner.name}</b>
              {statusLine}
            </div>
            </button>
            <Calls soon={() => flash('Звонки появятся позже')} />
          </>
        )}
      </header>

      <div className="chat-main">
        <AnimatePresence>
          {pinned && (
            <motion.button className="pinned-bar" onClick={() => scrollToMsg(pinned.id)} initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}>
              <Icon name="bookmark" size={18} />
              <span>
                <b>Закреплено</b>
                <span>{messageLabel(pinned)}</span>
              </span>
            </motion.button>
          )}
        </AnimatePresence>

        <main ref={historyRef} className="history" aria-label="Переписка" aria-live="polite" onScroll={onScroll}>
          {visible.map((m, i) => {
            const day = dayLabel(m.createdAt)
            const showDay = day !== lastDay
            lastDay = day
            const prev = visible[i - 1]
            const next = visible[i + 1]
            const near = (x?: ChatMsg) => x && x.author === m.author && Math.abs(x.createdAt - m.createdAt) < 5 * 60_000 && dayLabel(x.createdAt) === day
            return (
              <motion.div
                key={m.opId ?? m.id}
                id={`m-${m.id}`}
                className={m.author === me.id ? 'row-wrap out' : 'row-wrap in'}
                initial={m.createdAt >= openedAt ? (m.author === me.id ? { opacity: 0, y: 26, scale: 0.9 } : { opacity: 0, x: -18, scale: 0.94 }) : false}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              >
                {showDay && <div className="day-pill">{day}</div>}
                <MessageRow
                  m={m}
                  mine={m.author === me.id}
                  first={showDay || !near(prev)}
                  last={!near(next)}
                  partnerId={partner.id}
                  meId={me.id}
                  reply={byId(m.replyTo)}
                  replyAuthor={(id) => (id === me.id ? 'Вы' : partner.name)}
                  selected={selecting?.has(m.id)}
                  onTap={selecting ? () => setSelecting((s) => toggleSet(s!, m.id)) : undefined}
                  onLong={() => !selecting && !m.deleted && setMenuFor(m)}
                  onReact={(e) => react(m, e)}
                  onRetry={() => m.opId && retrySend(m.opId)}
                  onQuote={() => m.replyTo && scrollToMsg(m.replyTo)}
                  burst={bursts.filter((b) => b.msgId === m.id)}
                />
              </motion.div>
            )
          })}
          {activityText && (
            <div className="row in">
              <div className="bubble in v-tail first last typing-bubble" aria-hidden>
                <TypingHearts />
              </div>
            </div>
          )}
        </main>

        <AnimatePresence>
          {showDown && (
            <motion.button className="to-new" aria-label="К новым сообщениям" onClick={toBottom} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
              <Icon name="back" size={20} style={{ transform: 'rotate(-90deg)' }} />
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <footer className="composer-wrap">
        <AnimatePresence>
          {(replyTo || editing) && (
            <motion.div className="compose-ctx" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <Icon name={editing ? 'edit' : 'reply'} size={18} />
              <span>
                <b>{editing ? 'Изменение' : `Ответ ${replyTo!.author === me.id ? 'себе' : partner.name}`}</b>
                <span>{messageLabel((editing ?? replyTo)!)}</span>
              </span>
              <button
                className="icon-btn"
                aria-label="Отменить"
                onClick={() => {
                  if (editing) {
                    setDraft('')
                    signalTyping(false)
                  }
                  setEditing(null)
                  setReplyTo(null)
                }}
              >
                <Icon name="close" size={18} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
          <>
          <div className="composer">
            <div className="message-tile">
            <AnimatePresence initial={false}>
              {!editing && (items.length > 0 || busy) && (
                <motion.div className="thumbs" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                  <div className="thumbs-row">
                    <AnimatePresence initial={false}>
                      {items.map((item) => (
                        <motion.div key={items.indexOf(item) + ':' + item.blob.size} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
                          <Thumbnail item={item} remove={() => setItems(list => list.filter(entry => entry !== item))} />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    {busy && <div className="thumb thumb-busy" role="status"><span>Готовим…</span></div>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="tile-row">
            <button className="icon-btn attach-btn" aria-label="Вложения" disabled={Boolean(editing)} onClick={() => setPanel(panel === 'media' ? null : 'media')}>
              <Icon name="clip" />
              {!!items.length && <b>{items.length}</b>}
            </button>
            <label className="field">
              <span className="sr-only">Сообщение</span>
              <textarea
                ref={inputRef}
                onFocus={() => setPanel(null)}
                rows={1}
                value={draft}
                placeholder="Сообщение"
                onChange={(e) => updateDraft(e.target.value)}
                onKeyDown={(e) => {
                  // На компьютере Enter отправляет, Shift+Enter — новая строка. На телефоне Enter — новая строка.
                  if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) {
                    e.preventDefault()
                    submit()
                  }
                }}
              />
            </label>
            <button className="icon-btn" aria-label={panel === 'emoji' ? 'Клавиатура' : 'Эмодзи'} onClick={() => {
              if (panel === 'emoji') inputRef.current?.focus()
              else setPanel('emoji')
            }}>{panel === 'emoji' ? '⌨' : <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="10"/><path d="M8 14q4 5 8 0M9 8v2m6-2v2"/></svg>}</button>
            </div>
            </div>
            <AnimatePresence mode="popLayout" initial={false}>
              {draft.trim() || items.length || busy ? (
                <motion.button key="send" disabled={busy} className="round-btn" aria-label={editing ? 'Сохранить изменение' : 'Отправить'} onClick={submit} initial={{ scale: 0.4, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0.4 }}>
                  <Icon name={editing ? 'check' : 'send'} />
                </motion.button>
              ) : (
                <motion.div key="media" className="media-btns" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
                  <button
                    className="icon-btn"
                    aria-label="Видеокружок"
                    disabled={Boolean(editing)}
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      e.preventDefault()
                      // Экран кружка открывается модальным окном, поэтому за пальцем следим на уровне окна.
                      const hold = { x: e.clientX, y: e.clientY, on: false, locked: false, timer: 0 }
                      const end = () => {
                        window.removeEventListener('pointermove', move)
                        window.removeEventListener('pointerup', up)
                        window.removeEventListener('pointercancel', cancel)
                        window.clearTimeout(hold.timer)
                        circleHold.current = null
                      }
                      const move = (ev: PointerEvent) => {
                        if (!hold.on || hold.locked) return
                        if (hold.x - ev.clientX > 80) {
                          end()
                          quickCircle.current?.cancel()
                        } else if (hold.y - ev.clientY > 70) {
                          hold.locked = true
                          quickCircle.current?.lock()
                        }
                      }
                      const up = () => {
                        end()
                        if (!hold.on) {
                          setPanel(null)
                          setCircle('studio')
                        } else if (!hold.locked) quickCircle.current?.send()
                      }
                      const cancel = () => {
                        end()
                        if (hold.on && !hold.locked) quickCircle.current?.cancel()
                      }
                      window.addEventListener('pointermove', move)
                      window.addEventListener('pointerup', up)
                      window.addEventListener('pointercancel', cancel)
                      // Зажатие — сразу круглый кружок с фронтальной камеры.
                      hold.timer = window.setTimeout(() => {
                        hold.on = true
                        navigator.vibrate?.(15)
                        setPanel(null)
                        setCircle('quick')
                      }, 300)
                      circleHold.current = hold
                    }}
                    onClick={(e) => {
                      // Клавиатура: Enter/пробел открывают обычный экран кружка.
                      if (e.detail === 0) {
                        setPanel(null)
                        setCircle('studio')
                      }
                    }}
                  >
                    <Icon name="camera" />
                  </button>
                  <VoiceButton onStart={() => setPanel(null)} onError={flash} onSend={(blob, duration, wave) => {
                    nearBottom.current = true
                    sendMessage({ kind: 'voice', blob, duration, wave, replyTo: replyTo?.id })
                    setReplyTo(null)
                  }} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {panel === 'media' && !editing && <AttachMenu busy={busy} onBusy={setBusy} error={flash}
            add={item => setItems(list => [...list, item])} />}
          {panel === 'emoji' && <EmojiPicker insert={value => {
            const field = inputRef.current
            if (!field) return
            let start = field.selectionStart
            if (!value && start === field.selectionEnd) {
              const parts = Array.from(new Intl.Segmenter().segment(draft.slice(0, start)))
              start = parts.at(-1)?.index ?? 0
            }
            const next = draft.slice(0, start) + value + draft.slice(field.selectionEnd)
            updateDraft(next)
            requestAnimationFrame(() => field.setSelectionRange(start + value.length, start + value.length))
          }} />}
          </>
      </footer>
      <AnimatePresence>
        {profile && (
          <ChatProfile
            key="profile"
            name={partner.name}
            status={statusLine}
            messages={visible.filter((m) => !m.deleted)}
            meId={me.id}
            onClose={() => setProfile(false)}
            onShow={(id) => {
              setProfile(false)
              window.setTimeout(() => scrollToMsg(id), 320)
            }}
          />
        )}
      </AnimatePresence>
      {circle && (
        <CircleComposer quick={circle === 'quick'} control={quickCircle} onClose={() => setCircle(false)} onSend={(blob, duration, shape) => {
          nearBottom.current = true
          sendMessage({ kind: 'circle', blob, duration, shape, replyTo: replyTo?.id })
          setReplyTo(null)
          setCircle(false)
        }} />
      )}

      <AnimatePresence>
        {menuFor && (
          <MessageMenu
            key="menu"
            m={menuFor}
            mine={menuFor.author === me.id}
            myReaction={Object.entries(menuFor.reactions).find(([, w]) => w.includes(me.id))?.[0]}
            actions={menuActions(menuFor)}
            onReact={(e) => (react(menuFor, e), setMenuFor(null))}
            onClose={() => setMenuFor(null)}
          />
        )}
        {sheet && (
          <BottomSheet key="sheet" onClose={() => setSheet(null)}>
            {sheet.kind === 'delete' ? (
              <div className="sheet-actions">
                <p className="sheet-title">Удалить сообщение?</p>
                <button
                  onClick={() => {
                    void deleteMessage(sheet.msg.id, 'me')
                    setSheet(null)
                  }}
                >
                  Удалить у меня
                </button>
                {sheet.msg.author === me.id && (
                  <button
                    className="danger"
                    onClick={() => {
                      void deleteMessage(sheet.msg.id, 'all')
                      setSheet(null)
                    }}
                  >
                    Удалить у нас обоих
                  </button>
                )}
                <button className="quiet" onClick={() => setSheet(null)}>
                  Отмена
                </button>
              </div>
            ) : (
              <dl className="details">
                <p className="sheet-title">Подробнее</p>
                <div>
                  <dt>Отправлено</dt>
                  <dd>{new Date(sheet.msg.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</dd>
                </div>
                {sheet.msg.editedAt && (
                  <div>
                    <dt>Изменено</dt>
                    <dd>{new Date(sheet.msg.editedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</dd>
                  </div>
                )}
                <div>
                  <dt>{sheet.msg.author === me.id ? 'Прочитано' : 'Автор'}</dt>
                  <dd>{sheet.msg.author === me.id ? (sheet.msg.readBy.includes(partner.id) ? 'Да ♡' : 'Ещё нет') : partner.name}</dd>
                </div>
              </dl>
            )}
          </BottomSheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div className="toast" role="status" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const toggleSet = (s: Set<string>, id: string) => {
  const n = new Set(s)
  if (n.has(id)) n.delete(id)
  else n.add(id)
  return n
}

function useLongPress(onLong: () => void, onTap?: () => void) {
  const timer = useRef(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      timer.current = window.setTimeout(() => {
        fired.current = true
        navigator.vibrate?.(12)
        onLong()
      }, 430)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) window.clearTimeout(timer.current)
    },
    onPointerUp: () => {
      window.clearTimeout(timer.current)
      if (!fired.current) onTap?.()
    },
    onPointerCancel: () => window.clearTimeout(timer.current),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      window.clearTimeout(timer.current)
      onLong()
    },
  }
}

function MessageRow(props: {
  m: ChatMsg
  mine: boolean
  first: boolean
  last: boolean
  partnerId: string
  meId: string
  reply?: ChatMsg
  replyAuthor: (id: string) => string
  selected?: boolean
  onTap?: () => void
  onLong: () => void
  onReact: (e: string) => void
  onRetry: () => void
  onQuote: () => void
  burst: { id: number; emoji: string }[]
}) {
  const { m, mine } = props
  const side = mine ? 'out' : 'in'
  const press = useLongPress(props.onLong, props.onTap)
  const reactions = Object.entries(m.reactions)

  let body: ReactNode
  if (m.deleted) body = <span className="text deleted">Сообщение удалено</span>
  else if (m.kind === 'voice') body = <VoiceBubble m={m} />
  else if (m.kind === 'file') body = <FileBubble message={m} />
  else if (m.kind === 'photo') body = <PhotoBubble m={m} selecting={props.selected !== undefined} />
  else if (m.kind === 'gesture')
    body = (
      <div className="gesture-inline">
        <HugBears size={72} />
        <span>
          <b className="gesture-title">Обнимашки</b>
          <span className="gesture-phrase">{m.text}</span>
        </span>
      </div>
    )
  else if (m.kind === 'circle') body = <CircleBubble m={m} selecting={props.selected !== undefined} />
  else body = <span className="text">{m.text}</span>

  return (
    <motion.div
      className={`row ${side} ${props.selected ? 'selected' : ''}`}
      layout="position"
      initial={m.status === 'sending' || m.status === 'queued' ? { opacity: 0, y: 14, scale: 0.96 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
    >
      {props.selected !== undefined && <span className={`select-dot ${props.selected ? 'on' : ''}`} aria-hidden />}
      <div className={`bubble ${side} v-tail ${props.first ? 'first' : ''} ${props.last ? 'last' : ''} ${m.kind === 'gesture' ? 'gesture' : ''}`} {...press}>
        {props.reply && !m.deleted && (
          <button className="reply-quote" onClick={(e) => (e.stopPropagation(), props.onQuote())}>
            <b>{props.replyAuthor(props.reply.author)}</b>
            <span>{messageLabel(props.reply)}</span>
          </button>
        )}
        {body}
        <span className="meta">
          {m.editedAt && !m.deleted && <span>изменено · </span>}
          {time(m.createdAt)}
          {mine && <ReadMark m={m} partnerId={props.partnerId} />}
        </span>
        {reactions.length > 0 && (
          <div className="reactions">
            {reactions.map(([e, who]) => (
              <motion.button
                key={e}
                className={`reaction ${who.includes(props.meId) ? 'mine' : ''}`}
                aria-label={`Реакция ${e}${who.length > 1 ? `, ${who.length}` : ''}`}
                onClick={(ev) => (ev.stopPropagation(), props.onReact(e))}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 600, damping: 14 }}
              >
                {e}
                {who.length > 1 && <small>{who.length}</small>}
              </motion.button>
            ))}
          </div>
        )}
        {props.burst.map((b) => (
          <ReactionBurst key={b.id} emoji={b.emoji} />
        ))}
      </div>
      {m.status === 'error' && (
        <button className="retry" onClick={props.onRetry}>
          Не отправлено · Повторить
        </button>
      )}
    </motion.div>
  )
}

function MessageMenu({
  m,
  mine,
  myReaction,
  actions,
  onReact,
  onClose,
}: {
  m: ChatMsg
  mine: boolean
  myReaction?: string
  actions: { icon: Parameters<typeof Icon>[0]['name']; label: string; run: () => void; danger?: boolean }[]
  onReact: (e: string) => void
  onClose: () => void
}) {
  const [all, setAll] = useState(false)
  return (
    <motion.div className="menu-layer" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className={`menu-col ${mine ? 'out' : 'in'}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Действия с сообщением">
        <motion.div className="reaction-bar" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
          {QUICK_REACTIONS.map((r, i) => (
            <motion.button
              key={r}
              className={`r ${myReaction === r ? 'on' : ''}`}
              aria-label={`Поставить ${r}`}
              onClick={() => onReact(r)}
              initial={{ scale: 0.2, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ delay: 0.03 * i, type: 'spring', stiffness: 600, damping: 20 }}
              whileTap={{ scale: 1.35 }}
            >
              {r}
            </motion.button>
          ))}
          <button className={`r more ${all ? 'open' : ''}`} aria-label="Все реакции" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            <Icon name="back" size={18} style={{ transform: 'rotate(-90deg)' }} />
          </button>
        </motion.div>
        <AnimatePresence>{all && <ReactionPicker onPick={onReact} selected={myReaction} />}</AnimatePresence>
        <motion.div className="menu-preview" initial={{ scale: 0.96 }} animate={{ scale: 1.02 }}>
          <div className={`bubble ${mine ? 'out' : 'in'} v-tail first last`}>
            <span className="text">{messageLabel(m)}</span>
          </div>
        </motion.div>
        {!all && (
          <motion.ul className="action-list" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            {actions.map((a) => (
              <li key={a.label}>
                <button
                  className={a.danger ? 'danger' : ''}
                  onClick={() => {
                    onClose()
                    a.run()
                  }}
                >
                  {a.label}
                  <Icon name={a.icon} size={20} />
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </div>
    </motion.div>
  )
}

function BottomSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <motion.div className="sheet-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="sheet-panel" onClick={(e) => e.stopPropagation()} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
        <div className="sheet-grip" aria-hidden />
        {children}
      </motion.section>
    </motion.div>
  )
}

