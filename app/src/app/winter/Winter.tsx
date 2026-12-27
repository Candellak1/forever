import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { useChat } from '../../data/chat'
import { ProfileAvatar } from '../../ui/ProfileAvatar'
import { coverPage } from '../coverage'
import { useBack } from '../back'
import { buzz } from '../haptics'
import { Album, Letter, Notes, Recap, Wish } from './Stories'
import { Exterior } from './Camera'
import { useAsset, toys, type Assets, type Gift, type Scene, type Toy } from './model'
import room from './room.webp'
import './winter.css'

type Props = {
  gift: Gift; assets?: Assets; storage?: string; preview?: boolean
  onClose: () => void; onDone: () => void; onSeal?: () => void
}
const styleAt = (x: number, y: number) => ({ left: x + '%', top: y + '%' })
const lights = [[50,16.3],[39,25],[60,26],[47,34],[28,42],[55,45],[77,39],[19,53],[51,59],[82,56],[17,65],[36,69],[72,70],[61,22]]
const ease = [.2, .75, .25, 1] as const
const prompts = {
  album: 'Помнишь эти мгновения? Листай, чтобы увидеть их снова.',
  stats: 'За этими цифрами — наши разговоры, улыбки и долгие «ну всё, пока».',
  notes: 'В каждой записке спрятано то, что мне хочется сказать тебе.',
  letter: 'Эти строки я написал только для тебя.',
}
const guidance: Record<Toy, string> = {
  album: 'В розовом шаре с картинкой — наш альбом.',
  stats: 'Бирюзовый шар помнит, сколько мы говорили в этом году.',
  notes: 'В золотом шаре тебя ждут маленькие записки.',
  letter: 'Видишь конверт? Я кое-что написал тебе.',
  wish: 'Осталось загадать желание. Найди звезду на ёлке.',
  house: 'Коснись домика, чтобы заглянуть внутрь.',
}
const storyTitles = { album: 'Наши кадры', stats: 'Наш 2026 год', notes: 'Баночка записок', letter: 'Письмо тебе', wish: 'Две звезды' }

function progress(storage?: string): Toy[] {
  try {
    const saved = storage && localStorage.getItem(storage)
    if (!saved) return []
    const ids = JSON.parse(saved)
    return Array.isArray(ids) ? toys.slice(0, 5).map(t => t[0]).filter(id => ids.includes(id)) : []
  } catch { return [] }
}

function Heart({ finish }: { finish: () => void }) {
  const started = useRef(0)
  const frame = useRef(0)
  const fill = useRef<SVGRectElement>(null)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const stop = () => {
    cancelAnimationFrame(frame.current)
    started.current = 0
    fill.current?.setAttribute('y', '100')
  }
  function hold() {
    if (started.current) return
    started.current = performance.now()
    let beat = 0
    function step(now: number) {
      const t = Math.min(1, (now - started.current) / 1450)
      fill.current?.setAttribute('y', String(100 - t * 100))
      if (t >= beat) { buzz([18, 60, 24]); beat += .38 }
      if (t < 1) frame.current = requestAnimationFrame(step)
      else finish()
    }
    frame.current = requestAnimationFrame(step)
  }
  return <button className="ny-hold" aria-label="Удерживай сердце" onPointerDown={e => {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    hold()
  }} onPointerUp={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()} onClick={e => { if (!e.detail) finish() }}>
    <span className="ny-ripple" aria-hidden />
    <svg viewBox="0 0 110 105" aria-hidden>
      <defs><clipPath id="ny-heart"><path d="M55 98C49 94 6 65 6 33C6 3 39 -2 55 21C71 -2 104 3 104 33C104 65 61 94 55 98Z" /></clipPath></defs>
      <g clipPath="url(#ny-heart)"><rect width="110" height="105" fill="#ee89a54f" /><rect ref={fill} width="110" y="100" height="106" fill="#ffa1b5" /></g>
      <path d="M55 98C49 94 6 65 6 33C6 3 39 -2 55 21C71 -2 104 3 104 33C104 65 61 94 55 98Z" stroke="#ffd8cd" strokeWidth="2" fill="none" />
      <path d="M17 33q1-12 13-15" stroke="#fff9" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  </button>
}

export function Winter({ gift, storage, assets, preview = false, onClose, onDone, onSeal }: Props) {
  const { me, partner, admin } = useChat()
  const [seen, mark] = useState(() => progress(storage))
  const [scene, set] = useState<Scene>(() => seen.length ? 'tree' : 'cabin')
  const [sealed, seal] = useState(!!gift.sealed)
  const [menu, list] = useState(false)
  const [hint, tell] = useState(false)
  const [auto, advance] = useState<'sealed' | 'house' | null>(null)
  const [sound, enable] = useState(false)
  const music = useAsset(gift.music, assets)
  const player = useRef<HTMLAudioElement>(null)
  const focus = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const index = toys.findIndex(t => t[0] === scene)
  const final = scene === 'end' || scene === 'house'
  const entering = scene === 'entry'
  const inside = scene !== 'cabin' && !final
  const story = scene === 'album' || scene === 'stats' || scene === 'notes' || scene === 'letter' || scene === 'wish'
  const suggestion = toys.find(t => !seen.includes(t[0]))?.[0] ?? 'house'
  const target = story ? toys[index] : null
  const roomStyle = {
    backgroundImage: 'url(' + room + ')',
    '--pan-x': target ? (50 - target[2]) * .94 + '%' : '0%',
    '--pan-y': target ? (50 - target[3]) * .94 + '%' : '0%',
  } as CSSProperties
  const locked = seen.length < 5
  const quiet = (scene === 'letter' && !!gift.voice) || (scene === 'album' && gift.album.some(shot => shot.kind === 'video'))

  useLayoutEffect(coverPage, [])
  useLayoutEffect(() => {
    const previous = document.activeElement
    const saved = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const root = document.getElementById('root')
    if (root) root.inert = true
    return () => {
      document.body.style.overflow = saved
      if (root) root.inert = false
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    focus.current?.focus({ preventScroll: true })
    if (!storage) return
    try { localStorage.setItem(storage, JSON.stringify(scene === 'end' ? [] : seen)) } catch { /* optional progress */ }
  }, [storage, seen, scene])
  useEffect(() => {
    const el = player.current
    if (!el) return
    if (sound && !quiet) void el.play().catch(() => enable(false))
    else el.pause()
  }, [sound, quiet])
  // Auto-advance only after an explicit action. Never time a page of personal text.
  const nextBeat = useEffectEvent(() => {
    if (entering) set('tree')
    else if (auto === 'sealed' && scene === 'wish') complete()
    else if (auto === 'house') select('house')
  })
  useEffect(() => {
    if (!entering && (!auto || (auto === 'sealed' && scene !== 'wish'))) return
    const delay = entering ? 1570 : auto === 'sealed' ? 4500 : 2950
    let timer: number
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(nextBeat, delay)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', schedule) }
  }, [auto, entering, scene])

  function back() {
    if (menu) list(false)
    else if (scene === 'tree' || scene === 'cabin' || scene === 'end') onClose()
    else if (story) complete()
    else set('tree')
  }
  useBack(true, onClose)
  useBack(story || scene === 'house', back)
  useBack(menu, () => list(false))
  function select(id: Toy) {
    advance(null)
    list(false)
    buzz(12)
    tell(id === 'house' && locked)
    if (id !== 'house' || !locked) set(id)
  }
  function complete() {
    const id = toys[index][0]
    const fresh = !seen.includes(id)
    if (fresh) mark([...seen, id])
    advance(fresh && seen.length === 4 && !reduce ? 'house' : null)
    buzz([12, 45, 16])
    set('tree')
  }

  return createPortal(<MotionConfig reducedMotion="user"><div ref={focus} role="dialog" aria-modal aria-label="Новогодний подарок" className="ny" tabIndex={-1}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); back() } }}>
    <div className="ny-stage">
      {(!inside || entering) && <Exterior entering={entering} final={final} burst={scene === 'end'} />}
      <div className={'ny-lens' + (entering ? ' arriving' : '') + (story ? ' focusing' : '') + (inside ? ' indoors' : '')}>
        <div className="ny-room" style={roomStyle} aria-hidden={scene !== 'tree' || menu} inert={scene !== 'tree' || menu}>
          {inside && <i className="ny-fire" />}
          {inside && lights.map(([x, y], i) => <i className="ny-spark" key={i} style={{ ...styleAt(x, y), animationDelay: -i * .71 + 's' }} />)}
          {inside && !entering && toys.map(([id, name, x, y, color, path], i) => <motion.button key={id}
            aria-label={name} aria-pressed={seen.includes(id)} aria-description={id === 'house' && locked ? 'Откроется после остальных пяти игрушек' : undefined}
            className={'ny-toy' + (seen.includes(id) || (id === 'house' && !locked) ? ' lit' : '') + (id === 'house' && locked ? ' locked' : '') + (id === suggestion ? ' guide' : '') + (scene === id ? ' chosen' : '')}
            initial={{ opacity: 0, scale: reduce ? 1 : .55 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: reduce || seen.length ? 0 : .06 + i * .11, duration: .42, ease }}
            style={{ ...styleAt(x, y), '--bauble': color, '--delay': -i * .9 + 's' } as CSSProperties}
            onClick={() => select(id)}>
            <span><svg viewBox="0 0 24 24" aria-hidden><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
          </motion.button>)}
        </div>
      </div>
      {entering && <div className="ny-flash" />}
      <AnimatePresence mode="wait">
        {scene === 'cabin' && <motion.div key="outside" className="ny-front" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .5 }}>
          <div className="ny-intro">
            <div className="ny-kicker">Новый год · 2027</div>
            <h1>Ещё один год<br /><em>с тобой</em></h1>
            <p>{gift.greeting || 'Для тебя, ' + (admin ? partner.name : me.name)}</p>
          </div>
          <button className="ny-door" aria-label="Открыть дверь" disabled={entering} onClick={() => { buzz([12, 40, 20]); set(reduce ? 'tree' : 'entry') }}>
            <span className="ny-invite">За этой дверью я спрятал для тебя<br />кое-что особенное.</span><span className="ny-gold">Открыть дверь <b>→</b></span></button>
        </motion.div>}
        {scene === 'tree' && !menu && <motion.div key="tree" className="ny-front ny-tree" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="ny-caption" aria-live="polite">
            <h2>{locked ? seen.length ? 'Что откроем дальше?' : 'Мы дома' : 'Домик зажёгся'}</h2>
            <p>{!locked ? auto === 'house' ? 'А вот и последний сюрприз…' : guidance.house : hint ? 'Домик загорится, когда ты откроешь пять игрушек.' : seen.length ? guidance[suggestion] : 'Выбери один из пяти шаров. В каждом — частичка нашего года.'}</p>
          </div>
          <button className="ny-picker" onClick={() => { advance(null); tell(false); list(true) }}>
            <span>{locked ? 'Открыто ' + seen.length + ' из 5' : 'Все игрушки открыты'} <b>⌃</b></span>
            <i>{toys.slice(0, 5).map(([id]) => <i key={id} className={seen.includes(id) ? 'on' : ''} />)}</i>
          </button>
        </motion.div>}
        {(story || menu) && <motion.div className="ny-overlay" key={menu ? 'menu' : scene} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: .24 } }} transition={{ delay: reduce || menu ? 0 : .32, duration: .38 }}>
          <motion.div className="ny-inner" initial={{ y: 20 }} animate={{ y: 0 }} transition={{ ease, delay: reduce || menu ? 0 : .36, duration: .52 }}>
            {menu ? <>
              <h2>На ёлке</h2>
              {toys.map(([id, name]) => <button key={id} className="ny-choice" onClick={() => select(id)} disabled={id === 'house' && locked}>
                {name}<span>{seen.includes(id) ? '✦' : id === 'house' && locked ? 'В финале' : '→'}</span>
              </button>)}
            </> : <>
              {story && <header className="ny-story-title">
                <h2>{storyTitles[scene]}</h2>
                {scene !== 'wish' && <p>{scene === 'album' && gift.album.length < 2 ? 'Один из тех моментов, которые хочется запомнить.' : prompts[scene]}</p>}
              </header>}
              {scene === 'album' && <Album gift={gift} assets={assets} />}
              {scene === 'stats' && <Recap stats={gift.stats} />}
              {scene === 'notes' && <Notes notes={gift.notes} />}
              {scene === 'letter' && <Letter gift={gift} assets={assets} />}
              {scene === 'wish' && <Wish gift={gift} preview={preview} owner={admin && !preview} sealed={sealed || !!gift.sealed} onSeal={() => { seal(true); onSeal?.(); if (!reduce) advance('sealed') }} />}
              <button className="ny-link" onClick={complete}>{scene === 'wish' && (!admin || preview) && !sealed && !gift.wishes && !gift.sealed ? 'Загадаю позже' : 'Вернуться к ёлке'} <b>→</b></button>
            </>}
          </motion.div>
        </motion.div>}
        {final && <motion.div key="final" className="ny-overlay ny-final" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="ny-inner">
            <div className="ny-pair"><ProfileAvatar member={admin ? me : partner} /><ProfileAvatar member={admin ? partner : me} /></div>
            {scene === 'house' ? <>
              <h2>Ты мой домик</h2><p>{gift.finale}</p>
              <p className="ny-whisper">Удерживай сердце, пока оно не наполнится светом.</p>
              <Heart finish={() => { buzz([30, 50, 50]); set('end') }} />
            </> : <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1 }}>
              <h2>С Новым<br />2027 годом!</h2><p>Ты мой домик. ♡</p>
              <motion.button className="ny-gold" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 1.15 }} onClick={onDone}>{preview ? 'Завершить просмотр' : 'В наш дом'}</motion.button>
            </motion.div>}
          </div>
        </motion.div>}
      </AnimatePresence>
      <button className="ny-close" aria-label={story || menu || scene === 'house' ? 'Назад' : 'Закрыть подарок'} onClick={back}>{story || menu || scene === 'house' ? '‹' : '×'}</button>
      {music.src && <><audio ref={player} src={music.src} loop /><button className="ny-sound" aria-label="Музыка" aria-pressed={sound} disabled={quiet} onClick={() => enable(!sound)}>♫</button></>}
    </div>
  </div></MotionConfig>, document.body)
}
