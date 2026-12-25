import { useEffect, useState } from 'react'
import { pushApi, pushSubscriptionId, trackPushDevice } from '../data/chat'

type PushConfig = { publicKey: string | null; ids: string[] }
type Ready = {
  registration: ServiceWorkerRegistration
  applicationServerKey: Uint8Array<ArrayBuffer>
  subscription: PushSubscription | null
  enabled: boolean
}

function decode(key: string) {
  return Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}

export function PushSettings() {
  const [ready, setReady] = useState<Ready>()
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    async function prepare() {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
          throw new Error('На iPhone открой Forever с экрана «Домой». На Android используй Chrome.')
        }
        const { publicKey, ids } = await pushApi<PushConfig>()
        if (!publicKey) throw new Error('Уведомления пока недоступны на этом стенде.')
        await navigator.serviceWorker.register('/sw.js')
        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.getSubscription()
        const id = subscription && await pushSubscriptionId(subscription.endpoint)
        const enabled = id !== null && ids.includes(id)
        if (!cancelled) {
          trackPushDevice(enabled ? id : null)
          setReady({ registration, applicationServerKey: decode(publicKey), subscription, enabled })
        }
      } catch (error) {
        if (!cancelled) setMessage((error as Error).message)
      } finally {
        if (!cancelled) setBusy(false)
      }
    }
    void prepare()
    return () => { cancelled = true }
  }, [])

  async function change() {
    if (!ready || busy) return
    setBusy(true)
    setMessage('')
    try {
      if (ready.enabled && ready.subscription) {
        await pushApi('', { method: 'DELETE', body: JSON.stringify({ endpoint: ready.subscription.endpoint }) })
        trackPushDevice(null)
        // Server deletion is sufficient to stop delivery even if the browser is temporarily offline.
        setReady({ ...ready, enabled: false })
        try {
          await ready.subscription.unsubscribe()
          setReady({ ...ready, enabled: false, subscription: null })
        } catch { /* The inactive local subscription can be used again. */ }
      } else {
        const subscription = ready.subscription ?? await ready.registration.pushManager.subscribe({
          applicationServerKey: ready.applicationServerKey, userVisibleOnly: true,
        })
        const { id } = await pushApi<{ id: string }>('', { method: 'PUT', body: JSON.stringify(subscription.toJSON()) })
        trackPushDevice(id)
        setReady({ ...ready, subscription, enabled: true })
      }
    } catch (error) {
      setMessage(Notification.permission === 'denied'
        ? 'Разреши уведомления для Forever в настройках устройства.'
        : (error as Error).message || 'Не удалось изменить настройку уведомлений.')
    } finally { setBusy(false) }
  }

  async function test() {
    if (!ready?.subscription || busy) return
    setBusy(true)
    setMessage('')
    try {
      const result = await pushApi<{ accepted: boolean; status: number }>('/test', {
        method: 'POST', body: JSON.stringify({ endpoint: ready.subscription.endpoint }),
      })
      if (result.status === 404 || result.status === 410) {
        trackPushDevice(null)
        setReady({ ...ready, subscription: null, enabled: false })
        await ready.subscription.unsubscribe().catch(() => undefined)
      }
      setMessage(result.accepted
        ? 'Push-сервис принял тест. Проверь уведомление на устройстве.'
        : result.status ? `Push-сервис отклонил тест (HTTP ${result.status}).` : 'Push-сервис не ответил.')
    } catch (error) { setMessage((error as Error).message) }
    finally { setBusy(false) }
  }

  return <section className="push-settings" aria-label="Уведомления">
    <p className="set-label">Уведомления</p>
    <p className="set-note">Уведомления о сообщениях, реакциях и общих событиях. Текст переписки, писем и заметок скрыт.</p>
    {ready && <div className="push-actions">
      <button className="pill-btn" disabled={busy} onClick={change}>{ready.enabled ? 'Выключить' : 'Включить'}</button>
      {ready.enabled && <button className="push-test" disabled={busy} onClick={test}>Отправить тест</button>}
    </div>}
    {(message || busy) && <p className="set-note" role="status">{message || 'Проверяем уведомления…'}</p>}
  </section>
}
