import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BLOCK, GROUP, watch, type Jump } from './historyWindow'

const ESTIMATE = BLOCK * 58

type HistoryProps = {
  prefix: number
  length: number
  voice: number
  nextVoice: number
  observe: (group: HTMLElement) => () => void
  children: (start: number, end: number) => ReactNode
}

// Align both levels to the first visible batch, including negative group
// indices, so prepending older history does not remount an active player.
export function History({ prefix, length, ...props }: HistoryProps) {
  if (!length) return null
  const first = -Math.ceil(prefix / BLOCK)
  const end = Math.ceil((length - prefix) / BLOCK)
  const from = Math.floor(first / GROUP)
  return Array.from({ length: Math.ceil(end / GROUP) - from }, (_, index) => {
    const group = from + index
    return <HistoryGroup key={group} group={group} first={Math.max(first, group * GROUP)}
      end={Math.min(end, (group + 1) * GROUP)} prefix={prefix} length={length} {...props} />
  })
}

function HistoryGroup({ group, first, end, prefix, length, voice, nextVoice, observe, children }:
  HistoryProps & { group: number; first: number; end: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [heights, setHeights] = useState<number[]>([])
  const [jump, setJump] = useState<Jump>()
  const keep = (start: number, stop: number) => stop >= length ||
    (voice >= start && voice < stop) || (nextVoice >= start && nextVoice < stop)
  const expanded = near || Boolean(jump) || keep(Math.max(0, prefix + first * BLOCK), prefix + end * BLOCK)
  useLayoutEffect(() => {
    const node = ref.current!
    const reveal = (event: Event) => setJump((event as CustomEvent<Jump>).detail)
    node.addEventListener('reveal', reveal)
    const stop = watch(node, true, visible => {
      if (!visible && node.childElementCount) {
        setHeights(Array.from(node.children, child => child.getBoundingClientRect().height))
      }
      setNear(visible)
    })
    return () => {
      node.removeEventListener('reveal', reveal)
      stop()
    }
  }, [])

  useLayoutEffect(() => {
    if (expanded) return observe(ref.current!)
  }, [expanded, first, end, observe])

  useLayoutEffect(() => {
    if (!jump) return
    const row = document.getElementById('m-' + jump.id)
    if (row) {
      row.scrollIntoView({ block: 'center', behavior: 'instant' })
      const root = ref.current!.parentElement!
      root.scrollTop += 100
      row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    const frame = requestAnimationFrame(() => {
      setNear(true)
      setJump(undefined)
    })
    return () => cancelAnimationFrame(frame)
  }, [jump])

  const count = end - first
  const height = heights.length === count ? heights.reduce((sum, h) => sum + h, 0) : count * ESTIMATE
  return <div ref={ref} data-group={group} style={{ flex: 'none', height: expanded ? undefined : height }}>
    {expanded && Array.from({ length: count }, (_, index) => {
      const block = first + index
      const start = Math.max(0, prefix + block * BLOCK)
      const stop = prefix + (block + 1) * BLOCK
      return <HistoryBlock key={block} start={start} estimate={heights[index] ?? ESTIMATE}
        tail={keep(start, stop)} reveal={jump?.block === block}>
        {() => children(start, stop)}
      </HistoryBlock>
    })}
  </div>
}

function HistoryBlock({ start, tail, estimate, reveal, children }: {
  start: number; tail: boolean; estimate: number; reveal: boolean; children: () => ReactNode
}) {
  const block = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(tail)
  const [height, setHeight] = useState(estimate)
  const mounted = tail || near || reveal

  useLayoutEffect(() => {
    const node = block.current!
    return watch(node, false, visible => {
      if (!visible && node.childElementCount) setHeight(node.getBoundingClientRect().height)
      setNear(visible)
    })
  }, [])
  useLayoutEffect(() => {
    if (!reveal) return
    const frame = requestAnimationFrame(() => setNear(true))
    return () => cancelAnimationFrame(frame)
  }, [reveal])

  return <div ref={block} data-start={start} style={{ flex: 'none', display: 'flex', flexDirection: 'column', height: mounted ? undefined : height }}>
    {mounted && children()}
  </div>
}
