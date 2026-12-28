import { encodePhoto } from '../chat/preparePhoto'

type Photo = { blob: Blob; preview: Blob }

// Some Safari versions can decode a phone photo only through <img>.
async function fallback(file: File): Promise<Photo> {
  const url = URL.createObjectURL(file)
  const image = new Image()
  try {
    image.decoding = 'async'
    image.src = url
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    const size = Math.min(w, h)
    if (!size) throw Error()
    const preview = await encodePhoto(image, 288, { x: (w - size) / 2, y: (h - size) / 2, size })
    const blob = await encodePhoto(image, 2048)
    return { blob, preview }
  } catch {
    throw Error('Не удалось открыть фото. Попробуй JPEG, PNG или WebP.')
  } finally {
    image.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}

// The picker serializes its queue, so one worker can serve the entire batch.
export function albumPhotos(signal: AbortSignal) {
  let worker: Worker | undefined
  let unavailable = typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined'
  const stop = () => {
    worker?.terminate()
    worker = undefined
  }
  async function prepare(file: File): Promise<Photo> {
    if (signal.aborted) throw Error()
    if (!unavailable) {
      try {
        const decoder = worker ??= new Worker(new URL('./albumPhoto.worker.ts', import.meta.url), { type: 'module' })
        const result = await new Promise<Photo | null>((resolve, reject) => {
          const cancel = () => reject(Error())
          signal.onabort = cancel
          decoder.onmessage = e => resolve(e.data)
          decoder.onerror = decoder.onmessageerror = cancel
          decoder.postMessage(file)
        }).finally(() => {
          signal.onabort = null
          decoder.onmessage = decoder.onerror = decoder.onmessageerror = null
        })
        if (result) return result
      } catch {
        unavailable = true
        stop()
      }
    }
    if (signal.aborted) throw Error()
    return fallback(file)
  }
  return { prepare, stop }
}
