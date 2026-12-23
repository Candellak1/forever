// Loaded only in the isolated child of upload-queue.mjs. No request leaves this process.
import { once } from 'node:events'

let row = {revision: 0, state: {seq: 0, messages: [], media: {}, boxesSeeded: true}}
let outcome = 'resume'
const objects = new Map()
globalThis.fetch = async (url, options) => {
  if (url.pathname === '/rest/v1/forever_state') {
    if (options.method === 'PATCH') {
      if (outcome === 'fail-save') {
        outcome = 'resume'
        return new Response(null, {status: 503})
      }
      if (url.searchParams.get('revision') !== 'eq.' + row.revision) return Response.json([])
      row = JSON.parse(options.body)
      if (outcome === 'lost-save') {
        outcome = 'resume'
        throw new Error('test: lost reply after commit')
      }
    }
    return Response.json(url.searchParams.get('select') === 'revision' ? [{revision:row.revision}] : [row])
  }
  const file = url.pathname.split('/').at(-1)
  if (options.method === 'POST') {
    if (options.body.equals(Buffer.from('hold'))) {
      process.send('storing')
      const [command] = await once(process, 'message')
      outcome = command
    }
    objects.set(file, options.body)
    return Response.json({})
  }
  if (options.method === 'DELETE') {
    if (objects.delete(file)) process.send('discarded')
    return Response.json({})
  }
  return objects.has(file) ? new Response(objects.get(file)) : new Response(null, {status:404})
}
