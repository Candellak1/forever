import { useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useVoicePlayback } from '../../chat/useVoicePlayback'
import { useAsset } from './model'
import { winterApi } from '../../data/chat'
import { doneText } from '../finishInput'
import { buzz } from '../haptics'
import type { Assets, Gift, Shot, Stats } from './model'

export function Frame({ shot, assets }: { shot: Shot; assets?: Assets }) {
  const { src, failed, retry } = useAsset(shot.mediaId, assets)
  if (failed) return <button onClick={retry}>Загрузить ещё раз</button>
  if (!src) return <span>Загружаем…</span>
  return shot.kind === 'video' ? <video playsInline controls src={src} /> : <img alt={shot.caption || 'Снимок из альбома'} src={src} />
}

export function Album({ gift, assets }: { gift: Gift; assets?: Assets }) {
  const [i, set] = useState(0)
  const [direction, dir] = useState(1)
  const at = useRef(0)
  const reduce = useReducedMotion()
  const shots = gift.album
  function move(delta: number) {
    dir(delta)
    set(current => (current + delta + shots.length) % shots.length)
  }
  if (!shots.length) return <p>Здесь появятся фотографии и видео из редактора.</p>
  return <>
    <div className="ny-stack" onTouchStart={e => { at.current = e.touches[0].clientX }} onTouchEnd={e => {
      const dx = at.current - e.changedTouches[0].clientX
      if (Math.abs(dx) > 48 && shots.length > 1) move(Math.sign(dx))
    }}>
      <AnimatePresence mode="wait" custom={direction}>
        <motion.figure key={i} custom={direction} variants={{
          start: d => ({ x: reduce ? 0 : d * 60, opacity: 0, rotate: reduce ? 0 : d * 7 }),
          exit: d => ({ x: reduce ? 0 : -d * 85, opacity: 0 }),
        }} initial="start" exit="exit" animate={{ x: 0, opacity: 1, rotate: 0 }} transition={{ duration: .22 }}>
          <Frame shot={shots[i]} assets={assets} />
          <figcaption>{shots[i].caption || '♡'}</figcaption>
        </motion.figure>
      </AnimatePresence>
    </div>
    {shots.length > 1 && <div className="ny-row">
      <button aria-label="Предыдущий кадр" onClick={() => move(-1)}>‹</button>
      <span aria-live="polite">{i + 1} / {shots.length}</span>
      <button aria-label="Следующий кадр" onClick={() => move(1)}>›</button>
    </div>}
  </>
}

export function Recap({ stats: s }: { stats: Stats }) {
  const rows = [
    [s.days, 'Дней вместе'], [s.messages, 'Сообщений'], [s.hearts, 'Сердечек в реакциях'],
    [s.gestures, 'Знаков внимания'], [Math.floor(s.seconds / 60) + ' мин ' + s.seconds % 60 + ' с', 'Говорили по телефону'],
  ]
  return <div className="ny-numbers">{rows.map(([n, label], i) =>
    (i || n) ? <motion.div key={label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * .17 }}>
      <strong>{n.toLocaleString('ru-RU')}</strong>{label}
    </motion.div> : null)}</div>
}

export function Notes({ notes }: { notes: string[] }) {
  const [index, set] = useState(-1)
  const reduce = useReducedMotion()
  if (!notes.length) return <p>Добавь несколько записок в редакторе.</p>
  const next = () => { buzz(10); set((index + 1) % notes.length) }
  return <>
    {index >= 0 && <motion.p key={index} className="ny-paper ny-slip" initial={{ y: reduce ? 0 : 80, rotate: reduce ? 0 : -8, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }}>{notes[index]}</motion.p>}
    <button className="ny-jar" onClick={next} aria-label="Достать записку">
      {notes.slice(0, 12).map((_, i) => <i key={i} style={{ bottom: 10 + (i % 5) * 13 + '%', left: 8 + (i * 43) % 46 + '%', transform: 'rotate(' + ((i * 61) % 78 - 38) + 'deg)' }} />)}
      <b>♡</b>
    </button>
    <button className="ny-link" onClick={next}>{index < 0 ? 'Достань записку' : 'Ещё одну · ' + (index + 1) + ' / ' + notes.length}</button>
  </>
}

export function Voice({ id, assets }: { id: string; assets?: Assets }) {
  const { src, failed, retry } = useAsset(id, assets)
  if (failed) return <button onClick={retry}>Загрузить голос ещё раз</button>
  return src ? <VoicePlayer key={src} src={src} /> : <small>Загружаем…</small>
}

function VoicePlayer({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const { status, toggle, playbackError } = useVoicePlayback(audio, src, 1)
  const [playing, play] = useState(false)
  const [elapsed, time] = useState(0)
  return <button className="ny-voice" onClick={toggle} disabled={status === 'converting'}>
    <span className={playing ? 'beat' : ''}>♥</span>
    <audio ref={audio} src={src} onPlaying={() => play(true)} onPause={() => play(false)}
      onEnded={() => time(0)} onTimeUpdate={e => time(Math.floor(e.currentTarget.currentTime))} onError={playbackError} />
    {status === 'converting' ? 'Готовим звук…' : status === 'failed' ? 'Не удалось воспроизвести' :
      playing ? 'Пауза' : elapsed ? 'Продолжить' : 'Послушать'}
    <small>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</small>
  </button>
}

export function Letter({ gift, assets }: { gift: Gift; assets?: Assets }) {
  const [opened, open] = useState(false)
  const reduce = useReducedMotion()
  return <AnimatePresence mode="wait">
    {!opened ? <motion.button key="envelope" className="ny-envelope" onClick={() => { buzz([18, 30, 12]); open(true) }} exit={{ opacity: 0, y: 32 }} transition={{ delay: .34 }}>
      <motion.i exit={{ rotateX: reduce ? 0 : 175 }} /><motion.b exit={{ scale: .5, opacity: 0 }}>♥</motion.b>
      <span>Сними печать</span>
    </motion.button> : <motion.div key="paper" className="ny-paper" initial={{ opacity: 0, y: 25 }} animate={{ opacity: 1, y: 0 }}>
      <p>{gift.letter || 'Здесь будет твоё письмо.'}</p>
      <em>{gift.signature}</em>
      {gift.voice && <Voice id={gift.voice} assets={assets} />}
    </motion.div>}
  </AnimatePresence>
}

type WishProps = { gift: Gift; preview: boolean; owner: boolean; sealed: boolean; onSeal: () => void }
export function Wish({ gift, preview, owner, sealed, onSeal }: WishProps) {
  const [wish, set] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const date = gift.unlockAt ? new Date(gift.unlockAt).toLocaleDateString('ru-RU', { dateStyle: 'long' }) : 'через год'
  async function seal() {
    wait(true)
    try {
      if (!preview) await winterApi(false, { wish })
      buzz([15, 50, 25])
      onSeal()
    } catch (e) { fail((e as Error).message) } finally { wait(false) }
  }
  return <>
    <svg viewBox="0 0 240 140" className="ny-stars" aria-hidden>
      {!sealed && !gift.wishes && <path className="ny-comet" d="M206 14l-25 16" stroke="#ffe0a3" strokeWidth="2" strokeLinecap="round" />}
      {(sealed || gift.wishes) && <motion.path initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6 }} stroke="#ffdc9b" fill="none" strokeDasharray="3 4" d="M66 31L93 24 120 46 147 24 174 31 194 59 177 89 120 130 63 89 46 59Z" />}
      <text x="66" y="40">✦</text>
      {(sealed || gift.wishes) && <text x="174" y="40">✦</text>}
    </svg>
    {gift.wishes ? gift.wishes.map((text, i) => <p className="ny-paper" key={i}>{text}</p>)
      : owner && !sealed ? <p>Твоё желание уже в капсуле.<br />Она откроется {date}</p>
      : sealed ? <p>Наши желания запечатаны.<br />Откроем их {date}</p>
      : <>
        <p>Одна звезда уже хранит желание.<br />Загадай своё для второй.</p>
        <textarea {...doneText} aria-label="Твоё желание" maxLength={500} placeholder="В новом году я хочу…" value={wish} onChange={e => set(e.target.value)} />
        <small>{preview ? 'В предпросмотре желание не сохранится' : 'До ' + date + ' прочитать и изменить его нельзя'}</small>
        <button className="ny-gold" disabled={!wish.trim() || busy} onClick={seal}>Запечатать желание</button>
        {error && <p role="alert">{error}</p>}
      </>}
  </>
}
