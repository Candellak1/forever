import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hostedStorage } from './hosted-storage.mjs'

test('save requests only the revision and rejects conflicts or invalid acknowledgements', async t => {
  const storage = hostedStorage({
    FOREVER_STORAGE: 'supabase', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SECRET_KEY: 'test-only',
  })
  let revision = 7
  let state = { seq: 1, messages: [{ id: 'm1' }] }
  let invalid
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const params = url.searchParams
    assert.equal(params.get('id'), 'eq.chat')
    if (!options.method) {
      assert.equal(params.get('select'), 'revision,state')
      return Response.json([{ revision, state }])
    }
    assert.equal(options.method, 'PATCH')
    assert.equal(options.headers.Prefer, 'return=representation')
    assert.equal(params.get('select'), 'revision')
    if (params.get('revision') !== 'eq.' + revision) return Response.json([])
    if (invalid) return Response.json(invalid)
    const update = JSON.parse(options.body)
    assert.equal(update.revision, revision + 1)
    revision = update.revision
    state = update.state
    return Response.json([{ revision }])
  })
  assert.deepEqual(await storage.load(), state)
  await storage.save({seq: 2})
  assert.equal(state.seq, 2)
  revision++
  state = {seq: 3}
  await assert.rejects(storage.save({seq: 4}), /другим процессом/)
  assert.deepEqual(await storage.load(), {seq: 3})
  for (invalid of [[{revision: 9}], [{revision: 10}, {revision: 11}], [{}]]) {
    await assert.rejects(storage.save({seq: 4}), /Не подтверждена/)
  }
  invalid = undefined
  await storage.save({seq: 4})
  assert.deepEqual(state, {seq: 4})
})
