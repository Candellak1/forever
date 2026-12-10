import { useEffect, useRef, useState } from 'react'
import { acceptCall, acknowledgeIncomingCall, endCall, switchCallCamera, toggleCallTrack, useCall } from '../data/calls'
import type { Member } from '../data/chat'
import { Icon } from '../ui/Icons'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { callDuration } from './time'
import { Phone } from './Calls'
import './call.css'

const status = {
  incoming: 'Входящий звонок',
  outgoing: 'Вызов',
  alerting: 'Соединение',
  connecting: 'Соединение',
  connected: 'На связи',
  reconnecting: 'Восстанавливаем связь…',
  ended: 'Звонок завершён',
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
  return call && <CallDialog call={call} partner={partner} />
}

function CallDialog({ call, partner }: { call: NonNullable<ReturnType<typeof useCall>>; partner: Member }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const [speakerMuted, setSpeakerMuted] = useState(false)
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const video = call.kind === 'video'
  const hasPreview = Boolean(video && call.local && call.phase !== 'ended')
  const hasVideo = Boolean(video && call.startedAt && call.phase !== 'ended')

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    if (call.phase === 'incoming') acknowledgeIncomingCall()
  }, [call.phase])

  useEffect(() => {
    if (!call.startedAt || call.phase === 'ended') return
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
  const active = ['connecting', 'connected', 'reconnecting'].includes(call.phase)
  const summary = call.phase === 'incoming' ? `${status[call.phase]} · ${video ? 'видео' : 'аудио'}` : status[call.phase]
  const clock = callDuration(seconds)

  return (
    <dialog ref={dialog} className={`forever-call ${hasVideo ? 'with-video' : ''}`} aria-labelledby="call-partner"
      onCancel={event => { event.preventDefault(); endCall() }}>
      <div className="forever-call-stage">
        {hasVideo && <video ref={remoteVideo} className="forever-call-remote" autoPlay playsInline muted />}
        {hasPreview && <video ref={localVideo} className={`forever-call-self ${call.front ? 'mirror' : ''}`}
          autoPlay playsInline muted hidden={!call.camera || call.switching} />}
        <div className="forever-call-profile">
          <h2 id="call-partner">{partner.name}</h2>
          {(call.phase !== 'connected' || call.reason) && <p role="status">{call.reason ?? summary}</p>}
          {call.phase === 'connected' && !call.reason && <span className="sr-only" role="status">На связи</span>}
          {call.startedAt && call.phase !== 'ended' && <time className="forever-call-clock">{clock}</time>}
        </div>
        {!hasVideo && <div className={`forever-call-halo ${call.phase !== 'ended' ? 'animated' : ''}`}>
          <ProfileAvatar member={partner} className="forever-call-avatar" />
        </div>}
      </div>
      <audio ref={audio} autoPlay muted={speakerMuted} />
      {soundBlocked && call.remote && <button className="forever-call-audio" onClick={() => {
        void audio.current?.play().then(() => setSoundBlocked(false), () => undefined)
      }}>Включить звук звонка</button>}
      <div className="forever-call-controls">
        {call.phase === 'incoming' &&
          <button type="button" className="forever-call-control answer" aria-label="Принять" onClick={acceptCall}><Phone /></button>}
        {active && <>
          <button type="button" className="forever-call-control" aria-pressed={speakerMuted}
            aria-label={speakerMuted ? 'Включить звук' : 'Выключить звук'}
            onClick={() => setSpeakerMuted(value => !value)}><Icon name="speaker" />{speakerMuted && <Icon name="slash" className="control-slash" />}</button>
          <button type="button" className="forever-call-control" aria-pressed={!call.mic} disabled={!call.local}
            aria-label={call.mic ? 'Выкл. микрофон' : 'Вкл. микрофон'}
            onClick={() => toggleCallTrack('mic')}><Icon name="mic" />{!call.mic && <Icon name="slash" className="control-slash" />}</button>
        </>}
        {active && video && <>
          <button type="button" className="forever-call-control" aria-pressed={!call.camera} disabled={!call.local || call.switching}
            aria-label={call.camera ? 'Выкл. камеру' : 'Вкл. камеру'}
            onClick={() => toggleCallTrack('camera')}><Icon name="video" />{!call.camera && <Icon name="slash" className="control-slash" />}</button>
          <button type="button" className="forever-call-control" disabled={!call.camera || !call.local || call.switching}
            aria-label="Сменить камеру" onClick={() => void switchCallCamera()}><Icon name="flipCamera" /></button>
        </>}
        <button type="button" className={`forever-call-control ${call.phase === 'ended' ? '' : 'hangup'}`}
          aria-label={call.phase === 'incoming' ? 'Отклонить' : call.phase === 'ended' ? 'Закрыть' : waiting ? 'Отменить' : 'Завершить'}
          onClick={endCall}>
          {call.phase === 'ended' ? <Icon name="close" /> : <span className="hangup-icon"><Phone /></span>}
        </button>
      </div>
    </dialog>
  )
}
