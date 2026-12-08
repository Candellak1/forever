import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatMsg } from '../data/chat'
import { useAttachment } from './useAttachment'
import { Icon } from '../ui/Icons'
import './attachment.css'
import { useBack } from '../app/back'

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
