import type { SVGProps } from 'react'

// Пиктограммы на сетке 24×24, линия 1.75, скруглённые концы (DESIGN.md → Иконки).
const paths = {
  home: <path d="m2.5 11 9.5-7.6 9.5 7.6M5 9.6V20.5h5v-6h4v6h5V9.6" />,
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.3-4.6A8.5 8.5 0 1 1 21 11.5Z" />,
  love: <path d="M12 20.5C9 18.6 2.5 14.2 2.5 8.6a4.8 4.8 0 0 1 9.5-1 4.8 4.8 0 0 1 9.5 1c0 5.6-6.5 10-9.5 11.9Z" />,
  memory: (
    <>
      <rect x="3" y="7" width="14" height="14" rx="3" />
      <path d="m9.5 3.2 8.3 1.1q3 .4 2.7 3.4l-1 8.3M4 17.5l4-4 3 3 2-2 4 4" />
      <circle cx="7.5" cy="11" r="1" />
    </>
  ),
  plans: (
    <path d="M10 20.5H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2V10M3 9h18M7.5 2.5v4m9-4v4M17 21q-7.5-4.6-4.8-7.7 2-1.9 4.8.9 2.8-2.8 4.8-.9 2.7 3.1-4.8 7.7Z" />
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8 14 4.6l2.7-.4.9 2.6 2.4 1.3-.6 2.6 1.6 2.3-1.6 2.3.6 2.6-2.4 1.3-.9 2.6-2.7-.4L12 21.2 10 19.4l-2.7.4-.9-2.6L4 15.9l.6-2.6L3 11l1.6-2.3L4 6.1l2.4-1.3.9-2.6 2.7.4Z" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  send: <path d="M12 19.5V5m-6 6 6-6 6 6" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </>
  ),
  clip: <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />,
  keyboard: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="4" />
      <path d="M5.5 8h.1M8.75 8h.1M12 8h.1M15.25 8h.1M18.5 8h.1M7 12h.1M10.3 12h.1M13.6 12h.1M17 12h.1M8 16h8" />
    </>
  ),
  camera: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  video: <path d="M3 8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v1.5l4-3v11l-4-3V16a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z" />,
  speaker: <path d="M3 9h4l5-4v14l-5-4H3Zm13 0a4 4 0 0 1 0 6m2-9a7.5 7.5 0 0 1 0 12" />,
  slash: <path d="m4 4 16 16" />,
  flipCamera: <path d="M5 8a8 8 0 0 1 13-2l2 3M20 4v5h-5m4 7a8 8 0 0 1-13 2l-2-3m0 5v-5h5" />,
  back: <path d="M15 5 8 12l7 7" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 15v2.5a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V15" />,
  play: <path d="M8 5.5v13l10.5-6.5Z" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  checks: <path d="m2.5 12.5 4.5 4.5 9.5-9.5M12 16l1 1 9.5-9.5" />,
  reply: <path d="M9.5 7 4 12l5.5 5M4 12h10a6 6 0 0 1 6 6v1" />,
  forward: <path d="m14 4 7 6.5-7 6.5v-4c-5 0-8.5 2-11 6 .5-7 4-11 11-11Z" />,
  pin: <path d="m3 21 6.5-6.5M5 10l9 9 1-3.5 4-4 1.5-.5a1 1 0 0 0 .4-1.7L14.7 3a1 1 0 0 0-1.7.4L12.5 5l-4 4Z" />,
  edit: <path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16Z" />,
  pencil: (
    <g className="pencil">
      <path d="m2.8 21.2 1.5-6.3L15.6 3.6a2.4 2.4 0 0 1 3.4 0L20.4 5a2.4 2.4 0 0 1 0 3.4L9.1 19.7Z" />
      <path d="m13.3 5.9 4.8 4.8M4.3 14.9l4.8 4.8" />
      <path d="m2.8 21.2.7-3 2.3 2.3Z" fill="currentColor" stroke="none" />
    </g>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="3" />
      <path d="M16 4.5A1.5 1.5 0 0 0 14.5 3H6a3 3 0 0 0-3 3v8.5A1.5 1.5 0 0 0 4.5 16" />
    </>
  ),
  bookmark: <path d="M6 3.5h12v17l-6-4.5-6 4.5Z" />,
  palette: (
    <>
      <path d="M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-3.6 3.5H15a2 2 0 0 0-1.4 3.4c.8.9.3 2.1-1.6 2.1Z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="11" cy="7" r="1" />
      <circle cx="16" cy="8.5" r="1" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  more: (
    <>
      <circle cx="12" cy="5.5" r="1.15" fill="currentColor" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" />
      <circle cx="12" cy="18.5" r="1.15" fill="currentColor" />
    </>
  ),
  trash: <path d="M4 6.5h16M9.5 6.5V4.2q0-.7.7-.7h3.6q.7 0 .7.7v2.3M6.2 6.5l.9 12.6q.1 1.4 1.5 1.4h6.8q1.4 0 1.5-1.4l.9-12.6M10 10.5v6M14 10.5v6" />,
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
}

export type IconName = keyof typeof paths

export function Icon({ name, size = 24, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {paths[name]}
    </svg>
  )
}
