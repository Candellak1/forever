import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// Keep measured space in the scroll track. A player with a floating bar or a
// fullscreen viewer owns its row even while the user scrolls past it.
export function HistoryBlock({ start, tail, estimate, children }: {
  start: number; tail: boolean; estimate: number; children: () => ReactNode
}) {
  const block = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(tail)
  const [height, setHeight] = useState(estimate)
  const [target, setTarget] = useState('')
  const mounted = tail || near || Boolean(target)

  useLayoutEffect(() => {
    const node = block.current!
    const root = node.parentElement!
    const jump = (event: Event) => setTarget((event as CustomEvent<string>).detail)
    node.addEventListener('reveal', jump)
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNear(true)
      else if (!node.querySelector('[data-keep-row], :focus')) {
        if (node.childElementCount) setHeight(node.getBoundingClientRect().height)
        setNear(false)
      }
    }, { root, rootMargin: '900px 0px' })
    observer.observe(node)
    return () => {
      node.removeEventListener('reveal', jump)
      observer.disconnect()
    }
  }, [])

  useLayoutEffect(() => {
    if (!target) return
    const row = document.getElementById('m-' + target)
    if (row) {
      row.scrollIntoView({ block: 'center', behavior: 'instant' })
      const root = block.current!.parentElement!
      root.scrollTop += 100
      row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    const frame = requestAnimationFrame(() => {
      setNear(true)
      setTarget('')
    })
    return () => cancelAnimationFrame(frame)
  }, [target])

  return <div ref={block} data-start={start} style={{ flex: 'none', display: 'flex', flexDirection: 'column', height: mounted ? undefined : height }}>
    {mounted && children()}
  </div>
}
