// Filled from the production build. Only public app assets are cached.
const offlineShell = null

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (offlineShell) {
      const cache = await caches.open(offlineShell.cache)
      await cache.addAll(offlineShell.files.map(url => new Request(url, { cache: 'reload', credentials: 'omit' })))
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  if (!offlineShell) return
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('forever-shell-') && name !== offlineShell.cache) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  if (!offlineShell || event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  if (event.request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request)
        if (response.ok) return response
      } catch {
        // A cold start without network can use the installed shell.
      }
      const cache = await caches.open(offlineShell.cache)
      return (await cache.match('/')) ?? Response.error()
    })())
  } else if (offlineShell.files.includes(url.pathname) && url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(offlineShell.cache)
      return (await cache.match(url.pathname)) ?? fetch(event.request)
    })())
  }
})

self.addEventListener('push', event => {
  let test = false
  let preview
  try {
    const data = event.data?.json()
    test = data?.test === true
    if (typeof data?.preview === 'string') preview = data.preview
  } catch {
    // Unexpected payloads still produce neutral notifications.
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
