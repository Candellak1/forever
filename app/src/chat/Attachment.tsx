import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatMsg } from '../data/chat'
import { useAttachment, useObjectUrl } from './useAttachment'
import { Icon } from '../ui/Icons'
import './attachment.css'

export function AttachmentDialog({ title, children, onClose }: {
  title: string; children: ReactNode; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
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

async function preparePhoto(file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Выбери фото размером до 25 МБ.')
  const original = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = original
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error()
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error()
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    // Encoding a new image copies pixels and discards the original EXIF and location data.
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error()), 'image/jpeg', 0.9)
    })
  } catch {
    throw new Error('Не удалось открыть фото. Попробуй JPEG, PNG или WebP.')
  } finally {
    URL.revokeObjectURL(original)
  }
}

export function PhotoComposer({ file, onClose, onSend }: {
  file: File; onClose: () => void; onSend: (blob: Blob) => void
}) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [error, setError] = useState('')
  const preview = useObjectUrl(blob)
  useEffect(() => {
    let cancelled = false
    void preparePhoto(file).then(
      (photo) => { if (!cancelled) setBlob(photo) },
      (failure: Error) => { if (!cancelled) setError(failure.message) },
    )
    return () => { cancelled = true }
  }, [file])

  return (
    <AttachmentDialog title="Фото" onClose={onClose}>
      {preview && <img className="attachment-preview" src={preview} alt="Предпросмотр фото" />}
      {!preview && <p className="attachment-status" role="status">{error || 'Готовим фото…'}</p>}
      <div className="attachment-actions">
        <button type="button" className="attachment-secondary" onClick={onClose}>Отмена</button>
        <button type="button" className="pill-btn" disabled={!blob || !preview} onClick={() => blob && onSend(blob)}>Отправить фото</button>
      </div>
    </AttachmentDialog>
  )
}

export function PhotoBubble({ m, selecting }: { m: ChatMsg; selecting: boolean }) {
  const { src, failed, retry } = useAttachment(m)
  const [expanded, setExpanded] = useState(false)
  const [imageError, setImageError] = useState(false)
  if (failed || imageError) return (
    <button className="attachment-inline" type="button" onClick={() => { setImageError(false); retry() }}>Фото недоступно · Повторить</button>
  )
  if (!src) return <span className="attachment-inline">{m.mediaId ? 'Загружаем фото…' : 'Фото'}</span>
  return (
    <>
      <button type="button" className="photo-bubble" aria-label="Открыть фото" onClick={() => !selecting && setExpanded(true)}>
        <img src={src} alt="" onError={() => setImageError(true)} />
      </button>
      {expanded && (
        <AttachmentDialog title="Фото" onClose={() => setExpanded(false)}>
          <img className="attachment-preview" src={src} alt="Фото из переписки" />
        </AttachmentDialog>
      )}
    </>
  )
}
