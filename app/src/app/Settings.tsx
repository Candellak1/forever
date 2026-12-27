import { doneField, finishInput } from './finishInput'
import { useOpaqueSlide } from './coverage'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Wordmark } from '../brand/Brand'
import { maxPhotoBytes, preparePhoto } from '../chat/preparePhoto'
import { AvatarEditor } from './AvatarEditor'
import { AdminScreen } from './Admin'
import { renameMe, setProfilePhoto, useChat } from '../data/chat'
import { Icon } from '../ui/Icons'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { PushSettings } from './PushSettings'
import { InstalledChanges, SettingsUpdate } from './UpdateCards'
import type { AppUpdate } from './useAppUpdate'
import { buzz, nativeSwitch } from './haptics'
import { currentPrefs, setPrefs, setWallPhoto, usePrefs, useWallPhoto, type ThemePref } from './prefs'
import { ChatWallpaper, wallpapers } from './Wallpaper'
import './settings.css'

const themes: { id: ThemePref; label: string; note: string }[] = [
  { id: 'system', label: 'Авто', note: 'Как на телефоне' },
  { id: 'light', label: 'Rose Milk', note: 'Светлая' },
  { id: 'dark', label: 'Midnight Rose', note: 'Тёмная' },
]

function Section({ title, note, children, id }: { title: string; note?: string; children: ReactNode; id?: string }) {
  return (
    <section className="set-section" id={id}>
      <h2 className="set-title">{title}</h2>
      {note && <p className="set-note">{note}</p>}
      <div className="set-card pane">{children}</div>
    </section>
  )
}

function Toggle({ title, note, checked, onChange }: { title: string; note: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="set-row">
      <span>
        <b>{title}</b>
        <small>{note}</small>
      </span>
      <input type="checkbox" className="set-switch" {...(nativeSwitch && currentPrefs().haptics ? { switch: '' } : {})}
        checked={checked} onChange={(e) => { onChange(e.target.checked); buzz(9) }} />
    </label>
  )
}

function NameEditor() {
  const chat = useChat()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(chat.me.name)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const save = async () => {
    finishInput()
    setError('')
    try {
      await renameMe(value)
      setEditing(false)
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1800)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не получилось сохранить. Проверь связь.')
    }
  }
  return (
    <div className="profile-block">
      <ProfileAvatar member={chat.me} className="set-avatar" />
      {editing ? (
        <form
          className="name-form"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <label>
            <span className="sr-only">Твоё имя</span>
            <input {...doneField} autoFocus value={value} maxLength={32} onChange={(e) => setValue(e.target.value)} />
          </label>
          <div className="name-actions">
            <button type="button" className="quiet-link" onClick={() => (setEditing(false), setValue(chat.me.name), setError(''))}>
              Отмена
            </button>
            <button type="submit" className="pill-btn small" disabled={!value.trim()}>
              Сохранить
            </button>
          </div>
          {error && (
            <p className="set-error" role="alert">
              {error}
            </p>
          )}
        </form>
      ) : (
        <div className="name-view">
          <p className="set-name brand-italic">{chat.me.name}</p>
          <p className="set-note">{saved ? 'Сохранено ♡' : 'Так тебя видит ' + chat.partner.name}</p>
          <button className="pill-btn small ghost" onClick={() => (setValue(chat.me.name), setEditing(true))}>
            <Icon name="edit" size={16} /> Изменить имя
          </button>
        </div>
      )}
    </div>
  )
}

function ProfilePhotoPicker() {
  const { me } = useChat()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState<File>()
  const close = () => {
    if (busy) return
    setFile(undefined)
    setError('')
  }
  const change = async (photo: Promise<Blob> | null) => {
    setBusy(true)
    setError('')
    try {
      await setProfilePhoto(await photo)
      setFile(undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить фото')
    } finally {
      setBusy(false)
    }
  }
  return <div className="profile-photo-picker">
    <input ref={input} type="file" accept="image/*" hidden onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (!file) return
      if (file.size > maxPhotoBytes) return setError('Выбери фото размером до 25 МБ.')
      setError('')
      setFile(file)
    }} />
    <button className="pill-btn small ghost" type="button" disabled={busy} onClick={() => input.current?.click()}>
      {busy ? 'Сохраняем…' : me.avatarMediaId ? 'Сменить фото' : 'Добавить фото профиля'}
    </button>
    {me.avatarMediaId && <button className="quiet-link" type="button" disabled={busy} onClick={() => void change(null)}>Убрать фото</button>}
    {file && <AvatarEditor file={file} busy={busy} error={error} onSave={change} onClose={close} />}
    {!file && error && <p className="set-error" role="alert">{error}</p>}
  </div>
}

function WallpaperPicker() {
  const prefs = usePrefs()
  const photo = useWallPhoto()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const pickPhoto = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      const blob = await preparePhoto(file, 1600)
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
      setWallPhoto(url)
      setPrefs({ wallpaper: 'photo' })
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Не удалось открыть фото')
    }
  }
  return (
    <>
      <div className="wall-grid">
        {wallpapers.map((w) => {
          const on = prefs.wallpaper === w.id
          const needsPhoto = w.id === 'photo' && !photo
          return (
            <button
              key={w.id}
              className={`wall-card ${on ? 'on' : ''}`}
              aria-pressed={on}
              onClick={() => (needsPhoto ? input.current?.click() : setPrefs({ wallpaper: w.id }))}
            >
              <span className="wall-preview">
                {needsPhoto ? (
                  <span className="wall-add">
                    <Icon name="plus" size={22} />
                  </span>
                ) : (
                  <ChatWallpaper kind={w.id} preview />
                )}
                <i className="wall-bubble in" />
                <i className="wall-bubble out" />
                {on && (
                  <motion.span className="wall-check" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                    <Icon name="check" size={14} />
                  </motion.span>
                )}
              </span>
              <span>{w.title}</span>
            </button>
          )
        })}
      </div>
      <input hidden ref={input} type="file" accept="image/*" onChange={(e) => void pickPhoto(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
      {photo && (
        <div className="wall-photo-actions">
          <button className="quiet-link" onClick={() => input.current?.click()}>
            Другое фото
          </button>
          <button
            className="quiet-link"
            onClick={() => {
              setWallPhoto(null)
              if (prefs.wallpaper === 'photo') setPrefs({ wallpaper: 'sky' })
            }}
          >
            Убрать фото
          </button>
        </div>
      )}
      {error && (
        <p className="set-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

export function SettingsScreen({ onClose, focus, onPreviewGift, update, onUpdate }: {
  onClose: () => void
  focus?: 'wallpaper' | 'updates'
  onPreviewGift: () => void
  update: AppUpdate
  onUpdate: () => void
}) {
  const prefs = usePrefs()
  const { mode, admin } = useChat()
  const onEntered = useOpaqueSlide()
  const [managing, setManaging] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => {
    if (!focus) return
    const target = document.getElementById('set-' + focus)
    if (focus === 'updates') {
      target?.scrollIntoView({ block: 'start' })
      return
    }
    const timer = window.setTimeout(() => target?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350)
    return () => window.clearTimeout(timer)
  }, [focus])
  return (
    <motion.section className="settings-screen" role="dialog" aria-label="Настройки" onAnimationComplete={onEntered} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 340, damping: 36 }}>
      <header className="settings-bar">
        <button className="icon-btn round-glass" aria-label="Назад" onClick={onClose}>
          <Icon name="back" />
        </button>
        <h1 className="brand-italic">Настройки</h1>
      </header>
      <div className="settings-scroll">
        {update.available && <SettingsUpdate update={update} onUpdate={onUpdate} expanded={focus === 'updates'} />}
        <Section title="Профиль">
          <NameEditor />
          {mode === 'server' && <ProfilePhotoPicker />}
        </Section>

        {update.buildLabel && !update.available && (
          <Section title="Обновления" id="set-updates">
            <div className="set-row set-update">
              <span>
                <b>Сборка {update.buildLabel}</b>
                <small role="status">{{
                  checking: 'Проверяем версию…',
                  current: 'Установлена последняя версия',
                  available: 'Доступна новая версия',
                  installing: 'Загружаем обновление…',
                  offline: 'Нет сети. Проверь подключение.',
                  error: 'Не удалось проверить версию',
                  failed: 'Не удалось обновить. Попробуй ещё раз.',
                }[update.status]}</small>
              </span>
              <button className="pill-btn small" type="button" onClick={onUpdate}
                disabled={update.status === 'installing' || update.status === 'checking'}>
                Проверить
              </button>
            </div>
            <InstalledChanges expanded={focus === 'updates'} />
          </Section>
        )}

        <Section title="Оформление" note="Твоё оформление не меняет экран второго.">
          <div className="theme-grid" role="radiogroup" aria-label="Тема">
            {themes.map((t) => (
              <button key={t.id} role="radio" aria-checked={prefs.theme === t.id} className={`theme-card ${prefs.theme === t.id ? 'on' : ''} t-${t.id}`} onClick={() => setPrefs({ theme: t.id })}>
                <span className="theme-swatch" aria-hidden />
                <b>{t.label}</b>
                <small>{t.note}</small>
              </button>
            ))}
          </div>
          <Toggle title="Жидкое стекло" note="Полупрозрачные панели с размытием и бликом" checked={prefs.glass} onChange={(glass) => setPrefs({ glass })} />
          <Toggle title="Тактильный отклик" note="Лёгкая вибрация при касаниях на поддерживаемых устройствах" checked={prefs.haptics} onChange={(haptics) => {
            setPrefs({ haptics })
            if (!haptics) buzz(0)
          }} />
          <Toggle title="Живой фон" note="Небо по времени суток и сезонные частицы. Выключи — всё станет спокойным" checked={prefs.live} onChange={(live) => setPrefs({ live })} />
        </Section>

        <Section title="Обои чата" note="У каждого свои. Своё фото хранится только на этом телефоне." id="set-wallpaper">
          <WallpaperPicker />
        </Section>

        <Section title="Переписка">
          <Toggle title="Эффекты на слова" note="Во входящих сообщениях «люблю» — сердечки, «скучаю» — летящие сердца, «с Новым годом» — салют" checked={prefs.effects} onChange={(effects) => setPrefs({ effects })} />
        </Section>

        <Section title="Уведомления">{mode === 'server' ? <PushSettings /> : <p className="set-note in-card">Уведомления настраиваются, когда Forever открыт по личной ссылке.</p>}</Section>

        {mode === 'server' && admin && (
          <button type="button" className="settings-admin-entry" onClick={() => setManaging(true)}>
            <Icon name="settings" size={16} /> Управление Forever
          </button>
        )}

        <footer className="settings-footer">
          <Wordmark size={30} />
          <span className="footer-tag">You. Me. Always.</span>
          <small>Сделано с любовью. Только для нас двоих.</small>
        </footer>
      </div>
      <AnimatePresence>{managing && <AdminScreen key="admin" onClose={() => setManaging(false)} onPreviewGift={onPreviewGift} />}</AnimatePresence>
    </motion.section>
  )
}
