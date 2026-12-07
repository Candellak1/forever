// Каталог знаков внимания (DESIGN.md → «Язык любви»): 12 действий в порядке референса.
export type GestureId = 'hug' | 'kiss' | 'heartbeat' | 'tulip' | 'teddy' | 'night' | 'sun' | 'letter' | 'butterflies' | 'surprise' | 'magic' | 'forever' | 'flame' | 'openwhen'

export type Gesture = { id: GestureId; title: string; phrase: string; burst: string[] }

export const gestures: Gesture[] = [
  { id: 'hug', title: 'Обнимашки', phrase: 'Крепко-крепко обнимаю', burst: ['🤗', '💞', '🧸'] },
  { id: 'kiss', title: 'Поцелуй', phrase: 'Целую тебя', burst: ['💋', '😘', '💕'] },
  { id: 'heartbeat', title: 'Сердцебиение', phrase: 'Моё сердце бьётся для тебя', burst: ['💗', '💓', '❤️'] },
  { id: 'tulip', title: 'Цветочек', phrase: 'Это тебе', burst: ['🌷', '🌸', '💐'] },
  { id: 'teddy', title: 'Мишутка', phrase: 'Мишутка соскучился', burst: ['🧸', '💗', '✨'] },
  { id: 'night', title: 'Сладких снов', phrase: 'Сладких снов, моя радость', burst: ['🌙', '⭐', '💤'] },
  { id: 'sun', title: 'Моё солнышко', phrase: 'Ты моё солнышко', burst: ['☀️', '🌼', '💛'] },
  { id: 'letter', title: 'Признание', phrase: 'Я тебя люблю', burst: ['💌', '💕', '❤️'] },
  { id: 'butterflies', title: 'Бабочки', phrase: 'Бабочки в животе от тебя', burst: ['🦋', '💜', '✨'] },
  { id: 'surprise', title: 'Сюрприз', phrase: 'У меня для тебя сюрприз', burst: ['🎁', '🎉', '✨'] },
  { id: 'magic', title: 'Волшебство', phrase: 'С тобой всё волшебно', burst: ['✨', '💫', '⭐'] },
  { id: 'forever', title: 'Навсегда', phrase: 'Ты и я. Навсегда', burst: ['♾️', '💗', '✨'] },
]

// Особенное: не в общем каталоге, у каждого своё место в «Любви».
export const specials: Gesture[] = [
  { id: 'flame', title: 'Огонёк любви', phrase: 'Наш огонёк горит', burst: ['🔥', '💗', '✨'] },
  { id: 'openwhen', title: 'Открой, когда…', phrase: '', burst: ['💌', '✨', '💗'] },
]

export const openWhenTopics = ['грустно', 'скучаешь', 'не спится', 'хочется обнять', 'устала', 'нужна поддержка', 'хочется улыбнуться']

export const gestureById = (id?: string) => [...gestures, ...specials].find((g) => g.id === id) ?? gestures[0]
