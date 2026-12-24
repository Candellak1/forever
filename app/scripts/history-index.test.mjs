import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexHistory } from '../src/chat/indexHistory.ts'

test('reuse a visible snapshot and retain only quote targets', () => {
  const rows = Object.freeze(Array.from({ length: 10000 }, (_, i) =>
    Object.freeze({ id: String(i), replyTo: i === 9999 ? '2' : undefined })))
  const { visible, pinned, byId } = indexHistory(rows)
  assert.equal(visible, rows)
  assert.equal(pinned, undefined)
  assert.deepEqual([...byId], [['2', rows[2]]])
})

test('preserve order, the first available pin, hidden targets and unresolved replies', () => {
  const rows = [
    { id: 'a', hidden: true, pinned: true },
    { id: 'b', deleted: true, pinned: true },
    { id: 'c', replyTo: 'a', pinned: true },
    { id: 'd', hidden: true, replyTo: 'b' },
    { id: 'e', replyTo: 'missing', pinned: true },
    { id: 'f', replyTo: 'h' },
    { id: 'h', deleted: true },
  ]
  for (let i = 0; i <= rows.length; i++) {
    const input = rows.slice(i)
    const { visible, pinned, byId } = indexHistory(input)
    const expected = input.filter(m => !m.hidden)
    assert.deepEqual(visible, expected)
    assert.equal(pinned, expected.find(m => m.pinned && !m.deleted))
    const ids = expected.filter(m => m.replyTo).map(m => m.replyTo)
    assert.deepEqual([...byId.keys()], ids)
    for (const id of ids) assert.equal(byId.get(id), input.find(m => m.id === id))
  }
})
