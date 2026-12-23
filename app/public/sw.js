// Updating the router must not change the app selected on this device.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

async function installedPage(request) {
  const marker = await caches.match('/app-build.json', { cacheName: 'forever-installed' })
  // Previous releases had no selection marker. Keep their most recent cached
  // page until the owner uses the update button and the new client pins its shell.
  const name = marker ? await marker.text() :
    (await caches.keys()).filter(key => key.startsWith('forever-shell-')).at(-1)
  const cached = name && await caches.match('/', { cacheName: name })
  return cached || fetch(request)
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(installedPage(request))
  } else if (url.pathname.startsWith('/assets/')) {
    // Filenames include content hashes. Tabs still on the previous build may
    // request their own lazy chunks after a manual update in another tab.
    event.respondWith(caches.match(url.pathname).then(hit => hit || fetch(request)))
  }
})

self.addEventListener('push', event => {
  let test = false
  let preview
  let call
  try {
    const data = event.data?.json()
    test = data?.test === true
    if (typeof data?.preview === 'string') preview = data.preview
    if (typeof data?.call?.id === 'string' && /^[a-f0-9-]{36}$/.test(data.call.id) && Number.isFinite(data.call.expiresAt)) {
      call = data.call
    }
  } catch {
    // Unexpected payloads still produce neutral notifications.
  }
  if (call) {
    const body = call.expiresAt <= Date.now() ? 'Пропущенный вызов'
      : call.kind === 'video' ? 'Входящий видеозвонок' : 'Входящий аудиозвонок'
    event.waitUntil(self.registration.showNotification('Forever', {
      body, icon: '/icons/forever-launch-192.png', tag: 'forever-call', renotify: true,
    }))
    return
  }
  event.waitUntil(self.registration.showNotification('Forever', {
    body: test ? 'Тестовое уведомление' : preview || 'Новое сообщение',
    icon: '/icons/forever-launch-192.png',
    tag: test ? 'forever-push-test' : 'forever-chat',
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find(client => new URL(client.url).pathname === '/')
    if (existing) {
      await existing.focus()
      existing.postMessage({ type: 'forever-open-chat' })
    } else {
      await self.clients.openWindow('/?chat=1')
    }
  })())
})
