import { useContext, useState } from 'react'
import { ChatPreviews } from './previews'
import { useObjectUrl } from './useAttachment'

// A profile tile can release the video as soon as the still is ready.
// The chat keeps its source for immediate playback on the first tap.
export function useVideoFrame(mediaId?: string, reuse = true) {
  const previews = useContext(ChatPreviews)
  const key = mediaId && 'frame:' + mediaId
  const [frame, setFrame] = useState(() => reuse && key ? previews?.get(key) : undefined)
  const poster = useObjectUrl(frame ?? null)
  const snapshot = (video: HTMLVideoElement) => {
    if (frame || !video.videoWidth || !video.videoHeight || video.readyState < 2) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(blob => {
        if (!blob || !video.isConnected) return
        if (key) previews?.put(key, blob)
        setFrame(blob)
      }, 'image/jpeg', 0.96)
    } catch { /* Keep the native first frame if this codec cannot be drawn. */ }
    finally {
      // toBlob snapshots the pixels before it encodes asynchronously.
      canvas.width = canvas.height = 0
    }
  }
  return { poster, snapshot, ready: Boolean(frame) }
}
