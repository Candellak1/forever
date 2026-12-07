// Синтетические данные для макетов. Реальные имена и переписка в репозиторий не попадают.
export const me = { name: 'Алекс' }
export const partner = { name: 'Мира', nickname: 'Солнышко' }

// Синтетические поля дома до подключения настоящих «Планов» и настроения.
export const homeDemo = {
  mood: 'Хочется обнять',
  nextPlan: { title: 'Встреча', date: '2026-12-14' },
}

export type Reaction = { emoji: string; mine?: boolean; theirs?: boolean }

export type Msg =
  | { id: string; kind: 'day'; text: string }
  | {
      id: string
      kind: 'text'
      out: boolean
      text: string
      time: string
      status?: 'sending' | 'sent' | 'read' | 'error'
      reactions?: Reaction[]
      replyTo?: { author: string; text: string }
      edited?: boolean
    }
  | { id: string; kind: 'voice'; out: boolean; time: string; duration: string; status?: 'sent' | 'read' }
  | { id: string; kind: 'circle'; out: boolean; time: string; duration: string; shape: CircleShape }
  | { id: string; kind: 'gesture'; out: boolean; time: string; title: string; phrase: string }

export const circleShapes = ['circle', 'heart', 'cloud', 'cat', 'star', 'square'] as const
export type CircleShape = (typeof circleShapes)[number] | 'flower'

export const shapeNames: Record<CircleShape, string> = {
  circle: 'Круг',
  heart: 'Сердце',
  flower: 'Цветок',
  cat: 'Котик',
  cloud: 'Облачко',
  star: 'Звезда',
  square: 'Квадрат',
}

export const chat: Msg[] = [
  { id: 'd1', kind: 'day', text: 'Вчера' },
  { id: 'm1', kind: 'text', out: false, text: 'Посмотрим на звёзды?', time: '19:10' },
  { id: 'm2', kind: 'text', out: true, text: 'Давай после прогулки', time: '19:11', status: 'read' },
  { id: 'm3', kind: 'text', out: false, text: 'Хорошо ♡', time: '19:12', reactions: [{ emoji: '❤️', mine: true }] },
  { id: 'd2', kind: 'day', text: 'Сегодня' },
  { id: 'm4', kind: 'gesture', out: true, time: '08:02', title: 'Обнимашки', phrase: 'Доброе утро, крепко обнимаю' },
  { id: 'm5', kind: 'voice', out: false, time: '08:15', duration: '0:24' },
  {
    id: 'm6',
    kind: 'text',
    out: true,
    text: 'Слушаю второй раз, улыбаюсь как дурачок',
    time: '08:17',
    status: 'read',
    replyTo: { author: 'Мира', text: 'Голосовое сообщение' },
    reactions: [{ emoji: '🥰', theirs: true }],
  },
  { id: 'm7', kind: 'circle', out: false, time: '08:20', duration: '0:12', shape: 'heart' },
  { id: 'm8', kind: 'text', out: false, text: 'Это тебе с утренней прогулки', time: '08:20' },
  { id: 'm9', kind: 'text', out: true, text: 'Самое красивое утро', time: '08:21', status: 'sent', edited: true },
]

// Детерминированная «волна» голосового.
export const wave = [4, 7, 12, 9, 14, 18, 11, 7, 13, 20, 16, 10, 6, 9, 15, 19, 12, 8, 5, 9, 14, 11, 7, 10, 16, 12, 8, 5, 7, 4]
