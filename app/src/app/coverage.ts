// Notify only on transitions. A call may open on top of a photo.
let covers = 0
const listeners = new Set<() => void>()

function notify() {
  document.documentElement.toggleAttribute('data-covered', covers > 0)
  listeners.forEach(update => update())
}

export function coverPage() {
  if (++covers === 1) notify()
  return () => {
    if (--covers === 0) notify()
  }
}

export function observePage(update: (visible: boolean) => void) {
  const change = () => update(!document.hidden && !covers)
  listeners.add(change)
  document.addEventListener('visibilitychange', change)
  change()
  return () => {
    listeners.delete(change)
    document.removeEventListener('visibilitychange', change)
  }
}
