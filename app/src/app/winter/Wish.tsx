import { useCue } from './score'
import { memo, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { Constellation } from './Constellation'
import { doneText } from '../finishInput'
import { buzz } from '../haptics'
import { useChat, winterApi } from '../../data/chat'
import type { Gift, WishResult } from './model'
import { oneYearLater } from '../../../server/wish-time.mjs'

const dateLabel = (time: number) => new Date(time).toLocaleDateString('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric',
})

const Night = memo(function Night({ full = false }: { full?: boolean }) {
  return <div className={full ? "ny-night ny-night-full" : "ny-night"} aria-hidden="true">
    <i className="ny-shore" />
    <i className="ny-meteor" />
    {Array.from({ length: 22 }, (_,i) => <i className="ny-stardust" key={i} style={{
      left: (i * 43.1 + 6) % 97 + '%', top: (i*i*3.39 + 5) % 63 + '%', animationDelay: -i*.79+'s',
    }} />)}
  </div>
})

function Gem({ second }: { second: boolean }) {
  const tones = second ? ['#fff8fe','#f6a8c6','#ffe9ef','#ca5d9c'] : ['#ffffed','#ffbd5b','#ffe9ae','#d67639']
  return <svg className={second ? 'ny-gem ny-second' : 'ny-gem'} viewBox="-106 -106 212 212" fill="none">
    <defs>
      <radialGradient id={second ? 'rose-aura' : 'honey-aura'}>
        <stop stopColor="#ffffed" /><stop offset=".18" stopColor={second ? '#ffd0ca' : '#ffe186'} stopOpacity=".88" />
        <stop offset=".42" stopColor={second ? '#ff82b4' : '#ff9638'} stopOpacity=".46" />
        <stop offset="1" stopColor={second ? '#ff549e' : '#ff922e'} stopOpacity="0" />
      </radialGradient>
    </defs>
    <g>
      <circle r="106" fill={second ? 'url(#rose-aura)' : 'url(#honey-aura)'} />
      <circle r="50" stroke="currentColor" strokeDasharray="1 6" strokeLinecap="round" opacity=".62" />
      {Array.from({length:8},(_,i) => <g key={i} transform={'rotate(' + i*45 + ')'}>
        <path d="M0 -79V-47" stroke="currentColor" opacity=".64" />
        <circle cy="-55" r="1.85" fill="#ffffec" />
        <g transform={i%2 ? 'scale(.8 .69)' : undefined}>
          <path fill={tones[0]} d="M0 -46L-8 -14L0 0Z" />
          <path fill={tones[1]} d="M0 -46L8 -14L0 0Z" />
          <path fill={tones[2]} d="M-8 -14L0 0L-14 -7Z" />
          <path fill={tones[3]} d="M8 -14L0 0L14 -7Z" />
          <path stroke="#fffbe0" strokeWidth="1.3" d="M-8 -14L0 -46L8 -14" />
        </g>
      </g>)}
      <circle r="17" fill={second ? 'url(#rose-aura)' : 'url(#honey-aura)'} />
      <path d="M0 -20Q2 -2 17 0Q2 2 0 20Q-2 2 -17 0Q-2 -2 0 -20" fill="#fffef0" />
    </g>
  </svg>
}

const Stars = memo(function Stars({ ready, joined, drawing }: { ready: boolean; joined: boolean; drawing: boolean }) {
  return <>
    {joined && <Constellation drawing={drawing} />}
    <span className="ny-stars" data-lit={ready || joined} aria-hidden="true">
      <Gem second={false} />
      <Gem second />
    </span>
  </>
})

type WishProps = WishResult & {
  gift: Gift; preview: boolean; together?: boolean; owner: boolean
  draft: string; onChange: (text: string) => void
  onComplete: () => void; onReveal?: (result: WishResult) => void
}

export function Wish({ gift, preview, together, owner, wishes, wishesAt, draft, onChange, onReveal, onComplete }: WishProps) {
  const { me, partner } = useChat()
  const authors = owner || preview ? [me.name, partner.name] : [partner.name, me.name]
  const cue = useCue()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const ready = !!draft.trim()
  const reduce = useReducedMotion()
  const [anniversary, choose] = useState(0)
  const submitted = !!(wishes || wishesAt)
  const joined = submitted || !!anniversary
  const [finished, finish] = useState(submitted)
  const drawing = joined && !finished && !reduce
  const heart = useRef<HTMLButtonElement>(null)
  // Measure only at the start and on a real resize. Animate the whole
  // constellation on the compositor instead of resizing the SVG every frame.
  useLayoutEffect(() => {
    const node = heart.current
    const stage = node?.closest<HTMLElement>('.ny-stage')
    if (!drawing || !stage || !node) return
    const fit = () => {
      const w = stage.clientWidth, h = stage.clientHeight
      const rest = Math.min(node.offsetWidth, node.offsetHeight / .6)
      if (!rest) return
      node.style.setProperty('--shift-x', w * .5 - node.offsetLeft + 'px')
      node.style.setProperty('--shift-y', h * .45 - node.offsetTop + 'px')
      node.style.setProperty('--magnify', String(Math.min(w * 1.21, h * 1.32) / rest))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(stage)
    observer.observe(node)
    fit()
    return () => observer.disconnect()
  }, [drawing])
  const field = useRef<HTMLDivElement>(null)
  const typing = !joined && !owner

  // Keep the text and the action in the visible area when a phone keyboard slides up.
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const overlay = field.current?.closest<HTMLElement>('.ny-overlay')
    if (!viewport || !overlay || !typing) return
    const fit = () => {
      if (viewport.scale !== 1 || viewport.height <= 0) return
      const keyboard = viewport.height < window.innerHeight - 100
      overlay.toggleAttribute('data-keyboard', keyboard)
      overlay.style.top = keyboard ? viewport.offsetTop + 'px' : ''
      overlay.style.height = keyboard ? viewport.height + 'px' : ''
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
      overlay.removeAttribute('data-keyboard')
      overlay.style.top = overlay.style.height = ''
      overlay.scrollTop = 0
    }
  }, [typing])

  function join() {
    if (!ready || joined) return
    buzz([15, 50, 25])
    cue('stars')
    choose(oneYearLater(Date.now(), gift.offset))
  }

  async function reveal(defer: boolean) {
    if (drawing || !ready || busy || submitted) return
    wait(true)
    fail('')
    try {
      const wish = draft.trim()
      const result = preview
        ? defer ? { wishesAt: oneYearLater(Date.now(), gift.offset) } : { wishes: [gift.wish || 'Здесь будет твоё желание', wish] }
        : await winterApi<WishResult>(false, { wish, defer })
      onReveal?.(result)
      onChange('')
    } catch (e) { fail((e as Error).message) } finally { wait(false) }
  }
  const stars = <Stars ready={ready} joined={joined} drawing={drawing} />
  return <>
    <div className="ny-wish-scene" data-drawing={drawing}>
      <Night />
      {drawing && <Night full />}
      <header className="ny-story-title"><h2>Две звезды</h2></header>
      {joined ? <button ref={heart} disabled={!drawing && !submitted} className="ny-wish-heart"
        aria-label={drawing ? 'Пропустить анимацию' : submitted ? 'Закрыть желания и вернуться к ёлке' : 'Наше созвездие'}
        onAnimationEnd={e => { if (e.animationName === 'ny-join') finish(true) }}
        onClick={drawing ? () => finish(true) : onComplete}>{stars}</button>
        : <div className="ny-twins">{stars}</div>}
      {drawing && <button className="ny-skip-stars" onClick={() => finish(true)}>Дальше</button>}
    </div>
    {wishes ? <div className="ny-wishes" aria-live="polite">
      {wishes.map((text, i) => <article key={i}>
        <h3>{authors[i]}</h3>
        <p>{text}</p>
      </article>)}
    </div>
      : wishesAt ? <div className="ny-wishes ny-sealed" role="status">
        <article>
          <h3>Наш секрет</h3>
          <p>Откроем желания вместе<br /><time dateTime={new Date(wishesAt).toISOString()}>{dateLabel(wishesAt)}
            {!preview && ' в ' + new Date(wishesAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
          </time></p>
        </article>
        {preview && <small>{together ? 'Год начнём отсчитывать с сохранения подарка в финале.' : 'В предпросмотре желания не сохраняются.'}</small>}
      </div>
      : anniversary ? <div className="ny-wishes ny-wish-choice" inert={drawing} role="group" aria-labelledby="ny-when">
        <h3 id="ny-when">Когда откроем<br />наши желания?</h3>
        <div className="ny-wish-options">
          <button disabled={busy} onClick={() => reveal(false)}>
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M14 3Q15 15 26 16Q15 17 14 29Q13 17 2 16Q13 15 14 3Z M26 2v9m-4.5-4.5h9" /></svg>
            Узнать сейчас
          </button>
          <button disabled={busy} onClick={() => reveal(true)}>
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M14 4A12.6 12.6 0 1 0 28 20A11 11 0 0 1 14 4Z M24 3v10m-5-5h10" /></svg>
            Через год
          </button>
        </div>
        <small>{busy ? 'Сохраняем…' : <>Если решим подождать, оба желания<br />откроются {dateLabel(anniversary)}</>}</small>
        {error && <p role="alert">{error}</p>}
      </div>
      : owner ? <p className="ny-wish-copy">Твоя звезда уже горит.<br />Осталось дождаться второй.</p>
      : <div className="ny-wish-compose" ref={field}>
        <p className="ny-wish-copy">Одна звезда уже хранит моё желание.<br />Загадай своё для второй.</p>
        <label className="ny-wish-field">
          <textarea {...doneText} aria-label="Твоё желание" aria-describedby="ny-wish-info" maxLength={500}
            placeholder="В новом году я хочу…" value={draft} readOnly={busy}
            onChange={e => { onChange(e.target.value); fail('') }} />
          <span aria-hidden="true">{draft.length} / 500</span>
        </label>
        <small id="ny-wish-info">{together ? 'Когда открыть желания, решим вместе. Сохраним их с подарком в финале.' : preview ? 'В предпросмотре желание не сохранится.' : 'Дальше выбери, когда открыть оба желания. После отправки изменить их уже нельзя.'}</small>
        <button className="ny-gold" disabled={!ready} onClick={join}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 2Q10 11 18 12Q10 13 9 22Q8 13 0 12Q8 11 9 2M19 0Q19 5 24 5Q19 6 19 10Q18 6 14 5Q18 5 19 0" /></svg>
          Загадать желание
        </button>
      </div>}
    {(!joined || submitted) && <button className={submitted ? 'ny-gold' : 'ny-link'} onClick={onComplete}>
      {typing ? 'Загадаю позже' : 'Вернуться к ёлке'} <b>→</b>
    </button>}
  </>
}
