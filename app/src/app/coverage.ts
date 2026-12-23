import { useIsPresent } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'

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

// Progress follows the media clock. Draw immediately on reveal, including during a swipe.
export function animatePage(draw: () => void) {
  let frame = 0
  const tick = () => {
    frame = requestAnimationFrame(tick)
    draw()
  }
  const stop = observePage(visible => {
    cancelAnimationFrame(frame)
    if (visible) tick()
  })
  return () => {
    stop()
    cancelAnimationFrame(frame)
  }
}

// Keep the background moving throughout both slide transitions. Motion keeps
// the panel mounted during exit, so unmount alone would resume it too late.
export function useOpaqueSlide() {
  const present = useIsPresent()
  const release = useRef<(() => void) | undefined>(undefined)
  useLayoutEffect(() => () => {
    release.current?.()
    release.current = undefined
  }, [present])
  return () => {
    if (present) release.current ??= coverPage()
  }
}
