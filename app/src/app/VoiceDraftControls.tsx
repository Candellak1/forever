import { Icon } from '../ui/Icons'
import { finishInput } from './finishInput'
import type { useVoiceDraft } from './useVoiceDraft'

type Props = { voice: ReturnType<typeof useVoiceDraft>; disabled?: boolean; beforeStart?: () => void }

export function VoiceDraftControls({ voice, disabled, beforeStart }: Props) {
  if (voice.seconds === null) return (
    <button className="memory-record" disabled={disabled} onClick={() => { finishInput(); beforeStart?.(); void voice.start() }}>
      <Icon name="mic" size={20} />Записать голосовое
    </button>
  )
  return (
    <div className="memory-recording">
      <button className="icon-btn" aria-label="Отменить запись" onClick={voice.cancel}><Icon name="close" /></button>
      {voice.seconds < 0 ? 'Ждём доступа к микрофону…' : (
        <>
          <span>{Math.floor(voice.seconds / 60)}:{String(voice.seconds % 60).padStart(2, '0')} / 5:00</span>
          <button className="memory-record" onClick={voice.stop}>Завершить</button>
        </>
      )}
    </div>
  )
}
