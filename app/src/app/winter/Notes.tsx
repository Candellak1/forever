import { useCue } from './score'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { buzz } from '../haptics'
import { Jar } from './Jar'

function Ink({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const area = ref.current!
    const ink = area.firstElementChild as HTMLElement
    // Keep the sheet and the jar stationary even when a note spans several paragraphs.
    let width = 0, height = 0
    function fit(force = false) {
      if (!area.isConnected || (!force && width === area.clientWidth && height === area.clientHeight)) return
      width = area.clientWidth
      height = area.clientHeight
      ink.style.fontSize = ''
      const available = height - 4
      let min = 18, max = Math.floor(parseFloat(getComputedStyle(ink).fontSize))
      if (ink.offsetHeight <= available) return
      while (max > min) {
        const size = Math.ceil((min + max) / 2)
        ink.style.fontSize = size + 'px'
        if (ink.offsetHeight > available) max = size - 1
        else min = size
      }
      ink.style.fontSize = min + 'px'
    }
    fit()
    const observer = new ResizeObserver(() => fit())
    observer.observe(area)
    if (document.fonts.status === 'loading') void document.fonts.ready.then(() => fit(true))
    return () => observer.disconnect()
  }, [text])
  return <span className="ny-note-ink" ref={ref}><span className="ny-slip">{text}</span></span>
}

export function Sprig() {
  return <svg className="ny-sprig" viewBox="0 0 96 70" fill="none" aria-hidden="true">
    <g strokeLinecap="round" stroke="#7b6e43" strokeWidth="1.5">
      <path d="M12 60Q24 15 85 11M24 37Q37 18 42 3M43 23Q63 21 80 29" />
      {Array.from({ length: 10 }, (_,i) =>
        <g key={i} transform={`translate(${15+i*4} ${51-i*5+i*i*.17}) rotate(${-57+i*4})`} stroke={i%2 ? '#64714b' : '#848554'}>
          <path d="M0 0Q5 -7 18 -10M0 0Q10 1 17 10M0 0L17 -4M0 0L16 5" />
        </g>)}
    </g>
    {[[41,32],[50,29],[48,39]].map(([x,y]) => <g key={x}>
      <circle cx={x} cy={y} r="5" fill="#ad3541" /><circle cx={x-1.6} cy={y-1.7} r="1.5" fill="#ffb797" />
    </g>)}
    <path d="M65 39L67 45L72 47L67 48L65 54L64 48L59 47L64 45Z" fill="#c2893e" />
  </svg>
}

export function Notes({ notes, onComplete }: { notes: string[]; onComplete: () => void }) {
  const cue = useCue()
  const [page, set] = useState({ index: 0, opening: true })
  const { index, opening } = page
  const start = useRef<[number,number] | null>(null)
  const last = index === notes.length - 1
  function go(to: number) {
    if (to < 0 || !notes.length) return
    if (to >= notes.length) return onComplete()
    buzz(10)
    cue('jar')
    set({ index: to, opening: false })
  }
  const next = () => go(index + 1)
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
      if (e.key === 'ArrowLeft') go(index - 1)
      if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!notes.length) return <>
    <p>Добавь несколько записок в редакторе.</p>
    <button className="ny-link" onClick={onComplete}>Вернуться к ёлке <b>→</b></button>
  </>
  return <>
    <span className="ny-dust" aria-hidden="true">
      {Array.from({ length: 36 }, (_,i) => <i key={i} style={{ left: (i * 43.3) % 100 + '%', top: (i * i * 6.7) % 100 + '%', animationDelay: -i*.93 + 's' }} />)}
    </span>
    <button className="ny-note" data-opening={opening} onClick={next} aria-live="polite" aria-atomic="true"
      onTouchStart={e => {
        const t = e.touches[0]
        start.current = e.touches.length === 1 ? [t.clientX,t.clientY] : null
      }}
      onTouchEnd={e => {
        if (!start.current) return
        const [x,y] = start.current
        start.current = null
        const dx = e.changedTouches[0].clientX - x
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - y) * 1.4) go(index + (dx > 0 ? -1 : 1))
      }}>
      <span className="ny-stationery" key={index}>
        <Sprig />
        <span className="ny-folio">{index + 1} из {notes.length}</span>
        <Ink text={notes[index]} />
        <svg className="ny-flourish" viewBox="0 0 150 26" fill="none" aria-hidden="true">
          <path d="M4 13Q41 14 57 11M94 14Q118 11 146 13" stroke="#bd894c" />
          <path d="M80 23C45 5 74 -5 75 10C83 -5 101 4 70 23" stroke="#b23a4a" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      <span className="ny-sr">{last ? 'К ёлке' : 'Дальше'}</span>
    </button>
    <button className="ny-jar" onClick={next} aria-label={last ? 'Закончить чтение и вернуться к ёлке' : 'Достать записку'}>
      <Jar remaining={notes.length - index - 1} key={index} />
    </button>
    <div className="ny-note-actions">
      {index > 0 && <button className="ny-previous" aria-label="Предыдущая записка" onClick={() => go(index - 1)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 12H5M12 5L5 12L12 19" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>}
      <button className="ny-gold" onClick={next}>{last ? 'Вернуться к ёлке' : 'Ещё одну'} <b>→</b></button>
    </div>
    {!last ? <button className="ny-link" onClick={onComplete}>Вернуться к ёлке <b>→</b></button>
      : notes.length > 1 && <button className="ny-link" onClick={() => go(0)}>Сначала</button>}
  </>
}
