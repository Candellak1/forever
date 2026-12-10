// Filled from the production build. Only public app assets are cached.
const offlineShell = null

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (offlineShell) {
      const cache = await caches.open(offlineShell.cache)
      try {
        await cache.addAll(offlineShell.files.map(url => new Request(url, { cache: 'reload', credentials: 'omit' })))
        const index = await cache.match('/')
        const digest = await crypto.subtle.digest('SHA-256', await index.arrayBuffer())
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
        if (hash !== offlineShell.indexHash) throw new Error('Forever app shell does not match this build')
      } catch (error) {
        await caches.delete(offlineShell.cache)
        throw error
      }
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  if (!offlineShell) return
  event.waitUntil((async () => {
    // Keep the previous bundles for tabs that are still editing or recording.
    const older = (await caches.keys()).filter(name => name.startsWith('forever-shell-') && name !== offlineShell.cache)
    await Promise.all(older.slice(0, -1).map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  if (!offlineShell || event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  if (event.request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith((async () => {
      const cache = await caches.open(offlineShell.cache)
      // Start Forever immediately. The chat connects to the server from the app.
      return (await cache.match('/')) ?? fetch(event.request)
    })())
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const current = await caches.match(url.pathname, { cacheName: offlineShell.cache })
      if (current) return current
      const older = (await caches.keys()).find(name => name.startsWith('forever-shell-') && name !== offlineShell.cache)
      return (older && await caches.match(url.pathname, { cacheName: older })) || fetch(event.request)
    })())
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
