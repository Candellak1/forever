import { buffer } from 'node:stream/consumers'

// Only called after checking access to the original. Never persist private previews.
const cache = new Map()
const limit = 8 * 1024 * 1024
let bytes = 0
let queue = Promise.resolve()

export function forgetPreview(id) {
  bytes -= cache.get(id)?.length ?? 0
  cache.delete(id)
}

export function preview(id, read, valid) {
  const run = queue.then(async () => {
    if (!valid()) return
    const cached = cache.get(id)
    if (cached) return cached
    const { stream } = await read()
    const original = await buffer(stream)
    if (!valid()) return
    try {
      const { default: sharp } = await import('sharp')
      const data = await sharp(original, { limitInputPixels: 16_777_216 })
        .rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer()
      if (data.length >= original.length || !valid()) return original
      while (bytes + data.length > limit && cache.size) forgetPreview(cache.keys().next().value)
      if (data.length <= limit) {
        cache.set(id, data)
        bytes += data.length
      }
      return data
    } catch {
      return original
    }
  })
  queue = run.then(() => {}, () => {})
  return run
}
