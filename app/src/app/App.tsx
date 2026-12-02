import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { ChatScreen } from '../screens/Chat'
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
  // ?first=1 — показать первое открытие заново (для проверки).
  const forceFirst = params.get('first') === '1'
  const [stage, setStage] = useState<Stage>(() => (forceFirst || !readGiftDone() ? 'gift' : 'splash'))
  const [tab, setTab] = useState<TabId>('home')
  const [settings, setSettings] = useState(false)
  const prefs = usePrefs()

  const finishGift = useCallback((next: Stage) => {
    markGiftDone()
    setStage(next)
  }, [])
  const toMain = useCallback(() => setStage('main'), [])

  useEffect(() => {
    if (forceFirst) history.replaceState(null, '', location.pathname)
  }, [forceFirst])

  if (stage === 'gift') return <GiftScreen onOpened={() => setStage('letter')} onSkip={() => finishGift('splash')} />
  if (stage === 'letter') return <LetterScreen onNext={() => finishGift('welcome')} />
  if (stage === 'welcome') return <WelcomeScreen onEnter={() => setStage('splash')} />

  return (
    <>
      <AnimatePresence>{stage === 'splash' && <SplashScreen key="splash" onDone={toMain} />}</AnimatePresence>
      {stage === 'main' && (
        <motion.div className={`app-shell ${prefs.glass ? 'glass' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
          {tab === 'chat' ? (
            <ChatScreen variant="tail" glass={prefs.glass} onBack={() => setTab('home')} />
          ) : (
            <>
              <div className="app-page">
                {tab === 'home' && <HomeScreen withNav={false} glass={prefs.glass} onSettings={() => setSettings(true)} onLove={() => setTab('love')} />}
                {tab === 'love' && <LoveSection />}
                {tab === 'memory' && <MemorySection onOpenGift={() => setStage('gift')} />}
                {tab === 'plans' && <PlansSection />}
              </div>
              <div className="app-nav">
                <TabBar variant="capsule" glass={prefs.glass} active={tab} onChange={setTab} />
              </div>
            </>
          )}
          <AnimatePresence>{settings && <SettingsSheet onClose={() => setSettings(false)} />}</AnimatePresence>
        </motion.div>
      )}
    </>
  )
}
