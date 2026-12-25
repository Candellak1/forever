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

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ru', { granularity: 'grapheme' }) : null
export const graphemes = (text: string) => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text))
const pictograph = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u
export const hasEmoji = (text: string) => pictograph.test(text)

export function previousCharacter(text: string, end: number) {
  if (!end) return 0
  if (segmenter) return segmenter.segment(text).containing(end - 1)?.index ?? 0
  return end - (Array.from(text.slice(0, end)).at(-1)?.length ?? 0)
}

// Сообщение только из 1–3 эмодзи показывается крупно, без пузыря.
export function isJumbo(text: string) {
  if (!pictograph.test(text)) return false
  const parts = graphemes(text.trim()).filter((g) => g.trim())
  return parts.length > 0 && parts.length <= 3 && parts.every((g) => pictograph.test(g) && appleCode(g))
}
