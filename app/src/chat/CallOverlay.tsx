import { coverPage } from '../app/coverage'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { CALL_NOTICE, acceptCall, acknowledgeIncomingCall, endCall, switchCallCamera, toggleCallCamera, toggleCallMic, useCall } from '../data/calls'
import type { Member } from '../data/chat'
import { Icon } from '../ui/Icons'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { callDuration } from './time'
import { switchAudioOutput } from './callAudioOutput'
import { Phone } from './Calls'
import { useVoiceLevel } from './useVoiceLevel'
import { usePrefs, useTheme } from '../app/prefs'
import { Ambient } from '../app/flow/Ambient'
import './call.css'

const status = {
  incoming: 'Входящий звонок',
  outgoing: 'Вызов',
  alerting: 'Соединение',
  connecting: 'Соединение',
  connected: 'На связи',
  reconnecting: 'Восстанавливаем связь…',
}

function useRingtone(ringing: 'incoming' | 'outgoing' | false) {
  const audio = useRef<AudioContext | null>(null)
  useEffect(() => {
    const removeUnlock = () => {
      window.removeEventListener('click', unlock, true)
      window.removeEventListener('keydown', unlock, true)
    }
    const unlock = () => {
      if (!window.AudioContext) return
      audio.current ??= new AudioContext()
      void audio.current.resume().then(removeUnlock, () => undefined)
    }
    window.addEventListener('click', unlock, true)
    window.addEventListener('keydown', unlock, true)
    return () => {
      removeUnlock()
      void audio.current?.close().catch(() => undefined)
      audio.current = null
    }
  }, [])

  useEffect(() => {
    if (!ringing) return
    const notes = new Set<OscillatorNode>()
    const play = () => {
      const context = audio.current
      if (!context || context.state !== 'running' || document.hidden) return
      const tones = ringing === 'outgoing' ? [[0, 425, .85]] : [[0, 523.25, .46], [.24, 659.25, .46]]
      for (const [offset, frequency, duration] of tones) {
        const at = context.currentTime + offset
        const note = context.createOscillator()
        const volume = context.createGain()
        note.type = 'sine'
        note.frequency.value = frequency
        note.connect(volume)
        volume.connect(context.destination)
        volume.gain.setValueAtTime(0, at)
        volume.gain.linearRampToValueAtTime(.085, at + .035)
        volume.gain.exponentialRampToValueAtTime(.001, at + duration - .01)
        notes.add(note)
        note.onended = () => {
          notes.delete(note)
          note.disconnect()
          volume.disconnect()
        }
        note.start(at)
        note.stop(at + duration)
      }
    }
    play()
    const timer = window.setInterval(play, ringing === 'outgoing' ? 3500 : 2100)
    return () => {
      window.clearInterval(timer)
      for (const note of notes) note.stop()
    }
  }, [ringing])
}

export function CallOverlay({ partner, onChat }: { partner: Member; onChat: () => void }) {
  const call = useCall()
  const waiting = call?.phase === 'outgoing' || call?.phase === 'alerting'
  useRingtone(waiting ? 'outgoing' : call?.phase === 'incoming' && 'incoming')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let timer: number
    const show = (event: Event) => {
      setNotice((event as CustomEvent<string>).detail)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setNotice(''), 3500)
    }
    window.addEventListener(CALL_NOTICE, show)
    return () => {
      window.removeEventListener(CALL_NOTICE, show)
      window.clearTimeout(timer)
    }
  }, [])

  if (!call) return notice ? <div className="toast" role="status">{notice}</div> : null
  return call.phase === 'incoming'
    ? createPortal(<IncomingCall partner={partner} video={call.kind === 'video'} />, document.body)
    : <CallDialog call={call} partner={partner} onChat={onChat} />
}

function IncomingCall({ partner, video }: { partner: Member; video: boolean }) {
  useEffect(acknowledgeIncomingCall, [])
  return (
    <section className="forever-incoming" aria-label="Входящий звонок">
      <ProfileAvatar member={partner} className="forever-incoming-avatar" />
      <div className="forever-incoming-details" role="status">
        <b>{partner.name}</b>
        <span>{video ? 'Входящий видеозвонок' : 'Входящий аудиозвонок'}</span>
      </div>
      <button type="button" className="forever-incoming-action decline" aria-label="Отклонить" onClick={endCall}>
        <span className="hangup-icon"><Phone /></span>
      </button>
      <button type="button" className="forever-incoming-action answer" aria-label="Принять" onClick={acceptCall}><Phone /></button>
    </section>
  )
}

type Corner = 'tl' | 'tr' | 'bl' | 'br'
type CallView = NonNullable<ReturnType<typeof useCall>>

/** Три столбика «говорит» — как индикатор в привычных звонилках. */
function Talking({ on }: { on: boolean }) {
  return <span className={`call-talk ${on ? 'on' : ''}`} aria-hidden><i /><i /><i /></span>
}

function bindStream(stream: MediaStream | undefined) {
  return (element: HTMLVideoElement | null) => {
    if (element && element.srcObject !== (stream ?? null)) element.srcObject = stream ?? null
  }
}

function CallDialog({ call, partner, onChat }: { call: CallView; partner: Member; onChat: () => void }) {
  const { glass, live: liveSky } = usePrefs()
  const theme = useTheme()
  const dialog = useRef<HTMLDialogElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const halo = useRef<HTMLDivElement>(null)
  const [output, setOutput] = useState<'default' | 'speaker' | 'selected'>('default')
  const [outputError, setOutputError] = useState('')
  const [switchingOutput, setSwitchingOutput] = useState(false)
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [minimized, setMinimized] = useState(false)
  useEffect(() => {
    if (minimized) return
    const mobile = matchMedia('(max-width: 600px)')
    let release: (() => void) | undefined
    const update = () => {
      release?.()
      release = mobile.matches ? coverPage() : undefined
    }
    update()
    mobile.addEventListener('change', update)
    return () => {
      release?.()
      mobile.removeEventListener('change', update)
    }
  }, [minimized])
  const [immersive, setImmersive] = useState(false)
  const [swapped, setSwapped] = useState(false)
  const [corner, setCorner] = useState<Corner>('br')
  const [menu, setMenu] = useState(false)
  const [dragging, setDragging] = useState(false)

  const selfOn = Boolean(call.camera && call.local)
  const remoteOn = Boolean(call.remoteCamera && call.startedAt)
  const video = remoteOn
  const bothOn = selfOn && remoteOn
  const selfMain = bothOn && swapped
  const live = Boolean(call.startedAt)

  const partnerTalking = useVoiceLevel(call.remote, live, level => {
    halo.current?.style.setProperty('--voice', level.toFixed(3))
  })
  const meTalking = useVoiceLevel(call.local, live && call.mic)

  // Без видео собеседника режим «только видео» не нужен.
  const immersiveOn = immersive && video

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (minimized) {
      if (element.open) element.close()
      return
    }
    if (!element.open) element.showModal()
    // После сворачивания браузер мог приостановить видео — запускаем снова.
    element.querySelectorAll('video').forEach(item => void item.play().catch(() => undefined))
  }, [minimized])
  useEffect(() => () => dialog.current?.close(), [])

  useEffect(() => {
    if (!call.startedAt) return
    const startedAt = call.startedAt
    const update = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000))
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [call.startedAt, call.phase])

  useEffect(() => {
    const element = audio.current
    if (!element || !call.remote) return
    const stream = call.remote
    element.srcObject = stream
    void switchAudioOutput(element, false).catch(() => undefined)
    const play = () => {
      if (!stream.getAudioTracks().length) return
      void element.play().then(() => setSoundBlocked(false), () => setSoundBlocked(true))
    }
    stream.addEventListener('addtrack', play)
    play()
    return () => {
      stream.removeEventListener('addtrack', play)
      element.srcObject = null
    }
  }, [call.remote])

  const waiting = call.phase === 'outgoing' || call.phase === 'alerting'
  const changeOutput = async () => {
    const element = audio.current
    if (!element || switchingOutput) return
    setOutputError('')
    setSwitchingOutput(true)
    try {
      setOutput(await switchAudioOutput(element, output === 'default'))
    } catch (error) {
      setOutputError(error instanceof Error && error.name === 'Error' ? error.message : 'Не удалось переключить звуковой выход')
    } finally {
      setSwitchingOutput(false)
    }
  }
  const label = call.phase === 'reconnecting' || !call.startedAt ? status[call.phase] : callDuration(seconds)
  const timeLabel = call.startedAt && call.phase !== 'reconnecting'
    ? <time className="call-clock">{label}</time>
    : <span className="call-clock" role="status">{label}</span>

  // Своё окошко можно перетащить в любой угол. Короткое касание меняет окна местами.
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const onPipDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    dragged.current = false
  }
  const onPipMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    const dx = event.clientX - state.x
    const dy = event.clientY - state.y
    if (!state.moved && Math.hypot(dx, dy) < 8) return
    if (!state.moved) setDragging(true)
    state.moved = true
    dragged.current = true
    event.currentTarget.style.translate = `${dx}px ${dy}px`
  }
  const dropped = useRef<{ element: HTMLElement; rect: DOMRect } | null>(null)
  const settle = (element: HTMLElement, from: DOMRect) => {
    const to = element.getBoundingClientRect()
    const dx = from.left - to.left
    const dy = from.top - to.top
    setDragging(false)
    if (!dx && !dy) return
    element.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: 380, easing: 'cubic-bezier(.22,.62,.3,1)' })
  }
  const onPipUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    drag.current = null
    const element = event.currentTarget
    if (!state.moved) return
    const box = element.getBoundingClientRect()
    const stage = dialog.current?.getBoundingClientRect()
    element.style.translate = ''
    if (!stage) return settle(element, box)
    const right = box.left + box.width / 2 > stage.left + stage.width / 2
    const bottom = box.top + box.height / 2 > stage.top + stage.height / 2
    const next = `${bottom ? 'b' : 't'}${right ? 'r' : 'l'}` as Corner
    if (next === corner) return settle(element, box)
    // Окошко остаётся под пальцем и плавно доезжает до нового угла.
    dropped.current = { element, rect: box }
    setCorner(next)
  }
  useLayoutEffect(() => {
    const drop = dropped.current
    dropped.current = null
    if (drop) settle(drop.element, drop.rect)
  }, [corner])
  const pipHandlers = {
    onPointerDown: onPipDown, onPointerMove: onPipMove, onPointerUp: onPipUp, onPointerCancel: onPipUp,
    // Касание окошка не должно включать режим «только видео» на сцене под ним.
    // Короткое касание меняет окна местами; после перетаскивания браузер тоже шлёт click — его пропускаем.
    onClick: (event: ReactMouseEvent) => {
      event.stopPropagation()
      if (dragged.current) {
        dragged.current = false
        return
      }
      if (bothOn) setSwapped(value => !value)
    },
  }

  const pipTalking = selfMain ? partnerTalking : meTalking
  const pipName = selfMain ? partner.name : 'Вы'
  const pipClass = `call-tile pip corner-${corner} ${pipTalking ? 'talking' : ''} ${dragging ? 'dragging' : ''}`
  const pipBadge = (
    <span className="call-tile-name">{pipName}<Talking on={pipTalking} /></span>
  )
  const flip = (
    <button type="button" className="call-flip" disabled={call.switching}
      aria-label="Сменить камеру" onClick={event => { event.stopPropagation(); void switchCallCamera() }}>
      <Icon name="flipCamera" size={18} />
    </button>
  )

  const choose = (action: () => void) => () => { setMenu(false); action() }
  const classes = ['forever-call', glass ? 'glass' : 'solid', video ? 'with-video' : 'voice', immersiveOn ? 'immersive' : '', selfOn ? 'with-self' : '']

  return (
    <>
      <audio ref={audio} autoPlay />
      <dialog ref={dialog} className={classes.filter(Boolean).join(' ')} aria-labelledby="call-partner"
        onCancel={event => { event.preventDefault(); setMenu(false); setMinimized(true) }}>
        <div className="call-stage" onClick={() => { if (video && !menu) setImmersive(value => !value) }}>
          {/* Сезонный фон, как дома: зимой тихо идёт снег. Без «Живого фона» и при уменьшении движения — неподвижно. */}
          {!video && <div className="call-season" aria-hidden>{!minimized && <Ambient key={theme} density={0.55} live={liveSky} />}</div>}
          {!video && (
            <div className="call-hero">
              <h2 id="call-partner">{partner.name}</h2>
              {timeLabel}
              <div ref={halo} className={`call-halo ${partnerTalking ? 'talking' : ''} ${waiting ? 'waiting' : ''}`}>
                <div className="call-glow" aria-hidden><i /><i /><i /></div>
                <ProfileAvatar member={partner} className="call-avatar" />
              </div>
            </div>
          )}
          {remoteOn && (
            <div className={selfMain ? pipClass : 'call-tile main'} {...(selfMain ? pipHandlers : {})}>
              <video ref={bindStream(call.remote)} autoPlay playsInline muted />
              {selfMain && pipBadge}
            </div>
          )}
          {video && <div className="call-season over-video" aria-hidden>{!minimized && <Ambient key={theme} density={0.22} live={liveSky} />}</div>}
          {selfOn && (
            <div className={selfMain ? 'call-tile main' : pipClass} {...(selfMain ? {} : pipHandlers)}>
              <video ref={bindStream(call.local)} className={call.front ? 'mirror' : ''} autoPlay playsInline muted />
              {!selfMain && pipBadge}
              {!selfMain && flip}
            </div>
          )}
        </div>

        <header className="call-top">
          <button type="button" className="call-round" aria-label="Свернуть звонок"
            onClick={() => { setMenu(false); setMinimized(true) }}><Icon name="chevronDown" /></button>
          {video && (
            <div className="call-title">
              <h2 id="call-partner">{partner.name}<Talking on={partnerTalking && !selfMain} /></h2>
              {timeLabel}
            </div>
          )}
          <button type="button" className="call-round" aria-label="Ещё" aria-expanded={menu}
            onClick={() => setMenu(value => !value)}><Icon name="more" /></button>
        </header>

        {menu && (
          <>
            <button type="button" className="call-menu-scrim" aria-label="Закрыть меню" onClick={() => setMenu(false)} />
            <div className="call-menu" role="menu">
              <button type="button" role="menuitem" onClick={choose(() => { setMinimized(true); onChat() })}>
                <Icon name="chat" size={20} />Написать в чат
              </button>
              {bothOn && <button type="button" role="menuitem" onClick={choose(() => setSwapped(value => !value))}>
                <Icon name="video" size={20} />Поменять окна местами
              </button>}
              {selfOn && <button type="button" role="menuitem" disabled={call.switching} onClick={choose(() => void switchCallCamera())}>
                <Icon name="flipCamera" size={20} />Сменить камеру
              </button>}
              {video && <button type="button" role="menuitem" onClick={choose(() => setImmersive(true))}>
                <Icon name="expand" size={20} />Только видео
              </button>}
              <button type="button" role="menuitem" onClick={choose(() => setMinimized(true))}>
                <Icon name="chevronDown" size={20} />Свернуть звонок
              </button>
            </div>
          </>
        )}

        <div className="call-bottom">
          {(call.reason || outputError) && <p className="call-note" role="status">{call.reason ?? outputError}</p>}
          {soundBlocked && call.remote && <button type="button" className="call-note action" onClick={() => {
            void audio.current?.play().then(() => setSoundBlocked(false), () => undefined)
          }}>Включить звук звонка</button>}
          <div className="call-controls">
            <button type="button" className={`call-control ${output !== 'default' ? 'lit' : ''}`} aria-pressed={output !== 'default'}
              aria-label={output === 'default' ? 'Громкая связь' : 'Вернуть системный звук'}
              disabled={!call.startedAt || switchingOutput} onClick={() => void changeOutput()}><Icon name="speaker" size={26} /></button>
            <button type="button" className={`call-control ${call.mic ? '' : 'lit'}`} aria-pressed={!call.mic} disabled={!call.local}
              aria-label={call.mic ? 'Выкл. микрофон' : 'Вкл. микрофон'}
              onClick={toggleCallMic}><Icon name="mic" size={26} />{!call.mic && <Icon name="slash" size={26} className="control-slash" />}</button>
            <button type="button" className={`call-control ${call.camera ? '' : 'lit'}`} aria-pressed={call.camera} disabled={!call.startedAt || call.switching}
              aria-label={call.camera ? 'Выкл. камеру' : 'Вкл. камеру'}
              onClick={() => void toggleCallCamera()}><Icon name="video" size={26} />{!call.camera && <Icon name="slash" size={26} className="control-slash" />}</button>
            <button type="button" className="call-control hangup" aria-label={waiting ? 'Отменить' : 'Завершить'} onClick={endCall}>
              <span className="hangup-icon"><Phone /></span>
            </button>
          </div>
        </div>
      </dialog>

      {minimized && createPortal(
        <div className={`forever-call-mini ${glass ? 'glass' : 'solid'}`}>
          <button type="button" className="call-mini-open" aria-label="Вернуться к звонку" onClick={() => setMinimized(false)}>
            <span className={`call-mini-avatar ${partnerTalking ? 'talking' : ''}`}><ProfileAvatar member={partner} className="call-mini-photo" /></span>
            <span className="call-mini-text">
              <b>{partner.name}</b>
              <span>{label}<Talking on={partnerTalking} /></span>
            </span>
          </button>
          <button type="button" className="call-mini-end" aria-label={waiting ? 'Отменить' : 'Завершить'} onClick={endCall}>
            <span className="hangup-icon"><Phone /></span>
          </button>
        </div>,
        document.body,
      )}
    </>
  )
}
