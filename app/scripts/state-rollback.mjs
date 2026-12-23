// Run from app/. Fail real atomic writes inside an isolated data directory.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'

const dir = mkdtempSync(join(tmpdir(), 'forever-rollback-'))
const env = { PATH: process.env.PATH, FOREVER_DATA: dir, PORT: '0', FOREVER_HOST: '127.0.0.1' }
let server
let socket
try {
  execFileSync(process.execPath, ['server/setup.mjs'], { env })
  const [{key:a}, {key:b}] = JSON.parse(readFileSync(join(dir, 'links.json')))
  const source = `import { Server } from 'node:http'
    const listen = Server.prototype.listen
    Server.prototype.listen = function (...args) {
      this.once('listening', () => process.send(this.address().port))
      return listen.apply(this, args)
    }
    await import('./server/index.mjs')`
  const messages = ['text', 'text', 'voice', 'file'].map((kind, i) => ({
    id: 'm' + i, seq:i+1, author:'a', createdAt:1700000000000 + i,
    kind, text:'Тест', readBy:['a'], reactions:{'⭐':['a','b']},
  }))
  messages[0].pinned = true
  messages[3].mediaId = 'file1'
  const state = {
    boxesSeeded:true, seq:4, messages,
    media:{file1:{type:'application/octet-stream', file:'test.bin', owner:'a', size:4}},
    plans:[{id:'p1', title:'Тест'}], memories:[{id:'note', text:'Тест'}],
  }
  const backups = join(dir, 'backups')
  mkdirSync(backups)
  state.autoBackups = Array.from({length:4}, (_, i) => ({name:'copy-' + i + '.json', at:i, size:2}))
  for (const {name} of state.autoBackups) writeFileSync(join(backups, name), '{}')
  mkdirSync(join(dir, 'media'))
  writeFileSync(join(dir, 'media', 'test.bin'), 'test')
  writeFileSync(join(dir, 'db.json'), JSON.stringify(state))
  server = spawn(process.execPath, ['--input-type=module', '-e', source], {env, stdio:['ignore','ignore','pipe','ipc']})
  const [port] = await once(server, 'message', {signal:AbortSignal.timeout(5000)})
  const base = 'http://127.0.0.1:' + port + '/api/'
  const api = async (path, key, method = 'GET', body, status = 200) => {
    const res = await fetch(base + path, {method, headers:{'x-forever-key':key}, body:JSON.stringify(body)})
    assert.equal(res.status, status, path)
    return path.startsWith('media/') ? res.text() : res.json()
  }
  const events = []
  socket = new WebSocket('ws://127.0.0.1:' + port + '/ws?readBatch=1&key=' + a)
  socket.on('message', data => {
    const event = JSON.parse(data)
    if (event.type !== 'presence') events.push(event)
  })
  await once(socket, 'open')
  const history = await api('messages', b)
  const shared = await api('shared', b)
  const session = await api('session', a, 'POST', {})
  const send = {opId:'rollback-1', text:'Новое'}
  const failures = [
    ['messages', a, 'POST', send],
    ['messages/m0', a, 'PATCH', {text:'Правка'}],
    ['messages/m1/react', b, 'POST', {emoji:'❤️'}],
    ['messages/m1/pin', b, 'POST'],
    ['messages/m2/heard', b, 'POST'],
    ['read', b, 'POST', {upTo:4}],
    ['messages/m1', b, 'DELETE'],
    ['messages/m3?scope=all', a, 'DELETE'],
    ['admin/files/file1', a, 'DELETE'],
    ['profile', a, 'POST', {name:'Тест'}],
    ['mood', a, 'POST', {id:'happy'}],
    ['plans/p1', a, 'DELETE'],
    ['memories/note', a, 'DELETE'],
    ['admin/snapshot', a, 'POST', {}],
    ['admin/pause', a, 'PUT', {paused:true}],
    ['admin/link', a, 'POST', {who:'partner'}],
  ]
  // A directory at the temporary file path forces writeFileSync to fail
  // even when the test user has elevated file permissions.
  const obstacle = join(dir, 'db.json.tmp')
  mkdirSync(obstacle)
  for (const [path, key, method, body] of failures) {
    await api(path, key, method, body, 500)
    assert.deepEqual(await api('messages', b), history, path)
    assert.deepEqual(await api('shared', b), shared, path)
    assert.deepEqual(await api('session', a, 'POST', {}), session, path)
  }
  assert.equal(await api('media/file1', b), 'test')
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'db.json'))), state)
  assert.deepEqual(events, [])
  assert.deepEqual(readdirSync(backups).sort(), state.autoBackups.map(item => item.name))
  rmdirSync(obstacle)
  const {message} = await api('messages', a, 'POST', send)
  assert.equal(message.seq, 5)
  assert.equal((await api('messages', a, 'POST', send)).message.id, message.id)
  await api('messages/m1/pin', b, 'POST')
  await api('messages/m1/react', b, 'POST', {emoji:'❤️'})
  await api('messages/m2/heard', b, 'POST')
  await api('read', b, 'POST', {upTo:9})
  const saved = await api('messages', b)
  assert.equal(saved.messages.length, 5)
  assert.equal(saved.seq, 14)
  assert.equal(saved.messages[0].pinned, false)
  assert.equal(saved.messages[1].pinned, true)
  assert.deepEqual(saved.messages[1].reactions, {'⭐':['a'], '❤️':['b']})
  assert.deepEqual(saved.messages[2].heardBy, ['b'])
  assert.ok(saved.messages.every(m => m.readBy.includes('b')))
  await api('admin/files/file1', a, 'DELETE')
  await api('media/file1', b, 'GET', undefined, 404)
  assert.equal((await api('messages', b)).messages[3].mediaRemoved, true)
  await api('admin/snapshot', a, 'POST', {})
  const copies = JSON.parse(readFileSync(join(dir, 'db.json'))).autoBackups
  assert.equal(copies.length, 4)
  assert.deepEqual(readdirSync(backups).sort(), copies.map(item => item.name).sort())
  assert.equal(JSON.parse(readFileSync(join(backups, copies.at(-1).name))).messages.length, 5)
  console.log(failures.length, 'failed writes: no phantom events, cursor advance or file loss. Successful retries OK')
} finally {
  socket?.terminate()
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  rmSync(dir, {recursive:true, force:true})
}
