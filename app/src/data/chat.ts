import { useSyncExternalStore } from 'react'

// Хранилище переписки. Два режима:
//  • server — личная ссылка (#key=…): REST + WebSocket к нашему серверу;
//  • demo — без ссылки: всё на этом устройстве, собеседник отвечает понарошку (для просмотра интерфейса).

export type Member = { id: string; name: string }
export type MsgKind = 'text' | 'voice' | 'file' | 'photo' | 'circle' | 'gesture'
export type SendStatus = 'queued' | 'sending' | 'sent' | 'error'

export type ChatMsg = {
  id: string
  opId?: string
  seq?: number
  author: string
  kind: MsgKind
  text: string
  mediaId?: string
  localUrl?: string
  duration?: number
  shape?: string
  gesture?: string
  replyTo?: string
  createdAt: number
  editedAt?: number
  deleted?: boolean
  hidden?: boolean
  pinned?: boolean
  reactions: Record<string, string[]>
  readBy: string[]
  status?: SendStatus
  error?: string
}

type MediaKind = 'voice' | 'circle'
type Activity = { kind: MediaKind; phase: 'recording' | 'uploading' }
type State = {
  mode: 'server' | 'demo'
  me: Member
  partner: Member
  messages: ChatMsg[]
  partnerTyping: boolean
  partnerActivity: Activity | null
  connection: 'online' | 'connecting' | 'offline'
  authError?: string
}

const KEY_STORAGE = 'forever.key'
const DEMO_STORAGE = 'forever.demo.chat'

function safeGet(k: string) {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* хранилище недоступно — работаем в памяти */
  }
}

// Ключ из личной ссылки забираем из адреса и сразу убираем его из адресной строки.
function takeKeyFromUrl() {
  const m = location.hash.match(/key=([\w-]{16,})/)
  if (!m) return safeGet(KEY_STORAGE)
  safeSet(KEY_STORAGE, m[1])
  try {
    history.replaceState(null, '', location.pathname + location.search)
  } catch {
    /* в некоторых окнах адрес менять нельзя */
  }
  return m[1]
}

const key = takeKeyFromUrl()

// Личную ссылку открыли во вкладке, где приложение уже запущено: меняется только #, страница не перезагружается.
window.addEventListener('hashchange', () => {
  if (/key=[\w-]{16,}/.test(location.hash)) {
    takeKeyFromUrl()
    location.reload()
  }
})
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

let state: State = {
  mode: key ? 'server' : 'demo',
  me: { id: 'a', name: 'Алекс' },
  partner: { id: 'b', name: 'Мира' },
  messages: [],
  partnerTyping: false,
  partnerActivity: null,
  connection: key ? 'connecting' : 'online',
}
const listeners = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
function upsert(msg: ChatMsg) {
  const list = state.messages.slice()
  const i = list.findIndex((m) => m.id === msg.id || (msg.opId && m.opId === msg.opId && m.author === msg.author))
  if (i >= 0) list[i] = { ...list[i], ...msg, localUrl: msg.localUrl ?? list[i].localUrl }
  else list.push(msg)
  list.sort((a, b) => a.createdAt - b.createdAt)
  set({ messages: list })
  if (state.mode === 'demo') persistDemo()
}

export function useChat() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

// ——— Сервер ———
let lastSeq = 0
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'x-forever-key': key ?? '', ...(init.body && !(init.body instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...init.headers } })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) set({ authError: data.error ?? 'Откройте свою личную ссылку ещё раз' })
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Нет связи'), { status: res.status })
  return data as T
}

export function pushApi<T>(path = '', init?: RequestInit) {
  return api<T>('/api/push' + path, init)
}

function fromServer(m: ChatMsg & { hidden?: boolean }): ChatMsg {
  if (m.seq) lastSeq = Math.max(lastSeq, m.seq)
  return { ...m, status: 'sent' }
}

async function sync() {
  const data = await api<{ seq: number; messages: ChatMsg[] }>(`/api/messages?after=${lastSeq}`)
  data.messages.forEach((m) => upsert(fromServer(m)))
  lastSeq = Math.max(lastSeq, data.seq)
}

let ws: WebSocket | null = null
let retry = 0
let openChatViews = 0
let pushDeviceId: string | null = null

export async function pushSubscriptionId(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function trackPushDevice(id: string | null) {
  pushDeviceId = id
}

export function observeOpenChat() {
  openChatViews++
  return () => { openChatViews-- }
}

function acknowledgeVisibleChat(socket: WebSocket, message: ChatMsg) {
  if (!pushDeviceId || message.author === state.me.id || openChatViews === 0 || document.hidden) return
  requestAnimationFrame(() => {
    if (pushDeviceId && openChatViews > 0 && !document.hidden && document.hasFocus() && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'push-seen', messageId: message.id, subscriptionId: pushDeviceId }))
    }
  })
}

function connect() {
  if (!key) return
  set({ connection: 'connecting' })
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  ws = new WebSocket(`${proto}://${location.host}/ws?key=${encodeURIComponent(key)}`)
  ws.onopen = async () => {
    retry = 0
    set({ connection: 'online' })
    await sync().catch(() => undefined)
    publishActivity()
    flushQueue()
  }
  const socket = ws
  socket.onmessage = (e) => {
    const data = JSON.parse(e.data)
    if (data.type === 'message' || data.type === 'update') upsert(fromServer(data.message))
    if (data.type === 'message') acknowledgeVisibleChat(socket, data.message)
    if (data.type === 'typing') set({ partnerTyping: data.on })
    if (data.type === 'recording') {
      window.clearTimeout(partnerActivityTimer)
      set({ partnerActivity: data.on ? { kind: data.kind === 'circle' ? 'circle' : 'voice',
        phase: data.phase === 'uploading' ? 'uploading' : 'recording' } : null })
      if (data.on) partnerActivityTimer = window.setTimeout(() => set({ partnerActivity: null }), 10000)
    }
  }
  ws.onclose = (e) => {
    set({ connection: 'offline', partnerTyping: false, partnerActivity: null })
    if (e.code === 4401) return set({ authError: 'Откройте свою личную ссылку ещё раз' })
    window.setTimeout(connect, Math.min(15000, 1000 * 2 ** retry++))
  }
}

async function bootServer() {
  void navigator.serviceWorker?.getRegistration()
    .then(registration => registration?.pushManager.getSubscription())
    .then(async subscription => {
      if (subscription && !pushDeviceId) trackPushDevice(await pushSubscriptionId(subscription.endpoint))
    })
    .catch(() => undefined)
  try {
    const s = await api<{ me: Member; partner: Member }>('/api/session', { method: 'POST', body: '{}' })
    set({ me: s.me, partner: s.partner })
    await sync()
  } catch {
    set({ connection: 'offline' })
  }
  connect()
  window.addEventListener('online', () => ws?.readyState !== 1 && connect())
}

// ——— Отправка с повтором: один opId на все попытки ———
type Outgoing = { kind: MsgKind; text?: string; replyTo?: string; blob?: Blob; duration?: number; shape?: string; gesture?: string }
const outbox = new Map<string, Outgoing>()
const uploading = new Set<string>()

export function sendMessage(o: Outgoing) {
  const opId = uid()
  outbox.set(opId, o)
  upsert({
    id: 'local-' + opId,
    opId,
    author: state.me.id,
    kind: o.kind,
    text: o.text ?? '',
    replyTo: o.replyTo,
    duration: o.duration,
    shape: o.shape,
    gesture: o.gesture,
    localUrl: o.blob ? URL.createObjectURL(o.blob) : undefined,
    createdAt: Date.now(),
    reactions: {},
    readBy: [state.me.id],
    status: state.connection === 'offline' ? 'queued' : 'sending',
  })
  void deliver(opId)
}

async function deliver(opId: string) {
  const o = outbox.get(opId)
  if (!o || uploading.has(opId)) return
  const local = state.messages.find((m) => m.opId === opId)
  if (!local) return
  if (state.mode === 'demo') {
    window.setTimeout(() => {
      outbox.delete(opId)
      upsert({ ...local, id: opId, status: 'sent' })
      demoReply(local)
    }, 350)
    return
  }
  if (state.connection === 'offline') return upsert({ ...local, status: 'queued' })
  uploading.add(opId)
  if (o.kind === 'voice' || o.kind === 'circle') {
    mediaUploads.set(opId, o.kind)
    publishActivity()
  }
  upsert({ ...local, status: 'sending', error: undefined })
  try {
    let mediaId: string | undefined
    if (o.blob) mediaId = (await api<{ mediaId: string }>('/api/media', {
      method: 'POST', body: o.blob,
      headers: { 'content-type': o.blob.type.split(';')[0], 'x-forever-operation': opId },
    })).mediaId
    const { message } = await api<{ message: ChatMsg }>('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ opId, kind: o.kind, text: o.text, replyTo: o.replyTo, mediaId, duration: o.duration, shape: o.shape, gesture: o.gesture }),
    })
    outbox.delete(opId)
    // Удаляем локальную копию и ставим серверную (у неё свой id).
    set({ messages: state.messages.filter((m) => m.id !== local.id) })
    upsert({ ...fromServer(message), localUrl: local.localUrl })
  } catch (e) {
    if (state.messages.some((m) => m.opId === opId && m.status === 'sent')) outbox.delete(opId)
    else upsert({ ...local, status: 'error', error: (e as Error).message })
  } finally {
    uploading.delete(opId)
    if (mediaUploads.delete(opId)) publishActivity()
  }
}

export function retrySend(opId: string) {
  void deliver(opId)
}
function flushQueue() {
  for (const opId of outbox.keys()) void deliver(opId)
}

// ——— Действия с сообщением ———
async function act(id: string, run: () => Promise<{ message?: ChatMsg }>, demo: (m: ChatMsg) => ChatMsg | null) {
  const m = state.messages.find((x) => x.id === id)
  if (!m) return
  if (state.mode === 'demo') {
    const next = demo(m)
    if (next) upsert(next)
    return
  }
  const res = await run()
  if (res.message) upsert(fromServer(res.message))
}

export const editMessage = (id: string, text: string) =>
  act(
    id,
    () => api(`/api/messages/${id}`, { method: 'PATCH', body: JSON.stringify({ text }) }),
    (m) => ({ ...m, text, editedAt: Date.now() }),
  )

export function deleteMessage(id: string, scope: 'me' | 'all') {
  if (state.mode === 'demo') {
    const m = state.messages.find((x) => x.id === id)
    if (m) upsert(scope === 'all' ? { ...m, deleted: true, text: '', reactions: {}, pinned: false } : { ...m, hidden: true })
    return Promise.resolve()
  }
  return api(`/api/messages/${id}?scope=${scope}`, { method: 'DELETE' }).then(() => {
    const m = state.messages.find((x) => x.id === id)
    if (m && scope === 'me') upsert({ ...m, hidden: true })
  })
}

export const toggleReaction = (id: string, emoji: string) =>
  act(
    id,
    () => api(`/api/messages/${id}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }),
    (m) => {
      const me = state.me.id
      const had = m.reactions[emoji]?.includes(me)
      const reactions: Record<string, string[]> = {}
      for (const [e, who] of Object.entries(m.reactions)) {
        const rest = who.filter((x) => x !== me)
        if (rest.length) reactions[e] = rest
      }
      if (!had) reactions[emoji] = [...(reactions[emoji] ?? []), me]
      return { ...m, reactions }
    },
  )

export const togglePin = (id: string) =>
  act(
    id,
    () => api(`/api/messages/${id}/pin`, { method: 'POST', body: '{}' }),
    (m) => {
      const pin = !m.pinned
      if (pin) state.messages.filter((x) => x.pinned).forEach((x) => upsert({ ...x, pinned: false }))
      return { ...m, pinned: pin }
    },
  )

export function markRead() {
  const unread = state.messages.filter((m) => m.author !== state.me.id && !m.readBy.includes(state.me.id))
  if (!unread.length) return
  if (state.mode === 'demo') return unread.forEach((m) => upsert({ ...m, readBy: [...m.readBy, state.me.id] }))
  void api('/api/read', { method: 'POST', body: JSON.stringify({ upTo: lastSeq }) }).catch(() => undefined)
}

let partnerActivityTimer = 0
let activityHeartbeat = 0
let recording: MediaKind | null = null
const mediaUploads = new Map<string, MediaKind>()

function publishActivity() {
  window.clearTimeout(activityHeartbeat)
  const upload = mediaUploads.values().next().value
  const kind = upload ?? recording
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'recording', on: Boolean(kind), kind, phase: upload ? 'uploading' : 'recording' }))
  }
  if (kind) activityHeartbeat = window.setTimeout(publishActivity, 3000)
}

export function signalRecording(kind: MediaKind, on: boolean) {
  if (state.mode !== 'server') return
  if (on) recording = kind
  else if (recording === kind) recording = null
  publishActivity()
}

let typingTimer = 0
export function signalTyping(kind: 'typing', on: boolean) {
  if (state.mode !== 'server' || ws?.readyState !== 1) return
  ws.send(JSON.stringify({ type: kind, on }))
  window.clearTimeout(typingTimer)
  if (on && kind === 'typing') typingTimer = window.setTimeout(() => ws?.send(JSON.stringify({ type: 'typing', on: false })), 4000)
}

export async function mediaUrl(mediaId: string, signal?: AbortSignal): Promise<string | undefined> {
  const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}`, { headers: { 'x-forever-key': key ?? '' }, signal })
  return res.ok ? URL.createObjectURL(await res.blob()) : undefined
}

// ——— Демо ———
const H = 3600_000
function demoSeed(): ChatMsg[] {
  const now = Date.now()
  const base = { reactions: {}, readBy: ['a', 'b'], status: 'sent' as const }
  return [
    { ...base, id: 'd1', author: 'b', kind: 'text', text: 'Посмотрим на звёзды?', createdAt: now - 26 * H },
    { ...base, id: 'd2', author: 'a', kind: 'text', text: 'Давай после прогулки', createdAt: now - 26 * H + 60_000 },
    { ...base, id: 'd3', author: 'b', kind: 'text', text: 'Хорошо ♡', createdAt: now - 26 * H + 120_000, reactions: { '❤️': ['a'] } },
    { ...base, id: 'd4', author: 'a', kind: 'gesture', gesture: 'hug', text: 'Доброе утро, крепко обнимаю', createdAt: now - 3 * H },
    { ...base, id: 'd5', author: 'b', kind: 'text', text: 'Проснулась от твоих обнимашек 🥰', createdAt: now - 3 * H + 5 * 60_000 },
    { ...base, id: 'd6', author: 'b', kind: 'text', text: 'Как спалось?', createdAt: now - 3 * H + 6 * 60_000 },
  ]
}
function loadDemo() {
  try {
    const saved = JSON.parse(safeGet(DEMO_STORAGE) ?? 'null') as ChatMsg[] | null
    set({ messages: saved?.length ? saved.map((m) => ({ ...m, localUrl: undefined })) : demoSeed() })
  } catch {
    set({ messages: demoSeed() })
  }
}
function persistDemo() {
  safeSet(DEMO_STORAGE, JSON.stringify(state.messages.filter((m) => m.status !== 'sending').map(({ localUrl, ...m }) => m)))
}
const demoReplies = ['Улыбаюсь ♡', 'Скучаю по тебе', 'Ты моё солнышко ☀️', 'Обнимаю крепко-крепко', 'Это так мило 🥹', 'Люблю тебя']
let demoTurn = 0
function demoReply(after: ChatMsg) {
  window.setTimeout(() => {
    const mine = state.messages.find((m) => m.id === after.opId)
    if (mine) upsert({ ...mine, readBy: ['a', 'b'] })
    set({ partnerTyping: true })
  }, 900)
  window.setTimeout(() => {
    set({ partnerTyping: false })
    upsert({ id: uid(), author: 'b', kind: 'text', text: demoReplies[demoTurn++ % demoReplies.length], createdAt: Date.now(), reactions: {}, readBy: ['b'], status: 'sent' })
  }, 2600)
}

export function resetDemo() {
  set({ messages: demoSeed() })
  persistDemo()
}

if (state.mode === 'server') void bootServer()
else loadDemo()
