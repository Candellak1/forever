import { WinterEditor } from './winter/Editor'
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { useAttachment } from '../chat/useAttachment'
import { adminFiles, adminStatus, backupLink, deleteAdminFile, renewLink, setPaused, snapshotNow, useChat, type AdminFile, type AdminStatus } from '../data/chat'
import { MediaViewer } from '../chat/MediaViewer'
import { Icon } from '../ui/Icons'
import { useBack } from './back'
import './admin.css'

// Управление Forever — только у владельца (тот, кто дарит). Сервер проверяет это сам,
// поэтому у второго участника этот экран и его запросы недоступны.

const LIMIT_BYTES = 1024 ** 3
const size = (bytes: number) => (bytes < 1024 ** 2 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} МБ` : `${(bytes / 1024 ** 3).toFixed(2)} ГБ`)
const when = (at: number) => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

function Block({ icon, title, note, children }: { icon: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="admin-block">
      <h2><span aria-hidden>{icon}</span>{title}</h2>
      {note && <p className="set-note">{note}</p>}
      <div className="admin-card pane">{children}</div>
    </section>
  )
}

const kindIcon = (type: string, kind?: string) =>
  kind === 'circle' ? '⭕' : kind === 'voice' || type.startsWith('audio/') ? '🎙' : type.startsWith('video/') ? '🎬' : type.startsWith('image/') ? '🖼' : '📎'

function fileLabel(file: AdminFile, names: Record<string, string>) {
  const use = file.uses[0]
  const who = use?.author ? names[use.author] ?? '' : ''
  const day = (at?: number | null) => (at ? new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '')
  if (!use) return 'Не используется — уберётся само'
  const kinds: Record<string, string> = { photo: 'Фото', video: 'Видео', voice: 'Голосовое', circle: 'Кружок', file: use.name || 'Файл' }
  const where = use.type === 'message' ? `${kinds[use.kind ?? ''] ?? 'Файл'} в чате` : use.type === 'memory' ? 'Фото в «Памяти»' : use.type === 'avatar' ? 'Фото профиля' : use.type === 'winter' ? 'Новогодний подарок' : use.type === 'gift' ? 'Фото в письме' : 'Наше фото'
  return [where, who, day(use.at ?? file.createdAt)].filter(Boolean).join(' · ') + (file.uses.length > 1 ? ` · ещё ${file.uses.length - 1}` : '')
}

function FilePreview({ file, onClose }: { file: AdminFile; onClose: () => void }) {
  const { src } = useAttachment({ mediaId: file.id })
  if (!src) return null
  return <MediaViewer kind={file.type.startsWith('video/') ? 'video' : 'photo'} src={src} author="Файл" at={file.createdAt ?? Date.now()} onClose={onClose} />
}

function FilesBlock({ onChanged }: { onChanged: () => void }) {
  const chat = useChat()
  const names = { [chat.me.id]: chat.me.name, [chat.partner.id]: chat.partner.name }
  const [files, setFiles] = useState<AdminFile[] | null>(null)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [viewing, setViewing] = useState<AdminFile | null>(null)
  const [error, setError] = useState('')
  const load = () => void adminFiles().then(setFiles, () => setError('Не удалось получить список файлов'))
  const remove = async (id: string) => {
    setConfirm(null)
    try {
      await deleteAdminFile(id)
      setFiles((list) => list?.filter((f) => f.id !== id) ?? null)
      onChanged()
    } catch {
      setError('Не получилось удалить файл')
    }
  }
  if (!open) return (
    <button type="button" className="pill-btn ghost" onClick={() => { setOpen(true); load() }}>Показать самые тяжёлые файлы</button>
  )
  return (
    <div className="admin-files">
      {!files && <p className="set-note in-card">Считаем размеры…</p>}
      {files?.length === 0 && <p className="set-note in-card">Файлов пока нет.</p>}
      {files?.map((file) => (
        <div key={file.id} className="admin-file">
          <span className="admin-file-icon" aria-hidden>{kindIcon(file.type, file.uses[0]?.kind)}</span>
          <span className="admin-file-text">
            <b>{size(file.size)}</b>
            <small>{fileLabel(file, names)}</small>
          </span>
          {confirm === file.id ? (
            <span className="admin-file-actions">
              <button type="button" className="quiet-link" onClick={() => setConfirm(null)}>Нет</button>
              <button type="button" className="pill-btn small danger" onClick={() => void remove(file.id)}>Удалить</button>
            </span>
          ) : (
            <span className="admin-file-actions">
              {(file.type.startsWith('image/') || (file.type.startsWith('video/') && file.uses[0]?.kind !== 'circle')) && file.uses.length > 0 && (
                <button type="button" className="quiet-link" onClick={() => setViewing(file)}>Смотреть</button>
              )}
              <button type="button" className="icon-btn admin-file-del" aria-label="Удалить файл" onClick={() => setConfirm(file.id)}><Icon name="trash" size={18} /></button>
            </span>
          )}
        </div>
      ))}
      {files && files.length > 0 && <p className="set-note">Удаление освобождает место. В чате на месте файла останется пометка «удалено, чтобы освободить место», у вас обоих. Вернуть файл нельзя — только из скачанной копии.</p>}
      {error && <p className="set-error" role="alert">{error}</p>}
      {viewing && <FilePreview file={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

function LinkResult({ link, onDone }: { link: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="admin-link">
      <code>{link}</code>
      <div className="admin-actions">
        <button type="button" className="pill-btn small" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
          {copied ? 'Скопировано' : 'Скопировать'}
        </button>
        {'share' in navigator && <button type="button" className="pill-btn small ghost" onClick={() => void navigator.share({ url: link }).catch(() => undefined)}>Поделиться</button>}
        <button type="button" className="quiet-link" onClick={onDone}>Готово</button>
      </div>
      <p className="set-note">Ссылка показывается один раз. Отправь её лично — кто откроет ссылку, тот войдёт в профиль.</p>
    </div>
  )
}

export function AdminScreen({ onClose }: { onClose: () => void }) {
  useBack(true, onClose)
  const chat = useChat()
  const [status, setStatus] = useState<AdminStatus | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<'partner' | 'me' | null>(null)
  const [link, setLink] = useState<{ who: 'me' | 'partner'; url: string } | null>(null)
  const [backing, setBacking] = useState(false)

  const refresh = () => void adminStatus().then(setStatus, () => setError('Не удалось получить состояние сервера'))
  useEffect(refresh, [])

  const backup = async () => {
    setBacking(true)
    setError('')
    try {
      const url = await backupLink()
      // Браузер сам скачает архив в «Загрузки»; оттуда его можно отправить в Файлы, Диск или Telegram.
      const a = document.createElement('a')
      a.href = url
      a.download = ''
      document.body.append(a)
      a.click()
      a.remove()
      window.setTimeout(refresh, 4000)
    } catch {
      setError('Не получилось начать копию. Проверь связь.')
    } finally {
      window.setTimeout(() => setBacking(false), 1500)
    }
  }

  const renew = async (who: 'me' | 'partner') => {
    setConfirm(null)
    setError('')
    try {
      setLink({ who, url: await renewLink(who) })
    } catch {
      setError('Не получилось выдать новую ссылку')
    }
  }

  const used = status?.mediaBytes ?? 0
  return (
    <motion.section className="settings-screen admin-screen" role="dialog" aria-label="Управление Forever" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 340, damping: 36 }}>
      <header className="settings-bar">
        <button className="icon-btn round-glass" aria-label="Назад" onClick={onClose}><Icon name="back" /></button>
        <h1 className="brand-italic">Управление</h1>
      </header>
      <div className="settings-scroll">
        <p className="set-note admin-intro">Видно только тебе. {chat.partner.name} этого раздела не видит.</p>

        <Block icon="✦" title="Новогодний подарок" note="Ещё один год с тобой · 2027">
          <WinterEditor />
        </Block>

        <Block icon="💾" title="Резервная копия" note="Один ZIP-архив: переписка, «Память», «Планы», блоки «Наше» и все фото, видео и голосовые.">
          <div className="admin-row">
            <span>
              <b>{status?.lastBackupAt ? `Последняя: ${when(status.lastBackupAt)}` : 'Копий ещё не было'}</b>
              <small>Архив сохранится в «Загрузки». Оттуда — «Поделиться» → Файлы, Google Диск или Telegram.</small>
            </span>
          </div>
          {status && (!status.lastBackupAt || Date.now() - status.lastBackupAt > 14 * 86_400_000) && (
            <p className="admin-due">Пора сохранить копию себе ♡ Лучше раз в две недели.</p>
          )}
          <div className="admin-row">
            <span>
              <b>Автоснимок на сервере: {status?.autoBackupAt ? when(status.autoBackupAt) : 'ещё не было'}</b>
              <small>Сервер сам раз в две недели сохраняет переписку, «Память» и «Планы» (без файлов) и хранит 4 последних снимка. Это подстраховка от случайного удаления, а полная копия — та, что скачиваешь ты.</small>
            </span>
            <button type="button" className="quiet-link" onClick={() => void snapshotNow().then(refresh, () => setError('Не получилось сделать снимок'))}>Сейчас</button>
          </div>
          <button type="button" className="pill-btn" disabled={backing} onClick={() => void backup()}>
            {backing ? 'Собираем архив…' : 'Скачать копию'}
          </button>
        </Block>

        <Block icon="🌙" title="Пауза" note="Временно закрыть Forever. У неё вместо приложения будет спокойный экран «Forever отдыхает ♡». Ничего не удаляется.">
          <label className="set-row">
            <span>
              <b>{chat.paused ? 'Forever на паузе' : 'Forever открыт'}</b>
              <small>{chat.paused ? 'Ты по-прежнему всё видишь. Сними паузу, и у неё всё вернётся.' : 'Включи, если нужно что-то починить или спрятать.'}</small>
            </span>
            <input type="checkbox" className="set-switch" checked={chat.paused} onChange={(e) => void setPaused(e.target.checked).then(refresh, () => setError('Не получилось переключить паузу'))} />
          </label>
        </Block>

        <Block icon="🔒" title="Личные ссылки" note="Если телефон потерялся или ссылка попала не туда — выдай новую. Старая сразу перестанет работать.">
          {link ? (
            <LinkResult link={link.url} onDone={() => setLink(null)} />
          ) : confirm ? (
            <div className="admin-confirm">
              <p>{confirm === 'partner' ? 'Её старая ссылка перестанет работать на всех устройствах. Новую нужно будет отправить ей.' : 'Твоя старая ссылка перестанет работать на других устройствах. Здесь ты останешься.'}</p>
              <div className="admin-actions">
                <button type="button" className="quiet-link" onClick={() => setConfirm(null)}>Отмена</button>
                <button type="button" className="pill-btn small danger" onClick={() => void renew(confirm)}>Выдать новую</button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" className="admin-line" onClick={() => setConfirm('partner')}>
                <span><b>Новая ссылка для неё</b><small>{chat.partner.name}: выйти на всех её устройствах</small></span>
                <Icon name="back" size={16} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <button type="button" className="admin-line" onClick={() => setConfirm('me')}>
                <span><b>Новая ссылка для себя</b><small>Выйти на всех других твоих устройствах</small></span>
                <Icon name="back" size={16} style={{ transform: 'rotate(180deg)' }} />
              </button>
            </>
          )}
        </Block>

        <Block icon="🗂" title="Файлы" note="Что занимает больше всего места. Можно удалить то, что уже не нужно, например просмотренные видео.">
          <FilesBlock onChanged={refresh} />
        </Block>

        <Block icon="📊" title="Состояние">
          {status ? (
            <div className="admin-stats">
              <span><b>{status.messages}</b><small>сообщений</small></span>
              <span><b>{status.memories}</b><small>воспоминаний</small></span>
              <span><b>{status.media}</b><small>файлов</small></span>
              <div className="admin-meter" aria-label={`Занято ${size(used)} из 1 ГБ`}>
                <i style={{ width: `${Math.min(100, (used / LIMIT_BYTES) * 100)}%` }} />
              </div>
              <small className="admin-meter-note">
                {status.storage === 'supabase' ? `Хранилище: ${size(used)} из 1 ГБ бесплатного Supabase` : `На диске: ${size(used)}`}
              </small>
            </div>
          ) : <p className="set-note in-card">Загружаем…</p>}
        </Block>

        {error && <p className="set-error" role="alert">{error}</p>}
      </div>
    </motion.section>
  )
}

/** Экран для второго участника, пока владелец поставил Forever на паузу. */
export function PausedScreen() {
  return (
    <div className="paused-screen" role="status">
      <motion.div className="paused-moon" aria-hidden animate={{ y: [0, -6, 0] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}>🌙</motion.div>
      <h1 className="brand-italic">Forever отдыхает</h1>
      <p>Скоро вернёмся. Всё, что здесь было, на месте ♡</p>
    </div>
  )
}
