import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatMsg } from '../data/chat'
import { useAttachment, useObjectUrl } from './useAttachment'
import { Icon } from '../ui/Icons'
import './attachment.css'
import { useBack } from '../app/back'
import { MediaViewer } from './MediaViewer'

export function AttachmentDialog({ title, children, onClose }: {
  title: string; children: ReactNode; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useBack(true, onClose)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="attachment-dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="attachment-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onClose}><Icon name="close" /></button>
      </header>
      {children}
    </dialog>
  )
}

export function PhotoBubble({ m, selecting, author }: { m: ChatMsg; selecting: boolean; author: string }) {
  const { src, failed, retry, local } = useAttachment(m, true, true)
  const [expanded, setExpanded] = useState(false)
  const [imageError, setImageError] = useState(false)
  if (failed || imageError) return (
    <button className="attachment-inline" type="button" onClick={() => { setImageError(false); retry() }}>Фото недоступно · Повторить</button>
  )
  if (!src) return <span className="media-wait" aria-label={m.mediaId ? 'Загружаем фото…' : 'Фото'} />
  return (
    <>
      <button data-keep-row={expanded ? "viewer" : undefined} type="button" className="photo-bubble" aria-label="Открыть фото" onClick={() => !selecting && setExpanded(true)}>
        <img src={src} alt="" onError={() => setImageError(true)} />
      </button>
      {expanded && <MediaViewer kind="photo" originalId={local ? undefined : m.mediaId} src={src} author={author} at={m.createdAt} onClose={() => setExpanded(false)} />}
    </>
  )
}

const videoClock = (seconds?: number) => {
  if (!seconds || !Number.isFinite(seconds)) return ''
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Видео в переписке: первый кадр без рамки, длительность и кнопка; касание — на весь экран. */
export function VideoBubble({ m, selecting, author }: { m: ChatMsg; selecting: boolean; author: string }) {
  const [expanded, setExpanded] = useState(false)
  const [near, setNear] = useState(false)
  const wait = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const row = wait.current?.closest('.row-wrap')
    if (!row) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNear(true)
        observer.disconnect()
      }
    }, { rootMargin: '480px' })
    observer.observe(row)
    return () => observer.disconnect()
  }, [])
  const { src, failed, retry } = useAttachment(m, near || expanded)
  const [frame, setFrame] = useState<{ source: string; blob: Blob }>()
  const poster = useObjectUrl(frame?.source === src ? frame?.blob ?? null : null)
  const snapshot = (video: HTMLVideoElement) => {
    if (!src || !video.videoWidth || !video.videoHeight || video.readyState < 2) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(blob => { if (blob) setFrame({ source: src, blob }) }, 'image/jpeg', 0.96)
    } catch { /* Keep the native first frame if this codec cannot be drawn. */ }
  }
  const [length, setLength] = useState(m.duration)
  const [broken, setBroken] = useState(false)
  if (failed || broken) return (
    <button className="attachment-inline" type="button" onClick={() => { setBroken(false); retry() }}>Видео недоступно · Повторить</button>
  )
  if (!src) return <span ref={wait} className="media-wait" aria-label="Загружаем видео…" />
  return (
    <>
      <button data-keep-row={expanded ? "viewer" : undefined} type="button" className="photo-bubble video-bubble" aria-label="Смотреть видео" onClick={() => !selecting && setExpanded(true)}>
        {poster ? <img src={poster} alt="" /> : <video onSeeked={event => snapshot(event.currentTarget)} src={src + '#t=0.1'} muted playsInline preload="metadata" onError={() => setBroken(true)}
          onLoadedMetadata={event => { if (Number.isFinite(event.currentTarget.duration)) setLength(event.currentTarget.duration) }} />}
        <span className="video-play" aria-hidden><Icon name="play" size={22} /></span>
        {length ? <span className="video-length" aria-hidden>{videoClock(length)}</span> : null}
      </button>
      {expanded && <MediaViewer kind="video" src={src} author={author} at={m.createdAt} onClose={() => setExpanded(false)} />}
    </>
  )
}
