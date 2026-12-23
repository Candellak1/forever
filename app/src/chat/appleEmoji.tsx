import type { ReactNode } from 'react'
import codesList from './apple-codes.json'

// Эмодзи картинками в стиле Apple: одинаково красиво на iPhone и Android.
// Изображения © Apple, используются в личном некоммерческом приложении на двоих.

const codes = new Set(codesList as string[])
const toCode = (ch: string) => [...ch].map((c) => c.codePointAt(0)!.toString(16).padStart(4, '0')).join('-')

export function appleCode(ch: string) {
  const full = toCode(ch)
  if (codes.has(full)) return full
  const bare = toCode(ch.replace(/️/g, ''))
  return codes.has(bare) ? bare : undefined
}

export const appleUrl = (code: string) => `${import.meta.env.BASE_URL}emoji/apple/${code}.png`

export function Emoji({ ch, size }: { ch: string; size?: number | string }) {
  const code = appleCode(ch)
  if (!code) return <>{ch}</>
  return <img className="apple-emoji" src={appleUrl(code)} alt={ch} draggable={false} loading="lazy" style={size ? { width: size, height: size } : undefined} />
}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ru', { granularity: 'grapheme' }) : null
const graphemes = (text: string) => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text))
const pictograph = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u

// Текст сообщения: эмодзи заменяются картинками, остальное — обычным текстом.
export function EmojiText({ text }: { text: string }) {
  if (!pictograph.test(text)) return <>{text}</>
  const out: ReactNode[] = []
  let plain = ''
  graphemes(text).forEach((g, i) => {
    if (pictograph.test(g) && appleCode(g)) {
      if (plain) out.push(plain)
      plain = ''
      out.push(<Emoji key={i} ch={g} />)
    } else plain += g
  })
  if (plain) out.push(plain)
  return <>{out}</>
}

// Сообщение только из 1–3 эмодзи показывается крупно, без пузыря.
export function isJumbo(text: string) {
  if (!pictograph.test(text)) return false
  const parts = graphemes(text.trim()).filter((g) => g.trim())
  return parts.length > 0 && parts.length <= 3 && parts.every((g) => pictograph.test(g) && appleCode(g))
}
