// Keep the recorder's tracks stable while the preview changes cameras.
export function circleStream(video: HTMLVideoElement, source: MediaStream) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 640
  const context = canvas.getContext('2d')
  if (!context || !canvas.captureStream) return { stream: source, setPaused: () => {}, release: () => {} }
  function draw() {
    if (video.readyState < 2) return
    const w = video.videoWidth
    const h = video.videoHeight
    const size = Math.min(w, h)
    if (!size || !context) return
    // The preview and the encoded frames use the same facing mode, including after a camera switch.
    const mirrored = video.dataset.mirrored === 'true'
    context.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? canvas.width : 0, 0)
    context.drawImage(video, (w - size) / 2, (h - size) / 2, size, size, 0, 0, canvas.width, canvas.height)
  }
  draw()
  const output = canvas.captureStream(25)
  let timer = window.setInterval(draw, 40)
  return {
    stream: new MediaStream([...output.getVideoTracks(), ...source.getAudioTracks()]),
    setPaused(paused: boolean) {
      // Only the recorder's copy stops. The live preview and camera stay on.
      if (paused) {
        window.clearInterval(timer)
        timer = 0
      } else if (!timer) {
        draw()
        timer = window.setInterval(draw, 40)
      }
    },
    release() {
      clearInterval(timer)
      output.getTracks().forEach(track => track.stop())
    },
  }
}
