import { currentPrefs } from './prefs'

// В WebKit тактильный отклик даёт само нажатие на системный переключатель.
export const nativeSwitch = typeof navigator.vibrate !== 'function' &&
  navigator.maxTouchPoints > 0 && 'switch' in HTMLInputElement.prototype

export function buzz(pattern: number | number[]) {
  if (pattern !== 0 && (!currentPrefs().haptics || document.hidden)) return
  try { navigator.vibrate?.(pattern) } catch { /* системный отклик недоступен */ }
}
