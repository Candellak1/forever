// One image at a time. Return only encoded bytes, never the large bitmap.
async function processPhoto(file: File) {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 2048 / Math.max(image.width, image.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
  try {
    try {
      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) throw Error()
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    } finally {
      image.close()
    }
    const size = Math.min(canvas.width, canvas.height)
    const edge = Math.min(288, size)
    const small = new OffscreenCanvas(edge, edge)
    const thumb = small.getContext('2d', { alpha: false })
    if (!thumb) throw Error()
    thumb.drawImage(canvas, (canvas.width - size) / 2, (canvas.height - size) / 2, size, size, 0, 0, edge, edge)
    const preview = await small.convertToBlob({ type: 'image/jpeg', quality: .82 })
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: .9 })
    if (!blob.size || !preview.size || blob.type !== 'image/jpeg') throw Error()
    return { blob, preview }
  } finally {
    canvas.width = canvas.height = 0
  }
}

self.onmessage = ({ data }: MessageEvent<File>) => {
  void processPhoto(data).then(result => self.postMessage(result), () => self.postMessage(null))
}
