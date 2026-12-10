const relativeTime = new Intl.RelativeTimeFormat('ru-RU', { numeric: 'always' })
const clockTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

export const time = (at: number) => clockTime.format(at)

export function dayLabel(at: number, now = Date.now()) {
  const date = new Date(at)
  const today = new Date(now)
  const yesterday = new Date(now)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Сегодня'
  if (date.toDateString() === yesterday.toDateString()) return 'Вчера'
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  })
}

export function lastSeenLabel(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'был в сети только что'
  if (minutes < 60) return 'был в сети ' + relativeTime.format(-minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours === 1) return 'был в сети час назад'
  if (hours < 6) return 'был в сети ' + relativeTime.format(-hours, 'hour')
  return `был в сети ${dayLabel(at, now).toLocaleLowerCase('ru-RU')} в ${time(at)}`
}

export function callDuration(seconds: number) {
  const part = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return (hours ? part(hours) + ':' : '') + part(minutes) + ':' + part(seconds % 60)
}
