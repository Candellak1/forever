import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../ui/Icons'
import { ShapedVideo } from '../ui/ShapedVideo'
import { HugBears } from '../ui/Illustrations'
import { chat, partner, wave, type Msg } from './data'
import './chat.css'

export type BubbleVariant = 'soft' | 'tail' | 'airy'

function Status({ s }: { s?: 'sending' | 'sent' | 'read' | 'error' }) {
  if (!s) return null
  if (s === 'sending') return <span className="st"><Icon name="clock" size={13} /> Отправляется</span>
  if (s === 'error') return <span className="st err">Не отправлено</span>
  return (
    <span className="st" aria-label={s === 'read' ? 'Прочитано' : 'Отправлено'}>
      <Icon name="love" size={14} fill={s === 'read' ? 'currentColor' : 'none'} />
    </span>
  )
}

function Avatar({ size = 36 }: { size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: 'var(--avatar-b)' }}>
      <Icon name="user" size={size * 0.52} />
    </span>
  )
}

export function TypingHearts() {
  return (
    <div className="typing" role="status" aria-label={`${partner.nickname} печатает`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 60 60" width="13" height="13" style={{ animationDelay: `${i * 0.18}s` }} aria-hidden>
          <path d="M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z" fill="currentColor" />
        </svg>
      ))}
    </div>
  )
}

function Voice({ out }: { out: boolean }) {
  return (
    <div className="voice">
      <button className="voice-play" aria-label="Воспроизвести голосовое">
        <Icon name="play" size={18} fill="currentColor" />
      </button>
      <div className="wave" aria-hidden>
        {wave.map((h, i) => (
          <i key={i} style={{ height: h + 2, opacity: i < 9 ? 1 : 0.45 }} />
        ))}
      </div>
      <span className="sr-only">{out ? 'Ваше' : 'Входящее'} голосовое</span>
    </div>
  )
}

function Bubble({ m, variant, first, last }: { m: Exclude<Msg, { kind: 'day' }>; variant: BubbleVariant; first: boolean; last: boolean }) {
  const side = m.out ? 'out' : 'in'
  const cls = `bubble ${side} v-${variant} ${first ? 'first' : ''} ${last ? 'last' : ''}`

  if (m.kind === 'circle') {
    return (
      <div className={`row ${side}`}>
        <div className="circle-msg">
          <ShapedVideo shape={m.shape} size={190} />
          <span className="circle-time">{m.duration} · {m.time}</span>
        </div>
      </div>
    )
  }

  if (m.kind === 'gesture') {
    return (
      <div className={`row ${side}`}>
        <div className="gesture-card">
          <HugBears size={84} />
          <div>
            <p className="gesture-title">{m.title}</p>
            <p className="gesture-phrase">{m.phrase}</p>
            <span className="meta">{m.time} <Status s="read" /></span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`row ${side}`}>
      <div className={cls}>
        {m.kind === 'text' && m.replyTo && (
          <div className="reply-quote">
            <b>{m.replyTo.author}</b>
            <span>{m.replyTo.text}</span>
          </div>
        )}
        {m.kind === 'text' ? <span className="text">{m.text}</span> : <Voice out={m.out} />}
        <span className="meta">
          {m.kind === 'voice' && <span>{m.duration} · </span>}
          {m.kind === 'text' && m.edited && <span>изменено · </span>}
          {m.time}
          {m.out && <Status s={m.status} />}
        </span>
        {m.kind === 'text' && m.reactions && (
          <div className="reactions">
            {m.reactions.map((r) => (
              <button key={r.emoji} className={`reaction ${r.mine ? 'mine' : ''}`} aria-label={`Реакция ${r.emoji}`}>
                {r.emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function ChatScreen({
  variant = 'soft',
  glass = false,
  typing = true,
  onBack,
}: {
  variant?: BubbleVariant
  glass?: boolean
  typing?: boolean
  onBack?: () => void
}) {
  const historyRef = useRef<HTMLElement>(null)
  // Чат открывается на последних сообщениях.
  useLayoutEffect(() => {
    const el = historyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])
  return (
    <div className={`chat-shell ${glass ? 'glass' : ''}`}>
      <div className="chat-bg" aria-hidden>
        <Stars />
      </div>
      <header className="chat-head">
        <button className="icon-btn" aria-label="Назад" onClick={onBack}>
          <Icon name="back" />
        </button>
        <Avatar />
        <div className="who">
          <b>{partner.nickname}</b>
          {typing ? <span className="typing-line">печатает <TypingHearts /></span> : <span>&nbsp;</span>}
        </div>
        <button className="icon-btn" aria-label="Оформление чата">
          <Icon name="palette" />
        </button>
      </header>

      <main ref={historyRef} className="history" aria-label="Переписка">
        {chat.map((m, i) => {
          if (m.kind === 'day') return <div key={m.id} className="day-pill">{m.text}</div>
          const prev = chat[i - 1]
          const next = chat[i + 1]
          const same = (x?: Msg) => x && x.kind !== 'day' && x.out === m.out
          return <Bubble key={m.id} m={m} variant={variant} first={!same(prev)} last={!same(next)} />
        })}
      </main>

      <footer className="composer">
        <button className="icon-btn" aria-label="Вложение">
          <Icon name="clip" />
        </button>
        <label className="field">
          <span className="sr-only">Сообщение</span>
          <input placeholder="Сообщение" />
        </label>
        <button className="round-btn" aria-label="Записать голосовое">
          <Icon name="mic" />
        </button>
      </footer>
    </div>
  )
}

function Stars() {
  const stars = Array.from({ length: 14 }, (_, i) => ({ x: (i * 37 + 7) % 96, y: (i * 53 + 13) % 96, s: 8 + (i % 4) * 3 }))
  return (
    <div className="stars">
      {stars.map((s, i) => (
        <span key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, fontSize: s.s }}>
          ✦
        </span>
      ))}
    </div>
  )
}
