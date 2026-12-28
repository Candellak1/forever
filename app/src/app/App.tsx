import { NextOpening } from './winter/NextOpening'
import { useWinter } from './winter/model'
import { Winter } from './winter/Winter'
import { doneField, finishInput } from './finishInput'
import { AnimatePresence } from 'motion/react'
import { useBack } from './back'
import { recentStart } from '../data/merge'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { GestureOverlay, LetterReader } from '../love/Love'
import { playGesture } from '../love/store'
import { gestureById } from '../love/gestures'
import { ChatView } from '../chat/ChatView'
import { CallOverlay } from '../chat/CallOverlay'
import { PausedScreen } from './Admin'
import { personalLink, setPaused, trackPushSection, useChat } from '../data/chat'
import { HomeScreen, TabBar, type TabId } from '../screens/Home'
import { GiftFlow } from './flow/Gift'
import { SplashScreen } from './flow/Welcome'
import { LoveSection } from './Sections'
import { MemorySection, saveMessageToMemory } from './Memory'
import { PlansSection } from './Plans'
import { SettingsScreen } from './Settings'
import { Sky } from './Sky'
import { usePrefs, type Prefs } from './prefs'
import { HomeUpdate } from './UpdateCards'
import { useAppUpdate } from './useAppUpdate'
import { InfinityMark, Wordmark } from '../brand/Brand'
import './app.css'

type Stage = 'gift' | 'splash' | 'main'

const GIFT_KEY = 'forever.gift.done'

function readGiftDone() {
  try {
    return localStorage.getItem(GIFT_KEY) === '1'
  } catch {
    return false
  }
}
function markGiftDone() {
  try {
    localStorage.setItem(GIFT_KEY, '1')
  } catch {
    /* приватный режим: просто покажем подарок снова */
  }
}

function notificationTab(value: unknown): TabId | null {
  return value === 'home' || value === 'memory' || value === 'plans' ? value : null
}

export function App() {
  const prefs = usePrefs()
  return <NextOpening><House prefs={prefs} /></NextOpening>
}

function House({ prefs }: { prefs: Prefs }) {
  const params = new URLSearchParams(location.search)
  // ?first=1 или #first — показать первое открытие заново (для проверки).
  const forceFirst = params.get('first') === '1' || location.hash === '#first'
  const [stage, setStage] = useState<Stage>(() => (forceFirst || !readGiftDone() ? 'gift' : 'splash'))
  const [tab, setTab] = useState<TabId>(() => params.get('chat') === '1' ? 'chat' : notificationTab(params.get('open')) ?? 'home')
  const [settings, setSettings] = useState<false | 'all' | 'wallpaper' | 'updates'>(false)
  const [installSkipped, setInstallSkipped] = useState(false)
  // Кнопка «Назад»: из раздела — в дом, из настроек — туда, откуда открыли.
  useBack(tab !== 'home', () => setTab('home'))
  useBack(Boolean(settings), () => setSettings(false))
  const [firstSplash, setFirstSplash] = useState(false)
  const [landed, setLanded] = useState(false)
  const chat = useChat()
  const winter = useWinter(chat.mode === 'server' && chat.connection === 'online', chat.me.id,
    stage === 'main' && tab === 'home' && !settings && !chat.admin && !chat.paused)
  useEffect(() => {
    const home = () => { setSettings(false); setTab('home'); setFirstSplash(true); setStage('splash') }
    window.addEventListener('forever:winter-home', home)
    return () => window.removeEventListener('forever:winter-home', home)
  }, [])
  const lastMessage = useMemo(() => {
    if (tab !== 'home') return null
    const m = chat.messages.findLast((x) => !x.hidden && !x.deleted)
    if (!m) return null
    const label: Record<string, string> = { voice: 'Голосовое', photo: 'Фото', video: 'Видео', circle: 'Видеокружок', file: 'Файл', gesture: 'Знак внимания' }
    const time = new Date(m.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    return { text: m.kind === 'text' ? m.text : m.kind === 'gesture' ? (m.gesture === 'openwhen' ? `Письмо: открой, когда ${m.topic ?? '…'}` : `${gestureById(m.gesture).title} ♡`) : (label[m.kind] ?? m.text), time, mine: m.author === chat.me.id }
  }, [chat.messages, chat.me.id, tab])
  // Знак внимания на весь экран: свой — сразу при отправке, от партнёра — если пришёл, пока приложение открыто.
  const [openedAt] = useState(() => Date.now() - 1500)
  const playedGestures = useRef(new Set<string>())
  useEffect(() => {
    for (let i = recentStart(chat.messages, openedAt); i < chat.messages.length; i++) {
      const m = chat.messages[i]
      const key = m.opId ?? m.id
      if (m.kind !== 'gesture' || m.deleted || m.createdAt < openedAt || playedGestures.current.has(key)) continue
      playedGestures.current.add(key)
      playGesture(m.gesture, m.text, m.author === chat.me.id ? undefined : chat.partner, m.topic)
    }
  }, [chat.messages, chat.me.id, chat.partner, openedAt])
  const unread = useMemo(() => tab === 'chat' ? 0 : chat.messages.reduce((count, m) =>
    !m.hidden && m.author !== chat.me.id && !m.readBy.includes(chat.me.id) ? count + 1 : count, 0),
  [chat.messages, chat.me.id, tab])

  const finishGift = useCallback(() => {
    markGiftDone()
    setFirstSplash(true)
    setStage('splash')
  }, [])
  const toMain = useCallback(() => {
    setStage('main')
    setLanded(true)
    window.setTimeout(() => setLanded(false), 900)
  }, [])

  useEffect(() => {
    if (forceFirst && new URLSearchParams(location.search).has('first')) history.replaceState(null, '', location.pathname)
  }, [forceFirst])

  const update = useAppUpdate()
  const openSettings = () => setSettings('all')
  const install = () => void update.update(tab === 'chat')

  useEffect(() => {
    trackPushSection(stage === 'main' && !settings ? tab : null)
    return () => trackPushSection(null)
  }, [stage, settings, tab])

  useEffect(() => {
    const openTab = (event: MessageEvent) => {
      const target = event.data?.type === 'forever-open-chat' ? 'chat'
        : event.data?.type === 'forever-open-tab' ? notificationTab(event.data.tab) : null
      if (target) {
        setSettings(false)
        setTab(target)
      }
    }
    navigator.serviceWorker?.addEventListener('message', openTab)
    const query = new URLSearchParams(location.search)
    if (query.get('chat') === '1' || notificationTab(query.get('open'))) {
      query.delete('chat')
      query.delete('open')
      history.replaceState(null, '', location.pathname + (query.size ? '?' + query : '') + location.hash)
    }
    return () => navigator.serviceWorker?.removeEventListener('message', openTab)
  }, [])

  const inviteRequired = import.meta.env.VITE_REQUIRE_INVITE === '1' || matchMedia('(display-mode: standalone)').matches
  // На iPhone приложение с экрана «Домой» не видит данных Safari: подарок лучше открыть уже там.
  const needsInstall = isIosBrowser()
  if ((inviteRequired && chat.mode === 'demo') || chat.authError) {
    return <InviteScreen expired={Boolean(chat.authError)} />
  }

  if (chat.paused && !chat.admin) return <PausedScreen />

  if (stage === 'gift' && chat.mode === 'server' && needsInstall && !installSkipped) {
    return <InstallHint onSkip={() => setInstallSkipped(true)} />
  }
  if (stage === 'gift') return <GiftFlow onDone={finishGift} onSkip={finishGift} />

  return (
    <>
      {winter.open && winter.gift && <Winter gift={winter.gift} storage={winter.storage}
        onReveal={winter.reveal} onClose={() => winter.show(false)}
        onDone={() => { winter.show(false); setTab('home'); setFirstSplash(true); setStage('splash') }} />}
      <AnimatePresence>{stage === 'splash' && <SplashScreen key="splash" first={firstSplash} onDone={toMain} />}</AnimatePresence>
      {(stage === 'main' || stage === 'splash') && (
        <div className={`app-shell ${prefs.glass ? 'glass' : ''} ${stage === 'splash' ? 'arriving' : ''} ${landed ? 'landed' : ''}`}>
          {tab === 'chat' ? (
            <ChatView key={chat.mode + chat.me.id} onBack={() => setTab('home')} onWallpaper={() => setSettings('wallpaper')} onSaveToMemory={(m) => saveMessageToMemory(m)} />
          ) : (
            <>
              <div className="app-page" inert={!!settings}>
                {tab === 'home' && (
                  <HomeScreen
                    withNav={false}
                    glass={prefs.glass}
                    live={prefs.live}
                    meName={chat.me.name}
                    partnerName={chat.partner.name}
                    last={lastMessage}
                    unread={unread}
                    hasUpdate={update.available}
                    updateCard={(update.available || update.installed) && (
                      <HomeUpdate update={update} onUpdate={install} onDetails={() => setSettings('updates')} />
                    )}
                    onSettings={openSettings}
                    onLove={() => setTab('love')}
                    onChat={() => setTab('chat')}
                  />
                )}
                {tab !== 'home' && <Sky live={prefs.live} density={0.3} className="page-sky" />}
                {tab === 'love' && <LoveSection onSent={() => setTab('chat')} />}
                {tab === 'memory' && <MemorySection onWinter={winter.gift ? () => winter.show(true) : undefined} onOpenGift={() => setStage('gift')} />}
                {tab === 'plans' && <PlansSection />}
              </div>
              <div className="app-nav" inert={!!settings}>
                <TabBar variant="capsule" glass={prefs.glass} active={tab} onChange={setTab} unread={unread} />
              </div>
            </>
          )}
          <AnimatePresence>{settings && <SettingsScreen key="settings" update={update} onUpdate={install} focus={settings === 'all' ? undefined : settings} onClose={() => setSettings(false)} onPreviewGift={() => { setSettings(false); setStage('gift') }} />}</AnimatePresence>
          <GestureOverlay />
          <LetterReader />
          {chat.paused && chat.admin && (
            <div className="paused-pill" role="status">🌙 Forever на паузе <button type="button" onClick={() => void setPaused(false)}>Снять</button></div>
          )}
          <CallOverlay partner={chat.partner} onChat={() => { setSettings(false); setTab('chat') }} />
        </div>
      )}
    </>
  )
}

function isIosBrowser() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  return ios && !standalone
}

/** iPhone, Safari: сначала поселить Forever на экране «Домой», а подарок открыть уже там. */
function InstallHint({ onSkip }: { onSkip: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = () => void navigator.clipboard.writeText(personalLink()).then(() => setCopied(true), () => setCopied(false))
  return (
    <main className="invite-screen">
      <Sky live className="invite-sky" />
      <div className="invite-card install-card">
        <InfinityMark width={92} />
        <h1 className="brand-italic">Тебе подарок ♡</h1>
        <p>Он будет жить на твоём телефоне. Три маленьких шага — и откроешь его уже из приложения.</p>
        <ol className="install-steps">
          <li>
            <span>1</span>
            <div><b>Скопируй свою ссылку</b><button className="pill-btn small" type="button" onClick={copy}>{copied ? 'Скопировано ♡' : 'Скопировать'}</button></div>
          </li>
          <li>
            <span>2</span>
            <div><b>Нажми «Поделиться»</b><small>квадрат со стрелкой внизу Safari → «На экран „Домой“» → «Добавить»</small></div>
          </li>
          <li>
            <span>3</span>
            <div><b>Открой Forever с иконки</b><small>и нажми «Вставить ссылку»</small></div>
          </li>
        </ol>
        <button className="quiet-link" type="button" onClick={onSkip}>Открыть подарок здесь</button>
      </div>
    </main>
  )
}

function InviteScreen({ expired }: { expired: boolean }) {
  const [error, setError] = useState('')
  const [value, setValue] = useState('')

  // Ключ берётся только из ссылки на этот же адрес Forever.
  const open = (raw: string) => {
    let url: URL | undefined
    try {
      url = new URL(raw.trim())
    } catch {
      // Неполная ссылка — та же подсказка, что и для чужой.
    }
    const key = url?.origin === location.origin ? /^#key=([\w-]{16,})$/.exec(url.hash)?.[1] : undefined
    if (!key) {
      setError('Это не та ссылка. Нужна личная ссылка на Forever целиком — из сообщения.')
      return
    }
    location.replace('/#key=' + key)
  }
  const paste = async () => {
    setError('')
    try {
      const text = await navigator.clipboard.readText()
      setValue(text)
      open(text)
    } catch {
      setError('Не получилось взять ссылку из буфера. Вставь её в поле ниже.')
    }
  }

  return (
    <main className="invite-screen">
      <Sky live={false} className="invite-sky" />
      <div className="invite-card">
        <InfinityMark width={92} />
        <Wordmark size={34} />
        <h1 className="brand-italic">{expired ? 'Ссылка обновилась' : 'Почти дома ♡'}</h1>
        <p>
          {expired
            ? 'Эта ссылка больше не открывает Forever. Открой новую личную ссылку из сообщения или вставь её здесь.'
            : 'Скопируй свою личную ссылку из сообщения и нажми кнопку ниже. Это нужно сделать один раз.'}
        </p>
        {'clipboard' in navigator && 'readText' in navigator.clipboard && (
          <button className="pill-btn" type="button" onClick={() => void paste()}>Вставить ссылку</button>
        )}
        <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); finishInput(); open(value) }}>
          <label htmlFor="forever-invite">или вставь сюда вручную</label>
          <input {...doneField} id="forever-invite" name="invite" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false}
            placeholder="https://…" value={value} onChange={(e) => setValue(e.target.value)} required />
          <button className="pill-btn ghost" type="submit">Открыть</button>
        </form>
        {error && <p className="invite-error" role="alert">{error}</p>}
      </div>
    </main>
  )
}
