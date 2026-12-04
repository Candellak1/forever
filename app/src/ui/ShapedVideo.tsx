import { useId, type ReactNode } from 'react'
import { shapeNames, type CircleShape } from '../screens/data'

// Формы видеокружка в единицах 0..1. Каждая форма — объединение простых фигур.
function ShapeParts({ shape, t }: { shape: CircleShape; t?: string }) {
  switch (shape) {
    case 'heart':
      return (
        <path transform={t} d="M.5 .93C.22 .74 .02 .55 .02 .31 .02 .13 .16 .03 .3 .03 .4 .03 .47 .09 .5 .17 .53 .09 .6 .03 .7 .03 .84 .03 .98 .13 .98 .31 .98 .55 .78 .74 .5 .93Z" />
      )
    case 'flower': {
      const petals = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2
        return <circle key={i} transform={t} cx={0.5 + Math.cos(a) * 0.27} cy={0.5 + Math.sin(a) * 0.27} r={0.215} />
      })
      return (
        <>
          {petals}
          <circle transform={t} cx=".5" cy=".5" r=".3" />
        </>
      )
    }
    case 'cat':
      return (
        <>
          <circle transform={t} cx=".5" cy=".57" r=".41" />
          <path transform={t} d="M.13 .45.17 .05Q.19 .02 .22 .04L.47 .22Z" />
          <path transform={t} d="M.87 .45.83 .05Q.81 .02 .78 .04L.53 .22Z" />
        </>
      )
    case 'cloud':
      return <path transform={t} d="M.23 .82a.2 .2 0 0 1-.02-.4.24 .24 0 0 1 .46-.1.17 .17 0 0 1 .22 .16A.18 .18 0 0 1 .8 .82Z" />
    case 'star':
      return <polygon transform={t} points=".5,.02 .65,.34 .99,.39 .74,.64 .8,.98 .5,.82 .2,.98 .26,.64 .01,.39 .35,.34" />
    case 'square':
      return <rect transform={t} x=".04" y=".04" width=".92" height=".92" rx=".15" />
    default:
      return <circle transform={t} cx=".5" cy=".5" r=".5" />
  }
}

export function ShapeBadge({ shape }: { shape: CircleShape }) {
  return <svg viewBox="0 0 1 1" width="19" height="19" aria-hidden><ShapeParts shape={shape} /></svg>
}

export function VideoFrame({ shape, children }: { shape: CircleShape; children: ReactNode }) {
  const clip = useId().replace(/:/g, '')
  return (
    <div className="video-frame">
      <svg className="video-frame-defs" width="0" height="0" aria-hidden>
        <defs>
          <clipPath id={clip} clipPathUnits="objectBoundingBox"><ShapeParts shape={shape} /></clipPath>
        </defs>
      </svg>
      <div className="video-frame-content" style={{ clipPath: `url(#${clip})` }}>{children}</div>
    </div>
  )
}

export function ShapedVideo({
  shape,
  size = 200,
  label,
}: {
  shape: CircleShape
  size?: number
  label?: string
}) {
  const id = useId().replace(/:/g, '')
  const pad = 0.045
  return (
    <svg viewBox="0 0 1 1" width={size} height={size} role="img" aria-label={label ?? `Видеосообщение, форма «${shapeNames[shape]}»`} className="shaped-video">
      <defs>
        <clipPath id={`clip-${id}`} clipPathUnits="userSpaceOnUse">
          <ShapeParts shape={shape} t={`translate(${pad} ${pad}) scale(${1 - pad * 2})`} />
        </clipPath>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F7D3DF" />
          <stop offset="1" stopColor="#E3B5CC" />
        </linearGradient>
        <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--heart)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      {/* мягкий ободок формы в цвете темы */}
      <g fill={`url(#ring-${id})`}>
        <ShapeParts shape={shape} />
      </g>
      <g clipPath={`url(#clip-${id})`}>
        <rect width="1" height="1" fill={`url(#sky-${id})`} />
        <circle cx=".7" cy=".3" r=".12" fill="#FCE6DC" />
        <path d="M0 .66.24 .4.47 .62.66 .46 1 .7V1H0Z" fill="#B78DAA" />
        <path d="M0 .8.3 .6.58 .78.82 .62 1 .74V1H0Z" fill="#8F6B8E" />
      </g>
    </svg>
  )
}
