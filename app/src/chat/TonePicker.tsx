import { buzz } from '../app/haptics'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useBack } from '../app/back'
import { Emoji } from './appleEmoji'
import { variants } from './useEmojiTones'

type Menu = { anchor: HTMLButtonElement; current: string; top: number; left: number; width: number }
const toneButton = (target: EventTarget) => (target as Element).closest<HTMLButtonElement>('button[data-tone]')

// Один таймер на весь каталог. Меню живёт вне прокручиваемых секций и не сдвигает сетку.
export function TonePicker({ children, onPick }: { children: ReactNode; onPick: (emoji: string) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const held = useRef(false)
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const cancel = () => {
    if (hold.current) window.clearTimeout(hold.current.timer)
    hold.current = null
  }
  const close = () => setMenu(null)
  useBack(!!menu, close)
  useEffect(() => cancel, [])
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setMenu(null) }
    const resize = () => setMenu(null)
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', resize)
    }
  }, [menu])

  const open = (anchor: HTMLButtonElement) => {
    cancel()
    const box = root.current!.getBoundingClientRect()
    const cell = anchor.getBoundingClientRect()
    const width = Math.min(304, box.width - 12)
    const left = Math.max(6, Math.min(cell.left + cell.width / 2 - box.left - width / 2, box.width - width - 6))
    const top = Math.max(4, Math.min(box.height - 64, cell.top - box.top - 68))
    buzz(8)
    setMenu({ anchor, current: anchor.dataset.tone!, left, width, top })
  }

  return <div ref={root} className="picker emoji-picker"
    onPointerDown={e => {
      cancel()
      held.current = false
      const anchor = toneButton(e.target)
      if (!anchor || menu || !e.isPrimary || e.button !== 0) return
      hold.current = { timer: window.setTimeout(() => { held.current = true; open(anchor) }, 420), x: e.clientX, y: e.clientY }
    }}
    onPointerMove={e => {
      const start = hold.current
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 9) cancel()
    }}
    onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}
    onScrollCapture={() => { cancel(); close() }}
    onContextMenu={e => {
      const anchor = toneButton(e.target)
      if (!anchor) return
      e.preventDefault()
      if (!menu) { held.current = true; open(anchor) }
    }}
    onKeyDown={e => {
      if (menu && e.key === 'Escape') {
        e.preventDefault()
        menu.anchor.focus({ preventScroll: true })
        close()
      } else if (e.key === 'ArrowDown') {
        const anchor = toneButton(e.target)
        if (!anchor) return
        e.preventDefault()
        open(anchor)
        requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>('.tone-strip [aria-pressed=true]')?.focus({ preventScroll: true }))
      }
    }}
    onClickCapture={e => {
      // Отпускание после удержания не должно вставить исходный эмодзи.
      if (held.current && e.detail) {
        held.current = false
        e.stopPropagation()
        e.preventDefault()
        return
      }
      if (!menu || (e.target as Element).closest('.tone-strip')) return
      e.stopPropagation()
      e.preventDefault()
      close()
    }}>
    {children}
    {menu && <div className="tone-layer">
      <div className="tone-strip" role="group" aria-label="Оттенок кожи"
        style={{ top: menu.top, left: menu.left, width: menu.width }}>
        {variants.get(menu.current)!.map(emoji =>
          <button type="button" key={emoji} aria-label={emoji} aria-pressed={menu.current === emoji}
            onClick={() => { close(); onPick(emoji) }}>
            <Emoji ch={emoji} large />
          </button>)}
      </div>
    </div>}
  </div>
}
