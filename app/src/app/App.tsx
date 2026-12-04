import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { ChatView } from '../chat/ChatView'
import { useChat } from '../data/chat'
import { HomeScreen, TabBar, type TabId } from '../screens/Home'
import { GiftScreen, LetterScreen } from './flow/Gift'
import { SplashScreen, WelcomeScreen } from './flow/Welcome'
import { LoveSection, MemorySection, PlansSection, SettingsSheet } from './Sections'
import { usePrefs } from './prefs'
import './app.css'

type Stage = 'gift' | 'letter' | 'welcome' | 'splash' | 'main'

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
  const [tab, setTab] = useState<TabId>('home')
  const [settings, setSettings] = useState(false)
  const prefs = usePrefs()
  const chat = useChat()
  const unread = chat.messages.filter((m) => m.author !== chat.me.id && !m.readBy.includes(chat.me.id) && !m.hidden).length

  const finishGift = useCallback((next: Stage) => {
    markGiftDone()
    setStage(next)
  }, [])
  const toMain = useCallback(() => setStage('main'), [])

  useEffect(() => {
    if (forceFirst && params.has('first')) history.replaceState(null, '', location.pathname)
  }, [forceFirst])

  if (import.meta.env.VITE_REQUIRE_INVITE === '1' && chat.mode === 'demo') {
    return (
      <main style={{ maxWidth: 400, margin: 'auto', padding: '20vh 24px', textAlign: 'center' }}>
        <h1>Подключи телефон</h1>
        <p>Открой камерой свой QR-код с экрана Mac. Для второго телефона используй другой код.</p>
        <p>После подключения этот браузер запомнит твой профиль.</p>
      </main>
    )
  }

  if (stage === 'gift') return <GiftScreen onOpened={() => setStage('letter')} onSkip={() => finishGift('splash')} />
  if (stage === 'letter') return <LetterScreen onNext={() => finishGift('welcome')} />
  if (stage === 'welcome') return <WelcomeScreen onEnter={() => setStage('splash')} />

  return (
    <>
      <AnimatePresence>{stage === 'splash' && <SplashScreen key="splash" onDone={toMain} />}</AnimatePresence>
      {(stage === 'main' || stage === 'splash') && (
        <div className={`app-shell ${prefs.glass ? 'glass' : ''}`}>
          {tab === 'chat' ? (
            <ChatView onBack={() => setTab('home')} />
          ) : (
            <>
              <div className="app-page">
                {tab === 'home' && <HomeScreen withNav={false} glass={prefs.glass} onSettings={() => setSettings(true)} onLove={() => setTab('love')} />}
                {tab === 'love' && <LoveSection />}
                {tab === 'memory' && <MemorySection onOpenGift={() => setStage('gift')} />}
                {tab === 'plans' && <PlansSection />}
              </div>
              <div className="app-nav">
                <TabBar variant="capsule" glass={prefs.glass} active={tab} onChange={setTab} unread={unread} />
              </div>
            </>
          )}
          <AnimatePresence>{settings && <SettingsSheet onClose={() => setSettings(false)} />}</AnimatePresence>
        </div>
      )}
    </>
  )
}
