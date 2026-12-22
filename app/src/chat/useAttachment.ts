import { useEffect, useState } from 'react'
import { mediaUrl, type ChatMsg } from '../data/chat'

export function useObjectUrl(blob: Blob | null) {
  const [preview, setPreview] = useState<{ blob: Blob; src: string }>()
  useEffect(() => {
    if (!blob) return
    const src = URL.createObjectURL(blob)
    // Publish the browser-managed URL and release it when the blob changes.
    // oxlint-disable-next-line react/set-state-in-effect
    setPreview({ blob, src })
    return () => URL.revokeObjectURL(src)
  }, [blob])
  return preview?.blob === blob ? preview.src : undefined
}

export function useAttachment(m: Pick<ChatMsg, 'mediaId' | 'localUrl'>, enabled = true, preview = false) {
  const [result, setResult] = useState<{ id: string; src?: string }>()
  const [attempt, setAttempt] = useState(0)
  const { localUrl, mediaId } = m
  useEffect(() => {
    if (!enabled || localUrl || !mediaId) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    void mediaUrl(mediaId, controller.signal, preview).then((src) => {
      if (controller.signal.aborted) {
        if (src) URL.revokeObjectURL(src)
        return
      }
      objectUrl = src
      setResult({ id: mediaId, src })
    }, () => {
      if (!controller.signal.aborted) setResult({ id: mediaId })
    })
    return () => {
      controller.abort()
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
        setResult(current => current?.src === objectUrl ? undefined : current)
      }
    }
  }, [enabled, localUrl, mediaId, attempt, preview])
  return {
    src: localUrl ?? (result && result.id === mediaId ? result.src : undefined),
    failed: !localUrl && Boolean(result && result.id === mediaId && !result.src),
    retry: () => {
      setResult(undefined)
      setAttempt((value) => value + 1)
    },
  }
}
