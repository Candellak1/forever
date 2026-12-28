export type Facing = 'user' | 'environment'

export const stopTracks = (stream: MediaStream) => stream.getTracks().forEach(track => track.stop())

export function cameraSettings(mode: Facing, exact = true): MediaTrackConstraints {
  return {
    facingMode: exact ? { exact: mode } : { ideal: mode },
    width: { ideal: 640, max: 720 },
    height: { ideal: 640, max: 720 },
    frameRate: { ideal: 30, max: 30 },
  }
}

// Keep the old preview visible until the incoming camera has a real frame.
// The host belongs to the composer, its video elements to this capture session.
export async function preparePreview(host: HTMLElement, track: MediaStreamTrack, mode: Facing, signal: AbortSignal) {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.autoplay = true
  if (mode === 'user' && typeof HTMLCanvasElement.prototype.captureStream === 'function') video.dataset.mirrored = 'true'
  video.style.opacity = '0'
  host.append(video)
  video.srcObject = new MediaStream([track])
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => fail(), 3000)
      function clear() {
        clearTimeout(timeout)
        signal.removeEventListener('abort', fail)
        track.removeEventListener('ended', fail)
        video.onplaying = video.onerror = null
      }
      function fail() {
        clear()
        reject(new Error('Camera preview interrupted'))
      }
      signal.addEventListener('abort', fail, { once: true })
      track.addEventListener('ended', fail, { once: true })
      video.onerror = fail
      video.onplaying = () => {
        if (!video.videoWidth || !video.videoHeight) return fail()
        clear()
        resolve()
      }
      void video.play().catch(fail)
    })
    if (signal.aborted) throw new Error('Camera closed')
    video.setAttribute('aria-label', 'Предпросмотр камеры')
    video.style.opacity = ''
    return video
  } catch (error) {
    video.srcObject = null
    video.remove()
    throw error
  }
}

export function detachPreview(video: HTMLVideoElement) {
  video.srcObject = null
  video.remove()
}

// Some phones lock the camera while a second lens is requested. Only those
// devices need the stop-first path, and only the video track is released.
export async function switchLens(
  source: MediaStream, previous: HTMLVideoElement, mode: Facing, signal: AbortSignal,
) {
  const current = source.getVideoTracks()[0]
  const host = previous.parentElement!
  const next = mode === 'user' ? 'environment' : 'user'
  const open = async (target: Facing, exact: boolean) => {
    const camera = await navigator.mediaDevices.getUserMedia({ video: cameraSettings(target, exact) })
    try {
      if (signal.aborted) throw new Error('Camera closed')
      const track = camera.getVideoTracks()[0]
      const actual = track.getSettings().facingMode ?? target
      if (exact && actual !== target) throw new Error('Requested lens unavailable')
      const facing: Facing = actual === 'environment' ? 'environment' : 'user'
      const video = await preparePreview(host, track, facing, signal)
      source.removeTrack(current)
      source.addTrack(track)
      current.stop()
      detachPreview(previous)
      return { video, facing }
    } catch (error) {
      stopTracks(camera)
      throw error
    }
  }

  try {
    return await open(next, true)
  } catch (error) {
    if (signal.aborted) throw error
    if (error instanceof DOMException && ['NotReadableError', 'AbortError', 'TrackStartError'].includes(error.name)) {
      previous.pause()
      current.stop()
      try {
        return await open(next, true)
      } catch {
        if (signal.aborted) throw error
      }
    }
    if (current.readyState === 'live' && !current.muted) return { video: previous, facing: mode }
    return await open(mode, false)
  }
}
