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

// Never display arbitrary payload text, including previews queued by older servers.
const activityLabels = {
  text: 'Новое сообщение',
  reply: 'Ответ на сообщение',
  photo: 'Новое фото',
  video: 'Новое видео',
  voice: 'Голосовое сообщение',
  circle: 'Видеокружок',
  file: 'Новый файл',
  gesture: 'Знак внимания',
  flame: 'Зажёгся огонёк любви',
  letter: 'Новое письмо «Открой, когда…»',
  'voice-letter': 'Голосовое письмо «Открой, когда…»',
  forward: 'Пересланное сообщение',
  'forward-many': 'Пересланные сообщения',
  edited: 'Сообщение изменено',
  deleted: 'Сообщение удалено',
  pinned: 'Сообщение закреплено',
  unpinned: 'Сообщение откреплено',
  'reaction-added': ['Поставил реакцию на сообщение', 'Поставила реакцию на сообщение'],
  'reaction-changed': ['Изменил реакцию на сообщение', 'Изменила реакцию на сообщение'],
  'reaction-removed': ['Убрал реакцию с сообщения', 'Убрала реакцию с сообщения'],
  mood: 'Новое настроение',
  'mood-removed': 'Настроение убрано',
  profile: 'Изменилось имя в профиле',
  avatar: 'Новое фото профиля',
  'avatar-removed': 'Фото профиля удалено',
  memory: 'Новое воспоминание',
  'memory-edited': 'Воспоминание обновлено',
  'memory-removed': 'Воспоминание удалено',
  date: 'Обновлена памятная дата',
  'photo-shared': 'Обновлено ваше общее фото',
  phrase: 'Обновлена ваша фраза',
  'box-removed': 'Удалена карточка из «Памяти»',
  plan: 'Новый общий план',
  'plan-edited': 'План изменён',
  'plan-removed': 'План удалён',
  meeting: 'Обновлена дата встречи',
  'meeting-removed': 'Дата встречи убрана',
}

const targetTab = tab => ['home', 'memory', 'plans'].includes(tab) ? tab : 'chat'

self.addEventListener('push', event => {
  let test = false
  let body = activityLabels.text
  let tab = 'chat'
  let call
  try {
    const data = event.data?.json()
    // Ignore any queued legacy touches instead of labelling them as new messages.
    if (data?.event === 'touch' || data?.event === 'update') return
    test = data?.test === true
    if (typeof data?.event === 'string' && Object.hasOwn(activityLabels, data.event)) {
      const label = activityLabels[data.event]
      body = Array.isArray(label) ? label[data.female === true ? 1 : 0] : label
      tab = targetTab(data.tab)
    }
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
  event.waitUntil((async () => {
    await self.registration.showNotification('Forever', {
      body: test ? 'Тестовое уведомление' : body,
      icon: '/icons/forever-launch-192.png',
      data: { tab, shownAt: Date.now() },
      ...(test ? { tag: 'forever-push-test' } : {}),
    })
    // A delayed push can arrive after the read receipt. No IDs or text in this signal.
    if (!test && tab === 'chat') {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (client.visibilityState === 'visible') client.postMessage({ type: 'forever-chat-notification' })
      }
    }
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const tab = targetTab(event.notification.data?.tab)
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find(client => new URL(client.url).pathname === '/')
    if (existing) {
      await existing.focus()
      existing.postMessage(tab === 'chat' ? { type: 'forever-open-chat' } : { type: 'forever-open-tab', tab })
    } else {
      await self.clients.openWindow(tab === 'chat' ? '/?chat=1' : '/?open=' + tab)
    }
  })())
})
