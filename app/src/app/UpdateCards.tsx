import { Icon } from '../ui/Icons'
import releaseNotes from '../../release-notes.txt?raw'
import type { AppUpdate } from './useAppUpdate'
import './updates.css'

type Props = { update: AppUpdate; onUpdate: () => void }

function progress(update: AppUpdate) {
  switch (update.status) {
    case 'installing': return 'Загружаем обновление…'
    case 'offline': return 'Нет сети'
    case 'failed': return 'Не удалось обновить'
    case 'error': return 'Не удалось проверить версию'
    default: return ''
  }
}

function InstallButton({ update, onUpdate, full = false }: Props & { full?: boolean }) {
  return (
    <button type="button" className="pill-btn release-action" disabled={update.status === 'installing'} onClick={onUpdate}>
      {full ? 'Обновить Forever' : 'Обновить'}
    </button>
  )
}

export function HomeUpdate({ update, onUpdate, onDetails }: Props & { onDetails: () => void }) {
  return (
    <div className="home-update pane">
      <button type="button" className="release-details" onClick={onDetails}>
        <span className="release-icon"><Icon name={update.available ? 'download' : 'check'} /></span>
        <span>
          <b role="status">{update.available ? progress(update) || 'Новая версия' : 'Forever обновлён'}</b>
          <small>Что нового{!update.available && ` · ${update.buildLabel}`} <Icon name="back" size={14} /></small>
        </span>
      </button>
      {update.available ? (
        <InstallButton update={update} onUpdate={onUpdate} />
      ) : (
        <button type="button" className="pill-btn release-action" onClick={update.dismiss}>Готово</button>
      )}
    </div>
  )
}

function Changes({ text, expanded }: { text?: string; expanded: boolean }) {
  if (!text) return null
  return (
    <details className="release-changes" open={expanded}>
      <summary>Что нового <Icon name="back" size={18} /></summary>
      {text.trim().split(/\r?\n\s*\r?\n/).map(section => {
        // Plain headings are readable even on older clients that show one list.
        const lines = section.split(/\r?\n/)
        const title = lines[0] === 'В этом обновлении' || lines[0] === 'В прошлом обновлении' ? lines.shift() : undefined
        return (
          <div className="release-group" key={section}>
            {title && <h3>{title}</h3>}
            <ul>
              {lines.map(line => {
                const end = line.indexOf('. ')
                return (
                  <li key={line}>
                    {end > 0 ? <><strong>{line.slice(0, end + 1)}</strong>{line.slice(end + 1)}</> : line}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </details>
  )
}

// Keep the installed version's notes available offline, independently of the server.
export function InstalledChanges({ expanded }: { expanded: boolean }) {
  const [summary, ...lines] = releaseNotes.trim().split(/\r?\n/)
  return <Changes text={lines.join('\n').trim() || summary} expanded={expanded} />
}

export function SettingsUpdate({ update, onUpdate, expanded }: Props & { expanded: boolean }) {
  const status = progress(update)
  return (
    <section className="set-section release-panel pane">
      <svg aria-hidden="true" viewBox="0 0 92 92" fill="none">
        <defs>
          <linearGradient id="release-rim" x2=".8" y2="1">
            <stop stopColor="#fff5ff" /><stop offset="1" stopColor="#fa88bb" />
          </linearGradient>
          <radialGradient id="release-orb" cx=".28" cy=".23" r=".8">
            <stop stopColor="#ffe4ef" stopOpacity=".85" /><stop offset=".48" stopColor="#fa92bf" stopOpacity=".55" />
            <stop offset=".88" stopColor="#ff85ba" stopOpacity=".24" /><stop offset="1" stopColor="#ff9bcf" stopOpacity=".55" />
          </radialGradient>
        </defs>
        <circle cx="45" cy="47" r="28" fill="url(#release-orb)" stroke="url(#release-rim)" strokeWidth="1.2" />
        <path d="M59 44a14 14 0 1 0-1.6 10M59 35v9h-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M72 4Q73 15 83 16Q73 17 72 28Q71 17 61 16Q71 15 72 4M15 57Q16 65 23 66Q16 67 15 75Q14 67 7 66Q14 65 15 57M21 13Q21 19 27 19Q21 20 21 25Q20 20 15 19Q20 19 21 13" fill="currentColor" />
      </svg>
      <h2 className="brand-italic">Новая версия Forever</h2>
      <p>{update.notes || 'После обновления Forever откроется заново.'}</p>
      {status && <p role="status">{status}</p>}
      <InstallButton update={update} onUpdate={onUpdate} full />
      <Changes text={update.changes} expanded={expanded} />
    </section>
  )
}
