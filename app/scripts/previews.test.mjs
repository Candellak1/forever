import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PreviewCache } from '../src/chat/previews.ts'

test('chat previews are isolated and bounded by bytes across photos and posters', () => {
  const cache = new PreviewCache()
  const mb = 1024 * 1024
  const blob = new Blob([new Uint8Array(2 * mb)])
  cache.put('photo:a', blob)
  cache.put('frame:b', blob)
  assert.equal(new PreviewCache().get('photo:a'), undefined)
  cache.put('photo:huge', new Blob([new Uint8Array(4 * mb + 1)]))
  assert.equal(cache.get('photo:huge'), undefined)
  assert.equal(cache.get('photo:a'), blob)
  cache.put('photo:c', new Blob(['c']))
  assert.equal(cache.get('photo:a'), undefined)
  assert.equal(cache.get('frame:b'), blob)
  cache.remove('frame:b')
  assert.equal(cache.get('frame:b'), undefined)
  cache.put('photo:c', blob)
  cache.put('photo:d', blob)
  assert.equal(cache.get('photo:c'), blob)
})

test('tiny previews are bounded by count', () => {
  const cache = new PreviewCache()
  for (let i = 0; i < 65; i++) cache.put(String(i), new Blob(['test']))
  assert.equal(cache.get('0'), undefined)
  assert.equal(cache.get('1').size, 4)
})
