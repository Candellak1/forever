import { useEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { animatePage } from '../app/coverage'
import { Icon } from '../ui/Icons'
import { time } from './time'

export const PLAYBACK_START = 'forever-playback-start'

export function announcePlayback(media: HTMLMediaElement) {
  window.dispatchEvent(new CustomEvent(PLAYBACK_START, { detail: media }))
}

const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' })

export function PlaybackBar({ header, label, sender, createdAt, closeLabel, playing, rate, media, duration, onToggle, onRate, onClose }: {
  header: Element
  label: string
  sender: string
  createdAt: number
  closeLabel: string
  playing: boolean
  rate: number
  media: RefObject<HTMLMediaElement | null>
  duration: number
  onToggle: () => void
  onRate: () => void
  onClose: () => void
}) {
  const line = useRef<HTMLElement>(null)

  useEffect(() => {
    const player = media.current
    const indicator = line.current
    if (!player || !indicator) return

    let previous = -1
    const draw = () => {
      const total = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : duration
      const progress = total ? Math.max(0, Math.min(1, player.currentTime / total)) : 0
      if (progress === previous) return
      previous = progress
      indicator.style.transform = `scaleX(${progress})`
    }

    if (playing) return animatePage(draw)
    // Paused media can still be scrubbed without a running frame loop.
    draw()

    const events = ['timeupdate', 'seeking', 'seeked', 'durationchange']
    events.forEach(event => player.addEventListener(event, draw))
    return () => {
      events.forEach(event => player.removeEventListener(event, draw))
    }
  }, [media, duration, playing])

  return createPortal(
    <div className="watch-bar" role="group" aria-label={label}
      onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}>
      <button type="button" className="watch-toggle" aria-label={playing ? 'Пауза' : 'Продолжить'} onClick={onToggle}>
        {playing ? (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
            <rect x="4" y="3" width="4.5" height="14" rx="1" />
            <rect x="11.5" y="3" width="4.5" height="14" rx="1" />
          </svg>
        ) : <Icon name="play" size={20} fill="currentColor" />}
      </button>
      <div className="watch-info">
        <strong title={sender}>{sender}</strong>
        <time dateTime={new Date(createdAt).toISOString()}>{shortDate.format(createdAt)} в {time(createdAt)}</time>
      </div>
      <button type="button" className="watch-rate" aria-label={`Скорость ${rate}×`} onClick={onRate}>
        <span>{String(rate).replace('.', ',')}×</span>
      </button>
      <button type="button" className="watch-close" aria-label={closeLabel} onClick={onClose}>
        <Icon name="close" size={25} strokeWidth={2.2} />
      </button>
      <i ref={line} aria-hidden />
    </div>,
    header,
  )
}
