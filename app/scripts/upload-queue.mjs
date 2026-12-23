// Run from app/. A paused HTTP body models a slow connection without using external services.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const dir = mkdtempSync(join(tmpdir(), 'forever-queue-'))
const env = { PATH: process.env.PATH, FOREVER_DATA: dir, PORT: '0', FOREVER_HOST: '127.0.0.1' }
const hosted = process.argv.includes('--mock-storage')
let server
try {
  execFileSync(process.execPath, ['server/setup.mjs'], { env })
  const [{ key: a }, { key: b }] = JSON.parse(readFileSync(join(dir, 'links.json')))
  if (hosted) Object.assign(env, {
    FOREVER_STORAGE: 'supabase', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SECRET_KEY: 'test-only',
    FOREVER_MEMBERS_JSON: readFileSync(join(dir, 'config.json'), 'utf8'),
  })
  const source = `import { Server } from 'node:http'
    const listen = Server.prototype.listen
    Server.prototype.listen = function (...args) {
      this.once('listening', () => process.send(this.address().port))
      this.prependListener('request', req => {
        if (req.url === '/api/media' && req.headers['transfer-encoding']) process.send('receiving')
      })
      return listen.apply(this, args)
    }
    if (process.env.FOREVER_STORAGE) await import('./scripts/mock-storage.mjs')
    await import('./server/index.mjs')`
  server = spawn(process.execPath, ['--input-type=module', '-e', source], {env, stdio:['ignore','ignore','inherit','ipc']})
  const [port] = await Promise.race([once(server, 'message'), once(server,'exit').then(() => { throw Error('server stopped') })])
  const base = 'http://127.0.0.1:' + port + '/api/'
  const api = (path, key, data, method = 'POST') => fetch(base + path, {
    method, headers: { 'x-forever-key': key }, body: JSON.stringify(data), signal: AbortSignal.timeout(5000),
  })
  const headers = (key, operation) => ({
    'content-type': 'video/mp4', 'x-forever-key': key, 'x-forever-operation': operation,
  })
  async function partial(operation) {
    const start = once(server, 'message', { signal: AbortSignal.timeout(3000) })
    const req = request(base + 'media', { method: 'POST', headers: headers(b, operation) })
    const response = once(req, 'response').then(async ([res]) => {
      let body = ''
      for await (const chunk of res) body += chunk
      return { status: res.statusCode, ...JSON.parse(body) }
    })
    req.write(Buffer.alloc(1024 * 1024))
    assert.equal((await start)[0], 'receiving')
    await delay(50)
    return { req, response }
  }
  const slow = await partial('video-slow')
  const start = performance.now()
  let finished = false
  const finish = delay(1500).then(() => {
    finished = true
    slow.req.end('end')
  })
  const text = await api('messages', a, { text: 'Тест', opId: 'message-a' })
  assert.equal(text.status, 200)
  const { message } = await text.json()
  console.log('text during 1500 ms upload hold:', Math.round(performance.now() - start), 'ms')
  assert.ok(!finished, 'text must arrive before the last video chunk')
  assert.equal((await api('messages/' + message.id + '/react', b, {emoji:'⭐'})).status, 200)
  assert.equal((await api('read', b, {upTo: 100})).status, 200)
  assert.equal((await api('messages', b, {text:'Ответ', opId:'message-b'})).status, 200)
  assert.ok(!finished, 'reaction, receipt and reply must pass the upload')
  await finish
  const uploaded = await slow.response
  assert.equal(uploaded.status, 200)
  const video = await api('messages', b, {mediaId:uploaded.mediaId, kind:'video', opId:'video-slow'})
  assert.equal(video.status, 200)
  const history = await (await api('messages?after=0', a, undefined, 'GET')).json()
  assert.deepEqual(history.messages.map(m => m.opId), ['message-a', 'message-b', 'video-slow'])
  assert.deepEqual(history.messages[0].readBy, ['a', 'b'])
  assert.deepEqual(history.messages[0].reactions, {'⭐':['b']})
  const bytes = Buffer.concat([Buffer.alloc(1024 * 1024), Buffer.from('end')])
  const download = await api('media/' + uploaded.mediaId, a, undefined, 'GET')
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes)
  console.log('reply, reaction, receipt, order and original bytes OK')
  const upload = (key, operation, body) => fetch(base + 'media', {
    method: 'POST', headers: headers(key, operation), body, signal: AbortSignal.timeout(5000),
  })
  const pause = async paused => assert.equal((await api('admin/pause', a, {paused}, 'PUT')).status, 200)
  const concurrent = await partial('video-parallel')
  const duplicate = upload(b, 'video-parallel', bytes)
  const other = await upload(a, 'video-parallel', bytes)
  assert.equal(other.status, 200)
  concurrent.req.end('end')
  const first = await concurrent.response
  assert.equal(first.status, 200)
  assert.equal((await (await duplicate).json()).mediaId, first.mediaId)
  assert.notEqual((await other.json()).mediaId, first.mediaId)
  assert.equal((await upload(b, 'video-parallel', 'different')).status, 409)
  assert.equal((await upload(b, 'bad', bytes)).status, 400)
  assert.equal((await upload(b, 'empty-test', '')).status, 400)
  assert.equal((await upload('', 'no-auth-test', 'test')).status, 401)
  const cancelled = await partial('video-aborted')
  cancelled.req.destroy()
  await assert.rejects(cancelled.response)
  assert.equal((await upload(b, 'video-aborted', 'retry')).status, 200)
  const paused = await partial('video-paused')
  await pause(true)
  paused.req.end('end')
  assert.equal((await paused.response).status, 423)
  await pause(false)
  if (hosted) {
    // The test double holds a storage write until explicitly released.
    const storageWrite = async () => {
      const notify = once(server, 'message', { signal: AbortSignal.timeout(3000) })
      const response = upload(b, 'video-storage', 'hold')
      assert.equal((await notify)[0], 'storing')
      return {response}
    }
    const blocked = await storageWrite()
    const result = await api('messages', a, { text: 'Во время записи', opId: 'message-storage' })
    assert.equal(result.status, 200)
    await pause(true)
    const deleted = once(server, 'message', {signal:AbortSignal.timeout(3000)})
    server.send('resume')
    assert.equal((await blocked.response).status, 423)
    assert.equal((await deleted)[0], 'discarded')
    await pause(false)
    const failed = await storageWrite()
    const rollback = once(server, 'message', {signal:AbortSignal.timeout(3000)})
    server.send('fail-save')
    assert.equal((await failed.response).status, 503)
    assert.equal((await rollback)[0], 'discarded')
    const restored = await (await api('messages?after=0', a, undefined, 'GET')).json()
    assert.equal(restored.messages.at(-1).opId, 'message-storage')
    const retry = await storageWrite()
    server.send('lost-save')
    assert.equal((await retry.response).status, 503)
    const recovered = await upload(b, 'video-storage', 'hold')
    assert.equal(recovered.status, 200)
    const {mediaId} = await recovered.json()
    assert.equal((await api('messages', b, {kind:'video', mediaId, opId:'video-storage'})).status, 200)
    assert.equal(await (await api('media/' + mediaId, a, undefined, 'GET')).text(), 'hold')
    console.log('mock storage: slow write, discard, rollback, reload and retry OK')
  }
  const revoked = await partial('video-revoked')
  assert.equal((await api('admin/link', a, {who:'partner'})).status, 200)
  revoked.req.end('end')
  assert.equal((await revoked.response).status, 401)
  console.log('concurrency, replay, conflict, cancellation, pause and link replacement OK')
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  rmSync(dir, {recursive:true,force:true})
}
