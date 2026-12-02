// Знак forever. — исходные контуры из DESIGN.md (финальная светлая карточка).
export const LOOP_PATH =
  'M80 55C60 29 49 24 34 25C-1 27 1 84 35 85C55 86 67 68 80 55C97 36 109 24 126 25C161 26 160 84 126 85C105 86 94 69 80 55Z'
export const MARK_HEART_PATH = 'M80 63C72 56 63 50 63 41C63 29 75 28 80 37C85 28 97 29 97 41C97 50 88 56 80 63Z'
export const SOLID_HEART_PATH = 'M30 50C18 40 4 30 4 17C4 3 21 1 30 15C39 1 56 3 56 17C56 30 42 40 30 50Z'

export function InfinityMark({ width = 135, title }: { width?: number; title?: string }) {
  return (
    <svg viewBox="0 0 160 110" width={width} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d={LOOP_PATH} fill="none" stroke="var(--loop)" strokeWidth={6} strokeLinecap="round" />
      <path d={MARK_HEART_PATH} fill="var(--heart)" />
    </svg>
  )
}

export function SolidHeart({ size = 44, color = 'var(--heart-solid)' }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden>
      <path d={SOLID_HEART_PATH} fill={color} />
    </svg>
  )
}

export function Wordmark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`wordmark ${className}`} style={{ fontSize: size }}>
      forever.
    </span>
  )
}
