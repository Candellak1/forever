import { useEffect, useState } from 'react'

export function useAppUpdate() {
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    if (!import.meta.env.PROD) return
    const worker = navigator.serviceWorker
    const runningBuild = document.querySelector<HTMLMetaElement>('meta[name="forever-build"]')?.content
    let registration: ServiceWorkerRegistration | undefined
    let versionRequest: AbortController | undefined
    let workerCheck = false
    let retry = 0
    let retryTimer = 0
    let disposed = false

    const check = () => {
      if (disposed || document.hidden || !navigator.onLine) return
      if (registration && !workerCheck) {
        workerCheck = true
        void registration.update().catch(() => undefined).finally(() => { workerCheck = false })
      }
      if (!runningBuild || versionRequest) return
      const request = new AbortController()
      versionRequest = request
      window.clearTimeout(retryTimer)
      const timeout = window.setTimeout(() => request.abort(), 9000)

      // An updated worker may have claimed this tab before React mounted.
      // Compare the loaded HTML's build with the server, regardless of controller events.
      void fetch('/app-build.json', { cache: 'no-store', signal: request.signal })
        .then(async response => {
          if (!response.ok) throw new Error('Сборка пока недоступна')
          const { version } = await response.json()
          if (typeof version !== 'string' || !/^[a-f0-9]{16}$/.test(version)) throw new Error('Нет номера сборки')
          if (!disposed) setAvailable(version !== runningBuild)
          retry = 0
        })
        .catch(() => {
          if (!disposed && !document.hidden && retry++ < 10) retryTimer = window.setTimeout(check, 5000)
        })
        .finally(() => {
          window.clearTimeout(timeout)
          versionRequest = undefined
        })
    }

    worker?.addEventListener('controllerchange', check)
    void worker?.register('/sw.js', { updateViaCache: 'none' }).then(result => {
      if (disposed) return
      registration = result
      check()
    }).catch(() => undefined)
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    const timer = window.setInterval(check, 60_000)

    return () => {
      disposed = true
      versionRequest?.abort()
      window.clearTimeout(retryTimer)
      worker?.removeEventListener('controllerchange', check)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      window.clearInterval(timer)
    }
  }, [])

  return available
}
