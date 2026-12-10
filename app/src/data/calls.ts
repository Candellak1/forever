import { useSyncExternalStore } from 'react'

export type CallKind = 'audio' | 'video'
export type CallSignal =
  | { action: 'invite'; kind: CallKind }
  | { action: 'ringing'; deviceId?: string }
  | { action: 'withdrawn' }
  | { action: 'camera'; enabled: boolean }
  | { action: 'accept' | 'accepted' | 'decline' | 'connected' }
  | { action: 'offer' | 'answer'; sdp: string }
  | { action: 'ice'; candidate: RTCIceCandidateInit }
  | { action: 'end'; reason?: string }

type Phase = 'incoming' | 'outgoing' | 'alerting' | 'connecting' | 'connected' | 'reconnecting' | 'ended'
type View = {
  kind: CallKind
  phase: Phase
  mic: boolean
  camera: boolean
  remoteCamera: boolean
  switching?: boolean
  local?: MediaStream
  remote?: MediaStream
  front: boolean
  startedAt?: number
  reason?: string
}
type Session = {
  id: string
  outgoing: boolean
  send: (signal: CallSignal) => boolean
  media?: Promise<RTCPeerConnection | undefined>
  peer?: RTCPeerConnection
  videoSender?: RTCRtpSender
  local?: MediaStream
  remote?: MediaStream
  candidates: RTCIceCandidateInit[]
  signals: Promise<void>
  timer?: number
}

const noConnection = 'Нет связи с сервером Forever'
const failedConnection = 'Не удалось соединиться. Попробуй другую сеть.'
const reasons: Record<string, string> = {
  busy: 'На другом устройстве уже идёт звонок',
  retry: 'Попробуй позвонить ещё раз',
  unanswered: 'Ответа нет',
  declined: 'Звонок отклонён',
  ended: 'Звонок завершён',
  disconnected: 'Связь прервалась',
  'setup-timeout': failedConnection,
}
const listeners = new Set<() => void>()
let session: Session | undefined
let view: View | null = null

function publish(next: View | null) {
  view = next
  for (const listener of listeners) listener()
}

export function useCall() {
  return useSyncExternalStore(listener => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, () => view)
}

function open(id: string, kind: CallKind, outgoing: boolean, send: Session['send']) {
  const call: Session = { id, outgoing, send, candidates: [], signals: Promise.resolve() }
  session = call
  publish({ kind, phase: outgoing ? 'outgoing' : 'incoming', front: true, mic: true, camera: kind === 'video', remoteCamera: kind === 'video' })
  return call
}

function close(call: Session, reason?: string) {
  if (session !== call) return
  session = undefined
  window.clearTimeout(call.timer)
  call.peer?.close()
  call.local?.getTracks().forEach(track => track.stop())
  if (view && reason) publish({ ...view, phase: 'ended', local: undefined, remote: undefined, reason })
  else publish(null)
}

function fail(call: Session, reason: string) {
  if (session !== call) return
  call.send({ action: 'end' })
  close(call, reason)
}

function supported() {
  return window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof RTCPeerConnection === 'function'
}

export function startCall(kind: CallKind, sendSignal: (id: string, signal: CallSignal) => boolean) {
  if (session) return
  const id = crypto.randomUUID?.()
  if (!id || !supported()) {
    publish({ kind, phase: 'ended', front: true, mic: false, camera: false, remoteCamera: false, reason: 'Для звонков открой Forever по HTTPS в браузере с доступом к камере и микрофону' })
    return
  }
  const call = open(id, kind, true, signal => sendSignal(id, signal))
  if (!call.send({ action: 'invite', kind })) return close(call, noConnection)
  prepare(call, kind)
}

export function acknowledgeIncomingCall() {
  if (view?.phase === 'incoming' && !document.hidden) session?.send({ action: 'ringing' })
}

export function acceptCall() {
  const call = session
  if (!call || view?.phase !== 'incoming') return
  if (!supported()) {
    call.send({ action: 'decline' })
    return close(call, 'Для звонков открой Forever по HTTPS в браузере с доступом к камере и микрофону')
  }
  if (!call.send({ action: 'accept' })) return close(call, noConnection)
  const { kind } = view
  publish({ ...view, phase: 'connecting' })
  prepare(call, kind)
}

export function endCall() {
  const call = session
  if (call) {
    call.send({ action: view?.phase === 'incoming' ? 'decline' : 'end' })
    close(call)
  } else publish(null)
}

export function leaveCall() {
  const call = session
  if (call) {
    if (view?.phase !== 'incoming') call.send({ action: 'end' })
    close(call)
  }
}

export function disconnectCall() {
  if (session) close(session, noConnection)
}

function prepare(call: Session, kind: CallKind) {
  call.media = createPeer(call, kind).catch((error: unknown) => {
    const name = error instanceof DOMException ? error.name : ''
    const devices = kind === 'video' ? 'камеру и микрофон' : 'микрофон'
    const reason = name === 'NotAllowedError' ? `Разреши доступ к устройствам в настройках браузера: ${devices}`
      : name === 'NotFoundError' || name === 'NotReadableError' ? `Не удалось включить ${devices}` : failedConnection
    fail(call, reason)
    return undefined
  })
}

async function createPeer(call: Session, kind: CallKind) {
  const local = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: kind === 'video' && { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
  })
  if (session !== call) {
    local.getTracks().forEach(track => track.stop())
    return undefined
  }
  call.local = local
  call.remote = new MediaStream()
  const stun = import.meta.env.VITE_FOREVER_STUN_URL ?? 'stun:stun.l.google.com:19302'
  const peer = new RTCPeerConnection({ iceServers: stun ? [{ urls: stun }] : [] })
  call.peer = peer
  publish({ ...view!, local, remote: call.remote })

  peer.ontrack = ({ track }) => call.remote?.addTrack(track)
  peer.onicecandidate = ({ candidate }) => {
    if (session === call && candidate?.candidate) call.send({ action: 'ice', candidate: candidate.toJSON() })
  }
  peer.onconnectionstatechange = () => {
    if (session !== call || !view) return
    window.clearTimeout(call.timer)
    if (peer.connectionState === 'connected') {
      call.send({ action: 'connected' })
      publish({ ...view, phase: 'connected', startedAt: view.startedAt ?? Date.now() })
    } else if (peer.connectionState === 'failed') fail(call, failedConnection)
    else if (peer.connectionState === 'disconnected') {
      if (view.startedAt) publish({ ...view, phase: 'reconnecting' })
      call.timer = window.setTimeout(() => fail(call, 'Связь прервалась'), 12_000)
    }
  }
  for (const track of local.getAudioTracks()) peer.addTrack(track, local)
  // The offer reserves a video path even when the caller's camera is off.
  // The callee attaches to the video transceiver created by that offer.
  if (call.outgoing) {
    call.videoSender = peer.addTransceiver(local.getVideoTracks()[0] ?? 'video', { streams: [local], direction: 'sendrecv' }).sender
  }
  return peer
}

export function receiveCallSignal(id: string, signal: CallSignal, sendSignal: (id: string, signal: CallSignal) => boolean) {
  if (signal.action === 'invite') {
    if (document.hidden || (session && (!session.outgoing || view?.phase !== 'outgoing'))) return
    // The server decides which invite wins if both participants dial at once.
    if (session) close(session)
    open(id, signal.kind, false, data => sendSignal(id, data))
    return
  }
  const call = session
  if (!call || call.id !== id) return
  if (signal.action === 'withdrawn' && view?.phase === 'incoming') return close(call)
  if (signal.action === 'ringing') {
    if (view?.phase === 'outgoing') publish({ ...view, phase: 'alerting' })
    return
  }
  if (signal.action === 'accepted' && (view?.phase === 'outgoing' || view?.phase === 'alerting')) {
    publish({ ...view, phase: 'connecting' })
  }
  if (signal.action === 'camera') {
    if (view) publish({ ...view, remoteCamera: signal.enabled })
    return
  }
  if (signal.action === 'end') {
    close(call, view?.phase === 'incoming' || signal.reason === 'answered-elsewhere' ? undefined : reasons[signal.reason ?? ''] ?? 'Звонок завершён')
    return
  }
  call.signals = call.signals.then(async () => {
    if (session !== call) return
    const peer = await call.media
    if (!peer || session !== call) return
    if (signal.action === 'accepted') {
      if (call.outgoing) {
        await peer.setLocalDescription(await peer.createOffer())
        if (session === call && peer.localDescription) call.send({ action: 'offer', sdp: peer.localDescription.sdp })
      }
    }
    if (signal.action === 'ice') {
      if (peer.remoteDescription) await addIce(peer, signal.candidate)
      else call.candidates.push(signal.candidate)
    }
    if (signal.action === 'offer' || signal.action === 'answer') {
      await peer.setRemoteDescription({ type: signal.action, sdp: signal.sdp })
      for (const candidate of call.candidates.splice(0)) await addIce(peer, candidate)
      if (signal.action === 'offer' && session === call) {
        const video = peer.getTransceivers().find(item => item.receiver.track.kind === 'video' && item.mid !== null)
        if (video && call.local) {
          video.direction = 'sendrecv'
          call.videoSender = video.sender
          video.sender.setStreams(call.local)
          await video.sender.replaceTrack(call.local.getVideoTracks()[0] ?? null)
        }
        await peer.setLocalDescription(await peer.createAnswer())
        if (session === call && peer.localDescription) call.send({ action: 'answer', sdp: peer.localDescription.sdp })
      }
    }
  }).catch(() => fail(call, failedConnection))
}

async function addIce(peer: RTCPeerConnection, candidate: RTCIceCandidateInit) {
  // A candidate can become stale while other candidates can still connect the call.
  await peer.addIceCandidate(candidate).catch(() => undefined)
}

export function toggleCallMic() {
  const track = session?.local?.getAudioTracks()[0]
  if (!track || !view) return
  track.enabled = !view.mic
  publish({ ...view, mic: track.enabled })
}

export async function toggleCallCamera() {
  const call = session
  const current = view
  const sender = call?.videoSender
  const local = call?.local
  if (!call || !current?.startedAt || current.switching || !sender || !local) return
  publish({ ...current, switching: true, reason: undefined })
  let track: MediaStreamTrack | undefined
  try {
    if (current.camera) {
      const previous = sender.track
      await sender.replaceTrack(null)
      if (previous) {
        previous.stop()
        local.removeTrack(previous)
      }
    } else {
      const direction = call.peer?.getTransceivers().find(item => item.sender === sender)?.currentDirection
      if (direction !== 'sendrecv' && direction !== 'sendonly') {
        if (session === call && view) publish({ ...view, switching: false, reason: 'Для видео обновите Forever на обоих устройствах' })
        return
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: current.front ? 'user' : 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
      })
      track = stream.getVideoTracks()[0]
      if (!track || session !== call) {
        track?.stop()
        return
      }
      await sender.replaceTrack(track)
      if (session !== call) {
        track.stop()
        return
      }
      local.addTrack(track)
    }
    if (session === call && view) {
      const enabled = !current.camera
      call.send({ action: 'camera', enabled })
      publish({ ...view, camera: enabled, switching: false })
    }
  } catch {
    track?.stop()
    if (session === call && view) publish({ ...view, switching: false, reason: 'Не удалось переключить камеру' })
  }
}

export async function switchCallCamera() {
  const call = session
  const local = call?.local
  const current = view
  const sender = call?.videoSender
  const old = sender?.track
  if (!call || !local || !current?.camera || current.switching || !sender || !old) return
  publish({ ...current, switching: true, reason: undefined })
  const previousDevice = old.getSettings().deviceId
  old.stop()
  local.removeTrack(old)

  const attach = async (front: boolean, deviceId?: string) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { exact: front ? 'user' : 'environment' } }),
        width: { ideal: 640 }, height: { ideal: 480 },
      },
    })
    const track = stream.getVideoTracks()[0]
    try {
      if (session !== call || !track) throw new Error()
      await sender.replaceTrack(track)
      if (session !== call) throw new Error()
      local.addTrack(track)
    } catch (error) {
      stream.getTracks().forEach(track => track.stop())
      throw error
    }
  }

  try {
    await attach(!current.front)
    if (session === call && view) publish({ ...view, front: !current.front, switching: false })
  } catch {
    let restored = false
    if (session === call) {
      restored = await attach(current.front, previousDevice).then(() => true, () => false)
    }
    if (session === call && view) {
      if (!restored) call.send({ action: 'camera', enabled: false })
      publish({ ...view, switching: false, camera: restored, reason: 'Не удалось сменить камеру' })
    }
  }
}
