// Run from app/. Isolated accounts, loopback and temporary storage only.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import sharp from 'sharp'

const dir = mkdtempSync(join(tmpdir(), 'forever-media-'))
const env = { PATH: process.env.PATH, FOREVER_DATA: dir, PORT: '0', FOREVER_HOST: '127.0.0.1' }
let server
try {
  execFileSync(process.execPath, ['server/setup.mjs'], { env })
  const [{ key }, partner] = JSON.parse(readFileSync(join(dir, 'links.json')))
  // Report the ephemeral port to the test without changing the app.
  const source = `import { Server } from 'node:http'
    const listen = Server.prototype.listen
    Server.prototype.listen = function (...args) {
      this.once('listening', () => process.send(this.address().port))
      return listen.apply(this, args)
    }
    await import('./server/index.mjs')`
  server = spawn(process.execPath, ['--input-type=module', '-e', source], {env, stdio:['ignore','ignore','inherit','ipc']})
  const [port] = await Promise.race([once(server, 'message'), once(server,'exit').then(() => { throw Error('server stopped') })])
  const request = (path, token, init) => fetch('http://127.0.0.1:' + port + '/api/' + path,
    { ...init, headers: { 'x-forever-key': token, ...init?.headers } })
  const image = await sharp({create:{width:2048,height:1536,channels:3,background:'pink'}}).jpeg().toBuffer()
  const { mediaId } = await (await request('media', key, {method:'POST', headers:{'content-type':'image/jpeg'},body:image})).json()
  assert.ok(mediaId)
  const path = 'media/' + mediaId
  const thumbnail = path + '?preview=1'
  assert.equal((await request(thumbnail, partner.key)).status,404)
  const { message } = await (await request('messages',key,{method:'POST',body:JSON.stringify({mediaId,kind:'photo',opId:'photo-test'})})).json()
  const response = await request(thumbnail, partner.key)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width,1024)
  assert.equal((await request(thumbnail, '')).status,401)
  assert.deepEqual(Buffer.from(await (await request(path,partner.key)).arrayBuffer()),image)
  assert.equal((await request('messages/'+message.id+'?scope=all', key, {method:'DELETE'})).status,200)
  assert.equal((await request(thumbnail, partner.key)).status,404)
  console.log('Private media: access, preview, original and deletion OK')
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  rmSync(dir, {recursive:true,force:true})
}
