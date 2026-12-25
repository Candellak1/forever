import type { ReactNode } from 'react'
import { appleCode, graphemes, hasEmoji } from './emojiCodes'

const appleUrl = (code: string) => `${import.meta.env.BASE_URL}emoji/apple/${code}.png`

export function Emoji({ ch, size, large = false }: { ch: string; size?: number | string; large?: boolean }) {
  const code = appleCode(ch)
  if (!code) return <>{ch}</>
  const hd = large && import.meta.env.VITE_EMOJI_HD
  return <img className="apple-emoji" src={hd ? `${import.meta.env.BASE_URL}emoji/apple-160/${code}.png` : appleUrl(code)}
    alt={ch} draggable={false} loading="lazy" style={size ? { width: size, height: size } : undefined}
    onError={hd ? event => {
      const img = event.currentTarget
      if (img.getAttribute('src') !== appleUrl(code)) img.src = appleUrl(code)
    } : undefined} />
}

// Текст сообщения: эмодзи заменяются картинками, остальное — обычным текстом.
export function EmojiText({ text, large, draft }: { text: string; large?: boolean; draft?: boolean }) {
  if (!hasEmoji(text)) return <>{text}</>
  const out: ReactNode[] = []
  let plain = ''
  graphemes(text).forEach((g, i) => {
    if (hasEmoji(g) && appleCode(g)) {
      if (plain) out.push(plain)
      plain = ''
      // В черновике символ задаёт ту же ширину и переносы, что в textarea.
      out.push(draft
        ? <span className="draft-emoji" key={i}>{g}<Emoji ch={g} large /></span>
        : <Emoji key={i} ch={g} large={large} />)
    } else plain += g
  })
  if (plain) out.push(plain)
  return <>{out}</>
}
