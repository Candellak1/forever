import { useEffect, useRef, useState } from 'react'
import { buildLabel, fromLegacyButton, installBuild, runningBuild } from './installBuild'

type Status = 'checking' | 'current' | 'available' | 'offline' | 'error' | 'installing' | 'failed'
const receipt = 'forever.update.requested'

async function latestBuild(signal: AbortSignal) {
  const response = await fetch('/app-build.json?manual=1', { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Сборка пока недоступна')
  const { version, notes, changes } = await response.json()
  if (typeof version !== 'string' || !/^[a-f0-9]{16}$/.test(version)) throw new Error('Нет номера сборки')
  return {
    version,
    notes: typeof notes === 'string' ? notes.trim() : '',
    changes: typeof changes === 'string' ? changes.trim() : '',
  }
}

export function useAppUpdate() {
  const [status, setStatus] = useState<Status>('checking')
  const [installed, setInstalled] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [latest, setLatest] = useState<Awaited<ReturnType<typeof latestBuild>>>()
  const installing = useRef(false)
  const newer = latest && latest.version !== runningBuild ? latest : undefined
  const available = saveFailed || !!newer

  useEffect(() => {
    if (!runningBuild) return
    let disposed = false
    let retry = 0
    let retryTimer = 0
    let request: AbortController | undefined
    void navigator.serviceWorker?.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined)

    // First launch or a tap in the previous client. Never cache a different version here.
    void installBuild(runningBuild, true).then(saved => {
      if (!saved || disposed) return
      let confirmed = fromLegacyButton
      try {
        confirmed ||= sessionStorage.getItem(receipt) === runningBuild
        sessionStorage.removeItem(receipt)
      } catch { /* The installed version remains visible in Settings. */ }
      if (confirmed) setInstalled(true)
    }).catch(() => {
      if (!disposed) setSaveFailed(true)
    })

    const check = () => {
      if (disposed || document.hidden || request || installing.current) return
      if (!navigator.onLine) return setStatus('offline')
      request = new AbortController()
      window.clearTimeout(retryTimer)
      const pending = request
      const timeout = window.setTimeout(() => pending.abort(), 9000)
      void latestBuild(pending.signal).then(build => {
        if (disposed || installing.current) return
        setLatest(build)
        setStatus(build.version === runningBuild ? 'current' : 'available')
        retry = 0
      }).catch(() => {
        if (disposed || installing.current) return
        setStatus(navigator.onLine ? 'error' : 'offline')
        if (!document.hidden && retry++ < 10) retryTimer = window.setTimeout(check, 5000)
      }).finally(() => {
        window.clearTimeout(timeout)
        request = undefined
      })
    }

    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    const timer = window.setInterval(check, 60_000)
    return () => {
      disposed = true
      request?.abort()
      window.clearTimeout(retryTimer)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [])

  async function update(chat: boolean) {
    if (installing.current || !runningBuild) return
    if (!navigator.onLine) return setStatus('offline')
    installing.current = true
    setStatus(available ? 'installing' : 'checking')
    try {
      const build = await latestBuild(AbortSignal.timeout(12000))
      const { version } = build
      setLatest(build)
      // A check never installs a release the user has not yet been offered.
      if (version === runningBuild && saveFailed) {
        if (!await installBuild(version)) throw new Error('Не удалось сохранить')
        setSaveFailed(false)
        setInstalled(true)
        setStatus('current')
        return
      }
      if (version === runningBuild || latest?.version !== version) {
        setStatus(version === runningBuild ? 'current' : 'available')
        return
      }
      const cached = await installBuild(version)
      if (!cached && navigator.serviceWorker?.controller) throw new Error('Версия изменилась')
      try { sessionStorage.setItem(receipt, version) } catch { /* Storage is optional. */ }
      const url = new URL(location.href)
      url.pathname = cached && navigator.serviceWorker?.controller ? '/' : '/open'
      if (chat) url.searchParams.set('chat', '1')
      location.replace(url)
    } catch {
      setStatus(!navigator.onLine ? 'offline' : available ? 'failed' : 'error')
    } finally {
      installing.current = false
    }
  }

  const displayStatus = saveFailed && status === 'current' ? 'failed' : status
  return { available, installed, notes: newer?.notes, changes: newer?.changes, status: displayStatus, buildLabel, update, dismiss: () => setInstalled(false) }
}

export type AppUpdate = ReturnType<typeof useAppUpdate>
