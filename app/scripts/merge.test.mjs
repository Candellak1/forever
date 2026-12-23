import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compactMessage, mergeHistory } from '../src/data/merge.ts'

test('batch keeps newer live events and matches pending sends by author and operation', () => {
  const local = { id: 'local', opId: '1', author: 'a', createdAt: 1, localUrl: 'blob:pending' }
  const live = { id: 'live', seq: 10, createdAt: 2 }
  const result = mergeHistory([local, live], [
    { id: 'live', seq: 7, createdAt: 3 },
    { id: 'other', opId: '1', author: 'b', createdAt: 4 },
    { id: 'sent', opId: '1', author: 'a', createdAt: 1, seq: 1 },
  ])
  assert.deepEqual(result.map(m => m.id), ['sent', 'live', 'other'])
  assert.equal(result[1], live)
  assert.equal(result[0].localUrl, local.localUrl)
  assert.equal(result[0].status, 'sent')
})

test('confirmed upload releases its pending bytes without touching other queued files', () => {
  const blob = new Blob(['fixture'])
  const local = { id: 'local', opId: '1', author: 'a', createdAt: 1, pendingBlob: blob }
  const queued = { ...local, id: 'next', opId: '2', createdAt: 2 }
  const list = mergeHistory([local, queued], [
    { id: 'sent', opId: '1', author: 'a', createdAt: 1, seq: 1, mediaId: 'image' },
  ])
  assert.equal(list[0].pendingBlob, undefined)
  assert.equal(list[1].pendingBlob, blob)
  assert.equal(local.pendingBlob, blob)
})

test('replaying an already delivered revision keeps the chat array and rows intact', () => {
  const current = Array.from({ length: 1000 }, (_, i) => ({ id: 'm' + i, seq: i + 1, createdAt: i }))
  const replay = [{ ...current[950] }, { ...current[900], seq: 5 }]
  assert.equal(mergeHistory(current, replay), current)
  const changed = mergeHistory(current, [...replay, { ...current[20], seq: 1001, text: 'updated' }])
  assert.equal(changed[950], current[950])
  assert.equal(changed[20].text, 'updated')
  assert.equal(current[20].text, undefined)
})

test('prepend restores order across hidden records without reviving stale edits', () => {
  const current = [{ id: 'new', seq: 3, createdAt: 3 }, { id: 'old', seq: 5, createdAt: 1, text: 'live' }]
  const result = mergeHistory(current, [
    { id: 'middle', seq: 2, createdAt: 2 },
    { id: 'hidden', seq: 4, hidden: true },
    { id: 'old', seq: 1, createdAt: 1, text: 'stale' },
  ])
  assert.deepEqual(result.filter(m => !m.hidden).map(m => m.id), ['old', 'middle', 'new'])
  assert.equal(result.find(m => m.id === 'old').text, 'live')
})

test('only identical reader lists and empty reactions share immutable storage', () => {
  const a = { id: 'a', createdAt: 1, readBy: ['a','b'], reactions: {} }
  const b = { id: 'b', createdAt: 2, readBy: ['a','b'], reactions: {} }
  const c = { id: 'c', readBy: ['b','a'], reactions: { '⭐': ['b'] } }
  const hidden = { id: 'h', seq: 4, hidden: true }
  for (const m of [a, b, c, hidden]) compactMessage(m)
  assert.equal(a.readBy, b.readBy)
  assert.equal(a.reactions, b.reactions)
  assert.ok(Object.isFrozen(a.readBy) && Object.isFrozen(a.reactions))
  assert.deepEqual(c.readBy, ['b','a'])
  assert.deepEqual(c.reactions, { '⭐': ['b'] })
  assert.deepEqual(hidden, { id: 'h', seq: 4, hidden: true })
  const [updated, unchanged] = mergeHistory([a, b], [
    { id: 'a', seq: 5, readBy: ['a'], reactions: { '❤️': ['a'] } },
  ])
  assert.equal(unchanged, b)
  assert.deepEqual(b.readBy, ['a','b'])
  assert.deepEqual(b.reactions, {})
  assert.deepEqual(updated.reactions, { '❤️': ['a'] })
})
