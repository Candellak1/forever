import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

test('only known push actions reach the lock screen, with a matching destination', async () => {
  const handlers = {}
  let shown, opened, pending
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler },
    registration: { showNotification: (_, options) => { shown = options } },
    clients: { matchAll: async () => [], openWindow: path => { opened = path } },
  }
  runInNewContext(source, { self, URL })
  const waitUntil = promise => { pending = promise }
  for (const event of ['touch', 'update']) {
    handlers.push({ data: { json: () => ({ event, tab: 'home' }) }, waitUntil })
    await pending
    assert.equal(shown, undefined)
  }
  for (const [event, tab, label, url] of [
    ['text', 'chat', 'Новое сообщение', '/?chat=1'],
    ['reaction-added', 'chat', 'Поставила реакцию на сообщение', '/?chat=1'],
    ['voice-letter', 'chat', 'Голосовое письмо «Открой, когда…»', '/?chat=1'],
    ['plan', 'plans', 'Новый общий план', '/?open=plans'],
    ['memory-edited', 'memory', 'Воспоминание обновлено', '/?open=memory'],
    ['memory', 'memory', 'Новое воспоминание', '/?open=memory'],
    ['mood', 'home', 'Новое настроение', '/?open=home'],
    ['unknown', 'invalid', 'Новое сообщение', '/?chat=1'],
  ]) {
    handlers.push({ data: { json: () => ({ event, tab, female: true, preview: 'private' }) }, waitUntil })
    await pending
    assert.equal(shown.body, label)
    assert.ok(!JSON.stringify(shown).includes('private'))
    handlers.notificationclick({ notification: { ...shown, close() {} }, waitUntil })
    await pending
    assert.equal(opened, url)
  }
})

test('a running app receives the destination without opening another window', async () => {
  const handlers = {}
  let focused = false, delivered, pending
  const client = {
    url: 'https://example.invalid/',
    focus: async () => { focused = true },
    postMessage: data => { delivered = data },
  }
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler },
    clients: { matchAll: async () => [client] },
  }
  runInNewContext(source, { self, URL })
  for (const tab of ['home', 'memory', 'plans', 'chat']) {
    handlers.notificationclick({
      notification: { data: { tab }, close() {} },
      waitUntil: promise => { pending = promise },
    })
    await pending
    assert.ok(focused)
    assert.equal(delivered.type, tab === 'chat' ? 'forever-open-chat' : 'forever-open-tab')
    if (tab !== 'chat') assert.equal(delivered.tab, tab)
  }
})
