import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { useChat } from '../../data/chat'
import { ProfileAvatar } from '../../ui/ProfileAvatar'
import { LOOP_PATH } from '../../brand/Brand'
import { coverPage } from '../coverage'
import { useBack } from '../back'
import { buzz } from '../haptics'
import { Album } from './Album'
import { Year } from './Year'
import { Notes } from './Notes'
import { Letter } from './Letter'
import { Wish } from './Wish'
import { Exterior, Signature } from './Camera'
import { Lights } from './Lights'
import { useAlbumBuffer, useScreenAwake } from './viewing'
import { useAsset, toys, type Assets, type Gift, type Scene, type Toy, type WishResult } from './model'
import './winter.css'
import './album.css'
import './notes.css'
import './wish.css'
import './letter.css'
import './finale.css'
import { SoundCue, useCue, useScore } from './score'

const sceneStyles = { album: 'ny-overlay ny-album', stats: 'ny-overlay ny-year', notes: 'ny-overlay ny-notes', wish: 'ny-overlay ny-wish', letter: 'ny-overlay ny-letter' }
export type WinterPreview = boolean | 'house' | keyof typeof sceneStyles

type Props = {
  gift: Gift; assets?: Assets; storage?: string; preview?: WinterPreview
  onArchive?: (reply?: string, defer?: boolean) => Promise<void>
  onClose: () => void; onDone: () => void; onReveal?: (result: WishResult) => void
}
const styleAt = (x: number, y: number) => ({ left: x + '%', top: y + '%' })
const ease = [.2, .75, .25, 1] as const
const prompts = {
  album: 'Помнишь эти мгновения? Листай, чтобы увидеть их снова.',
}
const guidance: Record<Toy, string> = {
  album: 'В розовом шаре с картинкой — наш альбом.',
  stats: 'В бирюзовом шаре со снежинкой спрятана наша история.',
  notes: 'В золотом шаре тебя ждут маленькие записки.',
  letter: 'Видишь конверт? Я кое-что написал тебе.',
  wish: 'Осталось загадать желание. Найди звезду на ёлке.',
  house: 'Коснись домика, чтобы заглянуть внутрь.',
}
const storyTitles = { album: 'Наши кадры', stats: 'Наш 2026 год', notes: 'Баночка записок' }

function progress(storage?: string): Toy[] {
  try {
    const saved = storage && localStorage.getItem(storage)
    if (!saved) return []
    const ids = JSON.parse(saved)
    if (!Array.isArray(ids)) return []
    const opened = toys.map(t => t[0]).filter(id => ids.includes(id))
    return opened.length === toys.length ? opened : opened.filter(id => id !== 'house')
  } catch { return [] }
}

function Declaration({ text }: { text: string }) {
  // Both the emoji and the mathematical symbol use the same path as the fireworks.
  return <p className="ny-declaration">{text.split(/([♾∞][\uFE0E\uFE0F]?)/u).map((part, i, parts) =>
    i % 2 ? <svg key={i} role="img" aria-label="Бесконечность" viewBox="4 18 152 74">
      <path d={LOOP_PATH} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" />
    </svg> : i < parts.length - 1 ? part.replace(/ $/, '\u00a0') : part
  )}</p>
}

function Heart({ finish }: { finish: () => void }) {
  const cue = useCue()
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
    cue('pulse')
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
      <defs><linearGradient id="ny-heart-light" x2="0" y2="1">
        <stop stopColor="#fff8b6" /><stop offset=".33" stopColor="#ffba68" /><stop offset="1" stopColor="#ef4b70" />
      </linearGradient><clipPath id="ny-heart"><path d="M55 98C49 94 6 65 6 33C6 3 39 -2 55 21C71 -2 104 3 104 33C104 65 61 94 55 98Z" /></clipPath></defs>
      <g clipPath="url(#ny-heart)"><rect width="110" height="105" fill="#ee89a54f" /><rect ref={fill} width="110" y="100" height="106" fill="url(#ny-heart-light)" /></g>
      <path d="M55 98C49 94 6 65 6 33C6 3 39 -2 55 21C71 -2 104 3 104 33C104 65 61 94 55 98Z" stroke="#ffd8cd" strokeWidth="2" fill="none" />
      <path d="M17 33q1-12 13-15" stroke="#fff9" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  </button>
}

export function Winter({ gift, storage, assets, preview = false, onClose, onDone, onReveal, onArchive }: Props) {
  const { me, partner, admin } = useChat()
  const [seen, mark] = useState(() => progress(storage))
  const [scene, set] = useState<Scene>(() => typeof preview === 'string' ? preview : seen.length ? 'tree' : 'cabin')
  const [previewWishes, setPreviewWishes] = useState<WishResult & { reply: string }>()
  const [wishDraft, writeWish] = useState('')
  const result = preview ? previewWishes : gift
  const [menu, list] = useState(false)
  const [hint, tell] = useState(false)
  const [narrating, setNarrating] = useState(false)
  const [filmSound, setFilmSound] = useState(false)
  const [exitCheck, askExit] = useState(false)
  const [saving, wait] = useState(false)
  const [archiveError, fail] = useState('')
  async function finish() {
    if (!onArchive) return onDone()
    if (saving) return
    wait(true)
    fail('')
    try { await onArchive(previewWishes?.reply, !!previewWishes?.wishesAt) }
    catch (e) { fail((e as Error).message); wait(false) }
  }
  const music = useAsset(gift.music, assets)
  const player = useRef<HTMLAudioElement>(null)
  const focus = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const index = toys.findIndex(t => t[0] === scene)
  const final = scene === 'end' || scene === 'house'
  const entering = scene === 'entry'
  const inside = scene !== 'cabin' && !final
  const story = scene === 'album' || scene === 'stats' || scene === 'notes' || scene === 'letter' || scene === 'wish'
  const titleBreak = gift.albumTitle?.indexOf('. ') ?? -1
  const suggestion = toys.find(([id]) => id !== 'house' && !seen.includes(id))?.[0]
  const target = story ? toys[index] : null
  const roomStyle = {
    '--pan-x': target ? (50 - target[2]) * .94 + '%' : '0%',
    '--pan-y': target ? (50 - target[3]) * .94 + '%' : '0%',
  } as CSSProperties
  const locked = !!suggestion
  const quiet = (scene === 'letter' && narrating) || (scene === 'album' && filmSound)

  const { buffer, warm } = useAlbumBuffer(gift, assets, scene === 'cabin' || scene === 'tree')
  useScreenAwake(scene !== 'cabin' && scene !== 'end' && !exitCheck)
  const { sound, enable, cue, start, active } = useScore(scene, quiet, !!gift.music)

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
    if (!active || !sound) { el.pause(); return }
    let stopped = false, frame = 0
    if (!quiet) void el.play().catch(() => { if (!stopped) enable(false) })
    const start = performance.now(), volume = el.volume
    const fade = (t: number) => {
      const fraction = Math.min(1, Math.max(0, (t - start) / 360))
      el.volume = volume + ((quiet ? 0 : 1) - volume) * fraction
      if (fraction < 1) frame = requestAnimationFrame(fade)
      else if (quiet) el.pause()
    }
    frame = requestAnimationFrame(fade)
    return () => { stopped = true; cancelAnimationFrame(frame) }
  }, [sound, quiet, active, music.src, enable])
  // The door animation ends at the tree. Every toy, including the finale,
  // waits for a deliberate tap.
  useEffect(() => {
    if (!entering) return
    let timer: number
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden) timer = window.setTimeout(() => set('tree'), 2040)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', schedule) }
  }, [entering])

  function back() {
    if (saving) return
    if (onArchive && !menu && (scene === 'tree' || scene === 'cabin' || scene === 'end')) {
      askExit(!exitCheck)
      return
    }
    if (menu) list(false)
    else if (scene === 'tree' || scene === 'cabin' || scene === 'end') onClose()
    else if (story) complete()
    else set('tree')
  }
  useBack(!exitCheck, back)
  useBack(exitCheck, () => askExit(false))
  useBack(story || scene === 'house', back)
  useBack(menu, () => list(false))
  function select(id: Toy) {
    list(false)
    buzz(12)
    if (id === 'house' && locked && !hint) cue('bell')
    tell(id === 'house' && locked)
    if (id === 'house') {
      if (locked) return
      if (!seen.includes(id)) mark([...seen, id])
    }
    set(id)
  }
  function complete() {
    const id = toys[index][0]
    if (!seen.includes(id)) mark([...seen, id])
    if (id === 'album') warm(gift.album[0])
    buzz([12, 45, 16])
    set('tree')
  }

  const controls = <>
      <button className="ny-close" aria-label={story || menu || scene === 'house' ? 'Назад' : 'Закрыть подарок'} onClick={back}>{story || menu || scene === 'house' ? '‹' : '×'}</button>
      <button className="ny-sound" aria-label="Музыка" aria-pressed={sound} disabled={quiet} onClick={() => { if (!sound) start(); enable(!sound) }}>
        <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round">
          <path d="M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4" />
          {!sound && <path d="M3 3l18 18" />}
        </svg>
      </button>
  </>

  return createPortal(<SoundCue.Provider value={cue}><MotionConfig reducedMotion="user"><div ref={focus} role="dialog" aria-modal aria-label="Новогодний подарок" className="ny" tabIndex={-1}
    onPointerDownCapture={e => { if (scene === 'house' && sound && (e.target as Element).closest('.ny-hold')) start() }}
    onClickCapture={e => {
      if (sound && !(e.target as Element).closest('.ny-sound,.ny-close')) start()
    }}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (!document.fullscreenElement) back() } }}>
    <div className="ny-stage" data-scene={scene} inert={exitCheck}>
      {(!inside || entering) && <Exterior entering={entering} final={final} burst={scene === 'end'} />}
      <div className={'ny-lens' + (entering ? ' arriving' : '') + (story ? ' focusing' : scene === 'house' ? ' to-house' : '') + (menu ? ' menu-open' : '') + (inside ? ' indoors' : '')}>
        <div className="ny-room" style={roomStyle} aria-hidden={scene !== 'tree' || menu} inert={scene !== 'tree' || menu}>
          {inside && <i className="ny-fire" />}
          {inside && <Lights tree paused={story || menu} />}
          {inside && !entering && toys.map(([id, name, x, y, color, path], i) => <motion.button key={id}
            aria-label={name} aria-pressed={seen.includes(id)} aria-description={id === 'house' && locked ? 'Откроется после остальных пяти игрушек' : undefined}
            className={'ny-toy' + (seen.includes(id) ? ' lit' : '') + (id === 'house' && locked ? ' locked' : '') + (id === suggestion ? ' guide' : '') + (scene === id ? ' chosen' : '')}
            initial={{ opacity: 0, y: reduce ? 0 : -14, scale: reduce ? 1 : .82 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: reduce || seen.length ? 0 : i * .105, duration: reduce ? 0 : .62, ease }}
            style={{ ...styleAt(x, y), '--bauble': color, '--delay': -i * .9 + 's' } as CSSProperties}
            onClick={() => select(id)}>
            <span aria-hidden>
              <i className="ny-filigree" />
              <svg viewBox="0 0 24 24"><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <i className="ny-reflection" />
            </span>
          </motion.button>)}
        </div>
      </div>
      {entering && <div className="ny-flash" />}
      <AnimatePresence mode="wait">
        {scene === 'cabin' && <motion.div key="outside" className="ny-front" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .5 }}>
          <Signature />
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
            <h2>{locked ? seen.length ? 'Что откроем дальше?' : 'Мы дома' : seen.includes('house') ? 'Мы дома' : 'Последний сюрприз'}</h2>
            <p>{!suggestion ? guidance.house : hint ? 'Сначала открой все пять шаров, а потом коснись домика.' : seen.length ? guidance[suggestion] : 'Выбери один из пяти шаров. В каждом — частичка нашего года.'}</p>
          </div>
          <button className="ny-picker" onClick={() => { tell(false); list(true) }}>
            <span>{locked ? 'Открыто ' + seen.length + ' из 5' : seen.includes('house') ? 'Все игрушки открыты' : 'Все шары открыты'} <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden><path d="M2 8l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
            <i aria-hidden>{toys.slice(0, 5).map(([id]) => <i key={id} className={seen.includes(id) ? 'on' : ''} />)}</i>
          </button>
        </motion.div>}
        {(story || menu) && <motion.div className={story ? sceneStyles[scene] : 'ny-overlay'} key={menu ? 'menu' : scene} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: .24 } }} transition={{ delay: reduce || menu ? 0 : .32, duration: .38 }}>
          <motion.div className="ny-inner" initial={{ transform: 'translateY(20px)' }} animate={{ transform: 'translateY(0px)' }} transition={{ ease, delay: reduce || menu ? 0 : .36, duration: .52 }}>
            {menu ? <>
              <h2>На ёлке</h2>
              <div className="ny-choices">
                {toys.map(([id, name, , , color, path]) => <button key={id} className="ny-choice"
                  aria-pressed={seen.includes(id)} onClick={() => select(id)} disabled={id === 'house' && locked}>
                  <i style={{ '--bauble': color } as CSSProperties}>
                    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
                  </i>
                  {name}
                  <span aria-hidden>{seen.includes(id) ? '✓' : id === 'house' && locked ? 'В финале' : '→'}</span>
                </button>)}
              </div>
              {document.fullscreenEnabled && <button className="ny-link ny-expand" onClick={() => {
                if (document.fullscreenElement === focus.current) void document.exitFullscreen().catch(() => {})
                else void focus.current?.requestFullscreen().catch(() => {})
                list(false)
              }}><svg aria-hidden width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg>
                <span>На весь экран</span><span>Выйти из полного экрана</span>
              </button>}
            </> : <>
              {scene === 'wish' && controls}
              {(scene === 'album' || scene === 'notes') && <header className="ny-story-title">
                <h2>{scene === 'album' && gift.albumTitle
                  ? titleBreak > 0 ? <><small>{gift.albumTitle.slice(0, titleBreak + 1)}</small>{gift.albumTitle.slice(titleBreak + 2)}</> : gift.albumTitle
                  : storyTitles[scene]}</h2>
                {scene !== 'notes' && !(scene === 'album' && gift.albumTitle) && <p>{scene === 'album' && gift.album.length < 2 ? 'Один из тех моментов, которые хочется запомнить.' : prompts[scene]}</p>}
              </header>}
              {scene === 'album' && <Album gift={gift} assets={buffer} warm={warm} onSound={setFilmSound} onComplete={complete} />}
              {scene === 'stats' && <Year gift={gift} onComplete={complete} />}
              {scene === 'notes' && <Notes notes={gift.notes} onComplete={complete} />}
              {scene === 'letter' && <Letter onPlaying={setNarrating} gift={gift} assets={assets} onComplete={complete} />}
              {scene === 'wish' && <Wish draft={wishDraft} onChange={writeWish} onComplete={complete}
                gift={gift} preview={!!preview} together={!!onArchive} owner={admin && !preview}
                wishes={result?.wishes} wishesAt={result?.wishesAt}
                onReveal={preview ? choice => setPreviewWishes({ ...choice, reply: wishDraft.trim() }) : onReveal} />}
            </>}
          </motion.div>
        </motion.div>}
        {final && <motion.div key="final" className="ny-overlay ny-final" data-scene={scene} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="ny-inner">
            {scene === 'house' && <div className="ny-pair"><ProfileAvatar member={admin ? me : partner} /><ProfileAvatar member={admin ? partner : me} /><i aria-hidden>♥</i></div>}
            {scene === 'house' ? <>
              <h2>Ты мой домик</h2>
              {gift.finale && <p className="ny-farewell">{gift.finale}</p>}
              <p className="ny-whisper">{gift.finale ? 'Удерживай сердце' : 'Удерживай сердце, пока оно не наполнится светом.'}</p>
              <Heart finish={() => { buzz([30, 50, 50]); set('end') }} />
            </> : <motion.div className="ny-curtain" initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1 }}>
              <h2>{gift.fireworksTitle || <>С Новым<br />2027 годом!</>}</h2>
              <Declaration text={gift.fireworksMessage || 'Ты мой домик. ♡'} />
              {onArchive && <small className="ny-share-info">{previewWishes?.wishesAt ? 'Желания откроются через год после сохранения.' : wishDraft.trim() ? 'Незавершённое желание не сохранится.' : 'Подарок увидите только вы двое.'} После сохранения изменить подарок уже нельзя.</small>}
              {archiveError && <p role="alert">{archiveError}</p>}
              <button className="ny-gold" disabled={saving} onClick={finish}>{saving ? 'Сохраняем…' : onArchive ? 'Сохранить в Памяти' : preview ? 'Завершить просмотр' : 'В наш дом'}</button>
            </motion.div>}
          </div>
        </motion.div>}
      </AnimatePresence>
      {music.src && <audio ref={player} src={music.src} loop />}
      {scene !== 'wish' && controls}
    </div>
    {exitCheck && <div className="ny-leave" role="alertdialog" aria-label="Выйти из показа?">
      <section>
        <h2>Выйти из показа?</h2>
        <p>Подарок останется в черновиках.{(previewWishes || wishDraft) && ' Второе желание не сохранится.'}</p>
        <button className="ny-gold" autoFocus onClick={() => askExit(false)}>Продолжить показ</button>
        <button className="ny-link" onClick={onClose}>Выйти без сохранения</button>
      </section>
    </div>}
  </div></MotionConfig></SoundCue.Provider>, document.body)
}
