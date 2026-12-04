// Keep the recorder's tracks stable while the preview changes cameras.
export function circleStream(video: HTMLVideoElement, source: MediaStream) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 640
  const context = canvas.getContext('2d')
  if (!context || !canvas.captureStream) return { stream: source, release: () => {} }
  function draw() {
    if (video.readyState < 2) return
    const w = video.videoWidth
    const h = video.videoHeight
    const size = Math.min(w, h)
    if (size) context?.drawImage(video, (w - size) / 2, (h - size) / 2, size, size, 0, 0, 640, 640)
  }
  draw()
  const output = canvas.captureStream(25)
  const timer = window.setInterval(draw, 40)
  return {
    stream: new MediaStream([...output.getVideoTracks(), ...source.getAudioTracks()]),
    release() {
      clearInterval(timer)
      output.getTracks().forEach(track => track.stop())
    },
  }
}
