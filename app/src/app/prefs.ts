import { useEffect, useSyncExternalStore } from 'react'

// Личные настройки оформления хранятся на устройстве (DESIGN.md → «Мой экран»).
export type ThemePref = 'system' | 'light' | 'dark'
export type Prefs = { theme: ThemePref; glass: boolean }

const KEY = 'forever.prefs'
const defaults: Prefs = { theme: 'system', glass: false }
let current: Prefs = load()
const listeners = new Set<() => void>()

function load(): Prefs {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return defaults
  }
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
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
    sys.addEventListener('change', apply)
    return () => sys.removeEventListener('change', apply)
  }, [prefs.theme])
  return prefs
}
