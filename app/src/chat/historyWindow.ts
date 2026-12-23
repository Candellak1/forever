export const BLOCK = 16
export const GROUP = 32

// Two observers per chat. Expand groups before the smaller blocks inside
// reach the original 900px preload margin.
const groups = new WeakMap<Element, IntersectionObserver>()
const blocks = new WeakMap<Element, IntersectionObserver>()
const listeners = new WeakMap<Element, (visible: boolean) => void>()

export function watch(node: HTMLElement, group: boolean, update: (visible: boolean) => void) {
  const root = node.closest('.history')!
  const observers = group ? groups : blocks
  let observer = observers.get(root)
  if (!observer) {
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting)
    }, { root, rootMargin: group ? '2400px 0px' : '900px 0px' })
    observers.set(root, observer)
  }

  // A floating player, viewer or focused control owns the row even offscreen.
  // Recheck on release: scrolling further away won't cross another threshold.
  let pending: MutationObserver | undefined
  function stopWaiting() {
    pending?.disconnect()
    pending = undefined
    node.removeEventListener('focusout', release)
  }
  function release() {
    if (!pending || node.querySelector('[data-keep-row], :focus')) return
    stopWaiting()
    update(false)
  }
  listeners.set(node, visible => {
    stopWaiting()
    if (!visible && node.querySelector('[data-keep-row], :focus')) {
      pending = new MutationObserver(release)
      pending.observe(node, { subtree: true, childList: true, attributeFilter: ['data-keep-row'] })
      node.addEventListener('focusout', release)
    } else update(visible)
  })
  observer.observe(node)
  return () => {
    observer.unobserve(node)
    listeners.delete(node)
    stopWaiting()
  }
}

export type Jump = { block: number; id: string }
export function revealMessage(root: HTMLElement, prefix: number, index: number, id: string) {
  const block = Math.floor((index - prefix) / BLOCK)
  root.querySelector(`[data-group="${Math.floor(block / GROUP)}"]`)
    ?.dispatchEvent(new CustomEvent<Jump>('reveal', { detail: { block, id } }))
}
