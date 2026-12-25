import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatMsg } from '../data/chat'
import { useVideoFrame } from './useVideoFrame'
import { useAttachment } from './useAttachment'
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
  const [tall, setTall] = useState(false)
  if (failed || imageError) return (
    <button className="attachment-inline" type="button" onClick={() => { setImageError(false); retry() }}>Фото недоступно · Повторить</button>
  )
  if (!src) return <span className="media-wait" aria-label={m.mediaId ? 'Загружаем фото…' : 'Фото'} />
  return (
    <>
      <button data-keep-row={expanded ? "viewer" : undefined} type="button" className={m.text && tall ? 'photo-bubble tall' : 'photo-bubble'} aria-label="Открыть фото"
        style={m.text && tall ? { backgroundImage: `url("${src}")` } : undefined}
        onClick={() => !selecting && setExpanded(true)}>
        <img src={src} alt="" onError={() => setImageError(true)}
          onLoad={m.text ? ({ currentTarget: img }) => setTall(img.naturalHeight > img.naturalWidth * 1.4) : undefined} />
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
  const { poster, snapshot } = useVideoFrame(m.mediaId, Boolean(m.duration))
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
