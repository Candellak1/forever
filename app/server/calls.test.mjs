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
    assert.equal(caller.events.length, 0)
    send(callee, 'ringing')
    send(secondDevice, 'ringing')
    assert.deepEqual(caller.events.map(event => event.action), ['ringing'])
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

test('a recipient can open Forever after push, and a call expires even after the ringing tab disconnects', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
  const caller = socket('a')
  const callee = socket('b', false)
  const notifications = []
  const calls = createCalls(new Set([caller, callee]), (from, call, visibleDevices) => {
    notifications.push({ from, call, devices: [...visibleDevices] })
  })
  const id = randomUUID()
  const send = (device, action, fields) => calls.receive(device, { action, id, ...fields })
  send(caller, 'invite', { kind: 'audio' })
  assert.equal(caller.events.length + callee.events.length, 0)
  t.mock.timers.tick(1200)
  assert.deepEqual(notifications, [{ from: 'a', call: { id, kind: 'audio', expiresAt: Date.now() + 43_800 }, devices: [] }])
  callee.presenceTimer = true
  calls.show(callee)
  assert.equal(callee.events.at(-1).action, 'invite')
  send(callee, 'ringing')
  assert.equal(caller.events.at(-1).action, 'ringing')
  calls.remove(callee)
  assert.equal(caller.events.at(-1).action, 'ringing')
  t.mock.timers.tick(43_800)
  assert.equal(caller.events.at(-1).reason, 'unanswered')
})

test('push excludes the device that displayed the ring, and early cancellation clears pending push', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
  const caller = socket('a')
  const callee = socket('b')
  const notified = []
  const calls = createCalls(new Set([caller, callee]), (_from, _call, devices) => notified.push([...devices]))
  const first = randomUUID()
  calls.receive(caller, { id: first, action: 'invite', kind: 'audio' })
  calls.receive(caller, { id: first, action: 'end' })
  t.mock.timers.tick(1200)
  assert.equal(notified.length, 0)
  const second = randomUUID()
  calls.receive(caller, { id: second, action: 'invite', kind: 'video' })
  const deviceId = 'c'.repeat(64)
  calls.receive(callee, { id: second, action: 'ringing', deviceId })
  t.mock.timers.tick(1200)
  assert.deepEqual(notified, [[deviceId]])
  calls.receive(callee, { id: second, action: 'decline' })
  assert.equal(caller.events.at(-1).reason, 'declined')
})

test('a completed call has one history record timed from the first connected event', t => {
  const started = Date.now()
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: started })
  const caller = socket('a')
  const callee = socket('b')
  const records = []
  const calls = createCalls(new Set([caller, callee]), undefined, record => records.push(record))
  const id = randomUUID()
  const send = (device, action, fields) => calls.receive(device, { action, id, ...fields })
  send(caller, 'invite', { kind: 'audio' })
  t.mock.timers.tick(1000)
  send(callee, 'accept')
  send(caller, 'offer', { sdp: 'v=0' })
  send(callee, 'answer', { sdp: 'v=0' })
  t.mock.timers.tick(2000)
  send(caller, 'connected')
  t.mock.timers.tick(1000)
  send(callee, 'connected')
  send(callee, 'camera', { enabled: true })
  assert.deepEqual(caller.events.at(-1), { type: 'call', id, action: 'camera', enabled: true })
  t.mock.timers.tick(5000)
  send(callee, 'end')
  calls.remove(caller)
  assert.deepEqual(records, [{
    id, kind: 'video', caller: 'a', reason: 'ended', startedAt: started + 3000, endedAt: started + 9000,
  }])
})
