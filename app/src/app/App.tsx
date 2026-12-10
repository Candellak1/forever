import { AnimatePresence } from 'motion/react'
import { useBack } from './back'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { GestureOverlay, LetterReader } from '../love/Love'
import { playGesture } from '../love/store'
import { gestureById } from '../love/gestures'
import { ChatView } from '../chat/ChatView'
import { CallOverlay } from '../chat/CallOverlay'
import { PausedScreen } from './Admin'
import { setPaused, useChat } from '../data/chat'
import { HomeScreen, TabBar, TouchToast, type TabId } from '../screens/Home'
import { GiftFlow } from './flow/Gift'
import { SplashScreen } from './flow/Welcome'
import { LoveSection } from './Sections'
import { MemorySection, saveMessageToMemory } from './Memory'
import { PlansSection } from './Plans'
import { SettingsScreen } from './Settings'
import { Sky } from './Sky'
import { usePrefs } from './prefs'
import { useAppUpdate } from './useAppUpdate'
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

export function App() {
  const params = new URLSearchParams(location.search)
  // ?first=1 или #first — показать первое открытие заново (для проверки).
  const forceFirst = params.get('first') === '1' || location.hash === '#first'
  const [stage, setStage] = useState<Stage>(() => (forceFirst || !readGiftDone() ? 'gift' : 'splash'))
  const [tab, setTab] = useState<TabId>(() => params.get('chat') === '1' ? 'chat' : 'home')
  const [settings, setSettings] = useState<false | 'all' | 'wallpaper'>(false)
  // Кнопка «Назад»: из раздела — в дом, из настроек — туда, откуда открыли.
  useBack(tab !== 'home', () => setTab('home'))
  useBack(Boolean(settings), () => setSettings(false))
  const [firstSplash, setFirstSplash] = useState(false)
  const [landed, setLanded] = useState(false)
  const prefs = usePrefs()
  const chat = useChat()
  const lastMessage = useMemo(() => {
    const m = chat.messages.filter((x) => !x.hidden && !x.deleted).at(-1)
    if (!m) return null
    const label: Record<string, string> = { voice: 'Голосовое', photo: 'Фото', video: 'Видео', circle: 'Видеокружок', file: 'Файл', gesture: 'Знак внимания' }
    const time = new Date(m.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    return { text: m.kind === 'text' ? m.text : m.kind === 'gesture' ? (m.gesture === 'openwhen' ? `Письмо: открой, когда ${m.topic ?? '…'}` : `${gestureById(m.gesture).title} ♡`) : (label[m.kind] ?? m.text), time, mine: m.author === chat.me.id }
  }, [chat.messages, chat.me.id])
  // Знак внимания на весь экран: свой — сразу при отправке, от партнёра — если пришёл, пока приложение открыто.
  const [openedAt] = useState(() => Date.now() - 1500)
  const playedGestures = useRef(new Set<string>())
  useEffect(() => {
    for (const m of chat.messages) {
      const key = m.opId ?? m.id
      if (m.kind !== 'gesture' || m.deleted || m.createdAt < openedAt || playedGestures.current.has(key)) continue
      playedGestures.current.add(key)
      playGesture(m.gesture, m.text, m.author === chat.me.id ? undefined : chat.partner.name, m.topic)
    }
  }, [chat.messages, chat.me.id, chat.partner.name, openedAt])
  const unread = chat.messages.filter((m) => m.author !== chat.me.id && !m.readBy.includes(chat.me.id) && !m.hidden).length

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
    if (forceFirst && params.has('first')) history.replaceState(null, '', location.pathname)
  }, [forceFirst])

  const updateAvailable = useAppUpdate()
  const reload = useCallback(() => {
    const url = new URL(location.href)
    url.pathname = '/open'
    if (tab === 'chat') url.searchParams.set('chat', '1')
    location.replace(url)
  }, [tab])
  useEffect(() => {
    if (updateAvailable && stage === 'splash' && !firstSplash) reload()
  }, [updateAvailable, stage, firstSplash, reload])

  useEffect(() => {
    const openChat = (event: MessageEvent) => {
      if (event.data?.type === 'forever-open-chat') {
        setSettings(false)
        setTab('chat')
      }
    }
    navigator.serviceWorker?.addEventListener('message', openChat)
    if (new URLSearchParams(location.search).get('chat') === '1') history.replaceState(null, '', location.pathname)
    return () => navigator.serviceWorker?.removeEventListener('message', openChat)
  }, [])

  const inviteRequired = import.meta.env.VITE_REQUIRE_INVITE === '1' || matchMedia('(display-mode: standalone)').matches
  if ((inviteRequired && chat.mode === 'demo') || chat.authError) {
    return <InviteScreen expired={Boolean(chat.authError)} />
  }

  if (chat.paused && !chat.admin) return <PausedScreen />

  if (stage === 'gift') return <GiftFlow onDone={finishGift} onSkip={finishGift} />

  return (
    <>
      <AnimatePresence>{stage === 'splash' && <SplashScreen key="splash" first={firstSplash} onDone={toMain} />}</AnimatePresence>
      {(stage === 'main' || stage === 'splash') && (
        <div className={`app-shell ${prefs.glass ? 'glass' : ''} ${stage === 'splash' ? 'arriving' : ''} ${landed ? 'landed' : ''}`}>
          {tab === 'chat' ? (
            <ChatView onBack={() => setTab('home')} onWallpaper={() => setSettings('wallpaper')} onSaveToMemory={(m) => saveMessageToMemory(m)} />
          ) : (
            <>
              <div className="app-page">
                {tab === 'home' && (
                  <HomeScreen
                    withNav={false}
                    glass={prefs.glass}
                    live={prefs.live}
                    meName={chat.me.name}
                    partnerName={chat.partner.name}
                    last={lastMessage}
                    unread={unread}
                    onSettings={() => setSettings('all')}
                    onLove={() => setTab('love')}
                    onChat={() => setTab('chat')}
                  />
                )}
                {tab !== 'home' && <Sky live={prefs.live} density={0.3} className="page-sky" />}
                {tab === 'love' && <LoveSection onSent={() => setTab('chat')} />}
                {tab === 'memory' && <MemorySection onOpenGift={() => setStage('gift')} />}
                {tab === 'plans' && <PlansSection />}
              </div>
              <div className="app-nav">
                <TabBar variant="capsule" glass={prefs.glass} active={tab} onChange={setTab} unread={unread} />
              </div>
            </>
          )}
          <AnimatePresence>{settings && <SettingsScreen key="settings" focus={settings === 'wallpaper' ? 'wallpaper' : undefined} onClose={() => setSettings(false)} onPreviewGift={() => { setSettings(false); setStage('gift') }} />}</AnimatePresence>
          <GestureOverlay />
          <LetterReader />
          {chat.paused && chat.admin && (
            <div className="paused-pill" role="status">🌙 Forever на паузе <button type="button" onClick={() => void setPaused(false)}>Снять</button></div>
          )}
          <CallOverlay partner={chat.partner} onChat={() => { setSettings(false); setTab('chat') }} />
          {updateAvailable && stage === 'main' && (
            <button type="button" className="app-update pill-btn" onClick={reload}>Обновить Forever</button>
          )}
          <AnimatePresence>{chat.partnerTouch && tab !== 'home' && <TouchToast name={chat.partner.name} />}</AnimatePresence>
        </div>
      )}
    </>
  )
}

function InviteScreen({ expired }: { expired: boolean }) {
  const [error, setError] = useState('')

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const raw = String(new FormData(event.currentTarget).get('invite') ?? '').trim()
    let url: URL | undefined
    try {
      url = new URL(raw)
    } catch {
      // The form shows the same guidance for malformed and foreign links.
    }
    const key = url?.origin === location.origin ? /^#key=([\w-]{16,})$/.exec(url.hash)?.[1] : undefined
    if (!key) {
      setError('Вставь полную личную ссылку для этого стенда Forever.')
      return
    }
    location.replace('/#key=' + key)
  }

  return (
    <main className="invite-screen">
      <h1>Подключи Forever</h1>
      <p>{expired ? 'Открой свою личную ссылку ещё раз или вставь её ниже.' : 'Открой свою личную ссылку. Если приложение уже установлено, вставь ссылку здесь.'}</p>
      <form onSubmit={connect}>
        <label htmlFor="forever-invite">Личная ссылка</label>
        <input id="forever-invite" name="invite" type="password" autoComplete="off" spellCheck={false} required />
        {error && <p role="alert">{error}</p>}
        <button className="pill-btn" type="submit">Открыть профиль</button>
      </form>
    </main>
  )
}
