import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { useChat } from '../../data/chat'
import { ProfileAvatar } from '../../ui/ProfileAvatar'
import { coverPage } from '../coverage'
import { useBack } from '../back'
import { buzz } from '../haptics'
import { Album, Letter, Notes, Recap, Wish } from './Stories'
import { Particles } from './Particles'
import { useAsset, toys, type Assets, type Gift, type Scene, type Toy } from './model'
import cabin from './cabin.webp'
import room from './room.webp'
import './winter.css'

type Props = {
  gift: Gift; assets?: Assets; storage?: string; preview?: boolean
  onClose: () => void; onDone: () => void; onSeal?: () => void
}
const styleAt = (x: number, y: number) => ({ left: x + '%', top: y + '%' })
const lights = [[50,16.3],[39,25],[60,26],[47,34],[28,42],[55,45],[77,39],[19,53],[51,59],[82,56],[17,65],[36,69],[72,70],[61,22]]
const ease = [.2, .75, .25, 1] as const
const labels = ['Воспоминания', 'В цифрах', 'Из баночки', 'Для тебя', 'Загадай желание', 'Последняя игрушка']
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
    <svg viewBox="0 0 110 105" aria-hidden>
      <defs><clipPath id="ny-heart"><path d="M55 98C49 94 6 65 6 33C6 3 39 -2 55 21C71 -2 104 3 104 33C104 65 61 94 55 98Z" /></clipPath></defs>
      <g clipPath="url(#ny-heart)"><rect width="110" height="105" fill="#ee89a54f" /><rect ref={fill} width="110" y="100" height="106" fill="#ffa1b5" /></g>
      <path d="M55 98C49 94 6 65 6 33C6 3 39 -2 55 21C71 -2 104 3 104 33C104 65 61 94 55 98Z" stroke="#ffd8cd" strokeWidth="2" fill="none" />
      <path d="M17 33q1-12 13-15" stroke="#fff9" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
    Удерживай сердце
  </button>
}

export function Winter({ gift, storage, assets, preview = false, onClose, onDone, onSeal }: Props) {
  const { me, partner, admin } = useChat()
  const [seen, mark] = useState(() => progress(storage))
  const [scene, set] = useState<Scene>(() => seen.length ? 'tree' : 'cabin')
  const [sealed, seal] = useState(!!gift.sealed)
  const [menu, list] = useState(false)
  const [hint, tell] = useState(false)
  const [sound, enable] = useState(false)
  const music = useAsset(gift.music, assets)
  const player = useRef<HTMLAudioElement>(null)
  const focus = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const index = toys.findIndex(t => t[0] === scene)
  const final = scene === 'end' || scene === 'house'
  const inside = scene !== 'cabin' && !final
  const story = index >= 0 && !final
  const locked = seen.length < 5
  const quiet = scene === 'letter' || scene === 'album'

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
    list(false)
    buzz(12)
    tell(id === 'house' && locked)
    if (id !== 'house' || !locked) set(id)
  }
  function complete() {
    const id = toys[index][0]
    if (!seen.includes(id)) mark([...seen, id])
    buzz([12, 45, 16])
    set('tree')
  }

  return createPortal(<MotionConfig reducedMotion="user"><div ref={focus} role="dialog" aria-modal aria-label="Новогодний подарок" className="ny" tabIndex={-1}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); back() } }}>
    <div className="ny-stage">
      <div className="ny-view" style={{ backgroundImage: 'url(' + cabin + ')' }}>
        {!inside && <Particles burst={scene === 'end'} />}
        {!inside && !final && <><div className="ny-glow" /><i className="ny-shooting" /></>}
      </div>
      <motion.div initial={false} animate={{ opacity: inside ? 1 : 0 }} transition={{ duration: reduce ? .1 : .65 }} className="ny-room" style={{ backgroundImage: 'url(' + room + ')' }} aria-hidden={scene !== 'tree'} inert={scene !== 'tree' || menu}>
        {inside && <i className="ny-fire" />}
        {inside && lights.map(([x, y], i) => <i className="ny-spark" key={i} style={{ ...styleAt(x, y), animationDelay: -i * .71 + 's' }} />)}
        {inside && toys.map(([id, name, x, y, color, path], i) => <motion.button key={id}
          aria-label={name} aria-pressed={seen.includes(id)} aria-description={id === 'house' && locked ? 'Откроется после остальных пяти игрушек' : undefined}
          className={'ny-toy' + (seen.includes(id) || (id === 'house' && !locked) ? ' lit' : '') + (id === 'house' && locked ? ' locked' : '')}
          initial={{ opacity: 0, scale: reduce ? 1 : .55 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: reduce ? 0 : .18 + i * .08, duration: .45, ease }}
          style={{ ...styleAt(x, y), '--bauble': color, '--delay': -i * .9 + 's' } as CSSProperties}
          onClick={() => select(id)}>
          <span><svg viewBox="0 0 24 24" aria-hidden><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
        </motion.button>)}
      </motion.div>
      {inside && !reduce && <motion.div className="ny-flash" initial={{ opacity: 0 }} animate={{ opacity: [0, .74, 0] }} transition={{ duration: .8 }} />}
      <AnimatePresence mode="wait">
        {scene === 'cabin' && <motion.div key="outside" className="ny-front" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .5 }}>
          <div className="ny-intro">
            <div className="ny-kicker">Новый год · 2027</div>
            <h1>Ещё один год<br /><em>с тобой</em></h1>
            <p>{gift.greeting || 'Для тебя, ' + (admin ? partner.name : me.name)}</p>
          </div>
          <button className="ny-door" onClick={() => { buzz([12, 40, 20]); set('tree') }}><span className="ny-gold">Открыть дверь <b>→</b></span></button>
        </motion.div>}
        {scene === 'tree' && !menu && <motion.div key="tree" className="ny-front ny-tree" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <h2>{locked ? 'Выбери игрушку' : 'Домик зажёгся'}</h2>
          <button className="ny-picker" onClick={() => { tell(false); list(true) }}>
            <span>{hint ? 'Сначала открой остальные игрушки' : locked ? 'Открыто ' + seen.length + ' из 5' : 'Все игрушки открыты'} <b>⌃</b></span>
            <i>{toys.slice(0, 5).map(([id]) => <i key={id} className={seen.includes(id) ? 'on' : ''} />)}</i>
          </button>
        </motion.div>}
        {(story || menu) && <motion.div className="ny-overlay" key={menu ? 'menu' : scene} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .24 }}>
          <motion.div className="ny-inner" initial={{ y: 20 }} animate={{ y: 0 }} transition={{ ease, duration: .45 }}>
            {menu ? <>
              <h2>На ёлке</h2>
              {toys.map(([id, name]) => <button key={id} className="ny-choice" onClick={() => select(id)} disabled={id === 'house' && locked}>
                {name}<span>{seen.includes(id) ? '✦' : id === 'house' && locked ? 'В финале' : '→'}</span>
              </button>)}
            </> : <>
              <div className="ny-kicker">{labels[index]}</div>
              <h2>{scene === 'stats' ? 'Наш 2026 год' : toys[index][1]}</h2>
              {scene === 'album' && <Album gift={gift} assets={assets} />}
              {scene === 'stats' && <Recap stats={gift.stats} />}
              {scene === 'notes' && <Notes notes={gift.notes} />}
              {scene === 'letter' && <Letter gift={gift} assets={assets} />}
              {scene === 'wish' && <Wish gift={gift} preview={preview} owner={admin && !preview} sealed={sealed || !!gift.sealed} onSeal={() => { seal(true); onSeal?.() }} />}
              <button className="ny-link" onClick={complete}>{scene === 'wish' && (!admin || preview) && !sealed && !gift.wishes && !gift.sealed ? 'Загадаю позже' : 'Вернуться к ёлке'} <b>→</b></button>
            </>}
          </motion.div>
        </motion.div>}
        {final && <motion.div key="final" className="ny-overlay ny-final" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="ny-inner">
            <div className="ny-pair"><ProfileAvatar member={admin ? me : partner} /><ProfileAvatar member={admin ? partner : me} /></div>
            {scene === 'house' ? <>
              <h2>Ты мой домик</h2><p>{gift.finale}</p>
              <Heart finish={() => { buzz([30, 50, 50]); set('end') }} />
            </> : <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1 }}>
              <h2>С Новым<br />2027 годом!</h2><p>Ты мой домик. ♡</p>
              <button className="ny-gold" onClick={onDone}>{preview ? 'Завершить просмотр' : 'В наш дом'}</button>
            </motion.div>}
          </div>
        </motion.div>}
      </AnimatePresence>
      <button className="ny-close" aria-label={story || menu || scene === 'house' ? 'Назад' : 'Закрыть подарок'} onClick={back}>{story || menu || scene === 'house' ? '‹' : '×'}</button>
      {music.src && <><audio ref={player} src={music.src} loop /><button className="ny-sound" aria-label="Музыка" aria-pressed={sound} disabled={quiet} onClick={() => enable(!sound)}>♫</button></>}
    </div>
  </div></MotionConfig>, document.body)
}
