import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import sharp from 'sharp'
import { preview, forgetPreview } from './preview.mjs'

test('private JPEG preview is bounded, reused and evicted', async () => {
  const source = await sharp({create:{width:2048,height:1536,channels:3,background:'pink'}}).jpeg().toBuffer()
  let reads = 0
  const read = () => { reads++; return { stream: Readable.from([source]) } }
  const get = () => preview('test', read, () => true)
  const result = await get()
  assert.equal((await sharp(result).metadata()).width, 1024)
  assert.equal((await sharp(source).metadata()).width, 2048)
  assert.equal(await get(), result)
  assert.equal(await preview('test', read, () => false), undefined)
  assert.equal(reads, 1)
  forgetPreview('test')
  await get()
  assert.equal(reads, 2)
})
