import { useCue } from './score'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { buzz } from '../haptics'
import { Envelope, LetterLights, PaperHeart } from './Envelope'
import { Sprig } from './Notes'
import { Voice } from './Stories'
import type { Assets, Gift } from './model'

// Measure in the actual typeface. Keep the original offsets so a resize can
// preserve the reader's place, including when a page ends mid-paragraph.
function paginate(area: HTMLElement, text: string) {
  const sample = area.querySelector<HTMLElement>('.ny-measure')!
  const copy = sample.firstElementChild!
  const signature = (sample.lastElementChild as HTMLElement).offsetHeight
  const height = area.clientHeight - 2
  const pages = [0]
  let start = 0
  while (start < text.length) {
    // Lay out the remaining text once. Moving the range endpoint reads
    // existing line boxes without rewriting and reflowing the entire page.
    copy.textContent = text.slice(start)
    if (copy.clientHeight + signature <= height) break
    let low = start, high = text.length
    if (copy.clientHeight <= height) low = high
    else {
      const node = copy.firstChild!
      const range = document.createRange()
      const box = area.getBoundingClientRect()
      const bottom = box.bottom - 2 * box.height / area.clientHeight
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        range.setStart(node, mid - start - 1)
        range.setEnd(node, mid - start)
        if (range.getBoundingClientRect().bottom <= bottom) low = mid
        else high = mid - 1
      }
    }
    const candidate = text.slice(start, low)
    // Prefer a complete paragraph or sentence. Keep a few words with the signature.
    const limit = low === text.length ? Math.floor(candidate.length * .72) : candidate.length
    const part = candidate.slice(0, limit)
    const paragraph = part.lastIndexOf('\n')
    const stop = part.search(/[.!?…][»”)]?\s+[^.!?…]*$/u)
    const word = part.search(/\s+\S*$/u)
    let cut = paragraph > limit * .62 ? paragraph : stop > limit * .68
      ? stop + part.slice(stop).search(/\s/u) : word
    if (cut < 1) {
      cut = part.length
      if (/[\uD800-\uDBFF]$/.test(part)) cut--
    }
    if (!cut) break
    start += cut
    while (start < text.length && /\s/.test(text[start])) start++
    if (start < text.length) pages.push(start)
  }
  copy.textContent = ''
  return pages
}

type LetterProps = {
  gift: Gift; assets?: Assets; onPlaying: (active: boolean) => void; onComplete: () => void
}

function Folio({ gift, assets, onPlaying, onComplete }: LetterProps) {
  const text = gift.letter || 'Здесь будет твоё письмо.'
  const signature = gift.signature || '♡'
  const stack = useRef<HTMLDivElement>(null)
  const cue = useCue()
  const [pages, setPages] = useState([0])
  const [offset, setOffset] = useState(0)
  const reduce = useReducedMotion()
  const [turn, setTurn] = useState<{ from: number; reverse: boolean } | null>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const lastSwipe = useRef(-Infinity)
  const current = pages.findLastIndex(start => start <= offset)
  const last = current === pages.length - 1
  const action = last ? 'Вернуться к ёлке' : 'Дальше'

  useLayoutEffect(() => {
    const node = stack.current!
    let width = 0, height = 0, alive = true
    function layout(force = false) {
      if (!alive || !node.isConnected) return
      const area = node.querySelector<HTMLElement>('.ny-letter-body')!
      if (!area.clientHeight || (!force && width === area.clientWidth && height === area.clientHeight)) return
      width = area.clientWidth
      height = area.clientHeight
      setPages(paginate(area, text))
    }
    layout()
    const observer = new ResizeObserver(() => layout())
    observer.observe(node)
    if (document.fonts.status === 'loading') void document.fonts.ready.then(() => layout(true))
    return () => { alive = false; observer.disconnect() }
  }, [text, signature])

  function go(index: number) {
    if (index < 0 || current === index) return
    if (index >= pages.length) return onComplete()
    buzz(10)
    cue('paper')
    if (!reduce) setTurn({ from: current, reverse: index < current })
    setOffset(pages[index])
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
      if (e.key === 'ArrowLeft') go(current - 1)
      if (e.key === 'ArrowRight' && !last) go(current + 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function sheet(index: number) {
    return <>
      <Sprig />
      <div className="ny-mail-number" aria-live="polite">{index + 1} из {pages.length}</div>
      <div className="ny-letter-body">
        <div className="ny-measure" aria-hidden="true"><div /><div className="ny-sign-size">{signature}</div></div>
        <div className="ny-page-ink">
          <p>{text.slice(pages[index], pages[index + 1]).trim()}</p>
          {index === pages.length - 1 && <span className="ny-signature">{signature}</span>}
        </div>
      </div>
      <div className="ny-mail-heart" aria-hidden="true"><PaperHeart /></div>
    </>
  }

  return <section className="ny-mail" aria-label="Письмо тебе">
    <h2>Письмо тебе</h2>
    <div className="ny-stack-paper" ref={stack}>
      <article key={pages[current]} className="ny-paper"
        onClick={() => {
          if (performance.now() - lastSwipe.current > 350 && !window.getSelection()?.toString()) go(current + 1)
        }}
        onTouchStart={e => {
          const t = e.touches[0]
          drag.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
        }}
        onTouchEnd={e => {
          const from = drag.current
          drag.current = null
          if (!from) return
          const dx = e.changedTouches[0].clientX - from.x
          const dy = e.changedTouches[0].clientY - from.y
          if (Math.hypot(dx, dy) > 10) lastSwipe.current = performance.now()
          if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.4) && (dx > 0 || !last)) go(current + (dx > 0 ? -1 : 1))
        }}>
        {sheet(current)}
      </article>
      {turn && !reduce && turn.from < pages.length && <div key={'turn-' + turn.from}
        className={'ny-lifted' + (turn.reverse ? ' reverse' : '')} aria-hidden="true"
        onAnimationEnd={e => { if (e.target === e.currentTarget) setTurn(null) }}>
        {sheet(turn.from)}
      </div>}
    </div>
    {gift.voice && <Voice id={gift.voice} assets={assets} onPlaying={onPlaying} />}
    <div className="ny-leaf-nav">
      {current > 0 && <button className="ny-prev" aria-label="Предыдущая страница" onClick={() => go(current - 1)}>←</button>}
      <button className="ny-gold" aria-label={action} onClick={() => go(current + 1)}>{action} <b aria-hidden="true">→</b></button>
      {last && current > 0 && <button className="ny-link" onClick={() => go(0)}>Сначала</button>}
    </div>
  </section>
}

export function Letter(props: LetterProps) {
  const cue = useCue()
  const [phase, setPhase] = useState<'sealed' | 'opening' | 'reading'>('sealed')
  const reduce = useReducedMotion()
  useEffect(() => {
    if (phase !== 'opening') return
    const timer = window.setTimeout(() => setPhase('reading'), reduce ? 0 : 1190)
    return () => window.clearTimeout(timer)
  }, [phase, reduce])
  return <>
    <LetterLights />
    {phase === 'reading' ? <Folio {...props} /> :
      <Envelope opening={phase === 'opening'} onOpen={() => {
        if (phase !== 'sealed') return
        buzz([18, 30, 12])
        cue('paper')
        setPhase(reduce ? 'reading' : 'opening')
      }} />}
  </>
}
