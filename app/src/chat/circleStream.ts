// The recorder always sees one square canvas track and the original microphone.
export function circleStream(initial: HTMLVideoElement, source: MediaStream) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 640
  const context = canvas.getContext('2d', { alpha: false })
  if (!context || !canvas.captureStream) {
    return { stream: source, setVideo: () => {}, setPaused: () => {}, release: () => {} }
  }

  let video = initial
  let paused = false
  let cancel: (() => void) | undefined
  function draw() {
    if (video.readyState < 2 || !context) return
    const w = video.videoWidth
    const h = video.videoHeight
    const size = Math.min(w, h)
    if (!size) return
    const mirrored = video.dataset.mirrored === 'true'
    context.setTransform(mirrored ? -1 : 1, 0, 0, 1, mirrored ? canvas.width : 0, 0)
    context.drawImage(video, (w - size) / 2, (h - size) / 2, size, size, 0, 0, canvas.width, canvas.height)
  }

  function followFrames() {
    cancel?.()
    cancel = undefined
    if (paused) return
    draw()
    // Copy only fresh camera frames. A second fixed-rate sampler drops frames
    // whenever its clock and the camera's clock drift apart.
    if (typeof video.requestVideoFrameCallback === 'function') {
      const current = video
      const next = () => {
        if (paused || current !== video) return
        frame = current.requestVideoFrameCallback(next)
        draw()
      }
      let frame = current.requestVideoFrameCallback(next)
      cancel = () => current.cancelVideoFrameCallback(frame)
    } else {
      const timer = window.setInterval(draw, 1000 / 30)
      cancel = () => window.clearInterval(timer)
    }
  }

  const output = canvas.captureStream()
  followFrames()
  return {
    stream: new MediaStream([...output.getVideoTracks(), ...source.getAudioTracks()]),
    setVideo(next: HTMLVideoElement) {
      video = next
      followFrames()
    },
    setPaused(value: boolean) {
      paused = value
      followFrames()
    },
    release() {
      paused = true
      cancel?.()
      output.getTracks().forEach(track => track.stop())
    },
  }
}
