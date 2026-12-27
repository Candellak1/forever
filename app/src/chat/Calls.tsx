import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Icon } from '../ui/Icons'
import type { CallKind } from '../data/calls'

export function Phone() {
  return <svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M5 2h2l3 6-3 3q2 4 6 6l3-3 6 3v2q0 3-4 3C10 21 3 14 2 6q0-4 3-4Z"/></svg>
}

export function Calls({ onDial, onSearch, onFavorites, onWallpaper }: { onDial: (kind: CallKind) => void; onSearch?: () => void; onFavorites?: () => void; onWallpaper?: () => void }) {
  const [open, setOpen] = useState(false)
  return <div className="calls" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <button className="icon-btn" aria-label="Позвонить" onClick={() => onDial('audio')}><Phone /></button>
    <button className="icon-btn" aria-label="Ещё" aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <circle cx="5.5" cy="12" r="2.3" />
        <circle cx="12" cy="12" r="2.3" />
        <circle cx="18.5" cy="12" r="2.3" />
      </svg>
    </button>
    <AnimatePresence>{open && <motion.div className="call-list" initial={{ scale: .85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: .9, opacity: 0 }} transition={{ duration: .16 }}>
      {onSearch && <button onClick={() => { setOpen(false); onSearch() }}><svg width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><circle cx="10" cy="10" r="7"/><path d="m21 21-5.6-5.6"/></svg>Поиск по чату</button>}
      {onFavorites && <button onClick={() => { setOpen(false); onFavorites() }}><Icon name="bookmark" size={23} />Избранное</button>}
      {onWallpaper && <button onClick={() => { setOpen(false); onWallpaper() }}><svg width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round"><rect x="3" y="3" width="17" height="17" rx="4"/><path d="m4 16 5-5 4 4 2.5-2.5L20 17"/></svg>Обои чата</button>}
      <button onClick={() => { setOpen(false); onDial('audio') }}><Phone />Аудиозвонок</button>
      <button onClick={() => { setOpen(false); onDial('video') }}><svg width="23" height="23" fill="currentColor"><rect x="1" y="5" width="14" height="13" rx="4"/><path d="M17 9l6-4v13l-6-4Z"/></svg>Видеозвонок</button>
    </motion.div>}</AnimatePresence>
  </div>
}
