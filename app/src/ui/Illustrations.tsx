// Плоские иллюстрации в стиле коробочки подарка: мягкие заливки, без контуров.
export function HugBears({ size = 96 }: { size?: number }) {
  const bear = (x: number, tilt: number, body: string, ear: string) => (
    <g transform={`rotate(${tilt} ${x} 62)`}>
      <circle cx={x - 13} cy={34} r={8} fill={body} />
      <circle cx={x + 13} cy={34} r={8} fill={body} />
      <circle cx={x - 13} cy={34} r={4} fill={ear} />
      <circle cx={x + 13} cy={34} r={4} fill={ear} />
      <circle cx={x} cy={52} r={20} fill={body} />
      <ellipse cx={x} cy={59} rx={8} ry={6} fill="#FBE4EF" />
      <circle cx={x - 7} cy={49} r={2} fill="#6B3D55" />
      <circle cx={x + 7} cy={49} r={2} fill="#6B3D55" />
      <circle cx={x} cy={57} r={2.2} fill="#6B3D55" />
      <ellipse cx={x} cy={92} rx={19} ry={18} fill={body} />
    </g>
  )
  return (
    <svg viewBox="0 0 120 116" width={size} height={(size * 116) / 120} aria-hidden>
      <ellipse cx="60" cy="110" rx="44" ry="5" fill="#D79AB7" opacity=".22" />
      {bear(40, 10, '#D98BAC', '#EBADCA')}
      {bear(80, -10, '#E7A9C5', '#F3C9DB')}
      {/* лапки обнимают */}
      <path d="M48 86q12 8 24 0" stroke="#C97A9E" strokeWidth="7" strokeLinecap="round" fill="none" />
      <path d="M60 22c-4-4-10-1-8 4 1 3 8 7 8 7s7-4 8-7c2-5-4-8-8-4Z" fill="#BA5F8A" />
    </svg>
  )
}

export function GiftBox({ width = 150 }: { width?: number }) {
  return (
    <svg viewBox="0 0 180 140" width={width} aria-hidden>
      <ellipse cx="90" cy="129" rx="65" ry="7" fill="#D79AB7" opacity=".2" />
      <rect x="30" y="52" width="120" height="72" rx="7" fill="#D98BAC" />
      <rect x="25" y="40" width="130" height="22" rx="5" fill="#EBADCA" />
      <rect x="80" y="40" width="20" height="84" fill="#FBE4EF" />
      <path d="M90 39C35 37 44 0 67 18C77 25 86 34 90 39C145 37 136 0 113 18C103 25 94 34 90 39Z" fill="none" stroke="#BA5F8A" strokeWidth="6" />
      <g fill="#C77AA3">
        <path d="M16 21L19 28L26 31L19 34L16 41L13 34L6 31L13 28Z" />
        <path d="M160 4L163 11L170 14L163 17L160 24L157 17L150 14L157 11Z" />
        <circle cx="151" cy="85" r="3" />
        <circle cx="17" cy="91" r="2" />
      </g>
    </svg>
  )
}
