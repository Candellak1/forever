const RING_TIMEOUT = 45_000
const PUSH_GRACE = 1200
const SETUP_TIMEOUT = 45_000

// One call for the pair. Signaling is scoped to the authenticated sockets and kept in memory.
export function createCalls(sockets, notify = () => {}, record = () => {}) {
  let active

  function emit(socket, id, action, fields = {}) {
    if (socket.readyState === 1) socket.send(JSON.stringify({ type: 'call', id, action, ...fields }))
  }

  function finish(call, reason) {
    clearTimeout(call.timer)
    clearTimeout(call.pushTimer)
    active = undefined
    emit(call.caller, call.id, 'end', { reason })
    for (const socket of call.targets) emit(socket, call.id, 'end', { reason })
    record({ id: call.id, kind: call.kind, caller: call.caller.member.id, reason,
      startedAt: call.startedAt, endedAt: Date.now() })

  }

  function receive(socket, data) {
    const { id, action, kind } = data
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return
    if (action === 'invite') {
      if (kind !== 'audio' && kind !== 'video') return
      if (active) return emit(socket, id, 'end', { reason: 'busy' })
      const now = Date.now()
      if (now - (socket.lastCallInvite ?? 0) < 1000) return emit(socket, id, 'end', { reason: 'retry' })
      socket.lastCallInvite = now
      const call = {
        id, kind, caller: socket, targets: new Set(), callee: undefined,
        timer: undefined, pushTimer: undefined, offer: false, answer: false,
        delivered: false, visibleDevices: new Set(), candidates: new Map(),
      }
      active = call
      const expiresAt = now + RING_TIMEOUT
      call.timer = setTimeout(() => finish(call, 'unanswered'), RING_TIMEOUT)
      call.pushTimer = setTimeout(() => notify(socket.member.id, { id, kind, expiresAt }, call.visibleDevices), PUSH_GRACE)
      for (const target of sockets) show(target)
      return
    }

    const call = active
    if (!call || call.id !== id) return
    const caller = socket === call.caller
    if (!caller && !call.targets.has(socket)) return

    if (action === 'ringing' && !caller && !call.callee && socket.presenceTimer) {
      if (typeof data.deviceId === 'string' && /^[a-f0-9]{64}$/.test(data.deviceId)) {
        call.visibleDevices.add(data.deviceId)
      }
      if (!call.delivered) {
        call.delivered = true
        emit(call.caller, id, 'ringing')
      }
      return
    }

    if (action === 'end') {
      if (caller || socket === call.callee) finish(call, 'ended')
      return
    }
    if (action === 'decline' && !caller && !call.callee) return finish(call, 'declined')
    if (action === 'accept' && !caller && !call.callee && socket.presenceTimer) {
      call.callee = socket
      clearTimeout(call.timer)
      clearTimeout(call.pushTimer)
      call.timer = setTimeout(() => finish(call, 'setup-timeout'), SETUP_TIMEOUT)
      for (const target of call.targets) {
        if (target !== socket) emit(target, id, 'end', { reason: 'answered-elsewhere' })
      }
      call.targets = new Set([socket])
      emit(socket, id, 'accepted')
      emit(call.caller, id, 'accepted')
      return
    }

    if (!call.callee) return
    const other = caller ? call.callee : call.caller
    if (action === 'camera' && call.answer && typeof data.enabled === 'boolean') {
      if (data.enabled) call.kind = 'video'
      emit(other, id, action, { enabled: data.enabled })
      return
    }
    if (action === 'offer' || action === 'answer') {
      if (action === 'offer' ? !caller || call.offer : caller || !call.offer || call.answer) return
      if (typeof data.sdp !== 'string' || !data.sdp.startsWith('v=0') || data.sdp.length > 50_000) return
      call[action] = true
      emit(other, id, action, { sdp: data.sdp })
    }
    if (action === 'connected' && call.answer && call.startedAt === undefined) {
      call.startedAt = Date.now()
      clearTimeout(call.timer)
    }
    if (action === 'ice') {
      const ice = data.candidate
      const count = call.candidates.get(socket) ?? 0
      if (count >= 128 || typeof ice?.candidate !== 'string' || !ice.candidate.startsWith('candidate:') || ice.candidate.length > 2048) return
      const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = ice
      if (!(sdpMid == null || typeof sdpMid === 'string' && sdpMid.length <= 64)) return
      if (!(sdpMLineIndex == null || Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex <= 32)) return
      if (!(usernameFragment == null || typeof usernameFragment === 'string' && usernameFragment.length <= 256)) return
      if (sdpMid == null && sdpMLineIndex == null) return
      call.candidates.set(socket, count + 1)
      emit(other, id, action, { candidate: { candidate, sdpMid, sdpMLineIndex, usernameFragment } })
    }
  }

  function show(socket) {
    const call = active
    if (!call || call.callee || socket.member.id === call.caller.member.id || call.targets.has(socket) ||
        socket.readyState !== 1 || !socket.presenceTimer) return
    call.targets.add(socket)
    emit(socket, call.id, 'invite', { kind: call.kind })
  }

  function hide(socket) {
    if (active && !active.callee && active.targets.delete(socket)) {
      emit(socket, active.id, 'withdrawn')
    }
  }

  function remove(socket) {
    const call = active
    if (!call) return
    if (socket === call.caller || socket === call.callee) return finish(call, 'disconnected')
    call.targets.delete(socket)
  }

  return { receive, show, hide, remove }
}
