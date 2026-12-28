export const maxPhotoBytes = 25 * 1024 * 1024

export async function preparePhoto(file: File, maxSide = 2048) {
  if (file.size > maxPhotoBytes) throw new Error('Выбери фото размером до 25 МБ.')
  const original = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = original
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error()
    return await encodePhoto(image, maxSide)
  } catch {
    throw new Error('Не удалось открыть фото. Попробуй JPEG, PNG или WebP.')
  } finally {
    URL.revokeObjectURL(original)
  }
}

export async function encodePhoto(image: HTMLImageElement, maxSide: number, crop?: { x: number; y: number; size: number }) {
  const { x = 0, y = 0, size } = crop ?? {}
  const width = size ?? image.naturalWidth
  const height = size ?? image.naturalHeight
  const scale = Math.min(1, maxSide / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Не удалось подготовить фото.')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height)
  // Encoding a new image copies pixels and discards the original EXIF and location data.
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      canvas.width = canvas.height = 0
      if (blob) resolve(blob)
      else reject(new Error('Не удалось подготовить фото.'))
    }, 'image/jpeg', 0.9)
  })
}
