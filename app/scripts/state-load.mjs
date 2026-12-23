// Run from app/. Isolate the disk server in a fresh process for each sample size.
import assert from 'node:assert/strict'
import { execFileSync, fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

function fixture(count) {
  return {
    boxesSeeded: true, seq: count, media: {},
    messages: Array.from({length: count}, (_, i) => ({
      id: 'm' + i, opId: 'fixture-' + i, seq: i + 1, author: 'b', kind: 'text',
      text: 'Строка ' + i, createdAt: 1700000000000 + i * 60000,
      reactions: {}, readBy: i < 500 ? ['b'] : ['a', 'b'],
    })),
  }
}

async function start() {
  const listen = Server.prototype.listen
  const clone = globalThis.structuredClone
  let copies = 0
  globalThis.structuredClone = (value, ...args) => {
    if (value?.messages && value.media) copies++
    return clone(value, ...args)
  }
  Server.prototype.listen = function (...args) {
    this.once('listening', () => process.send(this.address().port))
    return listen.apply(this, args)
  }
  process.on('message', () => process.send({copies, peakMiB: Math.round(process.resourceUsage().maxRSS / 1024)}))
  await import('../server/index.mjs')
}

async function measure(count) {
  const folder = mkdtempSync(join(tmpdir(), 'forever-load-'))
  const env = {PATH: process.env.PATH, FOREVER_DATA: folder, PORT:'0', FOREVER_HOST:'127.0.0.1'}
  let server
  try {
    execFileSync(process.execPath, ['server/setup.mjs'], {env})
    const [{key:a}, {key:b}] = JSON.parse(readFileSync(join(folder, 'links.json')))
    const state = fixture(count)
    writeFileSync(join(folder, 'db.json'), JSON.stringify(state))
    server = fork(fileURLToPath(import.meta.url), ['--child'], {env, stdio:['ignore','ignore','inherit','ipc']})
    const [port] = await once(server, 'message', {signal: AbortSignal.timeout(15000)})
    const times = {}
    async function request(name, key, path, body, method='POST') {
      const t = performance.now()
      const response = await fetch('http://127.0.0.1:' + port + '/api/' + path, {
        method, headers: {'x-forever-key': key}, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      })
      assert.equal(response.status, 200)
      const result = await response.json()
      if (name) (times[name] ??= []).push(performance.now() - t)
      return result
    }
    await request(null, a, 'session', {})
    for (let i=1; i<=5; i++) {
      await request('session', a, 'session', {})
      const {message} = await request('send', b, 'messages', {opId:'new-test-' + i, text:'Тест'})
      const path = 'messages/' + message.id
      await request('edit', b, path, {text:'Правка'}, 'PATCH')
      await request('react', a, path + '/react', {emoji:'⭐'})
      await request('read100', a, 'read', {upTo:100*i})
    }
    const report = once(server, 'message', {signal: AbortSignal.timeout(3000)})
    server.send('report')
    const [metrics] = await report
    const saved = JSON.parse(readFileSync(join(folder, 'db.json')))
    assert.equal(saved.seq, count + 515)
    assert.equal(saved.messages.length, count + 5)
    assert.ok(saved.messages.slice(0, 500).every(m => m.readBy.includes('a')))
    assert.ok(saved.messages.slice(-5).every(m => m.text === 'Правка' && m.reactions['⭐'][0] === 'a'))
    const medians = Object.fromEntries(Object.entries(times).map(([name, values]) =>
      [name, Number(values.sort((x,y) => x-y)[2].toFixed(2))]))
    console.log(JSON.stringify({count, ...medians, ...metrics}))
  } finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      server.kill()
      await once(server, 'exit')
    }
    rmSync(folder, {recursive:true, force:true})
  }
}

// Model uncompressed JSON only. No connection to a hosted database.
async function measureStorage(count) {
  const { hostedStorage } = await import('../server/hosted-storage.mjs')
  const storage = hostedStorage({
    FOREVER_STORAGE:'supabase', SUPABASE_URL:'https://fixture.supabase.co', SUPABASE_SECRET_KEY:'test-only',
  })
  const fetch = globalThis.fetch
  try {
    globalThis.fetch = async (url, options) => {
      if (!options.method) return Response.json([{ revision:0, state:{} }])
      const row = JSON.parse(options.body)
      const projected = url.searchParams.get('select') === 'revision'
      const response = JSON.stringify([projected ? {revision:row.revision} : row])
      console.log(JSON.stringify({count, requestBytes:Buffer.byteLength(options.body), responseBytes:Buffer.byteLength(response)}))
      return new Response(response)
    }
    await storage.load()
    await storage.save(fixture(count))
  } finally {
    globalThis.fetch = fetch
  }
}

if (process.argv[2] === '--child') await start()
else {
  const run = process.argv.includes('--storage') ? measureStorage : measure
  for (const count of [1000, 10000, 50000, 100000]) await run(count)
}
