import { useCallback, useContext, useEffect, useState } from 'react'
import { ChatPreviews } from './previews'
import { mediaBlob, type ChatMsg } from '../data/chat'

export function useObjectUrl(blob: Blob | null) {
  const [preview, setPreview] = useState<{ blob: Blob; src: string }>()
  useEffect(() => {
    if (!blob) return
    const src = URL.createObjectURL(blob)
    // Publish the browser-managed URL and release it when the blob changes.
    // oxlint-disable-next-line react/set-state-in-effect
    setPreview({ blob, src })
    return () => {
      URL.revokeObjectURL(src)
      // A recorder can discard a take without unmounting its review UI.
      setPreview(current => current?.src === src ? undefined : current)
    }
  }, [blob])
  return preview?.blob === blob ? preview.src : undefined
}

export function useAttachment(m: Pick<ChatMsg, 'mediaId' | 'localUrl' | 'opId' | 'pendingBlob'>, enabled = true, preview = false) {
  const previews = useContext(ChatPreviews)
  const [result, setResult] = useState<{ id: string; src?: string }>()
  const [attempt, setAttempt] = useState(0)
  // An acknowledgement drops the Blob from history. Keep a playing element's
  // source stable until its own row unmounts, even if the server ID changes.
  const [upload] = useState(() => m.pendingBlob && { op: m.opId, blob: m.pendingBlob })
  const blob = m.pendingBlob ?? (upload && upload.op === m.opId ? upload.blob : undefined)
  const pending = useObjectUrl(enabled && blob ? blob : null)
  const mediaId = blob ? undefined : m.mediaId
  const localUrl = pending ?? m.localUrl
  useEffect(() => {
    if (!enabled || localUrl || !mediaId) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    const key = 'photo:' + mediaId
    const cached = preview && previews?.get(key)
    const source = cached ? Promise.resolve(cached) : mediaBlob(mediaId, controller.signal, preview)
    void source.then((data) => {
      if (controller.signal.aborted) return
      if (preview && data && !cached) previews?.put(key, data)
      const src = data && URL.createObjectURL(data)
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
  }, [enabled, localUrl, mediaId, attempt, preview, previews])
  const retry = useCallback(() => {
    if (preview && mediaId) previews?.remove('photo:' + mediaId)
    setResult(undefined)
    setAttempt((value) => value + 1)
  }, [preview, mediaId, previews])
  return {
    local: Boolean(localUrl),
    src: localUrl ?? (result && result.id === mediaId ? result.src : undefined),
    failed: !localUrl && Boolean(result && result.id === mediaId && !result.src),
    retry,
  }
}
