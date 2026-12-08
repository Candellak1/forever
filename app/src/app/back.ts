import { useEffect, useRef } from 'react'

// Системная кнопка «Назад» (Android, жест на iPhone) закрывает верхний открытый уровень:
// шторку, просмотр, экран настроек, чат — и только на главном экране выходит из приложения.
//
// Пока открыт хотя бы один уровень, в истории браузера лежит одна «страховочная» запись.
// «Назад» снимает её: закрываем верхний уровень и, если остались другие, ставим запись снова.
// Если уровней нет — «Назад» работает как обычно и выходит из приложения.

type Entry = { id: number; close: () => void }
const stack: Entry[] = []
let seq = 0
let armed = false

function arm() {
  if (armed || !stack.length) return
  history.pushState({ foreverBack: true }, '')
  armed = true
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (!armed) return
    armed = false
    const top = stack.pop()
    if (top) top.close()
    else history.back()
    // Закрытие могло открыть или оставить другие уровни — ставим запись заново.
    queueMicrotask(arm)
  })
}

export function useBack(open: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!open) return
    const id = ++seq
    stack.push({ id, close: () => latest.current() })
    arm()
    return () => {
      const i = stack.findIndex((e) => e.id === id)
      if (i >= 0) stack.splice(i, 1)
    }
  }, [open])
}
