import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeHistory } from '../src/data/merge.ts'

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
