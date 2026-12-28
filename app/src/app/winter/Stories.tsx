import { useEffect, useRef, useState } from 'react'
import { useVoicePlayback } from '../../chat/useVoicePlayback'
import { useAsset } from './model'
import type { Assets, Shot } from './model'

export function Frame({ shot, assets }: { shot: Shot; assets?: Assets }) {
  const { src, failed, retry } = useAsset(shot.mediaId, assets)
  if (failed) return <button onClick={retry}>Загрузить ещё раз</button>
  if (!src) return <span>Загружаем…</span>
  return shot.kind === 'video' ? <video playsInline controls src={src} /> : <img alt={shot.caption || 'Снимок из альбома'} src={src} />
}

type Playback = { onPlaying?: (active: boolean) => void }

export function Voice({ id, assets, onPlaying }: Playback & { id: string; assets?: Assets }) {
  const { src, failed, retry } = useAsset(id, assets)
  if (failed) return <button onClick={retry}>Загрузить голос ещё раз</button>
  return src ? <VoicePlayer key={src} src={src} onPlaying={onPlaying} /> : <small>Загружаем…</small>
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

function VoicePlayer({ src, onPlaying }: Playback & { src: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const { status, toggle, playbackError } = useVoicePlayback(audio, src, 1)
  const [playing, play] = useState(false)
  const [elapsed, time] = useState(0)
  const [duration, setDuration] = useState(0)
  useEffect(() => {
    const player = audio.current
    return () => { player?.pause(); onPlaying?.(false) }
  }, [onPlaying])

  function change(active: boolean) {
    play(active)
    onPlaying?.(active)
  }
  const action = status === 'converting' ? 'Готовим звук…' : status === 'failed' ? 'Повторить' :
    playing ? 'Пауза' : elapsed ? 'Продолжить' : 'Послушать'
  return <div className="ny-voice">
    <audio ref={audio} src={src} preload="metadata" onPlaying={() => change(true)} onPause={() => change(false)}
      onEnded={() => { time(0); change(false) }}
      onDurationChange={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
      onTimeUpdate={e => time(e.currentTarget.ended ? 0 : e.currentTarget.currentTime)}
      onError={() => { change(false); playbackError() }} />
    <button onClick={toggle} disabled={status === 'converting'}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d={playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3L21 12 6 21Z'} />
      </svg>{action}
    </button>
    {status === 'failed' ? <small role="status">Не удалось воспроизвести</small> : <>
      {duration > 0 && <input type="range" min="0" max={duration} value={elapsed} step="0.1"
        aria-label="Перемотка записи" aria-valuetext={clock(elapsed) + ' из ' + clock(duration)}
        onChange={e => { if (audio.current) audio.current.currentTime = e.currentTarget.valueAsNumber }} />}
      <small>{clock(elapsed || (playing ? 0 : duration))}</small>
    </>}
  </div>
}
