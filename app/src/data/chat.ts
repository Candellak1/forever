import { compactMessage, mergeHistory, mergeOne, messageOrder } from './merge'
import { flushHistory, forgetHistory, readHistory, scheduleHistory } from './historyCache'
import { useSyncExternalStore } from 'react'
import { demoNames } from './names'
import { disconnectCall, leaveCall, receiveCallSignal, startCall, type CallKind, type CallSignal } from './calls'
import type { Mood, MoodId } from './moods'
import { pendingMessages, removePending, storePending, type Outgoing, type PendingMessage } from './outbox'

// Хранилище переписки. Два режима:
//  • server — личная ссылка (#key=…): REST + WebSocket к нашему серверу;
//  • demo — без ссылки: всё на этом устройстве, собеседник отвечает понарошку (для просмотра интерфейса).

export type Gender = 'm' | 'f'
export type Member = { id: string; name: string; avatarMediaId?: string | null; gender?: Gender | null }
export type MsgKind = 'text' | 'voice' | 'file' | 'photo' | 'video' | 'circle' | 'gesture' | 'call'
export type SendStatus = 'queued' | 'sending' | 'sent' | 'error'

export type ChatMsg = {
  id: string
  opId?: string
  seq?: number
  author: string
  kind: MsgKind
  text: string
  mediaId?: string
  /** Файл удалён владельцем в админ-панели, чтобы освободить место. */
  mediaRemoved?: boolean
  localUrl?: string
  pendingBlob?: Blob
  duration?: number
  callKind?: CallKind
  outcome?: 'answered' | 'declined' | 'cancelled' | 'missed'
  // Форма волны голосового: по символу 0–9a–v на столбик, громкость 0..31.
  wave?: string
  shape?: string
  // «Открой, когда…»: повод письма, например «грустно».
  topic?: string
  // Кто прослушал голосовое (только получатель).
  heardBy?: string[]
  gesture?: string
  replyTo?: string
  forwardedFrom?: string
  createdAt: number
  editedAt?: number
  deleted?: boolean
  hidden?: boolean
  pinned?: boolean
  reactions: Record<string, string[]>
  readBy: readonly string[]
  status?: SendStatus
  error?: string
}

// Общие «Память» и «Планы»: видны обоим, синхронизируются целиком.
export type MemoryKind = 'photo' | 'video' | 'audio'
export const memoryKind = (blob: Blob): MemoryKind => blob.type.startsWith('video/') ? 'video' : blob.type.startsWith('audio/') ? 'audio' : 'photo'
export type Memory = { id: string; opId?: string; author: string; mediaId?: string; localUrl?: string; mediaIds?: string[]; mediaKinds?: MemoryKind[]; localUrls?: string[]; text: string; date: string; endDate?: string; revision?: number; messageId?: string; createdAt: number }
export type Plan = { id: string; author: string; title: string; date: string; note: string; createdAt: number }
// Общие блоки «Наше»: памятные даты со счётчиком, фразы и общее фото. Видны и редактируются обоими.
export type BoxKind = 'date' | 'phrase' | 'photo'
export type Box = { id: string; kind: BoxKind; title: string; text: string; date?: string; mediaId?: string; localUrl?: string; featured: boolean; author: string; createdAt: number; updatedAt?: number }
export type GiftLetter = { title: string; lead: string; letter: string[]; signature: string; photoMediaId?: string; updatedAt?: number }

type MediaKind = 'voice' | 'circle'
type Activity = { kind: MediaKind; phase: 'recording' | 'uploading' }
type Favorites = { revision: number; ids: string[] }
type State = {
  mode: 'server' | 'demo'
  me: Member
  partner: Member
  messages: ChatMsg[]
  favorites: Favorites
  historyReady: boolean
  refreshing?: boolean
  historyPrefix: number
  partnerTyping: boolean
  partnerOnline: boolean
  partnerLastSeen: number | null
  partnerActivity: Activity | null
  partnerTouch: boolean
  moods: Record<string, Mood | undefined>
  memories: Memory[]
  plans: Plan[]
  meetingDate: string | null
  boxes: Box[]
  connection: 'online' | 'connecting' | 'offline'
  authError?: string
  admin: boolean
  paused: boolean
  gift: GiftLetter | null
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
  let tabKey: string | null = null
  try { tabKey = sessionStorage.getItem(KEY_STORAGE) } catch { /* хранилище вкладки недоступно */ }
  const resolved = m?.[1] ?? tabKey ?? safeGet(KEY_STORAGE)
  if (resolved) {
    try { sessionStorage.setItem(KEY_STORAGE, resolved) } catch { /* хранилище вкладки недоступно */ }
  }
  if (!m) return resolved
  safeSet(KEY_STORAGE, m[1])
  try {
    history.replaceState(null, '', location.pathname + location.search)
  } catch {
    /* в некоторых окнах адрес менять нельзя */
  }
  return m[1]
}

// Ключ меняется, если владелец выдал себе новую ссылку из админ-панели.
let key = takeKeyFromUrl()
let rotatingKey = false

// Личную ссылку открыли во вкладке, где приложение уже запущено: меняется только #, страница не перезагружается.
window.addEventListener('hashchange', () => {
  if (/key=[\w-]{16,}/.test(location.hash)) {
    takeKeyFromUrl()
    location.reload()
  }
})
// Письмо подарка кешируется на устройстве, чтобы сцена подарка открывалась без ожидания сервера.
const GIFT_CACHE = 'forever.gift.letter'
function cachedGift(): GiftLetter | null {
  try {
    const value = JSON.parse(localStorage.getItem(GIFT_CACHE) ?? 'null')
    return value && Array.isArray(value.letter) ? value : null
  } catch {
    return null
  }
}
async function loadGift() {
  const { gift } = await api<{ gift: GiftLetter | null }>('/api/gift')
  set({ gift })
  if (gift) safeSet(GIFT_CACHE, JSON.stringify(gift))
  else try { localStorage.removeItem(GIFT_CACHE) } catch { /* нет хранилища */ }
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

let state: State = {
  mode: key ? 'server' : 'demo',
  me: { id: 'a', name: demoNames.me },
  partner: { id: 'b', name: demoNames.partner },
  messages: [],
  favorites: { revision: 0, ids: [] },
  historyReady: !key,
  historyPrefix: 0,
  partnerTyping: false,
  partnerOnline: false,
  partnerLastSeen: null,
  partnerActivity: null,
  partnerTouch: false,
  moods: {},
  memories: [],
  plans: [],
  meetingDate: null,
  boxes: [],
  connection: key ? 'connecting' : 'online',
  admin: false,
  paused: false,
  gift: cachedGift(),
}
const listeners = new Set<() => void>()
let cacheProfile = ''
let previewRows: Set<ChatMsg> | undefined
function clearPreview() {
  if (!cacheProfile) return
  forgetHistory(cacheProfile)
  try { localStorage.removeItem('forever.profile.' + cacheProfile) } catch { /* хранилище недоступно */ }
  cacheProfile = ''
  previewRows = undefined
}

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  if (state.authError || (state.paused && !state.admin)) clearPreview()
  if (cacheProfile) {
    if (patch.me || patch.partner || patch.boxes || patch.moods || patch.favorites || patch.meetingDate !== undefined) {
      const { me, partner, moods, meetingDate, favorites } = state
      const boxes = state.boxes.filter(box => box.featured && (box.kind === 'date' || box.kind === 'phrase'))
      safeSet('forever.profile.' + cacheProfile, JSON.stringify({ me, partner, moods, boxes, meetingDate, favoriteIds: favorites.ids }))
    }
    if (state.historyReady && (patch.messages || patch.historyReady)) scheduleHistory(cacheProfile, state.messages)
  }
  listeners.forEach((l) => l())
}
function upsert(msg: ChatMsg) {
  set({ messages: mergeOne(state.messages, msg) })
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
let syncCursor = 0
let lastSeq = 0
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { signal: AbortSignal.timeout?.(init.body instanceof Blob ? 90000 : 15000), ...init, headers: { 'x-forever-key': key ?? '', ...(init.body && !(init.body instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...init.headers } })
  const data = await res.json().catch(() => null)
  if (res.status === 401) set({ authError: data?.error ?? 'Откройте свою личную ссылку ещё раз' })
  if (res.status === 423) set({ paused: true })
  if (!res.ok) throw Object.assign(new Error(data?.error ?? 'Нет связи'), { status: res.status })
  if (data === null) throw new Error('Сервер пока недоступен')
  return data as T
}

export function pushApi<T>(path = '', init?: RequestInit) {
  return api<T>('/api/push' + path, init)
}

function preparePage(messages: ChatMsg[]) {
  // Share repeated metadata before the next request, even when a download
  // is suspended. Advance read receipts only once we publish the page.
  for (const m of messages) {
    compactMessage(m)
    m.status = 'sent'
  }
  return messages
}

function acceptBatch(incoming: ChatMsg[], { complete = false, prepend = false } = {}) {
  for (const m of incoming) {
    if (m.seq) lastSeq = Math.max(lastSeq, m.seq)
    if (outbox.size) acknowledge(m)
  }
  // Первая полная выгрузка заменяет снимок, даже если на сервере удалили всё.
  // Оставляем локальную очередь и более свежие события сокета.
  let current = state.messages
  if (previewRows && (complete || prepend)) {
    const preview = previewRows
    current = current.filter(m => !preview.has(m))
    previewRows = undefined
  }
  const messages = incoming.length ? mergeHistory(current, incoming) : current
  if (prepend && !state.historyReady) {
    // Preserve block keys for the visible tail when older rows appear above it.
    const first = state.messages.find(m => !m.hidden)
    let historyPrefix = 0
    if (first) {
      for (const m of messages) {
        if (m.id === first.id) break
        if (!m.hidden) historyPrefix++
      }
    }
    set({ messages, historyReady: complete, historyPrefix })
  } else if (complete && !state.historyReady) set({ messages, historyReady: true })
  else if (messages !== state.messages) set({ messages })
}

type HistoryPage = { seq: number; before?: number; messages: ChatMsg[] }
let partial: { seq: number; before: number; rows: ChatMsg[] } | undefined
const syncing = new WeakMap<WebSocket, Promise<void>>()

function connected(socket: WebSocket) {
  return socket === ws && socket.readyState === WebSocket.OPEN
}

async function downloadHistory(socket: WebSocket) {
  // The first page fixes the high water mark. A later page may already see
  // edits to a page we passed, so its higher seq cannot advance our cursor.
  const resumed = Boolean(partial)
  if (!partial) {
    const page = await api<HistoryPage>(`/api/messages?after=${syncCursor}&pages=1`)
    if (!connected(socket)) return
    preparePage(page.messages)
    if (!page.before) {
      // Also accepts the complete response from a pre-pagination server.
      acceptBatch(page.messages, { complete: true })
      syncCursor = Math.max(syncCursor, page.seq)
      return
    }
    const preview = !state.historyReady && !syncCursor && !previewRows
    partial = { seq: page.seq, before: page.before, rows: preview ? [] : page.messages }
    if (preview) acceptBatch(page.messages)
  }
  const download = partial
  while (download.before) {
    const page = await api<HistoryPage>(`/api/messages?after=${syncCursor}&pages=1&before=${download.before}`)
      .catch(error => {
        if (connected(socket) && error.status === 400) partial = undefined
        throw error
      })
    if (!connected(socket)) return
    if (page.before === undefined || page.before >= download.before || page.seq < download.seq) {
      // Server rolled back or switched versions during a download.
      partial = undefined
      throw new Error('История изменилась во время загрузки')
    }
    download.rows.push(...preparePage(page.messages))
    download.before = page.before
  }
  partial = undefined
  acceptBatch(download.rows, { complete: !resumed, prepend: !syncCursor })
  syncCursor = Math.max(syncCursor, download.seq)
  // After an interruption, also cover changes missed while disconnected.
  if (resumed) await downloadHistory(socket)
}

function sync(socket: WebSocket) {
  const running = syncing.get(socket)
  if (running) return running
  // При быстром возврате из фона не мигаем строкой состояния.
  const timer = window.setTimeout(() => {
    if (connected(socket) && state.connection === 'online') set({ refreshing: true })
  }, 350)
  const task = downloadHistory(socket).finally(() => {
    window.clearTimeout(timer)
    syncing.delete(socket)
    if (connected(socket) && state.refreshing) set({ refreshing: false })
  })
  syncing.set(socket, task)
  return task
}

let ws: WebSocket | null = null
let retry = 0
let presenceHeartbeat = 0
let openChatViews = 0
let visibleSection: string | null = null
export function trackPushSection(section: string | null) {
  visibleSection = section
  if (section === 'chat' && openChatViews) markRead()
}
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
  const resume = () => {
    if (document.hidden || visibleSection !== 'chat') return
    const socket = ws
    if (!socket || !connected(socket)) return
    // A backgrounded tab may still show the last cached page. Read after catch-up.
    void sync(socket).then(() => {
      if (connected(socket) && openChatViews) markRead()
    }).catch(() => undefined)
  }
  const push = (event: MessageEvent) => {
    if (event.data?.type === 'forever-chat-notification') resume()
  }
  document.addEventListener('visibilitychange', resume)
  navigator.serviceWorker?.addEventListener('message', push)
  return () => {
    openChatViews--
    document.removeEventListener('visibilitychange', resume)
    navigator.serviceWorker?.removeEventListener('message', push)
  }
}

function acknowledgeVisibleEvent(socket: WebSocket, messageId: string, tab: string) {
  const visible = () => visibleSection === tab && (tab !== 'chat' || openChatViews > 0) && !document.hidden && document.hasFocus()
  if (!pushDeviceId || !visible()) return
  requestAnimationFrame(() => {
    if (pushDeviceId && visible() && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'push-seen', messageId, subscriptionId: pushDeviceId }))
    }
  })
}

function publishPresence(visible = !document.hidden) {
  window.clearTimeout(presenceHeartbeat)
  if (ws?.readyState !== WebSocket.OPEN) return
  ws.send(JSON.stringify({ type: 'presence', on: visible }))
  if (visible) presenceHeartbeat = window.setTimeout(publishPresence, 10_000)
}

function sendCallSignal(id: string, signal: CallSignal) {
  if (ws?.readyState !== WebSocket.OPEN) return false
  const device = signal.action === 'ringing' ? { deviceId: pushDeviceId } : {}
  ws.send(JSON.stringify({ type: 'call', id, ...signal, ...device }))
  return true
}

export function dialPartner(kind: CallKind) {
  startCall(kind, sendCallSignal)
}

type Shared = { memories: Memory[]; plans: Plan[]; boxes?: Box[]; meetingDate?: string | null }

function applyShared(data: Shared) {
  set({ memories: data.memories ?? [], plans: data.plans ?? [], boxes: data.boxes ?? [], meetingDate: data.meetingDate ?? null })
}

function refreshShared(socket: WebSocket) {
  const snapshot = state.boxes
  void api<Shared>('/api/shared').then(d => {
    // Не затираем более свежее событие shared, полученное за время запроса.
    if (connected(socket) && state.boxes === snapshot) applyShared(d)
  }).catch(() => undefined)
}

function connect() {
  if (!key || ws?.readyState === WebSocket.CONNECTING || ws?.readyState === WebSocket.OPEN || !navigator.onLine || state.authError) return
  set({ connection: 'connecting' })
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  ws = new WebSocket(`${proto}://${location.host}/ws?key=${encodeURIComponent(key)}&readBatch=1`)
  const socket = ws
  socket.onopen = async () => {
    if (ws !== socket) return
    publishPresence()
    try {
      await openSession()
      if (!connected(socket)) return
      // Shared screens and the gift can load alongside a long chat history.
      const history = sync(socket)
      refreshShared(socket)
      void loadGift().catch(() => undefined)
      await history
      if (!connected(socket)) return
      retry = 0
      set({ connection: 'online' })
      publishActivity()
      resumeSending()
    } catch {
      socket.close()
    }
  }
  socket.onmessage = (e) => {
    if (ws !== socket) return
    const data = JSON.parse(e.data)
    if (data.type === 'call') return receiveCallSignal(data.id, data, sendCallSignal)
    if (data.type === 'read-batch') return acceptBatch(preparePage(data.messages))
    if (data.type === 'message' || data.type === 'update') acceptMessage(data.message)
    if (data.type === 'message' && data.message.author !== state.me.id) acknowledgeVisibleEvent(socket, data.message.id, 'chat')
    if (data.type === 'push-check') acknowledgeVisibleEvent(socket, data.token, data.tab)
    if (data.type === 'typing') set({ partnerTyping: data.on === true })
    if (data.type === 'touch') receiveTouch(data.on === true)
    if (data.type === 'winter-wishes') window.dispatchEvent(new Event('forever:winter-wishes'))
    if (data.type === 'shared') applyShared(data)
    if (data.type === 'favorites') acceptFavorites(data.favorites)
    if (data.type === 'paused') set({ paused: data.on === true })
    if (data.type === 'profile' && data.member?.id) {
      if (data.member.id === state.me.id) set({ me: data.member })
      else if (data.member.id === state.partner.id) set({ partner: data.member })
    }
    if (data.type === 'mood' && typeof data.from === 'string') set({ moods: { ...state.moods, [data.from]: data.mood ?? undefined } })
    if (data.type === 'presence') {
      set({
        partnerOnline: data.on === true,
        partnerLastSeen: Number.isSafeInteger(data.lastSeenAt) && data.lastSeenAt > 0 ? data.lastSeenAt : null,
      })
    }
    if (data.type === 'recording') {
      window.clearTimeout(partnerActivityTimer)
      set({ partnerActivity: data.on ? { kind: data.kind === 'circle' ? 'circle' : 'voice',
        phase: data.phase === 'uploading' ? 'uploading' : 'recording' } : null })
      if (data.on) partnerActivityTimer = window.setTimeout(() => set({ partnerActivity: null }), 10000)
    }
  }
  socket.onclose = (e) => {
    if (ws !== socket) return
    window.clearTimeout(presenceHeartbeat)
    disconnectCall()
    set({ connection: navigator.onLine && !state.historyReady ? 'connecting' : 'offline', refreshing: false, partnerTyping: false, partnerOnline: false, partnerActivity: null, partnerTouch: false })
    // Старое соединение закрыто сервером после смены своей ссылки: renewLink переподключит с новым ключом.
    if (e.code === 4401 && rotatingKey) return
    if (e.code === 4401) return set({ authError: 'Откройте свою личную ссылку ещё раз' })
    // Пауза из админ-панели: тихо ждём и проверяем раз в полминуты.
    if (e.code === 4423) {
      set({ paused: true })
      return window.setTimeout(connect, 30000)
    }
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
  await restoreLocalState()
  if (!navigator.onLine) set({ connection: 'offline' })
  connect()
  // A failed foreground check must not interrupt a call on a healthy socket.
  const catchUp = (socket: WebSocket) => {
    if (!connected(socket) || document.hidden || syncing.has(socket)) return
    void sync(socket).catch(() => {
      window.setTimeout(() => {
        if (connected(socket) && !document.hidden) void sync(socket).catch(() => undefined)
      }, 2000)
    })
  }
  let hiddenAt = 0
  const resume = () => {
    publishPresence()
    if (document.hidden) {
      hiddenAt = Date.now()
      return flushHistory(cacheProfile)
    }
    const longPause = hiddenAt && Date.now() - hiddenAt > 60_000
    hiddenAt = 0
    const socket = ws
    if (!socket || !connected(socket)) connect()
    else if (state.connection === 'online') {
      if (longPause) refreshShared(socket)
      catchUp(socket)
    }
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('pagehide', () => {
    flushHistory(cacheProfile)
    leaveCall()
    publishPresence(false)
  })
  window.addEventListener('pageshow', event => { if (event.persisted) resume() })
  window.addEventListener('offline', () => {
    set({ connection: 'offline' })
    ws?.close()
  })
  window.addEventListener('online', () => {
    connect()
    resumeSending()
  })
}

async function openSession() {
  const { moods, admin, paused, favorites, ...session } = await api<{ me: Member; partner: Member; moods?: Record<string, Mood>; admin?: boolean; paused?: boolean; favorites?: Favorites }>('/api/session', { method: 'POST', body: '{}' })
  if (!cacheProfile && !state.authError) cacheProfile = await accountScope().catch(() => '')
  set({ ...session, moods: moods ?? {}, admin: admin === true, paused: paused === true })
  if (favorites) acceptFavorites(favorites)
  if (!authReady) {
    for (const item of outbox.values()) pendingMessage(item, item.error ? 'error' : 'queued', item.error)
  }
  authReady = true
}

// ——— Отправка с повтором: один opId на все попытки ———
const outbox = new Map<string, PendingMessage>()
const saving = new Set<string>()
// One sender for uploads and ordered groups, one for standalone messages.
// Retries on either connection must not stall or reset the other sender.
const senders = [false, true].map(independent => ({ independent, active: false, timer: 0, backoff: 1000 }))
type Sender = typeof senders[number]
let authReady = false
let latestQueuedAt = 0

export function accountScope() {
  return profileScope ??= key && crypto.subtle
    ? pushSubscriptionId('forever-outbox:' + key)
    : Promise.resolve('')
}
let profileScope: Promise<string> | undefined

function pendingMessage(item: PendingMessage, status: SendStatus, error?: string) {
  const id = 'local-' + item.opId
  const existing = state.mode === 'demo' && item.blob ? state.messages.findLast(m => m.id === id) : undefined
  upsert({
    id,
    opId: item.opId,
    author: state.me.id,
    kind: item.kind,
    text: item.text ?? '',
    replyTo: item.replyTo,
    duration: item.duration,
    wave: item.wave,
    shape: item.shape,
    topic: item.topic,
    gesture: item.gesture,
    pendingBlob: state.mode === 'server' ? item.blob : undefined,
    localUrl: state.mode === 'demo' && item.blob ? existing?.localUrl ?? URL.createObjectURL(item.blob) : undefined,
    createdAt: item.createdAt,
    reactions: {},
    readBy: [state.me.id],
    status,
    error,
  })
}

export function sendMessage(outgoing: Outgoing, { afterAttachments = false } = {}) {
  latestQueuedAt = Math.max(Date.now(), latestQueuedAt + 1)
  const item: PendingMessage = { ...outgoing, profile: '', opId: uid(), createdAt: latestQueuedAt }
  if (state.mode === 'demo') {
    pendingMessage(item, 'sending')
    window.setTimeout(() => {
      const local = state.messages.find(m => m.opId === item.opId)
      if (!local) return
      upsert({ ...local, id: item.opId, status: 'sent' })
      demoReply(local)
    }, 350)
    return
  }
  // Keep the relative order of messages composed offline. A separate online
  // text may reach the server before a large attachment finishes uploading.
  item.independent = navigator.onLine && !item.blob && !afterAttachments
  outbox.set(item.opId, item)
  pendingMessage(item, 'sending')
  void enqueue(item)
}

async function enqueue(item: PendingMessage) {
  if (saving.has(item.opId)) return
  saving.add(item.opId)
  try {
    item.profile = await accountScope()
    if (item.profile) await storePending(item)
    pendingMessage(item, 'queued')
  } catch {
    item.error = 'Не удалось сохранить сообщение на устройстве. Повтори отправку.'
    pendingMessage(item, 'error', item.error)
  } finally {
    saving.delete(item.opId)
  }
  flushQueue()
}

async function restoreLocalState() {
  try {
    const profile = await accountScope()
    if (!profile) return
    const cached = safeGet('forever.profile.' + profile)
    if (cached) {
      try {
        const { me, partner, moods, boxes, meetingDate, favoriteIds } = JSON.parse(cached)
        if (Array.isArray(favoriteIds)) set({ favorites: { ids: favoriteIds, revision: 0 } })
        if (me?.id && partner?.id) set({ me, partner, moods: moods ?? {}, meetingDate: typeof meetingDate === 'string' ? meetingDate : null, boxes: Array.isArray(boxes) ? boxes : [] })
      } catch { /* повреждённый снимок не мешает восстановлению очереди */ }
    }
    cacheProfile = profile
    const pending = await pendingMessages(profile).catch(() => [])
    pending.sort((a, b) => a.createdAt - b.createdAt)
    for (const item of pending) {
      latestQueuedAt = Math.max(latestQueuedAt, item.createdAt)
      if (outbox.has(item.opId)) continue
      outbox.set(item.opId, item)
      pendingMessage(item, item.error ? 'error' : 'queued', item.error)
    }
    // Чтение диска не задерживает соединение. Снимок не задаёт курсор и не отмечает сообщения прочитанными.
    void readHistory(profile).then(rows => {
      if (!rows.length || cacheProfile !== profile || state.historyReady || partial) return
      const current = state.messages
      const ids = new Set(current.map(m => m.id))
      const ops = new Set(current.filter(m => m.opId).map(m => m.author + ':' + m.opId))
      const preview = preparePage(current.length
        ? rows.filter(m => !ids.has(m.id) && !(m.opId && ops.has(m.author + ':' + m.opId)))
        : rows)
      previewRows = new Set(preview)
      set({ messages: current.length ? [...preview, ...current].sort(messageOrder) : preview })
    }).catch(() => undefined)
  } catch {
    // The session and server history are still usable if storage is unavailable.
  }
}

function acceptMessage(message: ChatMsg) {
  if (message.seq) lastSeq = Math.max(lastSeq, message.seq)
  compactMessage(message)
  const current = state.messages.findLast(m => m.id === message.id)
  if (current?.seq && message.seq && current.seq >= message.seq) return
  acknowledge(message)
  upsert({ ...message, pendingBlob: undefined, status: 'sent', error: undefined })
}

function acknowledge(message: ChatMsg) {
  const local = message.author === state.me.id && message.opId ? outbox.get(message.opId) : undefined
  if (local) {
    outbox.delete(local.opId)
    if (local.profile) void removePending(local.profile, local.opId).catch(() => undefined)
  }

}

async function deliver(item: PendingMessage, sender: Sender) {
  const { opId, kind } = item
  if (kind === 'voice' || kind === 'circle') {
    mediaUploads.set(opId, kind)
    publishActivity()
  }
  pendingMessage(item, 'sending')
  try {
    let mediaId: string | undefined
    if (item.blob) mediaId = (await api<{ mediaId: string }>('/api/media', {
      method: 'POST', body: item.blob,
      headers: { 'content-type': item.blob.type.split(';')[0], 'x-forever-operation': opId },
    })).mediaId
    const { message } = await api<{ message: ChatMsg }>('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ opId, kind, text: item.text, replyTo: item.replyTo, mediaId, duration: item.duration, wave: item.wave, shape: item.shape, topic: item.topic, gesture: item.gesture }),
    })
    acceptMessage(message)
    sender.backoff = 1000
    return true
  } catch (error) {
    if (!outbox.has(opId)) return true
    const { status, message } = error as Error & { status?: number }
    if (!status || status === 401 || status === 408 || status === 429 || status >= 500) {
      pendingMessage(item, 'queued')
      if (status !== 401 && navigator.onLine) {
        sender.timer = window.setTimeout(() => {
          sender.timer = 0
          void flushSender(sender)
        }, sender.backoff)
        sender.backoff = Math.min(sender.backoff * 2, 15000)
      }
      return false
    }
    item.error = message
    pendingMessage(item, 'error', message)
    if (item.profile) await storePending(item).catch(() => undefined)
    return true
  } finally {
    if (mediaUploads.delete(opId)) publishActivity()
  }
}

export function retrySend(opId: string) {
  const item = outbox.get(opId)
  if (!item || saving.has(opId) || !item.error) return
  item.error = undefined
  void enqueue(item)
}

async function flushSender(sender: Sender) {
  if (sender.active || sender.timer || !authReady || !navigator.onLine || state.authError) return
  sender.active = true
  try {
    for (const item of outbox.values()) {
      if (Boolean(item.independent) !== sender.independent) continue
      if (saving.has(item.opId) || !navigator.onLine || state.authError) break
      if (!item.error && !await deliver(item, sender)) break
    }
  } finally {
    sender.active = false
  }
}

function flushQueue() {
  for (const sender of senders) void flushSender(sender)
}

function resumeSending() {
  for (const sender of senders) {
    window.clearTimeout(sender.timer)
    sender.timer = 0
    sender.backoff = 1000
  }
  flushQueue()
}

// ——— Действия с сообщением ———
const DEMO_FAVORITES = 'forever.demo.favorites'

function acceptFavorites(favorites: Favorites) {
  // Ответ на запрос может прийти позже следующего изменения с другого устройства.
  if (favorites.revision < state.favorites.revision) return
  set({ favorites })
  if (state.mode === 'demo') safeSet(DEMO_FAVORITES, JSON.stringify(favorites.ids))
}

export async function setFavorite(id: string, saved: boolean) {
  if (state.mode === 'demo') {
    const ids = state.favorites.ids.filter(value => value !== id)
    acceptFavorites({ revision: 0, ids: saved ? [id, ...ids] : ids })
    return
  }
  acceptFavorites(await api<Favorites>(`/api/messages/${id}/favorite`, {
    method: 'PUT', body: JSON.stringify({ saved }),
  }))
}

async function act(id: string, run: () => Promise<{ message?: ChatMsg }>, demo: (m: ChatMsg) => ChatMsg | null) {
  const m = state.messages.find((x) => x.id === id)
  if (!m) return
  if (state.mode === 'demo') {
    const next = demo(m)
    if (next) upsert(next)
    return
  }
  const res = await run()
  if (res.message) acceptMessage(res.message)
}

export const editMessage = (id: string, text: string) =>
  act(
    id,
    () => api(`/api/messages/${id}`, { method: 'PATCH', body: JSON.stringify({ text }) }),
    (m) => ({ ...m, text, editedAt: Date.now() }),
  )

export async function forwardMessages(originals: ChatMsg[]) {
  const opId = uid()
  if (state.mode === 'demo') {
    const now = Date.now()
    for (const [i, m] of originals.entries()) upsert({
      id: uid(), author: state.me.id, forwardedFrom: m.forwardedFrom ?? m.author, createdAt: now + i,
      kind: m.kind === 'call' ? 'text' : m.kind, text: m.text, localUrl: m.localUrl,
      duration: m.duration, wave: m.wave, shape: m.shape, gesture: m.gesture, topic: m.topic,
      reactions: {}, readBy: [state.me.id], status: 'sent',
    })
    return
  }
  const { messages } = await api<{ messages: ChatMsg[] }>('/api/messages/forward', {
    method: 'POST', body: JSON.stringify({ ids: originals.map(m => m.id), opId }),
  })
  acceptBatch(messages)
}

export function deleteMessage(id: string, scope: 'me' | 'all') {
  if (state.mode === 'demo') {
    const m = state.messages.find((x) => x.id === id)
    if (m) upsert(scope === 'all' ? { ...m, deleted: true, text: '', reactions: {}, pinned: false } : { ...m, hidden: true })
    if (state.favorites.ids.includes(id)) return setFavorite(id, false)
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

// Сообщить отправителю, что голосовое прослушано. В демо собеседник «слышит» сразу.
export function markHeard(id: string) {
  const m = state.messages.find((x) => x.id === id)
  if (!m || m.kind !== 'voice' || m.author === state.me.id || m.heardBy?.includes(state.me.id)) return
  upsert({ ...m, heardBy: [...(m.heardBy ?? []), state.me.id] })
  if (state.mode === 'server') void api(`/api/messages/${id}/heard`, { method: 'POST', body: '{}' }).catch(() => undefined)
}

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

// Do not clear calls, test alerts, other sections or pushes that arrived
// while an earlier read was in flight. Older workers only stored the tab.
async function dismissChatAlerts(through: number) {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (!registration?.getNotifications) return
    for (const alert of await registration.getNotifications()) {
      if (alert.tag || alert.data?.tab !== 'chat') continue
      const shown = alert.data.shownAt ?? ('timestamp' in alert ? Number(alert.timestamp) : 0)
      if (shown > through) continue
      alert.close()
    }
  } catch { /* Notification access is optional and may be revoked. */ }
}

export function markRead() {
  if (document.hidden || visibleSection !== 'chat' || !openChatViews || !state.historyReady) return
  const through = Date.now()
  // The server sends only an ID and sequence for messages hidden from this profile.
  const unread = (m: ChatMsg) => !m.hidden && m.author !== state.me.id && !m.readBy.includes(state.me.id)
  if (!state.messages.some(unread)) {
    if (state.mode === 'server' && state.connection === 'online') void dismissChatAlerts(through)
    return
  }
  if (state.mode === 'demo') {
    set({ messages: state.messages.map(m => unread(m) ? { ...m, readBy: [...m.readBy, state.me.id] } : m) })
    persistDemo()
    return
  }
  void api('/api/read', { method: 'POST', body: JSON.stringify({ upTo: lastSeq }) })
    .then(() => dismissChatAlerts(through)).catch(() => undefined)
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

export function signalTyping(on: boolean) {
  if (ws?.readyState !== WebSocket.OPEN || (on && document.hidden)) return
  ws.send(JSON.stringify({ type: 'typing', on }))
}

export async function mediaBlob(mediaId: string, signal?: AbortSignal, preview = false): Promise<Blob | undefined> {
  const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}${preview ? "?preview=1" : ""}`, { headers: { 'x-forever-key': key ?? '' }, signal })
  return res.ok ? res.blob() : undefined
}

// ——— Имя ———
const DEMO_NAMES = 'forever.demo.names'
export async function renameMe(name: string) {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 32)
  if (!clean) throw new Error('Имя не может быть пустым')
  const previous = state.me
  set({ me: { ...state.me, name: clean } })
  if (state.mode === 'demo') return safeSet(DEMO_NAMES, JSON.stringify({ me: clean }))
  try {
    await api('/api/profile', { method: 'POST', body: JSON.stringify({ name: clean }) })
  } catch (error) {
    set({ me: previous })
    throw error
  }
}

export async function setProfilePhoto(photo: Blob | null) {
  const mediaId = photo ? (await api<{ mediaId: string }>('/api/media', {
    method: 'POST', body: photo, headers: { 'content-type': photo.type },
  })).mediaId : null
  const { member } = await api<{ member: Member }>('/api/profile/photo', { method: 'PUT', body: JSON.stringify({ mediaId }) })
  set({ me: member })
}

// ——— Память и Планы ———
const DEMO_SHARED = 'forever.demo.shared'
function persistShared() {
  if (state.mode !== 'demo') return
  try {
    localStorage.setItem(DEMO_SHARED, JSON.stringify({ memories: state.memories.map(({ localUrl, localUrls, ...m }) => ({ ...m, localUrl: localUrl?.startsWith('data:') ? localUrl : undefined, localUrls: localUrls?.filter(url => url.startsWith('data:')) })), plans: state.plans, boxes: state.boxes, meetingDate: state.meetingDate }))
  } catch {
    throw new Error('На этом устройстве не хватает места для сохранения')
  }
}
const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

type MemoryInput = {
  album?: Memory
  blob?: Blob
  blobs?: Blob[]
  mediaId?: string
  text: string
  date: string
  endDate?: string
  messageId?: string
  onUpload?: (index: number) => void
}

export async function addMemory(input: MemoryInput) {
  const { album, text, date, endDate } = input
  const opId = uid()
  const blobs = input.blobs ?? (input.blob ? [input.blob] : [])
  if (state.mode === 'demo') {
    const urls = [...(album?.localUrls ?? (album?.localUrl ? [album.localUrl] : [])), ...await Promise.all(blobs.map(toDataUrl))]
    const previous = state.memories
    const memory: Memory = {
      ...(album ?? { id: opId, author: state.me.id, mediaId: input.mediaId, messageId: input.messageId, createdAt: Date.now() }),
      mediaKinds: [...(album?.mediaKinds ?? []), ...blobs.map(memoryKind)],
      localUrl: urls[0], localUrls: urls.length > 1 ? urls : undefined, text, date, endDate,
    }
    set({ memories: album ? previous.map(m => m.id === album.id ? memory : m) : [...previous, memory] })
    try { persistShared() } catch (error) {
      set({ memories: previous })
      throw error
    }
    return memory.id
  }
  // Вложения загружаются по очереди, у каждой загрузки свой идентификатор — повтор не создаст дублей.
  const uploaded: string[] = []
  for (const [index, blob] of blobs.entries()) {
    input.onUpload?.(index)
    uploaded.push((await api<{ mediaId: string }>('/api/media', { method: 'POST', body: blob, headers: { 'content-type': blob.type.split(';')[0], 'x-forever-operation': `${opId}-${index}` } })).mediaId)
  }
  const mediaIds = input.mediaId ? [input.mediaId, ...uploaded] : uploaded
  const path = album ? `/api/memories/${album.id}` : '/api/memories'
  const { memory } = await api<{ memory: Memory }>(path, {
    method: album ? 'PATCH' : 'POST',
    body: JSON.stringify({ opId, mediaId: mediaIds[0], mediaIds, text, date, endDate: endDate ?? null,
      revision: album?.revision ?? 0, messageId: input.messageId }),
  })
  // Событие shared с более свежей версией может обогнать ответ на запрос.
  if (album) {
    set({ memories: state.memories.map(m => m.id === memory.id && (m.revision ?? 0) < (memory.revision ?? 0) ? memory : m) })
  } else if (!state.memories.some(m => m.id === memory.id)) {
    set({ memories: [...state.memories, memory] })
  }
  return memory.id
}

export async function removeMemory(id: string) {
  // Пока сервер не подтвердил удаление, оставляем открытым просмотр с возможностью повтора.
  if (state.mode !== 'demo') await api(`/api/memories/${id}`, { method: 'DELETE' })
  const previous = state.memories
  set({ memories: state.memories.filter((m) => m.id !== id) })
  try {
    persistShared()
  } catch (error) {
    set({ memories: previous })
    throw error
  }
}

export async function saveMeeting(date: string | null) {
  if (state.mode === 'demo') {
    const previous = state.meetingDate
    set({ meetingDate: date })
    try { persistShared() } catch (error) {
      set({ meetingDate: previous })
      throw error
    }
    return
  }
  const snapshot = state.boxes
  const { meetingDate } = await api<{ meetingDate: string | null }>('/api/meeting', {
    method: 'PUT', body: JSON.stringify({ date }),
  })
  if (state.boxes === snapshot) set({ meetingDate })
}

export async function savePlan(plan: { id?: string; title: string; date: string; note: string }) {
  if (state.mode === 'demo') {
    const next = plan.id
      ? state.plans.map((p) => (p.id === plan.id ? { ...p, ...plan } : p))
      : [...state.plans, { id: uid(), author: state.me.id, title: plan.title, date: plan.date, note: plan.note, createdAt: Date.now() }]
    set({ plans: next })
    return persistShared()
  }
  if (plan.id) await api(`/api/plans/${plan.id}`, { method: 'PATCH', body: JSON.stringify(plan) })
  else {
    const { plan: saved } = await api<{ plan: Plan }>('/api/plans', { method: 'POST', body: JSON.stringify(plan) })
    if (!state.plans.some((p) => p.id === saved.id)) set({ plans: [...state.plans, saved] })
  }
}

export async function deletePlan(id: string) {
  const previous = state.plans
  set({ plans: state.plans.filter((p) => p.id !== id) })
  if (state.mode === 'demo') return persistShared()
  try {
    await api(`/api/plans/${id}`, { method: 'DELETE' })
  } catch (error) {
    set({ plans: previous })
    throw error
  }
}

// ——— Настроение ———
const DEMO_MOODS = 'forever.demo.moods'
export async function setMood(id: MoodId | null) {
  const previous = state.moods
  const mood = id ? { id, at: Date.now() } : undefined
  set({ moods: { ...state.moods, [state.me.id]: mood } })
  if (state.mode === 'demo') return safeSet(DEMO_MOODS, JSON.stringify(state.moods))
  try {
    await api('/api/mood', { method: 'POST', body: JSON.stringify({ id }) })
  } catch (error) {
    set({ moods: previous })
    throw error
  }
}

// ——— Касание ———
// Пока сердце зажато, сигнал повторяется раз в секунду. У получателя касание гаснет через 2,5 с без сигнала.
let touchHeartbeat = 0
let touchTimer = 0
let touchStartedAt = 0
function receiveTouch(on: boolean) {
  window.clearTimeout(touchTimer)
  set({ partnerTouch: on })
  if (on) touchTimer = window.setTimeout(() => set({ partnerTouch: false }), 2500)
}
export function sendTouch(on: boolean) {
  window.clearInterval(touchHeartbeat)
  if (state.mode === 'demo') {
    // В демо собеседник «касается в ответ», чтобы было видно, как это выглядит у получателя.
    if (on) touchStartedAt = Date.now()
    else if (Date.now() - touchStartedAt > 900) {
      window.setTimeout(() => receiveTouch(true), 1400)
      window.setTimeout(() => receiveTouch(false), 4200)
    }
    return
  }
  const signal = () => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: 'touch', on }))
  signal()
  if (on) touchHeartbeat = window.setInterval(signal, 1000)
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
    const ids = JSON.parse(safeGet(DEMO_FAVORITES) ?? '[]')
    if (Array.isArray(ids)) set({ favorites: { ids, revision: 0 } })
  } catch { /* без сохранённых закладок */ }
  try {
    const shared = JSON.parse(safeGet(DEMO_SHARED) ?? 'null') as Shared | null
    if (shared) applyShared(shared)
    const names = JSON.parse(safeGet(DEMO_NAMES) ?? 'null') as { me?: string } | null
    if (names?.me) set({ me: { ...state.me, name: names.me } })
  } catch {
    /* демо без сохранённых данных */
  }
  try {
    const saved = JSON.parse(safeGet(DEMO_MOODS) ?? 'null') as Record<string, Mood> | null
    set({ moods: saved ?? { b: { id: 'hug', at: Date.now() - 2 * H } } })
  } catch {
    /* без сохранённых настроений */
  }
  try {
    const saved = JSON.parse(safeGet(DEMO_STORAGE) ?? 'null') as ChatMsg[] | null
    if (saved?.length) {
      for (const m of saved) {
        compactMessage(m)
        m.localUrl = undefined
      }
    }
    set({ messages: saved?.length ? saved.sort(messageOrder) : demoSeed() })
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
  if (after.kind === 'voice')
    window.setTimeout(() => {
      const mine = state.messages.find((m) => m.opId === after.opId)
      if (mine) upsert({ ...mine, heardBy: ['b'] })
    }, 4000)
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
  acceptFavorites({ ids: [], revision: 0 })
  set({ messages: demoSeed() })
  persistDemo()
}

if (state.mode === 'server') void bootServer()
else loadDemo()


// ——— Общие блоки «Наше» ———
export async function saveBox(input: { id?: string; kind: BoxKind; title: string; text: string; date?: string; featured: boolean; photo?: Blob | null }) {
  if (state.mode === 'demo') {
    const existing = state.boxes.find((b) => b.id === input.id)
    const localUrl = input.photo ? await toDataUrl(input.photo) : input.photo === null ? undefined : existing?.localUrl
    const box: Box = { id: existing?.id ?? uid(), kind: input.kind, title: input.title, text: input.text, date: input.date, localUrl, featured: input.featured, author: existing?.author ?? state.me.id, createdAt: existing?.createdAt ?? Date.now(), updatedAt: Date.now() }
    const rest = state.boxes.filter((b) => b.id !== box.id).map((b) => (box.featured && b.kind === box.kind ? { ...b, featured: false } : b))
    set({ boxes: [...rest, box] })
    return persistShared()
  }
  let mediaId: string | null | undefined
  if (input.photo) mediaId = (await api<{ mediaId: string }>('/api/media', { method: 'POST', body: input.photo, headers: { 'content-type': input.photo.type.split(';')[0], 'x-forever-operation': uid() } })).mediaId
  else if (input.photo === null) mediaId = null
  const { box } = await api<{ box: Box }>('/api/boxes', { method: 'POST', body: JSON.stringify({ id: input.id, kind: input.kind, title: input.title, text: input.text, date: input.date, featured: input.featured, mediaId }) })
  const rest = state.boxes.filter((b) => b.id !== box.id).map((b) => (box.featured && b.kind === box.kind ? { ...b, featured: false } : b))
  set({ boxes: [...rest, box] })
}

export async function deleteBox(id: string) {
  const previous = state.boxes
  set({ boxes: state.boxes.filter((b) => b.id !== id) })
  if (state.mode === 'demo') return persistShared()
  try {
    await api(`/api/boxes/${id}`, { method: 'DELETE' })
  } catch (error) {
    set({ boxes: previous })
    throw error
  }
}

// ——— Админ-панель владельца ———
export type AdminStatus = { paused: boolean; messages: number; memories: number; media: number; mediaBytes: number; lastBackupAt: number | null; autoBackupAt: number | null; autoBackups: number; storage: 'supabase' | 'disk' }
export type FileUse = { type: 'message' | 'memory' | 'avatar' | 'gift' | 'winter' | 'box'; id?: string; kind?: MsgKind; author?: string; at?: number; name?: string }
export type AdminFile = { id: string; type: string; size: number; owner: string; createdAt: number | null; uses: FileUse[] }
export const adminFiles = () => api<{ files: AdminFile[] }>('/api/admin/files').then((r) => r.files)
export const deleteAdminFile = (id: string) => api(`/api/admin/files/${id}`, { method: 'DELETE' })
export const snapshotNow = () => api<{ autoBackupAt: number }>('/api/admin/snapshot', { method: 'POST', body: '{}' })
export const adminStatus = () => api<AdminStatus>('/api/admin/status')

export async function saveGift(gift: { title: string; lead: string; letter: string[]; signature: string; photo?: Blob | null; photoMediaId?: string }) {
  let photoMediaId = gift.photo === null ? undefined : gift.photoMediaId
  if (gift.photo) photoMediaId = (await api<{ mediaId: string }>('/api/media', { method: 'POST', body: gift.photo, headers: { 'content-type': gift.photo.type.split(';')[0], 'x-forever-operation': uid() } })).mediaId
  const { gift: saved } = await api<{ gift: GiftLetter }>('/api/admin/gift', { method: 'PUT', body: JSON.stringify({ title: gift.title, lead: gift.lead, letter: gift.letter, signature: gift.signature, photoMediaId }) })
  set({ gift: saved })
  safeSet(GIFT_CACHE, JSON.stringify(saved))
  return saved
}

export async function resetGift() {
  await api('/api/admin/gift', { method: 'DELETE' })
  set({ gift: null })
  try { localStorage.removeItem(GIFT_CACHE) } catch { /* нет хранилища */ }
}

export async function setPaused(paused: boolean) {
  await api('/api/admin/pause', { method: 'PUT', body: JSON.stringify({ paused }) })
  set({ paused })
}

/** Новая личная ссылка. Для своей ссылки это устройство сразу переходит на новый ключ. */
export async function renewLink(who: 'me' | 'partner') {
  if (who === 'me') rotatingKey = true
  let next: string
  try {
    next = (await api<{ key: string }>('/api/admin/link', { method: 'POST', body: JSON.stringify({ who }) })).key
  } catch (error) {
    rotatingKey = false
    connect()
    throw error
  }
  const link = `${location.origin}/#key=${next}`
  if (who === 'me') {
    clearPreview()
    profileScope = undefined
    key = next
    cacheProfile = await accountScope().catch(() => '')
    if (cacheProfile && state.historyReady) scheduleHistory(cacheProfile, state.messages)
    rotatingKey = false
    window.setTimeout(connect, 300)
    safeSet(KEY_STORAGE, next)
    try { sessionStorage.setItem(KEY_STORAGE, next) } catch { /* вкладка без хранилища */ }
  }
  return link
}

/** Своя личная ссылка — чтобы перенести её в приложение на экране «Домой» на iPhone. */
export const personalLink = () => (key ? `${location.origin}/#key=${key}` : '')

export async function backupLink() {
  const { url } = await api<{ url: string }>('/api/admin/backup', { method: 'POST', body: '{}' })
  return url
}

export const winterApi = <T>(admin = false, body?: unknown) => api<T>(
  admin ? '/api/admin/winter' : body ? '/api/winter/wish' : '/api/winter',
  body ? { method: admin ? 'PUT' : 'POST', body: JSON.stringify(body) } : {},
)
export const presentWinter = async (revision: number, reply?: string, defer = false) => {
  await api('/api/admin/winter/present', { method: 'POST', body: JSON.stringify({ revision, reply, defer }) })
  window.dispatchEvent(new Event('forever:winter-wishes'))
}
export const uploadWinter = (blob: Blob, operation: string) => api<{ mediaId: string }>('/api/media', {
  method: 'POST', body: blob, headers: { 'content-type': blob.type.split(';')[0], 'x-forever-operation': operation },
})
