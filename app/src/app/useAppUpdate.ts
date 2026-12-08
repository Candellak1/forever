import { useEffect, useState } from 'react'

export function useAppUpdate() {
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!import.meta.env.PROD || !worker) return
    let controller = worker.controller
    let registration: ServiceWorkerRegistration | undefined

    const check = () => {
      if (!document.hidden && navigator.onLine) void registration?.update().catch(() => undefined)
    }
    const change = () => {
      if (controller && worker.controller && controller !== worker.controller) setAvailable(true)
      controller = worker.controller
    }

    worker.addEventListener('controllerchange', change)
    void worker.register('/sw.js', { updateViaCache: 'none' }).then(result => {
      registration = result
      check()
    }).catch(() => undefined)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    const timer = window.setInterval(check, 60_000)

    return () => {
      worker.removeEventListener('controllerchange', change)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
      window.clearInterval(timer)
    }
  }, [])

  return available
}
