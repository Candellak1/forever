import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CALL_NOTICE, acceptCall, acknowledgeIncomingCall, endCall, switchCallCamera, toggleCallCamera, toggleCallMic, useCall } from '../data/calls'
import type { Member } from '../data/chat'
import { Icon } from '../ui/Icons'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { callDuration } from './time'
import { switchAudioOutput } from './callAudioOutput'
import { Phone } from './Calls'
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

export function CallOverlay({ partner }: { partner: Member }) {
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
    : <CallDialog call={call} partner={partner} />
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

function CallDialog({ call, partner }: { call: NonNullable<ReturnType<typeof useCall>>; partner: Member }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const [output, setOutput] = useState<'default' | 'speaker' | 'selected'>('default')
  const [outputError, setOutputError] = useState('')
  const [switchingOutput, setSwitchingOutput] = useState(false)
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const hasPreview = Boolean(call.camera && call.local)
  const hasVideo = Boolean(call.remoteCamera && call.startedAt)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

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

  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = call.remote ?? null
  }, [call.remote, hasVideo])
  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = call.local ?? null
  }, [call.local, hasPreview])

  const waiting = call.phase === 'outgoing' || call.phase === 'alerting'
  const summary = status[call.phase]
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
  const clock = callDuration(seconds)

  return (
    <dialog ref={dialog} className={`forever-call ${hasVideo ? 'with-video' : ''}`} aria-labelledby="call-partner"
      onCancel={event => { event.preventDefault(); endCall() }}>
      <div className="forever-call-stage">
        {hasVideo && <video ref={remoteVideo} className="forever-call-remote" autoPlay playsInline muted />}
        {hasPreview && <div className="forever-call-preview">
          <video ref={localVideo} className={`forever-call-self ${call.front ? 'mirror' : ''}`} autoPlay playsInline muted />
          <button type="button" className="forever-call-flip" disabled={call.switching}
            aria-label="Сменить камеру" onClick={() => void switchCallCamera()}><Icon name="flipCamera" size={18} /></button>
        </div>}
        <div className="forever-call-profile">
          <h2 id="call-partner">{partner.name}</h2>
          {(call.phase !== 'connected' || call.reason) && <p role="status">{call.reason ?? summary}</p>}
          {call.phase === 'connected' && !call.reason && <span className="sr-only" role="status">На связи</span>}
          {call.startedAt && <time className="forever-call-clock">{clock}</time>}
        </div>
        {!hasVideo && <div className="forever-call-halo animated">
          <ProfileAvatar member={partner} className="forever-call-avatar" />
        </div>}
      </div>
      <audio ref={audio} autoPlay />
      {soundBlocked && call.remote && <button className="forever-call-audio" onClick={() => {
        void audio.current?.play().then(() => setSoundBlocked(false), () => undefined)
      }}>Включить звук звонка</button>}
      {outputError && <p className="forever-call-output-note" role="status">{outputError}</p>}
      <div className="forever-call-controls">
        <button type="button" className="forever-call-control" aria-pressed={output === 'speaker'}
          aria-label={output === 'default' ? 'Громкая связь' : 'Вернуть системный звук'}
          disabled={!call.startedAt || switchingOutput} onClick={() => void changeOutput()}><Icon name="speaker" /></button>
        <button type="button" className="forever-call-control" aria-pressed={!call.mic} disabled={!call.local}
          aria-label={call.mic ? 'Выкл. микрофон' : 'Вкл. микрофон'}
          onClick={toggleCallMic}><Icon name="mic" />{!call.mic && <Icon name="slash" className="control-slash" />}</button>
        <button type="button" className="forever-call-control camera" aria-pressed={call.camera} disabled={!call.startedAt || call.switching}
          aria-label={call.camera ? 'Выкл. камеру' : 'Вкл. камеру'}
          onClick={() => void toggleCallCamera()}><Icon name="video" />{!call.camera && <Icon name="slash" className="control-slash" />}</button>
        <button type="button" className="forever-call-control hangup" aria-label={waiting ? 'Отменить' : 'Завершить'} onClick={endCall}>
          <span className="hangup-icon"><Phone /></span>
        </button>
      </div>
    </dialog>
  )
}
