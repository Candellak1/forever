import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icons'

export const PLAYBACK_START = 'forever-playback-start'

export function announcePlayback(media: HTMLMediaElement) {
  window.dispatchEvent(new CustomEvent(PLAYBACK_START, { detail: media }))
}

export function PlaybackBar({ header, label, closeLabel, playing, rate, progress, onToggle, onRate, onClose }: {
  header: Element
  label: string
  closeLabel: string
  playing: boolean
  rate: number
  progress: number
  onToggle: () => void
  onRate: () => void
  onClose: () => void
}) {
  return createPortal(
    <div className="watch-bar" role="group" aria-label={label}
      onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}>
      <button type="button" aria-label={playing ? 'Пауза' : 'Продолжить'} onClick={onToggle}>
        {playing ? <span className="pause-bars" /> : <Icon name="play" />}
      </button>
      <span>{label}</span>
      <button type="button" aria-label={`Скорость ${rate}×`} onClick={onRate}>{rate}×</button>
      <button type="button" aria-label={closeLabel} onClick={onClose}><Icon name="close" /></button>
      <i aria-hidden style={{ width: progress * 100 + '%' }} />
    </div>,
    header,
  )
}
