export async function preparePhoto(file: File, maxSide = 2048) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Выбери фото размером до 25 МБ.')
  const original = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = original
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error()
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error()
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    // Encoding a new image copies pixels and discards the original EXIF and location data.
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error()), 'image/jpeg', 0.9)
    })
  } catch {
    throw new Error('Не удалось открыть фото. Попробуй JPEG, PNG или WebP.')
  } finally {
    URL.revokeObjectURL(original)
  }
}
