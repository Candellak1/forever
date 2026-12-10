import { useEffect, useRef, useState } from 'react'
import { acceptCall, acknowledgeIncomingCall, endCall, switchCallCamera, toggleCallTrack, useCall } from '../data/calls'
import { Icon } from '../ui/Icons'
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
    const unlock = () => {
      if (!window.AudioContext) return
      audio.current ??= new AudioContext()
      void audio.current.resume().catch(() => undefined)
      if (audio.current.state === 'running') {
        window.removeEventListener('pointerdown', unlock)
        window.removeEventListener('keydown', unlock)
      }
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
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

export function CallOverlay({ partner }: { partner: string }) {
  const call = useCall()
  const waiting = call?.phase === 'outgoing' || call?.phase === 'alerting'
  useRingtone(waiting ? 'outgoing' : call?.phase === 'incoming' && 'incoming')
  return call && <CallDialog call={call} partner={partner} />
}

function CallDialog({ call, partner }: { call: NonNullable<ReturnType<typeof useCall>>; partner: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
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
  const ringing = call.phase === 'incoming' || waiting
  const active = ['connecting', 'connected', 'reconnecting'].includes(call.phase)
  const summary = call.phase === 'incoming' ? `${status[call.phase]} · ${video ? 'видео' : 'аудио'}` : status[call.phase]
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <dialog ref={dialog} className={`forever-call ${hasVideo ? 'with-video' : ''}`} aria-labelledby="call-partner"
      onCancel={event => { event.preventDefault(); endCall() }}>
      <div className="forever-call-stage">
        {hasVideo && <video ref={remoteVideo} className="forever-call-remote" autoPlay playsInline muted />}
        {hasPreview && <video ref={localVideo} className={`forever-call-self ${call.front ? 'mirror' : ''}`}
          autoPlay playsInline muted hidden={!call.camera || call.switching} />}
        <div className="forever-call-profile">
          {!hasVideo && <div className={`forever-call-avatar ${ringing ? 'ringing' : ''}`} aria-hidden>
            {[...partner.trim()][0]?.toLocaleUpperCase('ru-RU') || <Icon name="user" size={40} />}
          </div>}
          <h2 id="call-partner">{partner}</h2>
          <p role="status">{call.reason ?? summary}</p>
          {call.startedAt && call.phase !== 'ended' && <time className="forever-call-clock">{clock}</time>}
        </div>
      </div>
      <audio ref={audio} autoPlay />
      {soundBlocked && call.remote && <button className="forever-call-audio" onClick={() => {
        void audio.current?.play().then(() => setSoundBlocked(false), () => undefined)
      }}>Включить звук звонка</button>}
      <div className="forever-call-controls">
        {call.phase === 'incoming' &&
          <button type="button" className="forever-call-control answer" onClick={acceptCall}><Phone />Принять</button>}
        {active && <button type="button" className="forever-call-control" aria-pressed={!call.mic} disabled={!call.local}
          onClick={() => toggleCallTrack('mic')}><Icon name="mic" />{call.mic ? 'Выкл. микрофон' : 'Вкл. микрофон'}</button>}
        {active && video && <>
          <button type="button" className="forever-call-control" aria-pressed={!call.camera} disabled={!call.local || call.switching}
            onClick={() => toggleCallTrack('camera')}><Icon name="video" />{call.camera ? 'Выкл. камеру' : 'Вкл. камеру'}</button>
          <button type="button" className="forever-call-control" disabled={!call.camera || !call.local || call.switching}
            onClick={() => void switchCallCamera()}><Icon name="flipCamera" />Сменить камеру</button>
        </>}
        <button type="button" className={`forever-call-control ${call.phase === 'ended' ? '' : 'hangup'}`} onClick={endCall}>
          <Icon name="close" />{call.phase === 'incoming' ? 'Отклонить' : call.phase === 'ended' ? 'Закрыть' : waiting ? 'Отменить' : 'Завершить'}
        </button>
      </div>
    </dialog>
  )
}
