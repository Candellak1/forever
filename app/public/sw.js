self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))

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
