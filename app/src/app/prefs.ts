import { useEffect, useSyncExternalStore } from 'react'

// Личные настройки оформления хранятся на устройстве (DESIGN.md → «Мой экран»).
export type ThemePref = 'system' | 'light' | 'dark'
// live — «Живой фон»: небо, сезонные частицы и плавное движение фона. Выключение делает фон статичным.
// effects — эффекты на слова в чате («люблю» — сердечки, «с Новым годом» — салют).
// heard — сообщать собеседнику, что его голосовое прослушано.
export type Prefs = { theme: ThemePref; glass: boolean; live: boolean; effects: boolean; heard: boolean }

const KEY = 'forever.prefs'
// Жидкое стекло — основной стиль, его можно выключить в настройках.
// v2: раньше стекло было выключено по умолчанию, поэтому старые сохранённые настройки включают его один раз.
// v3: эффекты на слова стали выключены по умолчанию.
const VERSION = 3
const defaults: Prefs = { theme: 'system', glass: true, live: true, effects: false, heard: true }
let current: Prefs = load()
const listeners = new Set<() => void>()

function load(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if ((saved.v ?? 0) < 2) delete saved.glass
    if ((saved.v ?? 0) < 3) delete saved.effects
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...current, v: VERSION }))
  } catch {
    /* настройки останутся до перезагрузки */
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePrefs() {
  const prefs = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    const root = document.documentElement
    const sys = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      root.dataset.theme = prefs.theme === 'system' ? (sys.matches ? 'dark' : 'light') : prefs.theme
    }
    apply()
    root.dataset.live = prefs.live ? 'on' : 'off'
    sys.addEventListener('change', apply)
    return () => sys.removeEventListener('change', apply)
  }, [prefs.theme, prefs.live])
  return prefs
}

// Текущая тема после разрешения «Авто» — чтобы canvas-фоны перерисовывались при смене темы.
function subscribeTheme(l: () => void) {
  const obs = new MutationObserver(l)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => obs.disconnect()
}
export function useTheme() {
  return useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme ?? 'light')
}

export const currentPrefs = () => current
