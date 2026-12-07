// Сезонный живой фон. Снег только зимой, весной лепестки, летом светлячки, осенью листья.
// Особые дни поверх сезона: Новый год (гуще снег и больше искр) и 14 февраля (сердечки).
// Для проверки: ?season=snow|petals|fireflies|leaves|hearts.

export type SeasonKind = 'snow' | 'petals' | 'fireflies' | 'leaves' | 'hearts'
export type Season = { kind: SeasonKind; festive: boolean }

const kinds: SeasonKind[] = ['snow', 'petals', 'fireflies', 'leaves', 'hearts']

export function currentSeason(now = new Date()): Season {
  const forced = new URLSearchParams(location.search).get('season') as SeasonKind | null
  if (forced && kinds.includes(forced)) return { kind: forced, festive: false }
  const m = now.getMonth()
  const d = now.getDate()
  if (m === 1 && d >= 13 && d <= 15) return { kind: 'hearts', festive: true }
  const festive = (m === 11 && d >= 20) || (m === 0 && d <= 10)
  if (m === 11 || m <= 1) return { kind: 'snow', festive }
  if (m <= 4) return { kind: 'petals', festive: false }
  if (m <= 7) return { kind: 'fireflies', festive: false }
  return { kind: 'leaves', festive: false }
}

// Время суток для живого неба на главном экране.
export type DayTime = 'morning' | 'day' | 'evening' | 'night'
export function dayTime(now = new Date()): DayTime {
  const forced = new URLSearchParams(location.search).get('time') as DayTime | null
  if (forced && ['morning', 'day', 'evening', 'night'].includes(forced)) return forced
  const h = now.getHours()
  if (h >= 5 && h < 11) return 'morning'
  if (h >= 11 && h < 17) return 'day'
  if (h >= 17 && h < 22) return 'evening'
  return 'night'
}

export const greeting: Record<DayTime, string> = {
  morning: 'Доброе утро',
  day: 'Добрый день',
  evening: 'Добрый вечер',
  night: 'Доброй ночи',
}
