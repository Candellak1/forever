import { motion, useReducedMotion, type Transition } from 'motion/react'
import { memo, type ReactNode } from 'react'
import { Pictures } from './pictures'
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

const retired = { tea: Tea, miss: Miss, umbrella: Umbrella, hands: Hands,
  teddy: Teddy, night: Night, surprise: Surprise, magic: Magic }

function isRetired(id: GestureId): id is keyof typeof retired {
  return Object.hasOwn(retired, id)
}

export const Scene = memo(function Scene({ id, play = false }: { id: GestureId; play?: boolean }) {
  if (isRetired(id)) {
    const Legacy = retired[id]
    return <Legacy play={play} />
  }
  return <Pictures id={id} play={play} />
})
