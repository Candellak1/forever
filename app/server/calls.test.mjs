import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCalls } from './calls.mjs'

function socket(id, visible = true) {
  return {
    member: { id }, readyState: 1, presenceTimer: visible, events: [],
    send(message) { this.events.push(JSON.parse(message)) },
  }
}

test('offers one call to visible partner devices and binds signaling to the one that answers', () => {
  const caller = socket('a')
  const sameProfile = socket('a')
  const callee = socket('b')
  const secondDevice = socket('b')
  const hidden = socket('b', false)
  const calls = createCalls(new Set([caller, sameProfile, callee, secondDevice, hidden]))
  const id = randomUUID()
  const send = (device, action, fields) => calls.receive(device, { action, id, ...fields })
  try {
    send(caller, 'invite', { kind: 'video' })
    assert.deepEqual(callee.events, [{ type: 'call', id, action: 'invite', kind: 'video' }])
    assert.deepEqual(secondDevice.events, callee.events)
    assert.equal(sameProfile.events.length + hidden.events.length, 0)
    send(hidden, 'accept')
    send(callee, 'accept')
    assert.equal(secondDevice.events.at(-1).reason, 'answered-elsewhere')
    assert.equal(caller.events.at(-1).action, 'accepted')
    send(secondDevice, 'answer', { sdp: 'v=0' })
    send(caller, 'offer', { sdp: 'v=0' })
    assert.equal(callee.events.at(-1).action, 'offer')
    send(callee, 'answer', { sdp: 'v=0' })
    assert.equal(caller.events.at(-1).action, 'answer')
    send(secondDevice, 'decline')
    send(callee, 'connected')
    assert.equal(caller.events.at(-1).action, 'answer')
  } finally {
    calls.remove(callee)
  }
  assert.equal(caller.events.at(-1).reason, 'disconnected')
})

test('declining and ringing-device disconnect notify the caller and free the line', () => {
  const caller = socket('a')
  const callee = socket('b')
  const calls = createCalls(new Set([caller, callee]))
  try {
    const first = randomUUID()
    calls.receive(caller, { id: first, action: 'invite', kind: 'audio' })
    calls.receive(callee, { id: first, action: 'decline' })
    assert.equal(caller.events.at(-1).reason, 'declined')
    caller.lastCallInvite = 0
    const second = randomUUID()
    calls.receive(caller, { id: second, action: 'invite', kind: 'audio' })
    calls.remove(callee)
    assert.deepEqual(caller.events.at(-1), { type: 'call', id: second, action: 'end', reason: 'unavailable' })
  } finally {
    calls.remove(caller)
  }
})
