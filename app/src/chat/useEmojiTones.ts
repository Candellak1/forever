import { useState } from 'react'
import rows from './emoji-tones.json'

export const variants = new Map<string, string[]>()
for (const row of rows) for (const emoji of row) variants.set(emoji, row)
const key = 'forever.emojiTones'

export const toneBase = (emoji: string) => variants.get(emoji)?.[0] ?? emoji
export const hasTones = (emoji: string) => variants.has(emoji)

export function useEmojiTones() {
  const [choices, setChoices] = useState<Record<string, string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}')
      return Object.fromEntries(rows.filter(([base]) => variants.get(saved[base])?.[0] === base)
        .map(([base]) => [base, saved[base]]))
    } catch { return {} }
  })
  const choose = (emoji: string) => {
    const next = { ...choices, [toneBase(emoji)]: emoji }
    setChoices(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* приватный режим */ }
  }
  return { display: (emoji: string) => choices[toneBase(emoji)] ?? emoji, choose }
}
