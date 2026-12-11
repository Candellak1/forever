// Личное наполнение подарка никогда не попадает в Git.
// На стенде и в рабочей версии письмо пишет владелец в админ-панели, оно хранится в базе и приходит
// с сервера по личной ссылке. Для локальной проверки без сервера можно положить
// app/src/private/gift.json (папка в .gitignore): { "title": "…", "lead": "…", "letter": ["…"], "signature": "…" }
import { useChat } from '../data/chat'
import { giftLetter } from './giftLetter'

export type GiftContent = { title: string; lead: string; letter: string[]; signature: string; photoMediaId?: string }

const fallback: GiftContent = {
  title: 'Для тебя',
  lead: 'Здесь твой маленький подарок. Открой, когда будешь готова.',
  letter: [
    'Здесь появится личное письмо.',
    'Это пространство только для нас двоих: пиши, когда захочется, заглядывай, когда удобно. Здесь всегда тебе рады.',
  ],
  signature: 'С любовью',
}

const found = import.meta.glob<Partial<GiftContent>>('../private/gift.json', { eager: true, import: 'default' })
const local = Object.values(found)[0] ?? {}

const base: GiftContent = { ...fallback, ...giftLetter, ...local }

/** Письмо с сервера, если владелец его написал; иначе локальный файл или нейтральный текст. */
export function useGiftContent(): GiftContent {
  const { gift } = useChat()
  if (!gift || !gift.letter.length) return base
  return {
    title: gift.title || base.title,
    lead: gift.lead || base.lead,
    letter: gift.letter,
    signature: gift.signature || base.signature,
    photoMediaId: gift.photoMediaId,
  }
}
