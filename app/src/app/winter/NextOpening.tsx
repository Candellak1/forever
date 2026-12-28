import { useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { InfinityMark, Wordmark } from '../../brand/Brand'
import { accountScope, presentWinter, useChat, winterApi } from '../../data/chat'
import { useBack } from '../back'
import { NextOpeningContext, type Gift, type Stats } from './model'
import { Winter } from './Winter'

// A local ticket, never the draft, its attachments or either wish.
const key = 'forever.winter.2027.next'
function ticket() {
  try { return localStorage.getItem(key) } catch { return null }
}

export function NextOpening({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState(() => {
    const saved = ticket()
    return saved ? { saved, waiting: false } : null
  })
  const arm = useCallback(async (revision: number) => {
    const saved = JSON.stringify({ scope: await accountScope(), revision })
    try {
      localStorage.setItem(key, saved)
      if (ticket() !== saved) throw Error()
    } catch {
      throw Error('Черновик сохранён, но браузер не запомнил запуск. Можно показать подарок вручную.')
    }
    setPending({ saved, waiting: true })
  }, [])
  const leave = useCallback(() => setPending(null), [])
  if (pending) return <Handoff {...pending} leave={leave} />
  return <NextOpeningContext.Provider value={arm}>{children}</NextOpeningContext.Provider>
}

function Handoff({ saved, waiting, leave }: { saved: string; waiting: boolean; leave: () => void }) {
  const { mode, admin, authError, connection } = useChat()
  const [ready, setReady] = useState(waiting)
  const [visible, setVisible] = useState(!document.hidden)
  const [gift, setGift] = useState<Gift>()
  const [error, fail] = useState(false)
  const [attempt, retry] = useState(0)

  const cancel = useCallback(() => {
    if (ticket() === saved) localStorage.removeItem(key)
    leave()
  }, [saved, leave])
  useBack(!gift, cancel)

  // A phone can resume the same PWA instead of starting a new document.
  // Losing focus alone (e.g. dismissing the keyboard) is not a launch.
  useLayoutEffect(() => {
    if (gift) return
    const hide = () => { setVisible(false); setReady(false) }
    const resume = () => {
      if (ticket() !== saved) leave()
      else if (document.hidden) hide()
      else setVisible(true)
    }
    const changed = (event: StorageEvent) => {
      if (event.key === key || event.key === null) resume()
    }
    resume()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', resume)
    window.addEventListener('storage', changed)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('storage', changed)
    }
  }, [gift, leave, saved])

  useEffect(() => {
    if (gift || ready || !visible) return
    if (mode !== 'server' || authError || (!admin && connection === 'online')) return leave()
    let stopped = false
    const timeout = window.setTimeout(() => fail(true), 12000)
    async function open() {
      const { scope, revision } = JSON.parse(saved)
      if (scope !== await accountScope()) {
        if (!stopped) leave()
        return
      }
      if (stopped || !admin) return
      const { draft, stats, locked } = await winterApi<{ draft: Gift; stats: Stats; locked: boolean }>(true)
      if (stopped || document.hidden) return
      if (ticket() !== saved) return leave()
      if (locked || draft.scheduled || draft.revision !== revision) return cancel()
      // Consume only after authorisation and a successful, visible load.
      localStorage.removeItem(key)
      setGift({ ...draft, stats })
    }
    void open().catch(() => { if (!stopped) fail(true) })
    return () => { stopped = true; window.clearTimeout(timeout) }
  }, [mode, admin, authError, connection, attempt, cancel, gift, leave, ready, saved, visible])

  if (gift) return <Winter gift={gift} preview onDone={leave} onClose={leave}
    onArchive={async (reply, defer) => {
      await presentWinter(gift.revision, reply, defer)
      leave()
    }} />

  return <main className="flow-screen ny-handoff" aria-live="polite">
    <InfinityMark width={112} />
    {ready ? <>
      <h1 className="brand-italic">Всё готово</h1>
      <p>Сверни Forever и передай телефон. Когда приложение откроют снова, показ начнётся сам.</p>
      <button className="quiet-link" onClick={cancel}>Отменить показ</button>
    </> : error ? <>
      <p>Пока не удалось подключиться. Проверь интернет и попробуй ещё раз.</p>
      <button className="pill-btn" onClick={() => { fail(false); retry(n => n + 1) }}>Попробовать ещё раз</button>
      <button className="quiet-link" onClick={cancel}>Отменить показ</button>
    </> : <Wordmark size={36} />}
  </main>
}
