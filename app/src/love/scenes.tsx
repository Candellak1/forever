import { motion, useReducedMotion, type Transition } from 'motion/react'
import { memo, type ReactNode } from 'react'
import { LOOP_PATH, MARK_HEART_PATH } from '../brand/Brand'
import type { GestureId } from './gestures'

// Мини-сцены знаков внимания: плоские иллюстрации в палитре forever.
// Движение однократное, последний кадр годится для истории и режима покоя (DESIGN.md → «Язык любви»).
// play=false сразу рисует финальный кадр.

const C = {
  rose: '#D98BAC',
  roseLight: '#EBADCA',
  pink: '#F3C9DB',
  deep: '#BA5F8A',
  blush: '#FBE4EF',
  ink: '#6B3D55',
  gold: '#F6C95C',
  lilac: '#CDB4EA',
  cream: '#FFF6F9',
}
const ease = [0.22, 0.62, 0.3, 1] as const
const t = (delay: number, duration = 0.6): Transition => ({ delay, duration, ease })
const HEART = 'M0 9C-6 4-12 0-12-6-12-12-4-13 0-7 4-13 12-12 12-6 12 0 6 4 0 9Z'

type SceneProps = { play: boolean }

function Frame({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 200 200" className="love-scene" aria-hidden>
      <ellipse cx="100" cy="182" rx="62" ry="7" fill={C.deep} opacity=".14" />
      {children}
    </svg>
  )
}

// Помощник: из начального состояния в конечное, или сразу конечное без анимации.
function useFrom(play: boolean) {
  const reduce = useReducedMotion()
  const live = play && !reduce
  const from = <T extends object>(value: T) => (live ? value : false)
  // Ключевые кадры только при проигрывании, в статичном кадре — финальное значение.
  from.k = <T extends object>(frames: T, final: T) => (live ? frames : final)
  return from
}

function Bear({ x, tilt, body, ear }: { x: number; tilt: number; body: string; ear: string }) {
  return (
    <g transform={`rotate(${tilt} ${x} 120)`}>
      <circle cx={x - 21} cy={66} r={13} fill={body} />
      <circle cx={x + 21} cy={66} r={13} fill={body} />
      <circle cx={x - 21} cy={66} r={6.5} fill={ear} />
      <circle cx={x + 21} cy={66} r={6.5} fill={ear} />
      <ellipse cx={x} cy={150} rx={30} ry={29} fill={body} />
      <circle cx={x} cy={95} r={32} fill={body} />
      <ellipse cx={x} cy={106} rx={13} ry={10} fill={C.blush} />
      <circle cx={x - 11} cy={90} r={3.2} fill={C.ink} />
      <circle cx={x + 11} cy={90} r={3.2} fill={C.ink} />
      <circle cx={x} cy={103} r={3.4} fill={C.ink} />
      <circle cx={x - 20} cy={102} r={5} fill={C.deep} opacity=".25" />
      <circle cx={x + 20} cy={102} r={5} fill={C.deep} opacity=".25" />
    </g>
  )
}

function Hug({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ x: -30 })} animate={{ x: 0 }} transition={t(0.1, 0.8)}>
        <Bear x={68} tilt={10} body={C.rose} ear={C.roseLight} />
      </motion.g>
      <motion.g initial={from({ x: 30 })} animate={{ x: 0 }} transition={t(0.1, 0.8)}>
        <Bear x={132} tilt={-10} body={C.roseLight} ear={C.pink} />
      </motion.g>
      <motion.path d="M80 144q20 14 40 0" stroke="#C97A9E" strokeWidth="11" strokeLinecap="round" fill="none" initial={from({ pathLength: 0 })} animate={{ pathLength: 1 }} transition={t(0.85, 0.4)} />
      <g transform="translate(100 40)">
        <motion.path d={HEART} fill={C.deep} initial={from({ scale: 0, opacity: 0 })} animate={from.k({ scale: [0, 1.3, 1], opacity: 1 }, { scale: 1, opacity: 1 })} transition={t(1.1, 0.5)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
      </g>
    </Frame>
  )
}

function Kiss({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ scale: 1.5, opacity: 0 })} animate={{ scale: 1, opacity: 1 }} transition={t(0.1, 0.45)} style={{ originX: '100px', originY: '108px' }}>
        <path d="M52 104Q72 74 100 92Q128 74 148 104Q124 112 100 110Q76 112 52 104Z" fill={C.deep} />
        <path d="M52 104Q100 150 148 104Q124 118 100 118Q76 118 52 104Z" fill="#C96F9C" />
        <path d="M72 96q14-6 22 2" stroke="#fff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" fill="none" />
      </motion.g>
      {[
        [150, 70, 0.8],
        [56, 62, 1.05],
      ].map(([x, y, d], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${i ? 0.8 : 1.1})`}>
          <motion.path d={HEART} fill={i ? C.rose : C.deep} initial={from({ opacity: 0, y: 16 })} animate={{ opacity: 1, y: 0 }} transition={t(d, 0.6)} />
        </g>
      ))}
    </Frame>
  )
}

function Heartbeat({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      {[1.9, 1.5].map((s, i) => (
        <g key={s} transform={`translate(100 100) scale(${s * 3})`}>
          <motion.path d={HEART} fill="none" stroke={i ? C.roseLight : C.pink} strokeWidth={1.4 / s} initial={from({ opacity: 0, scale: 0.6 })} animate={{ opacity: 1, scale: 1 }} transition={t(0.5 + i * 0.25, 0.6)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
        </g>
      ))}
      <g transform="translate(100 100) scale(4.2)">
        <motion.path d={HEART} fill={C.deep} initial={from({ scale: 1 })} animate={from.k({ scale: [1, 1.18, 1, 1.12, 1] }, { scale: 1 })} transition={{ duration: 1.1, delay: 0.15, times: [0, 0.15, 0.35, 0.5, 0.75] }} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
        <path d="M-7-6q-3 1-3 4" stroke="#fff" strokeOpacity=".4" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      </g>
    </Frame>
  )
}

function Tulip({ play }: SceneProps) {
  const from = useFrom(play)
  const petal = (d: string, rotate: number, fill: string, delay: number) => (
    <motion.path d={d} fill={fill} initial={from({ rotate: 0 })} animate={{ rotate }} transition={t(delay, 0.8)} style={{ originX: '100px', originY: '112px' }} />
  )
  return (
    <Frame>
      <path d="M100 178V108" stroke="#8FB58A" strokeWidth="7" strokeLinecap="round" />
      <path d="M100 160C78 156 68 140 66 124C84 128 96 140 100 160Z" fill="#A8CBA0" />
      <path d="M100 150C120 146 132 132 134 118C116 122 104 132 100 150Z" fill="#9CC394" />
      {petal('M100 112C80 108 72 84 80 62C90 72 98 90 100 112Z', -16, C.rose, 0.2)}
      {petal('M100 112C120 108 128 84 120 62C110 72 102 90 100 112Z', 16, C.rose, 0.2)}
      <motion.path d="M100 114C86 104 86 76 100 56C114 76 114 104 100 114Z" fill={C.deep} initial={from({ scaleY: 0.8 })} animate={{ scaleY: 1 }} transition={t(0.4, 0.6)} style={{ originX: '100px', originY: '114px' }} />
      <motion.path d="M150 60L153 67 160 70 153 73 150 80 147 73 140 70 147 67Z" fill={C.gold} initial={from({ scale: 0, opacity: 0 })} animate={{ scale: 1, opacity: 1 }} transition={t(0.9, 0.4)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
    </Frame>
  )
}

function Teddy({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <ellipse cx="100" cy="146" rx="40" ry="36" fill={C.rose} />
      <ellipse cx="100" cy="152" rx="24" ry="22" fill={C.blush} />
      <ellipse cx="66" cy="174" rx="15" ry="11" fill={C.rose} />
      <ellipse cx="134" cy="174" rx="15" ry="11" fill={C.rose} />
      <ellipse cx="66" cy="176" rx="8" ry="6" fill={C.pink} />
      <ellipse cx="134" cy="176" rx="8" ry="6" fill={C.pink} />
      <path d={HEART} transform="translate(100 150) scale(.9)" fill={C.deep} />
      <motion.g initial={from({ rotate: 0 })} animate={from.k({ rotate: [0, -12, -7] }, { rotate: -7 })} transition={t(0.2, 1)} style={{ originX: '100px', originY: '112px' }}>
        <circle cx="72" cy="58" r="14" fill={C.rose} />
        <circle cx="128" cy="58" r="14" fill={C.rose} />
        <circle cx="72" cy="58" r="7" fill={C.pink} />
        <circle cx="128" cy="58" r="7" fill={C.pink} />
        <circle cx="100" cy="88" r="36" fill={C.rose} />
        <ellipse cx="100" cy="100" rx="14" ry="11" fill={C.blush} />
        <circle cx="88" cy="84" r="3.4" fill={C.ink} />
        <circle cx="112" cy="84" r="3.4" fill={C.ink} />
        <circle cx="100" cy="97" r="3.6" fill={C.ink} />
        <path d="M95 104q5 4 10 0" stroke={C.ink} strokeWidth="2" strokeLinecap="round" fill="none" />
        <circle cx="78" cy="97" r="5" fill={C.deep} opacity=".25" />
        <circle cx="122" cy="97" r="5" fill={C.deep} opacity=".25" />
      </motion.g>
    </Frame>
  )
}

function Night({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <circle cx="100" cy="96" r="70" fill={C.lilac} opacity=".35" />
      <path d="M118 46A52 52 0 1 0 150 132A42 42 0 1 1 118 46Z" fill={C.gold} />
      <circle cx="96" cy="100" r="3" fill={C.ink} opacity=".55" />
      <path d="M86 112q8 6 16 0" stroke={C.ink} strokeOpacity=".55" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <motion.path d="M150 56L154 66 164 70 154 74 150 84 146 74 136 70 146 66Z" fill="#fff" initial={from({ scale: 0, opacity: 0 })} animate={from.k({ scale: [0, 1.3, 1], opacity: 1 }, { scale: 1, opacity: 1 })} transition={t(0.5, 0.6)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
      {['z', 'z'].map((z, i) => (
        <motion.text key={i} x={140 + i * 12} y={118 - i * 14} fontSize={14 + i * 4} fontStyle="italic" fontFamily="Georgia, serif" fill={C.deep} initial={from({ opacity: 0, y: 8 })} animate={{ opacity: 1, y: 0 }} transition={t(0.9 + i * 0.25, 0.5)}>
          {z}
        </motion.text>
      ))}
    </Frame>
  )
}

function Sun({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ rotate: -30 })} animate={{ rotate: 0 }} transition={t(0.1, 1.2)} style={{ originX: '100px', originY: '96px' }}>
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2
          return (
            <motion.line key={i} x1={100 + Math.cos(a) * 52} y1={96 + Math.sin(a) * 52} x2={100 + Math.cos(a) * 70} y2={96 + Math.sin(a) * 70} stroke={C.gold} strokeWidth="7" strokeLinecap="round" initial={from({ pathLength: 0, opacity: 0 })} animate={{ pathLength: 1, opacity: 1 }} transition={t(0.2 + i * 0.05, 0.35)} />
          )
        })}
      </motion.g>
      <circle cx="100" cy="96" r="42" fill="#FFD36E" />
      <circle cx="86" cy="92" r="3.4" fill={C.ink} />
      <circle cx="114" cy="92" r="3.4" fill={C.ink} />
      <path d="M90 104q10 9 20 0" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="78" cy="104" r="5.5" fill={C.rose} opacity=".55" />
      <circle cx="122" cy="104" r="5.5" fill={C.rose} opacity=".55" />
    </Frame>
  )
}

function Letter({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <rect x="44" y="92" width="112" height="76" rx="10" fill={C.roseLight} />
      <motion.g initial={from({ y: 30 })} animate={{ y: 0 }} transition={t(0.3, 0.7)}>
        <rect x="58" y="52" width="84" height="76" rx="6" fill={C.cream} />
        <path d={HEART} transform="translate(100 82) scale(1.4)" fill={C.deep} />
        <path d="M74 108h52M80 118h40" stroke={C.pink} strokeWidth="4" strokeLinecap="round" />
      </motion.g>
      <path d="M44 106L100 140 156 106V160Q156 168 148 168H52Q44 168 44 160Z" fill={C.rose} />
      <path d="M46 166 92 132M154 166 108 132" stroke={C.deep} strokeOpacity=".2" strokeWidth="2.5" strokeLinecap="round" />
    </Frame>
  )
}

function Butterfly({ x, y, s, color, delay, from }: { x: number; y: number; s: number; color: string; delay: number; from: ReturnType<typeof useFrom> }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <motion.g initial={from({ scaleX: 1 })} animate={from.k({ scaleX: [1, 0.3, 1, 0.3, 1] }, { scaleX: 1 })} transition={{ duration: 1, delay }} style={{ originX: '0px', originY: '0px' }}>
        <path d="M0 0C-10-22-36-26-34-6-32 8-12 6 0 0Z" fill={color} />
        <path d="M0 0C10-22 36-26 34-6 32 8 12 6 0 0Z" fill={color} />
        <path d="M0 2C-8 14-24 22-22 10-20 2-8 2 0 2Z" fill={color} opacity=".75" />
        <path d="M0 2C8 14 24 22 22 10 20 2 8 2 0 2Z" fill={color} opacity=".75" />
        <circle cx="-18" cy="-10" r="4" fill="#fff" opacity=".45" />
        <circle cx="18" cy="-10" r="4" fill="#fff" opacity=".45" />
      </motion.g>
      <rect x="-2" y="-12" width="4" height="24" rx="2" fill={C.ink} />
    </g>
  )
}

function Butterflies({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <path d="M40 150C70 120 90 170 120 130S170 100 168 70" stroke={C.pink} strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" fill="none" />
      <Butterfly x={78} y={110} s={1.3} color={C.rose} delay={0.1} from={from} />
      <Butterfly x={140} y={70} s={0.95} color={C.lilac} delay={0.35} from={from} />
    </Frame>
  )
}

function Surprise({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <rect x="50" y="100" width="100" height="72" rx="8" fill={C.rose} />
      <rect x="92" y="100" width="16" height="72" fill={C.blush} />
      <motion.g initial={from({ y: 0, rotate: 0 })} animate={{ y: -26, rotate: -12 }} transition={{ type: 'spring', stiffness: 160, damping: 10, delay: 0.25 }} style={{ originX: '50px', originY: '100px' }}>
        <rect x="44" y="84" width="112" height="20" rx="5" fill={C.roseLight} />
        <rect x="92" y="84" width="16" height="20" fill={C.cream} />
        <path d="M100 84C70 82 74 58 88 68C94 72 98 78 100 84C130 82 126 58 112 68C106 72 102 78 100 84Z" fill="none" stroke={C.deep} strokeWidth="5" />
      </motion.g>
      {[
        [64, 70, 0.6],
        [138, 54, 0.75],
        [150, 92, 0.9],
      ].map(([x, y, d], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <motion.path d="M0-9L2-2 9 0 2 2 0 9-2 2-9 0-2-2Z" fill={i === 1 ? C.gold : C.deep} initial={from({ scale: 0 })} animate={{ scale: 1 }} transition={t(d, 0.35)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
        </g>
      ))}
    </Frame>
  )
}

function Magic({ play }: SceneProps) {
  const from = useFrom(play)
  const star = 'M0-1L.22-.22 1 0 .22 .22 0 1-.22 .22-1 0-.22-.22Z'
  return (
    <Frame>
      {[
        [96, 98, 46, C.deep, 0.1],
        [146, 60, 26, C.gold, 0.45],
        [58, 54, 20, C.rose, 0.75],
      ].map(([x, y, s, fill, d], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
          <motion.path d={star} fill={fill as string} initial={from({ scale: 0, rotate: -90 })} animate={{ scale: 1, rotate: 0 }} transition={t(d as number, 0.5)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
        </g>
      ))}
      {[
        [130, 130],
        [60, 120],
        [150, 104],
      ].map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r="3.5" fill={C.roseLight} initial={from({ opacity: 0 })} animate={{ opacity: 1 }} transition={t(1 + i * 0.1, 0.3)} />
      ))}
    </Frame>
  )
}

function Forever({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <g transform="translate(20 40)">
        <motion.path d={LOOP_PATH} fill="none" stroke={C.deep} strokeWidth="6" strokeLinecap="round" initial={from({ pathLength: 0 })} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.45, 0.05, 0.35, 1], delay: 0.1 }} />
        <motion.path d={MARK_HEART_PATH} fill={C.rose} initial={from({ scale: 0 })} animate={from.k({ scale: [0, 1.25, 1] }, { scale: 1 })} transition={t(1.1, 0.45)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
      </g>
    </Frame>
  )
}

function Flame({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.circle cx="100" cy="112" r="62" fill="#FFD36E" opacity=".25" initial={from({ scale: 0.4 })} animate={{ scale: 1 }} transition={t(0.1, 0.9)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
      <motion.g initial={from({ scaleY: 0.2, opacity: 0 })} animate={from.k({ scaleY: [0.2, 1.12, 0.96, 1], opacity: 1 }, { scaleY: 1, opacity: 1 })} transition={{ duration: 1.1, delay: 0.15, ease }} style={{ originX: '100px', originY: '170px' }}>
        <path d="M100 172C62 172 50 142 60 116C66 100 78 92 80 72C92 84 96 96 96 106C104 92 104 70 98 46C126 62 150 94 146 128C142 156 126 172 100 172Z" fill="#F08A6C" />
        <path d="M100 172C76 172 68 152 74 134C78 124 86 118 88 106C96 114 100 124 100 132C106 124 108 112 106 98C122 110 132 128 130 144C128 162 116 172 100 172Z" fill="#FFB36B" />
        <path d={HEART} transform="translate(100 150) scale(1.3)" fill="#FFE7A3" />
      </motion.g>
      <path d="M62 178h76" stroke="#B7835F" strokeWidth="9" strokeLinecap="round" />
    </Frame>
  )
}

function OpenWhen({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ y: 24, opacity: 0 })} animate={{ y: 0, opacity: 1 }} transition={t(0.1, 0.7)}>
        <rect x="36" y="62" width="128" height="88" rx="10" fill={C.roseLight} />
        <path d="M36 72L100 116 164 72V140Q164 150 154 150H46Q36 150 36 140Z" fill={C.rose} />
        <path d="M38 64Q36 62 44 62H156Q164 62 162 66L104 112Q100 115 96 112Z" fill={C.pink} />
      </motion.g>
      <motion.g initial={from({ scale: 0 })} animate={from.k({ scale: [0, 1.25, 1] }, { scale: 1 })} transition={t(0.7, 0.45)} style={{ originX: '100px', originY: '112px' }}>
        <circle cx="100" cy="112" r="15" fill={C.deep} />
        <path d={HEART} transform="translate(100 112) scale(.75)" fill={C.blush} />
      </motion.g>
    </Frame>
  )
}

function WithYou({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <g transform="translate(100 33)">
        <motion.g initial={from({ opacity: 0, scale: .4 })}
          animate={from.k({ opacity: [0, 1, .6], scale: [.4, 1.12, 1] }, { opacity: .6, scale: 1 })}
          transition={t(.89, 1.1)}>
          <circle r="33" fill={C.roseLight} opacity=".22" />
          <circle r="26" fill={C.blush} opacity=".6" />
        </motion.g>
      </g>
      {[C.rose, C.lilac].map((sleeve, i) => (
        <g key={sleeve} transform={i ? 'translate(200 0) scale(-1 1)' : undefined}>
          <motion.g initial={from({ x: -7, y: 1, rotate: -12 })}
            animate={{ x: 0, y: 0, rotate: 0 }} transition={t(.08, .83)}
            style={{ originX: '70px', originY: '138px' }}>
            {/* Дальний палец и ребро ладони. */}
            <path d="M75 110L84 68C86 58 99 57 100 68V130H76Z" fill="#EDA987" />
            <path d="M40 143C54 132 62 119 66 102Q68 93 73 87L83 67Q86 61 91 62L97 73L100 124Q101 146 84 154L55 172Z"
              fill="#FFD4B6" />
            <path d="M79 105L86 74C88 64 99 65 100 74V128C100 142 93 151 80 155L57 167"
              fill="#FFE3CC" />
            <path d="M79 104L86 74C88 64 99 65 100 74V128C100 142 93 151 80 155"
              stroke="#CC8066" strokeWidth="2.6" strokeLinecap="round" fill="none" />
            <path d="M68 116Q74 104 76 94M92 76L90 87" stroke="#FFF4E2" strokeWidth="4"
              strokeLinecap="round" fill="none" />
            <g transform="translate(43 156) rotate(-35)">
              <rect x="-21" y="-22" width="42" height="44" rx="9" fill={sleeve} />
              <path d="M13-15V15" stroke={C.cream} strokeWidth="4" opacity=".48" strokeLinecap="round" />
              <path d={HEART} transform="translate(-4 1) scale(.6)" fill={C.cream} />
            </g>
          </motion.g>
        </g>
      ))}
      <g transform="translate(100 35) scale(.73)">
        <motion.g initial={from({ scale: 0, y: 28 })} transition={t(.84, 1.14)}
          animate={from.k({ scale: [0, 1.1, .96, 1.06, 1], y: [28, -3, 0, -2, 0] }, { scale: 1, y: 0 })}>
          <path d={HEART} transform="scale(2.6)" fill={C.deep} />
          <path d="M-30-13C-32-31-10-37 0-18C10-37 32-31 30-13Q27 0 0 19Q-27 0-30-13" fill="#EC789B" />
          <path d="M-22-15Q-21-22-15-22" fill="none" stroke={C.blush} strokeWidth="5" strokeLinecap="round" />
        </motion.g>
      </g>
      {[[56, 61, .85], [140, 38, 1], [63, 26, .5]].map(([x, y, size], i) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          <motion.path d="M0-12Q2-2 10 0Q2 2 0 12Q-2 2-10 0Q-2-2 0-12" fill={C.gold}
            initial={from({ scale: 0, y: 12 })} animate={from.k({ scale: [0, 1.4, 1], y: 0 }, { scale: 1, y: 0 })}
            transition={t(1.19 + i * .12, .57)} />
        </g>
      ))}
    </Frame>
  )
}

function Hands({ play }: SceneProps) {
  const from = useFrom(play)
  const skinA = '#F2C4A8'
  const skinB = '#E6AE90'
  return (
    <Frame>
      {/* рука слева — рукав и кисть */}
      <motion.g initial={from({ x: -30, y: 30 })} animate={{ x: 0, y: 0 }} transition={t(0.1, 0.8)}>
        <path d="M30 186L82 126" stroke={C.rose} strokeWidth="30" strokeLinecap="round" />
        <path d="M74 136L94 114" stroke={skinA} strokeWidth="26" strokeLinecap="round" />
      </motion.g>
      {/* рука справа */}
      <motion.g initial={from({ x: 30, y: 30 })} animate={{ x: 0, y: 0 }} transition={t(0.1, 0.8)}>
        <path d="M170 186L118 126" stroke={C.lilac} strokeWidth="30" strokeLinecap="round" />
        <path d="M126 136L106 114" stroke={skinB} strokeWidth="26" strokeLinecap="round" />
      </motion.g>
      {/* сцепленные пальцы */}
      <motion.g initial={from({ scale: 0.6, opacity: 0 })} animate={{ scale: 1, opacity: 1 }} transition={t(0.7, 0.4)} style={{ originX: '100px', originY: '104px' }}>
        <ellipse cx="100" cy="104" rx="24" ry="19" fill={skinA} />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={84 + i * 9} y="86" width="8" height="24" rx="4" fill={i % 2 ? skinA : skinB} />
        ))}
        <path d="M80 112Q100 126 120 112" stroke={skinB} strokeWidth="6" strokeLinecap="round" fill="none" />
      </motion.g>
      <g transform="translate(100 52)">
        <motion.path d={HEART} fill={C.deep} initial={from({ scale: 0 })} animate={from.k({ scale: [0, 1.4, 1.15] }, { scale: 1.15 })} transition={t(1, 0.5)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
      </g>
    </Frame>
  )
}

function Blanket({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <circle cx="100" cy="88" r="34" fill="#F6D2BE" />
      <path d="M78 88q5 4 10 0M112 88q5 4 10 0" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="80" cy="98" r="5" fill={C.rose} opacity=".5" />
      <circle cx="120" cy="98" r="5" fill={C.rose} opacity=".5" />
      <path d="M95 101q5 4 10 0" stroke={C.ink} strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <motion.g initial={from({ y: -70, opacity: 0 })} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 120, damping: 14, delay: 0.25 }}>
        <path d="M46 176C44 140 58 112 80 110Q100 120 120 110C142 112 156 140 154 176Z" fill={C.rose} />
        <path d="M80 110Q100 124 120 110L116 122Q100 132 84 122Z" fill={C.roseLight} />
        {[
          [72, 150],
          [100, 140],
          [128, 152],
          [86, 166],
          [116, 168],
        ].map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(.45)`}>
            <path d={HEART} fill={C.blush} />
          </g>
        ))}
      </motion.g>
      {[0, 1].map((i) => (
        <motion.path key={i} d={`M${142 + i * 12} ${70 - i * 6}q-6-8 0-14q6-8 0-14`} stroke={C.pink} strokeWidth="3" strokeLinecap="round" fill="none" initial={from({ opacity: 0, y: 8 })} animate={{ opacity: 1, y: 0 }} transition={t(0.9 + i * 0.2, 0.5)} />
      ))}
    </Frame>
  )
}

function Cheer({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ y: 0 })} animate={from.k({ y: [0, -16, 0, -8, 0] }, { y: 0 })} transition={{ duration: 1, delay: 0.2 }}>
        <g transform="translate(100 118) scale(4.4)">
          <path d={HEART} fill={C.deep} />
        </g>
        <circle cx="88" cy="100" r="3.4" fill="#fff" />
        <circle cx="112" cy="100" r="3.4" fill="#fff" />
        <path d="M92 112q8 7 16 0" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" fill="none" />
        <motion.g initial={from({ rotate: 40 })} animate={{ rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 10, delay: 0.5 }} style={{ originX: '150px', originY: '112px' }}>
          <path d="M148 112Q164 110 166 92" stroke={C.deep} strokeWidth="9" strokeLinecap="round" fill="none" />
          <circle cx="166" cy="84" r="10" fill={C.rose} />
        </motion.g>
      </motion.g>
      {[
        [50, 66, 0.9],
        [150, 50, 1.05],
      ].map(([x, y, d], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <motion.path d="M0-10L3-3 10 0 3 3 0 10-3 3-10 0-3-3Z" fill={C.gold} initial={from({ scale: 0 })} animate={{ scale: 1 }} transition={t(d, 0.35)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
        </g>
      ))}
    </Frame>
  )
}

function Proud({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ y: -90, rotate: 0 })} animate={from.k({ y: 0, rotate: [0, -10, 7, -3, 0] }, { y: 0, rotate: 0 })} transition={{ y: { type: 'spring', stiffness: 120, damping: 12 }, rotate: { duration: 1.4, delay: 0.4 } }} style={{ originX: '100px', originY: '20px' }}>
        <path d="M72 20L100 92 128 20H112L100 58 88 20Z" fill={C.rose} />
        <path d="M88 20L100 58 112 20Z" fill={C.roseLight} />
        <circle cx="100" cy="122" r="38" fill="#F6C95C" />
        <circle cx="100" cy="122" r="29" fill="#FFDD85" />
        <g transform="translate(100 124) scale(1.7)">
          <path d={HEART} fill={C.deep} />
        </g>
      </motion.g>
      {[
        [50, 110, 0.8],
        [154, 96, 0.95],
        [146, 160, 1.1],
      ].map(([x, y, d], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <motion.path d="M0-9L2.5-2.5 9 0 2.5 2.5 0 9-2.5 2.5-9 0-2.5-2.5Z" fill={i === 1 ? C.deep : C.gold} initial={from({ scale: 0 })} animate={{ scale: 1 }} transition={t(d, 0.35)} style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }} />
        </g>
      ))}
    </Frame>
  )
}

function Tea({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <ellipse cx="100" cy="170" rx="80" ry="12" fill={C.roseLight} />
      <ellipse cx="100" cy="166" rx="80" ry="11" fill={C.blush} />
      <motion.g initial={from({ y: -16, opacity: 0 })} animate={{ y: 0, opacity: 1 }} transition={t(0, 0.45)}>
        <path d="M137 98C183 82 182 140 134 140" fill="none" stroke={C.deep} strokeWidth="13" />
        <path d="M138 96C178 81 184 135 137 138" fill="none" stroke={C.roseLight} strokeWidth="9" />
        <path d="M34 88H144Q144 162 106 167H72Q34 162 34 88" fill={C.rose} />
        <path d="M34 88H131Q127 160 84 163Q34 159 34 88" fill={C.roseLight} />
        <ellipse cx="89" cy="88" rx="55" ry="13" fill={C.blush} />
        <ellipse cx="89" cy="89" rx="48" ry="8" fill="#A86049" />
        <path d="M53 88Q68 83 92 85" fill="none" stroke="#E8A774" strokeWidth="4" strokeLinecap="round" />
        <path d="M46 107Q47 121 54 130" fill="none" stroke={C.cream} opacity=".7" strokeWidth="6" strokeLinecap="round" />
        <path transform="translate(89 133) scale(1.45)" d={HEART} fill={C.cream} />
      </motion.g>
      <motion.g initial={from({ x: 25, rotate: 50, opacity: 0 })} animate={{ x: 0, rotate: 0, opacity: 1 }} transition={t(0.25)}>
        <circle cx="142" cy="153" r="23" fill="#C77B52" />
        <circle cx="144" cy="150" r="22" fill="#FFD092" />
        <path d="M128 150Q130 138 142 135" stroke="#FFE5B9" strokeWidth="4" strokeLinecap="round" fill="none" />
        {[[140, 143], [155, 146], [146, 160], [132, 155]].map(([x, y]) =>
          <circle key={x} cx={x} cy={y} r="3.6" fill="#975040" />)}
      </motion.g>
      <motion.path d="M91 80C70 65 134 53 116 29C108 19 96 24 90 35C81 13 54 23 62 43Q66 53 81 60"
        fill="none" stroke={C.roseLight} strokeLinecap="round" strokeWidth="7"
        initial={from({ pathLength: 0, opacity: 0 })} animate={{ pathLength: 1, opacity: 1 }} transition={t(0.35, 1.25)} />
    </Frame>
  )
}

function Miss({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.path d="M31 70a12 12 0 1 1 5-23a19 19 0 0 1 37 1a11 11 0 1 1 2 22Z" fill={C.lilac}
        initial={from({ x: -18, opacity: 0 })} animate={{ x: 0, opacity: 0.82 }} transition={t(0.4, 1.1)} />
      <motion.path d="M20 157C76 166 111 101 74 97C61 96 54 107 53 113C43 98 21 107 30 124C48 155 94 147 115 105"
        fill="none" stroke={C.rose} strokeWidth="5" strokeLinecap="round" strokeDasharray="4 10"
        initial={from({ opacity: 0 })} animate={{ opacity: 1 }} transition={t(0.25, 0.9)} />
      <motion.g initial={from({ x: -85, y: 66, opacity: 0, rotate: 24 })}
        animate={from.k({ x: [-85, -28, 4, 0], y: [66, 51, -5, 0], rotate: [24, -13, -4, 0], opacity: 1 }, { x: 0, y: 0, rotate: 0, opacity: 1 })}
        transition={t(0.05, 1.25)}>
        <path d="M60 74L181 25L147 126L117 101L99 118L94 90Z" fill={C.blush} />
        <path d="M94 90L181 25L109 96L99 118Z" fill={C.rose} />
        <path d="M99 118L109 96L124 103Z" fill={C.deep} />
        <path d="M109 96L181 25L147 126Z" fill={C.roseLight} />
        <path d={HEART} transform="translate(142 88) rotate(-17)" fill={C.deep} />
      </motion.g>
      <motion.path d="M121 167a12 12 0 0 1 4-24a17 17 0 0 1 32-1a13 13 0 1 1 4 25Z" fill={C.pink}
        initial={from({ x: 16, opacity: 0 })} animate={{ x: 0, opacity: 1 }} transition={t(0.55, 1)} />
    </Frame>
  )
}

function Chick({ color }: { color: string }) {
  return (
    <g>
      <path d="M-25 9L-36 5Q-33 32 0 32C39 32 38-25 2-25Q-23-25-25 9" fill={color} />
      <path d="M-20 1Q-27 21-4 18Q-1 6-20 1" fill={C.cream} opacity=".6" />
      <circle cx="9" cy="-6" r="3.5" fill={C.ink} />
      <ellipse cx="4" cy="5" rx="6" ry="4" fill={C.rose} />
      <path d="M23-4L34 1L23 5Z" fill="#E79543" />
    </g>
  )
}

function Umbrella({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      {[[31, 37], [66, 19], [146, 22], [177, 52], [17, 119], [188, 130]].map(([x, y], i) => (
        <motion.path key={x} d={`M${x} ${y}l-5 12`} stroke="#A8BDED" strokeLinecap="round" strokeWidth="6"
          initial={from({ x: 5, y: -15, opacity: 0 })} animate={{ x: 0, y: 0, opacity: 1 }} transition={t(i * 0.13, 0.6)} />
      ))}
      <path d="M100 149V25" fill="none" stroke={C.deep} strokeWidth="6" strokeLinecap="round" />
      <motion.g initial={from({ scaleX: 0.16, y: 14 })} animate={{ scaleX: 1, y: 0 }} transition={t(0.1, 0.55)} style={{ originX: '100px' }}>
        <path d="M16 93C25 11 175 11 184 93Q160 76 139 93H61Q40 76 16 93" fill={C.rose} />
        <path d="M61 93Q64 44 100 32Q136 44 139 93Q100 74 61 93" fill={C.pink} />
        <path d="M42 61Q48 53 59 49" stroke={C.blush} strokeWidth="6" strokeLinecap="round" fill="none" />
      </motion.g>
      <g transform="translate(66 144)">
        <motion.g initial={from({ x: -22 })} animate={{ x: 0 }} transition={t(0.45, 0.7)}><Chick color="#FFDA83" /></motion.g>
      </g>
      <g transform="translate(134 144) scale(-1 1)">
        <motion.g initial={from({ x: -22 })} animate={{ x: 0 }} transition={t(0.45, 0.7)}><Chick color={C.lilac} /></motion.g>
      </g>
      <g transform="translate(100 109)">
        <motion.path d={HEART} fill={C.deep} initial={from({ opacity: 0, scale: 0, y: 15 })}
          animate={from.k({ opacity: 1, scale: [0, 1.25, 1], y: 0 }, { opacity: 1, scale: 1, y: 0 })} transition={t(1.05, 0.5)} />
      </g>
    </Frame>
  )
}

function Rainbow({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      {[C.rose, '#FFAE8D', C.gold, '#93CFBA', C.lilac].map((color, i) => {
        const r = 76 - i * 10
        return <motion.path key={color} d={`M${100 - r} 133a${r} ${r} 0 0 1 ${r * 2} 0`}
          fill="none" stroke={color} strokeWidth="11" initial={from({ pathLength: 0 })}
          animate={{ pathLength: 1 }} transition={t(.28 + i * .06, 1)} />
      })}
      {[42, 158].map((x, i) => (
        <g key={x} transform={`translate(${x} 142)`}>
          <motion.g initial={from({ x: i ? -25 : 25, y: -13 })} animate={{ x: 0, y: 0 }} transition={t(.05, .72)}>
            <path d="M-19 20a18 18 0 0 1-3-36a23 23 0 0 1 44 0a18 18 0 0 1-3 36Z" fill={i ? C.pink : C.blush} />
            <path d="M-15-3q4 6 8 0M7-3q4 6 8 0M-5 5q5 6 10 0" fill="none" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
            <path d="M-21 5h4M17 5h4" stroke={C.rose} strokeWidth="6" strokeLinecap="round" />
          </motion.g>
        </g>
      ))}
      <g transform="translate(100 134)">
        <motion.path d={HEART} fill={C.deep} initial={from({ scale: 0, y: 10 })}
          animate={from.k({ scale: [0, 1.65, 1.4], y: 0 }, { scale: 1.4, y: 0 })} transition={t(1.05)} />
      </g>
      {[[45, 50], [125, 29], [163, 61]].map(([x, y], i) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <motion.path d="M0-12Q2-2 10 0Q2 2 0 12Q-2 2-10 0Q-2-2 0-12" fill={C.gold}
            initial={from({ scale: 0 })} animate={{ scale: 1 }} transition={t(.8 + i * .2, .4)} />
        </g>
      ))}
    </Frame>
  )
}

function Thinking({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      {[[48, 164, 6], [66, 146, 10]].map(([x, y, r], i) => (
        <motion.circle key={x} cx={x} cy={y} r={r} fill={i ? C.pink : C.lilac}
          initial={from({ scale: 0, y: 5 })} animate={{ scale: 1, y: 0 }} transition={t(i * .15, .35)} />
      ))}
      <motion.g initial={from({ scale: .2, opacity: 0, y: 30 })}
        animate={{ scale: 1, opacity: 1, y: 0 }} transition={t(.24, .65)}>
        <path d="M50 119C9 117 6 65 43 58C41 30 74 13 96 30C118 7 158 24 155 55C197 62 192 122 149 120Q130 144 99 129Q66 145 50 119Z" fill={C.lilac} />
        <path d="M47 111C13 103 11 64 46 58C47 31 73 18 96 35C119 11 152 28 152 56C194 66 181 117 146 111Q129 135 100 120Q68 138 47 111Z" fill={C.cream} />
        <path d="M37 82Q38 72 49 70" fill="none" stroke={C.pink} strokeLinecap="round" strokeWidth="6" />
        <g transform="translate(100 82)">
          <motion.g initial={from({ scale: 0 })} animate={from.k({ scale: [0, 2.85, 2.25, 2.65, 2.45] }, { scale: 2.45 })} transition={t(.68, 1.1)}>
            <path d={HEART} fill={C.deep} />
            <path d="M-9-5Q-9-8-6-8" stroke={C.blush} strokeWidth="1.8" strokeLinecap="round" fill="none" />
          </motion.g>
        </g>
      </motion.g>
    </Frame>
  )
}

function Cottage({ play }: SceneProps) {
  const from = useFrom(play)
  return (
    <Frame>
      <motion.g initial={from({ y: 14, opacity: 0 })} animate={{ y: 0, opacity: 1 }} transition={t(0)}>
        <rect x="131" y="46" width="21" height="46" rx="4" fill={C.deep} />
        <path d="M39 98L100 47L161 98V164Q161 174 151 174H49Q39 174 39 164Z" fill={C.pink} />
        <path d="M39 111L100 61L161 111V97L100 46L39 97Z" fill={C.roseLight} />
        <path d="M24 103L100 40L176 103" stroke={C.deep} strokeLinejoin="round" strokeWidth="17" strokeLinecap="round" fill="none" />
        <path d="M24 99L100 36L176 99" stroke={C.rose} strokeLinejoin="round" strokeWidth="11" strokeLinecap="round" fill="none" />
        <path d="M58 174V128a18 18 0 0 1 36 0V174Z" fill={C.deep} />
        <circle cx="85" cy="147" r="3" fill={C.gold} />
        <rect x="107" y="109" width="38" height="39" rx="6" fill={C.ink} />
        <motion.g initial={from({ opacity: 0 })} animate={{ opacity: 1 }} transition={t(.5, .5)}>
          <circle cx="126" cy="129" r="35" fill="#FFE08C" opacity=".36" />
          <rect x="107" y="109" width="38" height="39" rx="6" fill="#FFDA7C" />
        </motion.g>
        <path d="M126 109V148M107 128H145M105 149H147" stroke={C.cream} strokeWidth="5" strokeLinecap="round" />
        <path d={HEART} transform="translate(100 85)" fill={C.deep} />
        <path d="M20 175a12 12 0 0 1 0-24a17 17 0 0 1 33 8q9 2 6 16ZM143 175a15 15 0 0 1 27-12q17-7 19 12Z" fill="#84B6A1" />
      </motion.g>
      {[[142, 29, .64], [164, 15, .91]].map(([x, y, scale], i) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${i ? 12 : -10})`}>
          <motion.path d={HEART} fill={i ? C.rose : C.roseLight} initial={from({ opacity: 0, scale: 0, x: 141 - x, y: 46 - y })}
            animate={{ opacity: 1, scale, x: 0, y: 0 }} transition={t(.9 + i * .32, .78)} />
        </g>
      ))}
    </Frame>
  )
}

export const scenes: Record<GestureId, (props: SceneProps) => ReactNode> = {
  rainbow: Rainbow,
  thinking: Thinking,
  cottage: Cottage,
  tea: Tea,
  miss: Miss,
  umbrella: Umbrella,
  hands: Hands,
  withyou: WithYou,
  blanket: Blanket,
  cheer: Cheer,
  proud: Proud,
  flame: Flame,
  openwhen: OpenWhen,
  hug: Hug,
  kiss: Kiss,
  heartbeat: Heartbeat,
  tulip: Tulip,
  teddy: Teddy,
  night: Night,
  sun: Sun,
  letter: Letter,
  butterflies: Butterflies,
  surprise: Surprise,
  magic: Magic,
  forever: Forever,
}

export const Scene = memo(function Scene({ id, play = false }: { id: GestureId; play?: boolean }) {
  const Component = scenes[id] ?? Hug
  return <Component play={play} />
})
