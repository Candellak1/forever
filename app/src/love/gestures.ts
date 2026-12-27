// Каталог знаков внимания (DESIGN.md → «Язык любви»).
export type GestureId =
  | 'hug' | 'kiss' | 'heartbeat' | 'hands' | 'tulip' | 'night' | 'sun' | 'letter' | 'butterflies' | 'blanket' | 'cheer' | 'proud' | 'forever'
  | 'withyou' | 'tea' | 'miss' | 'umbrella'
  | 'rainbow' | 'thinking' | 'cottage'
  | 'teddy' | 'surprise' | 'magic'
  | 'flame' | 'openwhen'

export type Gesture = { id: GestureId; title: string; phrase: string; burst: string[] }

export const gestures: Gesture[] = [
  { id: 'hug', title: 'Обнимашки', phrase: 'Крепко-крепко обнимаю', burst: ['🤗', '💞', '🧸'] },
  { id: 'kiss', title: 'Поцелуй', phrase: 'Целую тебя', burst: ['💋', '😘', '💕'] },
  { id: 'heartbeat', title: 'Сердцебиение', phrase: 'Моё сердце бьётся для тебя', burst: ['💗', '💓', '❤️'] },
  { id: 'withyou', title: 'Я с тобой', phrase: 'Даже на расстоянии я рядом с тобой ❤️', burst: ['❤️', '✨', '🫶'] },
  { id: 'tulip', title: 'Цветочек', phrase: 'Это тебе', burst: ['🌷', '🌸', '💐'] },
  { id: 'sun', title: 'Моё солнышко', phrase: 'Ты моё солнышко', burst: ['☀️', '🌼', '💛'] },
  { id: 'letter', title: 'Признание', phrase: 'Я тебя люблю', burst: ['💌', '💕', '❤️'] },
  { id: 'butterflies', title: 'Бабочки', phrase: 'Бабочки в животе от тебя', burst: ['🦋', '💜', '✨'] },
  { id: 'blanket', title: 'Пледик', phrase: 'Укутываю тебя в пледик', burst: ['☁️', '💗', '✨'] },
  { id: 'cheer', title: 'Ты справишься', phrase: 'Ты справишься, я в тебя верю', burst: ['💪', '⭐', '💗'] },
  { id: 'proud', title: 'Горжусь тобой', phrase: 'Я так тобой горжусь', burst: ['🏅', '🌟', '💛'] },
  { id: 'forever', title: 'Навсегда', phrase: 'Ты и я. Навсегда', burst: ['♾️', '💗', '✨'] },
  { id: 'rainbow', title: 'Всё будет хорошо', phrase: 'Мы со всем справимся вместе', burst: ['🌈', '🤍', '✨'] },
  { id: 'thinking', title: 'Думаю о тебе', phrase: 'Вспоминаю тебя и улыбаюсь', burst: ['💭', '💕', '✨'] },
  { id: 'cottage', title: 'Ты мой домик', phrase: 'Где бы мы ни были, с тобой я дома', burst: ['🏡', '❤️', '✨'] },
]

// Убранные из каталога знаки: остаются только для старых сообщений в истории.
const retired: Gesture[] = [
  { id: 'hands', title: 'Держу за руку', phrase: 'Держу тебя за руку', burst: ['🫶', '💞', '✨'] },
  { id: 'tea', title: 'Чаёк', phrase: 'Наливаю тебе чашечку тепла', burst: ['☕', '🍪', '🤎'] },
  { id: 'miss', title: 'Скучаю', phrase: 'Вот бы сейчас оказаться рядом с тобой', burst: ['💌', '☁️', '💕'] },
  { id: 'umbrella', title: 'Под зонтом', phrase: 'Вместе с тобой и дождь в радость', burst: ['☔', '💧', '💜'] },
  { id: 'teddy', title: 'Мишутка', phrase: '', burst: ['🧸', '💗', '✨'] },
  { id: 'surprise', title: 'Сюрприз', phrase: '', burst: ['🎁', '🎉', '✨'] },
  { id: 'magic', title: 'Волшебство', phrase: '', burst: ['✨', '💫', '⭐'] },
  { id: 'night', title: 'Сладких снов', phrase: '', burst: ['🌙', '⭐', '💤'] },
]

// Особенное: не в общем каталоге, у каждого своё место в «Любви».
export const specials: Gesture[] = [
  { id: 'flame', title: 'Огонёк любви', phrase: 'Наш огонёк горит', burst: ['🔥', '💗', '✨'] },
  { id: 'openwhen', title: 'Открой, когда…', phrase: '', burst: ['💌', '✨', '💗'] },
]

export const openWhenTopics = ['грустно', 'скучаешь', 'не спится', 'хочется обнять', 'устала', 'нужна поддержка', 'хочется улыбнуться']

const byId = new Map<string, Gesture>([...gestures, ...specials, ...retired].map(g => [g.id, g]))
export const gestureById = (id?: string) => byId.get(id ?? '') ?? gestures[0]
