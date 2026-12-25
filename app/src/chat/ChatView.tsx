import { hasSeen } from '../data/seen'
import { indexHistory } from './indexHistory'
import { History } from './HistoryBlock'
import { revealMessage } from './historyWindow'
import { Calls, Phone } from './Calls'
import { useBack } from '../app/back'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  deleteMessage,
  dialPartner,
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
  type Member,
} from '../data/chat'
import { nameInCase } from '../data/nameCases'
import { Icon } from '../ui/Icons'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { TypingHearts } from '../screens/Chat'
import { CircleBubble, CircleComposer } from './Circle'
import { VoiceBubble, VoiceButton } from './Voice'
import { ChatPreviews, PreviewCache } from './previews'
import { PhotoBubble, VideoBubble } from './Attachment'
import { MessageReactions, ReactionPicker, QUICK_REACTIONS } from './Reactions'
import '../screens/chat.css'
import './live.css'
import { AttachMenu, EmojiPicker, FileBubble, Thumbnail, type Item } from './Picker'
import { ChatProfile } from './Profile'
import { Emoji, EmojiText } from './appleEmoji'
import { hasEmoji, isJumbo, previousCharacter } from './emojiCodes'
import { GestureCard, LoveSheet } from '../love/Love'
import type { QuickCircle } from './Circle'
import { EffectLayer, effectFor, type EffectKind } from './Effects'
import { ChatWallpaper } from '../app/Wallpaper'
import { usePrefs } from '../app/prefs'
import { callDuration, dayLabel, lastSeenLabel, sameDay, time } from './time'
import './picker.css'

const removedLabel: Partial<Record<ChatMsg['kind'], string>> = { photo: 'Фото удалено', video: 'Видео удалено', voice: 'Голосовое удалено', circle: 'Видеокружок удалён', file: 'Файл удалён' }

function messageLabel(message: ChatMsg) {
  if (message.deleted) return 'Сообщение удалено'
  if (message.kind === 'voice') return 'Голосовое сообщение'
  if (message.kind === 'photo') return 'Фото'
  if (message.kind === 'video') return 'Видео'
  if (message.kind === 'circle') return 'Видеокружок'
  return message.text || 'Сообщение'
}

function LastSeen({ at, gender }: { at: number; gender?: 'm' | 'f' | null }) {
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
  return <span>{lastSeenLabel(at, now, gender)}</span>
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
  const read = m.readBy.includes(partnerId)
  const heard = m.kind === 'voice' && m.heardBy?.includes(partnerId)
  if (m.kind === 'voice' && read && !heard)
    return (
      <span className="st" aria-label="Прочитано, ещё не прослушано">
        <Icon name="checks" size={14} />
      </span>
    )

  const filled = read || heard
  const size = m.kind === 'voice' ? 14 : 13
  return (
    <span className={heard ? 'st read heard' : filled ? 'st read' : 'st'} aria-label={heard ? 'Прослушано' : filled ? 'Прочитано' : 'Отправлено'}>
      <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden>
        <path
          d="M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z"
          fill={filled ? 'currentColor' : 'none'}
          stroke={filled ? 'none' : 'currentColor'}
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

type Sheet = { kind: 'delete' | 'details'; msg: ChatMsg } | null

function replyCaption(partner: Member) {
  const name = nameInCase(partner, 'dative')
  return name ? `Ответ ${name}` : `Ответ · ${partner.name}`
}

type ChatProps = { onBack: () => void; onSaveToMemory?: (m: ChatMsg) => Promise<void>; onWallpaper?: () => void }

export function ChatView(props: ChatProps) {
  const [previews] = useState(() => new PreviewCache())
  return <ChatPreviews.Provider value={previews}><ChatScreen {...props} /></ChatPreviews.Provider>
}

function ChatScreen({ onBack, onSaveToMemory, onWallpaper }: ChatProps) {
  useEffect(observeOpenChat, [])
  useEffect(() => () => signalTyping(false), [])
  const chat = useChat()
  const { me, partner } = chat
  const { visible, pinned, byId } = useMemo(() => indexHistory(chat.messages), [chat.messages])

  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null)
  const [editing, setEditing] = useState<ChatMsg | null>(null)
  const [menuFor, setMenuFor] = useState<ChatMsg | null>(null)
  const [selecting, setSelecting] = useState<Set<string> | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [toast, setToast] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState<'emoji' | 'media' | null>(null)
  const [circle, setCircle] = useState<false | 'studio' | 'quick'>(false)
  const quickCircle = useRef<QuickCircle | null>(null)
  const circleHold = useRef<{ x: number; y: number; timer: number; on: boolean; locked: boolean } | null>(null)
  const [profile, setProfile] = useState(false)
  const [loveOpen, setLoveOpen] = useState(false)
  // Поиск по переписке: совпадения сверху вниз, «вверх» ведёт к более ранним.
  const [search, setSearch] = useState<string | null>(null)
  const [hitIndex, setHitIndex] = useState(0)
  const query = search?.trim().toLowerCase() ?? ''
  const hits = useMemo(
    () => (query.length >= 2 ? visible.filter((m) => !m.deleted && m.text && (m.kind === 'text' || (m.kind === 'gesture' && m.gesture !== 'openwhen')) && m.text.toLowerCase().includes(query)).map((m) => m.id) : []),
    [visible, query],
  )
  const hitId = hits.length ? hits[hits.length - 1 - Math.min(hitIndex, hits.length - 1)] : undefined

  const prefs = usePrefs()
  // Время открытия управляет только появлением пузырей.
  const [openedAt] = useState(() => Date.now() - 1500)
  const [effect, setEffect] = useState<{ kind: EffectKind; id: number } | null>(null)
  const lastChecked = useRef<string | null>(null)
  useEffect(() => {
    // Проверяем только новые записи. При входе показываем последний эффект
    // среди непрочитанных, даже если сообщение пришло до открытия чата.
    const previous = lastChecked.current
    let newest: string | null = null
    for (let i = visible.length - 1; i >= 0; i--) {
      const m = visible[i]
      // Локальная очередь может переместиться после подтверждения сервером.
      if (m.status && m.status !== 'sent') continue
      newest ??= m.id
      if (!prefs.effects || m.id === previous) break
      if (m.author !== partner.id) continue
      if (m.readBy.includes(me.id)) break
      if (m.kind !== 'text' || m.deleted) continue
      const kind = effectFor(m.text)
      if (kind) {
        setEffect({ kind, id: Date.now() })
        break
      }
    }
    lastChecked.current = newest
  }, [visible, me.id, partner.id, prefs.effects])

  // Кнопка «Назад» закрывает верхний уровень чата: меню, шторки, панели, поиск, выбор, профиль.
  useBack(Boolean(menuFor), () => setMenuFor(null))
  useBack(Boolean(sheet), () => setSheet(null))
  useBack(Boolean(panel), () => setPanel(null))
  useBack(search !== null, () => setSearch(null))
  useBack(Boolean(selecting), () => setSelecting(null))
  useBack(profile, () => setProfile(false))
  useBack(loveOpen, () => setLoveOpen(false))

  const updateDraft = useCallback((value: string) => {
    setDraft(value)
    signalTyping(Boolean(value))
  }, [])

  const historyRef = useRef<HTMLElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLElement>(null)
  const nearBottom = useRef(true)

  // Клавиатура может и уменьшить видимую область, и сдвинуть её относительно окна.
  useLayoutEffect(() => {
    const shell = shellRef.current
    const viewport = window.visualViewport
    if (!shell || !viewport) return
    const fit = () => {
      // При масштабировании оставляем перемещение страницы браузеру.
      if (viewport.scale !== 1 || viewport.height <= 0) return
      shell.style.top = `${viewport.offsetTop}px`
      shell.style.setProperty('--chat-height', `${viewport.height}px`)
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [])

  // Высота нижней панели: переписка прокручивается под ней, последнее сообщение не прячется.
  useLayoutEffect(() => {
    const footer = footerRef.current
    const shell = shellRef.current
    const history = historyRef.current
    if (!footer || !shell || !history) return
    const update = () => {
      shell.style.setProperty('--composer-h', `${footer.offsetHeight}px`)
      if (nearBottom.current) history.scrollTop = history.scrollHeight
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(footer)
    observer.observe(history, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const draftLayer = useRef<HTMLSpanElement>(null)
  const insertEmoji = useCallback((value: string) => {
    const field = inputRef.current
    if (!field) return
    const { selectionStart, selectionEnd } = field
    const start = !value && selectionStart === selectionEnd
      ? previousCharacter(field.value, selectionStart) : selectionStart
    if (!value && start === selectionEnd) return
    field.setRangeText(value, start, selectionEnd, 'end')
    updateDraft(field.value)
  }, [updateDraft])

  useLayoutEffect(() => {
    const field = inputRef.current
    if (!field || !draftLayer.current) return
    if (panel === 'emoji' && field.selectionEnd === draft.length) field.scrollTop = field.scrollHeight
    draftLayer.current.scrollTop = field.scrollTop
  }, [draft, panel])

  const followLatest = useRef(true)
  const [showDown, setShowDown] = useState(false)

  // Keep the original tail in the same blocks when the earlier history
  // arrives. The first (oldest) block may contain fewer than BLOCK rows.
  const prefix = chat.historyPrefix
  const previewTop = useRef<number | null>(null)
  useLayoutEffect(() => {
    const root = historyRef.current
    if (!root) return
    if (!prefix && !chat.historyReady) {
      const first = root.querySelector('[data-group="0"]')
      if (first) previewTop.current = first.getBoundingClientRect().top + root.scrollTop
    } else if (previewTop.current !== null) {
      // A pinned bar from an older page can also change the viewport origin.
      const anchor = root.querySelector('[data-group="0"]')
      if (anchor && !nearBottom.current) root.scrollTop += anchor.getBoundingClientRect().top + root.scrollTop - previewTop.current
      previewTop.current = null
    }
  }, [prefix, chat.historyReady, visible.length, pinned])

  // Держим прокрутку внизу, если человек и так читал последние сообщения.
  useLayoutEffect(() => {
    const el = historyRef.current
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight
  }, [visible.length, chat.partnerTyping])
  useEffect(() => {
    if (chat.historyReady) markRead()
  }, [visible.length, chat.historyReady])

  const onScroll = () => {
    const el = historyRef.current
    if (!el) return
    if (followLatest.current) return
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    setShowDown(!nearBottom.current)
  }
  const returning = useRef(0)
  const cancelReturn = useCallback(() => {
    followLatest.current = false
    cancelAnimationFrame(returning.current)
    returning.current = 0
  }, [])
  const observeBlocks = useCallback((group: HTMLElement) => {
    const root = group.parentElement!
    const heights = new Map<Element, number>()
    const observer = new ResizeObserver(entries => {
      let above = 0
      const top = root.getBoundingClientRect().top
      for (const { target, contentRect } of entries) {
        const previous = heights.get(target)
        heights.set(target, contentRect.height)
        if (previous !== undefined && target.getBoundingClientRect().top + previous <= top)
          above += contentRect.height - previous
      }
      if (returning.current) return
      if (nearBottom.current) root.scrollTop = root.scrollHeight
      else if (above) root.scrollTop += above
    })
    for (const node of group.children) observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => cancelReturn, [cancelReturn])
  const toBottom = () => {
    cancelReturn()
    const root = historyRef.current!
    const distance = Math.min(root.clientHeight * 1.5, root.scrollHeight - root.clientHeight - root.scrollTop)
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 360))
      root.scrollTop = root.scrollHeight - root.clientHeight - distance * (1 - t) ** 3
      returning.current = t < 1 ? requestAnimationFrame(step) : 0
      if (t === 1) {
        followLatest.current = nearBottom.current = true
        setShowDown(false)
      }
    }
    returning.current = requestAnimationFrame(step)
  }

  const flash = useCallback((t: string) => {
    setToast(t)
    window.setTimeout(() => setToast(''), 1800)
  }, [])

  const submit = () => {
    const text = draft.trim()
    if (busy) return
    if (!editing && items.length) {
      nearBottom.current = true
      for (const item of items) sendMessage({ kind: item.kind, blob: item.blob, text: item.name, duration: item.duration, replyTo: replyTo?.id })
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
      sendMessage({ kind: 'text', text, replyTo: replyTo?.id }, { afterAttachments: items.length > 0 })
      setReplyTo(null)
    }
    setDraft('')
    signalTyping(false)
    inputRef.current?.focus()
  }

  const react = useCallback((m: ChatMsg, emoji: string) => {
    void toggleReaction(m.id, emoji).catch(() => flash('Не удалось изменить реакцию'))
  }, [flash])

  const scrollToMsg = useCallback((id: string) => {
    cancelReturn()
    nearBottom.current = false
    const row = document.getElementById('m-' + id)
    if (row) return row.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const i = visible.findIndex(m => m.id === id)
    if (i >= 0 && historyRef.current) revealMessage(historyRef.current, prefix, i, id)
  }, [cancelReturn, visible, prefix])
  const revealHit = useEffectEvent(scrollToMsg)
  useEffect(() => {
    if (hitId) revealHit(hitId)
  }, [hitId])

  const menuActions = (m: ChatMsg) => {
    const mine = m.author === me.id
    const list: { icon: Parameters<typeof Icon>[0]['name']; label: string; run: () => void; danger?: boolean }[] = [
      { icon: 'reply', label: 'Ответить', run: () => (setReplyTo(m), setEditing(null), inputRef.current?.focus()) },
      { icon: 'bookmark', label: m.pinned ? 'Открепить' : 'Закрепить', run: () => void togglePin(m.id) },
    ]
    if (mine && m.kind === 'text') list.push({ icon: 'edit', label: 'Изменить', run: () => (setEditing(m), setReplyTo(null), setDraft(m.text), inputRef.current?.focus()) })
    if (m.text) list.push({ icon: 'copy', label: 'Копировать', run: () => void copy(m.text) })
    list.push({ icon: 'love', label: 'Сохранить в Память', run: () => void onSaveToMemory?.(m).then(() => flash('Сохранено в Память ♡'), () => flash('Не получилось сохранить в Память')) })
    list.push({ icon: 'check', label: 'Выбрать', run: () => setSelecting(new Set([m.id])) })
    list.push({ icon: 'clock', label: 'Подробнее', run: () => setSheet({ kind: 'details', msg: m }) })
    list.push({ icon: 'trash', label: 'Удалить', run: () => setSheet({ kind: 'delete', msg: m }), danger: true })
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
    <LastSeen at={chat.partnerLastSeen} gender={chat.partner.gender} />
  ) : (
    <span>{status || ' '}</span>
  )

  // Voice playback chains to the next unheard recording, even across a gap
  // of unmounted blocks. Preload that block while the current voice plays.
  const [voiceId, setVoiceId] = useState('')
  const onSelect = useCallback((id: string) => setSelecting(s => s && toggleSet(s, id)), [])
  const onReply = useCallback((m: ChatMsg) => {
    setReplyTo(m)
    setEditing(null)
    inputRef.current?.focus()
  }, [])
  const voiceIndex = useMemo(() => voiceId ? visible.findIndex(m => m.id === voiceId) : -1, [voiceId, visible])
  const nextVoice = useMemo(() => {
    return voiceIndex < 0 ? -1 : visible.findIndex((m, i) => i > voiceIndex && m.kind === 'voice' &&
      m.author !== me.id && !m.deleted && !m.mediaRemoved && m.mediaId && !hasSeen(m.id))
  }, [voiceIndex, visible, me.id])
  const rows = useMemo(() => (
    <History prefix={prefix} length={visible.length} voice={voiceIndex} nextVoice={nextVoice} observe={observeBlocks}>
      {(start, end) => visible.slice(start, end).map((m, offset) => {
        const i = start + offset
        const prev = visible[i - 1]
        const showDay = !prev || !sameDay(m.createdAt, prev.createdAt)
        const next = visible[i + 1]
        const near = (x?: ChatMsg) => x && x.author === m.author && Math.abs(x.createdAt - m.createdAt) < 5 * 60_000
        return (
          <MessageEntry
            key={m.opId ?? m.id}
            m={m}
            meId={me.id}
            partner={partner}
            marginTop={offset === 0 && prev ? (prev.author === m.author ? 3 : 4) : undefined}
            enter={m.createdAt >= openedAt}
            day={showDay ? dayLabel(m.createdAt) : undefined}
            first={showDay || !near(prev)}
            last={!near(next) || !sameDay(m.createdAt, next.createdAt)}
            reply={m.replyTo ? byId.get(m.replyTo) : undefined}
            selected={selecting?.has(m.id)}
            onSelect={onSelect}
            onLong={setMenuFor}
            onReact={react}
            onVoice={setVoiceId}
            onQuote={m.replyTo ? scrollToMsg : undefined}
            onReply={onReply}
            query={search ? query : undefined}
            hit={m.id === hitId}
          />
        )
      })}
    </History>
  ), [observeBlocks, visible, prefix, byId, me.id, partner, openedAt, selecting, search, query, hitId, voiceIndex, nextVoice, scrollToMsg, onSelect, react, onReply])
  return (
    <div className="chat-shell live" ref={shellRef}>
      <ChatWallpaper />
      <EffectLayer effect={effect} onDone={() => setEffect(null)} />

      <header className="chat-head">
        {search !== null ? (
          <div className="chat-search">
            <label className="chat-search-field">
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="8" cy="8" r="6"/><path d="m16.5 16.5-4.3-4.3"/></svg>
              <span className="sr-only">Поиск по переписке</span>
              <input
                autoFocus
                type="search"
                value={search}
                placeholder="Поиск по переписке"
                onChange={(e) => {
                  setSearch(e.target.value)
                  setHitIndex(0)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setHitIndex((i) => (hits.length ? (i + 1) % hits.length : 0))
                  if (e.key === 'Escape') setSearch(null)
                }}
              />
            </label>
            <span className="chat-search-count" aria-live="polite">
              {query.length < 2 ? '' : !chat.historyReady ? '…' : hits.length ? `${Math.min(hitIndex, hits.length - 1) + 1} из ${hits.length}` : 'Нет'}
            </span>
            <button className="icon-btn" aria-label="Раньше" disabled={hits.length < 2} onClick={() => setHitIndex((i) => Math.min(hits.length - 1, i + 1))}>
              <Icon name="back" size={20} style={{ transform: 'rotate(90deg)' }} />
            </button>
            <button className="icon-btn" aria-label="Позже" disabled={hitIndex === 0} onClick={() => setHitIndex((i) => Math.max(0, i - 1))}>
              <Icon name="back" size={20} style={{ transform: 'rotate(-90deg)' }} />
            </button>
            <button className="chat-search-done" onClick={() => setSearch(null)}>
              Готово
            </button>
          </div>
        ) : selecting ? (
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
              disabled={!selecting.size}
              onClick={() => {
                selecting.forEach((id) => void deleteMessage(id, 'me'))
                setSelecting(null)
                flash('Удалено у вас')
              }}
            >
              <Icon name="trash" />
            </button>
          </>
        ) : (
          <>
            <button className="icon-btn" aria-label="Назад" onClick={onBack}>
              <Icon name="back" />
            </button>
            <button className="who-btn" aria-label={`Профиль: ${partner.name}`} onClick={() => setProfile(true)}>
            <ProfileAvatar member={partner} className="head-avatar" />
            <div className="who">
              <b>{partner.name}</b>
              {statusLine}
            </div>
            </button>
            <Calls onDial={dialPartner} onSearch={() => { setSearch(''); setHitIndex(0) }} onWallpaper={onWallpaper} />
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

        <main ref={historyRef} className="history" aria-label="Переписка" aria-live="polite" onPointerDown={cancelReturn} onKeyDown={cancelReturn} onScroll={onScroll} onTouchStart={cancelReturn} onWheel={cancelReturn}>
          <LayoutGroup>{rows}</LayoutGroup>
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
              <Icon name="chevronDown" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <footer className="composer-wrap" ref={footerRef}>
        <AnimatePresence>
          {(replyTo || editing) && (
            <motion.div className="compose-ctx" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <Icon name={editing ? 'edit' : 'reply'} size={18} />
              <span>
                <b>{editing ? 'Изменение' : replyTo!.author === me.id ? 'Ответ себе' : replyCaption(partner)}</b>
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
              {hasEmoji(draft) && (
                <span className="draft-layer" ref={draftLayer} aria-hidden>
                  <EmojiText text={draft} draft />
                  {draft.endsWith('\n') && '\u200b'}
                </span>
              )}
              <textarea
                ref={inputRef}
                onScroll={e => {
                  if (draftLayer.current) draftLayer.current.scrollTop = e.currentTarget.scrollTop
                }}
                onFocus={() => setPanel(null)}
                rows={1}
                value={draft}
                placeholder="Сообщение"
                onChange={(e) => updateDraft(e.target.value)}
                onKeyDown={(e) => {
                  // На компьютере Enter отправляет, Shift+Enter — новая строка. На телефоне Enter — новая строка.
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.shiftKey && matchMedia('(pointer: fine)').matches) {
                    e.preventDefault()
                    submit()
                  }
                }}
              />
            </label>
            {!editing && (
              <button className="icon-btn love-shortcut" aria-label="Знаки внимания" onClick={() => { setPanel(null); setLoveOpen(true) }}>
                <Icon name="love" />
              </button>
            )}
            <button className="icon-btn" aria-label={panel === 'emoji' ? 'Клавиатура' : 'Эмодзи'} onClick={() => {
              if (panel === 'emoji') inputRef.current?.focus()
              else setPanel('emoji')
            }}>
              {panel === 'emoji' ? <Icon name="keyboard" /> : <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="10"/><path d="M8 14q4 5 8 0M9 8v2m6-2v2"/></svg>}
            </button>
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
          {panel === 'emoji' && <EmojiPicker insert={insertEmoji} />}
          </>
      </footer>
      <AnimatePresence>{loveOpen && <LoveSheet key="love" onClose={() => setLoveOpen(false)} onSent={() => (nearBottom.current = true)} />}</AnimatePresence>
      <AnimatePresence>
        {profile && (
          <ChatProfile
            key="profile"
            name={partner.name}
            avatarMediaId={partner.avatarMediaId}
            status={statusLine}
            messages={visible}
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

// Нажатие или удержание — меню, свайп вправо — ответ, двойное касание — ❤️.
const SWIPE_REPLY = 56
function useBubbleGestures({ onMenu, onTap, onReply, onDouble }: { onMenu?: () => void; onTap?: () => void; onReply?: () => void; onDouble?: () => void }) {
  const timer = useRef(0)
  const tapTimer = useRef(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const moved = useRef(false)
  const [shift, setShift] = useState(0)
  const swiping = useRef(false)
  const armed = useRef(false)
  // После свайпа или долгого нажатия обычное нажатие не срабатывает (кружок не начинает играть).
  const swallowClick = useRef(false)
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    window.clearTimeout(tapTimer.current)
  }, [])
  const openMenu = () => {
    window.clearTimeout(tapTimer.current)
    tapTimer.current = 0
    onMenu?.()
  }
  const reset = () => {
    swiping.current = false
    armed.current = false
    setShift(0)
  }
  return {
    shift,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0 || !e.isPrimary) return
        fired.current = false
        moved.current = false
        swallowClick.current = false
        start.current = { x: e.clientX, y: e.clientY }
        if (onMenu) timer.current = window.setTimeout(() => {
          fired.current = true
          navigator.vibrate?.(12)
          openMenu()
        }, 430)
      },
      onPointerMove: (e: React.PointerEvent) => {
        const from = start.current
        if (!from) return
        const dx = e.clientX - from.x
        const dy = e.clientY - from.y
        if (Math.hypot(dx, dy) > 8) {
          window.clearTimeout(timer.current)
          moved.current = true
        }
        if (!onReply || fired.current) return
        if (!swiping.current && dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) swiping.current = true
        if (!swiping.current) return
        const next = Math.max(0, Math.min(90, dx * 0.7))
        if (next >= SWIPE_REPLY && !armed.current) {
          armed.current = true
          navigator.vibrate?.(10)
        } else if (next < SWIPE_REPLY) armed.current = false
        setShift(next)
      },
      onPointerUp: () => {
        window.clearTimeout(timer.current)
        start.current = null
        if (swiping.current) {
          if (armed.current) onReply?.()
          swallowClick.current = true
          reset()
          return
        }
        if (fired.current) {
          swallowClick.current = true
          return
        }
        if (!moved.current) onTap?.()
      },
      onPointerCancel: () => {
        window.clearTimeout(timer.current)
        start.current = null
        reset()
      },
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault()
        window.clearTimeout(timer.current)
        if (fired.current) return
        fired.current = true
        openMenu()
      },
      onClick: (e: React.MouseEvent) => {
        if (!onMenu || moved.current || (e.target as Element).closest('button, a, input, video, audio')) return
        if (!onDouble) openMenu()
        else if (tapTimer.current) {
          window.clearTimeout(tapTimer.current)
          tapTimer.current = 0
          onDouble()
        } else tapTimer.current = window.setTimeout(openMenu, 300)
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (!swallowClick.current) return
        swallowClick.current = false
        e.stopPropagation()
        e.preventDefault()
      },
    },
  }
}

function Highlight({ text, query }: { text: string; query?: string }) {
  const q = query?.trim()
  if (!q) return <>{text}</>
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
  return <>{parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
}

const callOutcomes = { declined: 'Отклонён', cancelled: 'Отменён', missed: 'Без ответа' }

function CallHistory({ message, mine }: { message: ChatMsg; mine: boolean }) {
  const direction = mine ? 'Исходящий' : 'Входящий'
  const result = message.outcome === 'answered' ? callDuration(message.duration ?? 0)
    : callOutcomes[message.outcome ?? 'missed']
  return <div className="chat-call-entry">
    <span className="chat-call-icon" aria-hidden>{message.callKind === 'video' ? <Icon name="video" size={20} /> : <Phone />}</span>
    <div><b>{message.text}</b><small>{direction} · {result}</small></div>
  </div>
}

type RowProps = {
  m: ChatMsg
  first: boolean
  last: boolean
  meId: string
  reply?: ChatMsg
  selected?: boolean
  onSelect: (id: string) => void
  onLong: (m: ChatMsg) => void
  onReact: (m: ChatMsg, emoji: string) => void
  onVoice: (id: string) => void
  onQuote?: (id: string) => void
  partner: Member
  onReply: (m: ChatMsg) => void
  query?: string
  hit?: boolean
}

// A receipt changes one message. Keep other bubbles mounted and let LayoutGroup
// coordinate their position animations when a neighbour actually changes size.
const MessageEntry = memo(function MessageEntry({ enter, marginTop, day, ...row }: RowProps & {
  marginTop?: number
  enter: boolean
  day?: string
}) {
  const { m } = row
  const mine = m.author === row.meId
  return (
    <motion.div
      id={`m-${m.id}`}
      className={mine ? 'row-wrap out' : 'row-wrap in'}
      style={marginTop ? { marginTop } : undefined}
      initial={enter ? (mine ? { opacity: 0, y: 26, scale: 0.9 } : { opacity: 0, x: -18, scale: 0.94 }) : false}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
    >
      {day && <div className="day-pill">{day}</div>}
      <MessageRow {...row} mine={mine} />
    </motion.div>
  )
})

function MessageRow(props: RowProps & { mine: boolean }) {
  const { m, mine } = props
  const [heartReplay, setHeartReplay] = useState(0)
  const side = mine ? 'out' : 'in'
  const tappable = !m.deleted && ['text', 'gesture', 'file', 'voice', 'circle'].includes(m.kind)
  const { shift, handlers: press } = useBubbleGestures({
    onMenu: props.selected === undefined && !m.deleted ? () => props.onLong(m) : undefined,
    onTap: props.selected === undefined ? undefined : () => props.onSelect(m.id),
    onReply: m.deleted ? undefined : () => props.onReply(m),
    onDouble: tappable ? () => {
      if (m.reactions['❤️']?.includes(props.meId)) setHeartReplay(count => count + 1)
      else props.onReact(m, '❤️')
    } : undefined,
  })

  const jumbo = m.kind === 'text' && !m.deleted && !props.reply && isJumbo(m.text)
  // Фото и видео без подписи и цитаты показываются без рамки пузырька, время — поверх кадра.
  const mediaOnly = !m.deleted && !m.mediaRemoved && !props.reply && (m.kind === 'photo' || m.kind === 'video')
  const meta = (
    <span className="meta">
      {m.editedAt && !m.deleted && <span>изменено · </span>}
      {time(m.createdAt)}
      {mine && <ReadMark m={m} partnerId={props.partner.id} />}
    </span>
  )
  let body: ReactNode
  if (m.deleted) body = <span className="text deleted">Сообщение удалено</span>
  else if (m.mediaRemoved) body = <span className="text deleted">{removedLabel[m.kind] ?? 'Файл удалён'}, чтобы освободить место</span>
  else if (m.kind === 'voice') body = <VoiceBubble m={m} onVoice={props.onVoice} />
  else if (m.kind === 'file') body = <FileBubble message={m} />
  else if (m.kind === 'photo') body = <PhotoBubble m={m} selecting={props.selected !== undefined} author={mine ? 'Вы' : props.partner.name} />
  else if (m.kind === 'video') body = <VideoBubble m={m} selecting={props.selected !== undefined} author={mine ? 'Вы' : props.partner.name} />
  else if (m.kind === 'gesture') body = <GestureCard m={m} from={mine ? undefined : props.partner} />
  else if (m.kind === 'call') body = <CallHistory message={m} mine={mine} />
  else if (m.kind === 'circle') body = <CircleBubble m={m} selecting={props.selected !== undefined} />
  else body = <span className="text">{props.query && !jumbo ? <Highlight text={m.text} query={props.query} /> : <EmojiText text={m.text} large={jumbo} />}</span>

  return (
    <motion.div
      className={`row ${side} ${props.selected ? 'selected' : ''}`}
      layout="position"
      initial={m.status === 'sending' || m.status === 'queued' ? { opacity: 0, y: 14, scale: 0.96 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
    >
      {props.selected !== undefined && (
        <svg className={`select-heart ${props.selected ? 'on' : ''}`} viewBox="0 0 24 24" aria-hidden>
          <path d="M12 20.2C9.1 18.4 3 14.3 3 9a4.6 4.6 0 0 1 9-1.3A4.6 4.6 0 0 1 21 9c0 5.3-6.1 9.4-9 11.2Z" />
        </svg>
      )}
      {shift > 0 && (
        <span className={`swipe-reply ${shift >= SWIPE_REPLY ? 'armed' : ''}`} style={{ opacity: Math.min(1, shift / SWIPE_REPLY) }} aria-hidden>
          <Icon name="reply" size={18} />
        </span>
      )}
      <div
        className={`bubble ${side} v-tail ${props.first ? 'first' : ''} ${props.last ? 'last' : ''} ${m.kind === 'gesture' ? 'gesture' : ''} ${mediaOnly ? 'media-only' : ''} ${props.hit ? 'search-hit' : ''} ${jumbo ? 'jumbo' : ''}`}
        style={shift ? { transform: `translateX(${shift}px)`, transition: 'none' } : undefined}
        {...press}
      >
        {props.reply && !m.deleted && (
          <button className="reply-quote" onClick={(e) => (e.stopPropagation(), m.replyTo && props.onQuote?.(m.replyTo))}>
            <b>{props.reply.author === props.meId ? 'Вы' : props.partner.name}</b>
            <span>{messageLabel(props.reply)}</span>
          </button>
        )}
        {mediaOnly ? <div className="media-frame">{body}{meta}</div> : <>{body}{meta}</>}
        <MessageReactions reactions={m.reactions} meId={props.meId} heartReplay={heartReplay} onReact={emoji => props.onReact(m, emoji)} />
      </div>
      {m.status === 'error' && (
        <button className="retry" onClick={() => m.opId && retrySend(m.opId)}>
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
  const pressedInMenu = useRef(false)
  return (
    <motion.div
      className="menu-layer"
      onPointerDownCapture={() => { pressedInMenu.current = true }}
      onPointerCancelCapture={() => { pressedInMenu.current = false }}
      onClickCapture={event => {
        const pressed = pressedInMenu.current
        pressedInMenu.current = false
        // Releasing the long press can send a click to the newly opened menu.
        if (event.detail > 0 && !pressed) event.stopPropagation()
      }}
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className={`menu-col ${mine ? 'out' : 'in'}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Действия с сообщением">
        <motion.div className="reaction-bar" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
          {QUICK_REACTIONS.map((r, i) => (
            <motion.button
              key={r}
              className={`r ${myReaction === r ? 'on' : ''}`}
              aria-label={`Поставить ${r}`}
              aria-pressed={myReaction === r}
              onClick={() => onReact(r)}
              initial={{ scale: 0.2, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ delay: 0.03 * i, type: 'spring', stiffness: 600, damping: 20 }}
              whileTap={{ scale: 1.35 }}
            >
              <Emoji ch={r} size={26} />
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

