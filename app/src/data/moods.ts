// Настроения, которыми можно поделиться в доме. Формулировки без рода — подходят обоим.
// Список id повторён на сервере (server/index.mjs → MOOD_IDS).
export type MoodId = (typeof moods)[number]['id']
export type Mood = { id: MoodId; at: number }

export const moods = [
  { id: 'miss', emoji: '🥺', label: 'Скучаю' },
  { id: 'hug', emoji: '🤗', label: 'Хочу обнимашек' },
  { id: 'tender', emoji: '🥰', label: 'Нежность' },
  { id: 'butterflies', emoji: '🦋', label: 'Бабочки в животе' },
  { id: 'grateful', emoji: '☀️', label: 'Как хорошо, что ты есть' },
  { id: 'near', emoji: '🫶', label: 'Хочу быть рядом' },
  { id: 'thinking', emoji: '💭', label: 'Думаю о тебе' },
  { id: 'happy', emoji: '🤩', label: 'Радость' },
  { id: 'good', emoji: '😊', label: 'Всё хорошо' },
  { id: 'calm', emoji: '😌', label: 'Спокойно' },
  { id: 'touched', emoji: '🥹', label: 'Трогательно' },
  { id: 'inspired', emoji: '✨', label: 'Вдохновение' },
  { id: 'festive', emoji: '🥳', label: 'Праздничное' },
  { id: 'sleepy', emoji: '😴', label: 'Сонно' },
  { id: 'busy', emoji: '🔥', label: 'Много дел' },
  { id: 'hold', emoji: '🙏', label: 'Держусь' },
  { id: 'sad', emoji: '😭', label: 'Грустинка' },
  { id: 'drained', emoji: '🪫', label: 'Нет сил' },
  { id: 'anxious', emoji: '😟', label: 'Тревожно' },
  { id: 'worried', emoji: '😥', label: 'Переживаю' },
  { id: 'support', emoji: '🫂', label: 'Хочу поддержки' },
] as const

// Настроение — про «сейчас»: через сутки оно тихо исчезает, чтобы не вводить в заблуждение.
export const MOOD_TTL = 24 * 3600_000

export function moodInfo(mood?: Mood | null, now = Date.now()) {
  if (!mood || now - mood.at > MOOD_TTL) return null
  return moods.find((m) => m.id === mood.id) ?? null
}
