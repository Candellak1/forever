import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useBack } from '../app/back'
import type { ChatMsg, Member } from '../data/chat'
import { Icon, type IconName } from '../ui/Icons'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { Emoji, EmojiText } from './appleEmoji'
import { isJumbo } from './emojiCodes'
import { QUICK_REACTIONS, ReactionPicker } from './Reactions'
import { useAttachment } from './useAttachment'

export type MessageAction = { icon: IconName; label: string; run: () => void; danger?: boolean }

export function SelectionHeader({ count, onClose, onEdit, onReply, onCopy, onMediaMenu }: {
  count: number
  onClose: () => void
  onEdit?: () => void
  onReply?: () => void
  onCopy?: () => void
  onMediaMenu?: () => void
}) {
  const [more, setMore] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  useBack(more, () => setMore(false))
  useEffect(() => {
    if (!more) return
    const dismiss = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setMore(false)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [more])
  return (
    <div className="selection-header">
      <button className="icon-btn" aria-label="Отменить выбор" onClick={onClose}><Icon name="close" /></button>
      <b aria-live="polite">Выбрано: {count}</b>
      {onReply && <button className="icon-btn" aria-label="Ответить" onClick={onReply}><Icon name="reply" /></button>}
      {onEdit && <button className="icon-btn" aria-label="Изменить" onClick={onEdit}><Icon name="pencil" size={22} /></button>}
      {onMediaMenu ? (
        <button className="icon-btn" aria-label="Ещё действия" onClick={onMediaMenu}>
          <Icon name="more" style={{ transform: 'rotate(90deg)' }} />
        </button>
      ) : onCopy && (count === 1 ? (
        <div className="selection-more" ref={menu}>
          <button className="icon-btn" aria-label="Ещё действия" aria-expanded={more} onClick={() => setMore(!more)}>
            <Icon name="more" style={{ transform: 'rotate(90deg)' }} />
          </button>
          {more && (
            <motion.button className="selection-copy" onClick={onCopy} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              <Icon name="copy" size={20} />Скопировать
            </motion.button>
          )}
        </div>
      ) : <button className="icon-btn" aria-label="Копировать выбранное" onClick={onCopy}><Icon name="copy" size={22} /></button>)}
    </div>
  )
}

export function ReactionBar({ m, meId, onReact, onMore, expanded = false }: {
  m: ChatMsg; meId: string; onReact: (e: string) => void; onMore: () => void; expanded?: boolean
}) {
  return (
    <motion.div className="reaction-bar" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
      {QUICK_REACTIONS.map(r => {
        const mine = !!m.reactions[r]?.includes(meId)
        return (
          <motion.button key={r} className={`r ${mine ? 'on' : ''}`} aria-label={`Поставить ${r}`}
            aria-pressed={mine} onClick={() => onReact(r)} whileTap={{ scale: 1.18 }}>
            <Emoji ch={r} size={27} large />
          </motion.button>
        )
      })}
      <button className={`r more ${expanded ? 'open' : ''}`} aria-label="Все реакции" aria-expanded={expanded} onClick={onMore}>
        <Icon name="chevronDown" size={19} />
      </button>
    </motion.div>
  )
}

function ReactionSummary({ m, me, partner }: { m: ChatMsg; me: Member; partner: Member }) {
  const entries = Object.entries(m.reactions).flatMap(([emoji, ids]) => ids.map(id => ({ emoji, member: id === me.id ? me : partner })))
  if (!entries.length) return null
  return (
    <li className="reaction-summary">
      <Icon name="love" size={20} />
      {entries.length === 1 ? '1 реакция' : `${entries.length} реакции`}
      <span className="reaction-members">
        {entries.map(({ emoji, member }) => (
          <span key={member.id} role="img" aria-label={`${member.name} · ${emoji}`} title={member.name}>
            <ProfileAvatar member={member} className="reaction-avatar" />
            <Emoji ch={emoji} size={16} />
          </span>
        ))}
      </span>
    </li>
  )
}

export function MessageMenu({ m, mine, me, partner, preview, actions, onReact, onClose }: {
  m: ChatMsg
  mine: boolean
  me: Member
  partner: Member
  preview: string
  actions: MessageAction[]
  onReact: (e: string) => void
  onClose: () => void
}) {
  const [all, setAll] = useState(false)
  useBack(all, () => setAll(false))
  const { src } = useAttachment(m, m.kind === 'photo' && !m.mediaRemoved, true)
  const jumbo = m.kind === 'text' && !m.replyTo && isJumbo(m.text)
  const selected = Object.keys(m.reactions).find(e => m.reactions[e].includes(me.id))
  const side = mine ? 'out' : 'in'
  return (
    <motion.div className="menu-layer" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
      <div className={`menu-col ${side}`} onClick={e => e.stopPropagation()} role="dialog" aria-label="Действия с сообщением">
        <ReactionBar m={m} meId={me.id} onReact={onReact} expanded={all} onMore={() => setAll(!all)} />
        <AnimatePresence>{all && <ReactionPicker onPick={onReact} selected={selected} />}</AnimatePresence>
        <motion.div className="menu-preview" initial={{ scale: 0.96 }} animate={{ scale: 1 }}>
          {src && !m.text ? <img className="menu-photo" src={src} alt="Фото" /> : (
            <div className={`bubble ${side} v-tail first last ${jumbo ? 'jumbo' : ''}`}>
              {src && <img className="menu-photo" src={src} alt="Фото" />}
              <span className="text"><EmojiText text={src ? m.text : preview} large={jumbo} /></span>
            </div>
          )}
        </motion.div>
        {!all && (
          <motion.ul className="action-list" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            <ReactionSummary m={m} me={me} partner={partner} />
            {actions.map(a => (
              <li key={a.label}>
                <button className={a.danger ? 'danger' : ''} onClick={() => { onClose(); a.run() }}>
                  <Icon name={a.icon} size={20} />{a.label}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </div>
    </motion.div>
  )
}
