import { oneYearLater } from './wish-time.mjs'
import { available, winterDraft, winterMedia, winterView, yearStats } from './winter.mjs'
import { preview, forgetPreview } from './preview.mjs'
// Сервер Forever для двоих: личные ссылки, переписка, реакции, медиа и обновления через WebSocket.
// Запуск: npm run setup (один раз), затем npm run build && npm run server.
// Данные лежат в server/data (папка в .gitignore): ключи ссылок хранятся только в виде хеша.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createZip } from './zip.mjs'
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { pipeline } from 'node:stream/promises'
import { hostedStorage } from './hosted-storage.mjs'
import { createCalls } from './calls.mjs'
import { createPush, pushEndpoint, readSubscription, subscriptionId } from './push.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const DATA = process.env.FOREVER_DATA ?? join(here, 'data')
const DIST = join(here, '..', 'dist')
const PORT = Number(process.env.PORT ?? 8787)
const MEDIA = join(DATA, 'media')
const DB_FILE = join(DATA, 'db.json')
const CONFIG_FILE = join(DATA, 'config.json')

const MAX_TEXT = 4000
// Настроения из src/data/moods.ts.
const MOOD_IDS = new Set(['miss', 'hug', 'tender', 'butterflies', 'happy', 'good', 'calm', 'touched', 'sleepy', 'busy', 'hold', 'sad', 'grateful', 'near', 'thinking', 'inspired', 'festive', 'drained', 'anxious', 'worried', 'support'])
const MAX_MEDIA = 25 * 1024 * 1024
const MEDIA_TYPES = { 'application/octet-stream': '.bin', 'audio/wav': '.wav', 'audio/webm': '.webm', 'audio/mp4': '.m4a', 'audio/mpeg': '.mp3', 'audio/ogg': '.ogg', 'video/webm': '.webm', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }

const hosted = hostedStorage(process.env)
const push = createPush()
const lastPushTest = new Map()
const pendingPush = new Map()
const pushAckDelay = 1200
const inlineConfig = process.env.FOREVER_MEMBERS_JSON
if (hosted ? !inlineConfig : !existsSync(CONFIG_FILE)) {
  throw new Error(hosted ? 'Настрой FOREVER_MEMBERS_JSON' : 'Нет server/data/config.json. Сначала выполни npm run setup')
}
const config = JSON.parse(hosted ? inlineConfig : readFileSync(CONFIG_FILE, 'utf8'))
if (config.members?.length !== 2 || new Set(config.members.map(m => m.id)).size !== 2 ||
  config.members.some(m => typeof m.name !== 'string' || typeof m.id !== 'string' || !/^[a-f0-9]{64}$/.test(m.keyHash))) {
  throw new Error('Нужны два профиля с именами, идентификаторами и хешами ключей')
}
if (!hosted) mkdirSync(MEDIA, { recursive: true })

let db = hosted
  ? await hosted.load()
  : existsSync(DB_FILE) ? JSON.parse(readFileSync(DB_FILE, 'utf8')) : { seq: 0, messages: [], media: {} }
let refreshNeeded = false
let queue = Promise.resolve()

// Памятная дата «Вместе» по умолчанию (решение владельца от 2026-12-11): добавляется один раз,
// дальше её можно изменить или убрать в «Памяти».
if (!db.boxesSeeded) {
  const boxes = [...(db.boxes ?? [])]
  if (!boxes.some((box) => box.kind === 'date' && box.featured)) {
    boxes.push({ id: randomUUID(), kind: 'date', title: 'Вместе', text: '', date: '2024-02-24', featured: true, author: config.members[0].id, createdAt: Date.now() })
  }
  await save({ boxes, boxesSeeded: true }).catch(() => undefined)
}

// Writers run in the state queue. Build replacements for changed fields
// without mutating shared records. Publish only after storage confirms them.
async function save(changes) {
  const next = { ...db, ...changes }
  if (hosted) {
    try {
      await hosted.save(next)
    } catch (error) {
      refreshNeeded = true
      throw error
    }
  } else {
    const tmp = DB_FILE + '.tmp'
    writeFileSync(tmp, JSON.stringify(next))
    renameSync(tmp, DB_FILE)
  }
  db = next
}

const sha = (s) => createHash('sha256').update(s).digest()
// Ключ ссылки можно заменить из админ-панели: новый хеш хранится в базе и перекрывает исходный из конфигурации.
const keyHashOf = (m) => db.keys?.[m.id] ?? m.keyHash
function memberByKey(key) {
  if (typeof key !== 'string' || key.length < 16) return null
  const h = sha(key)
  return config.members.find((m) => timingSafeEqual(Buffer.from(keyHashOf(m), 'hex'), h)) ?? null
}
// Владелец Forever (тот, кто дарит) видит админ-панель. По умолчанию — первый профиль из npm run setup.
const OWNER = process.env.FOREVER_OWNER ?? config.members.find((m) => m.owner === true)?.id ?? config.members[0].id
const isOwner = (m) => m.id === OWNER
// Имя можно поменять в настройках: замена хранится в базе, исходное — в закрытой конфигурации.
const publicMember = (m) => ({
  id: m.id,
  name: db.profiles?.[m.id]?.name ?? m.name,
  avatarMediaId: db.profiles?.[m.id]?.avatarMediaId ?? null,
  // Род для подписей «был/была 5 минут назад»: по решению владельца он — владелец, она — второй профиль.
  // В закрытой конфигурации можно указать gender явно.
  gender: m.gender === 'm' || m.gender === 'f' ? m.gender : isOwner(m) ? 'm' : 'f',
})
const partnerOf = (m) => config.members.find((x) => x.id !== m.id)

function subscriptions() {
  return db.push ?? []
}

function forgetExpired(entry) {
  queue = queue.then(async () => {
    const previous = subscriptions()
    // A user could have replaced the subscription while the request was in flight.
    if (refreshNeeded || !previous.includes(entry)) return
    await save({ push: previous.filter(item => item !== entry) })
  }).catch(() => undefined)
}

async function sendPush(entry, payload) {
  const status = await push.send(entry.subscription, payload)
  if (status === 404 || status === 410) forgetExpired(entry)
  return status
}

function messageEvent(message) {
  if (message.kind === 'gesture') {
    if (message.gesture === 'openwhen') return message.mediaId ? 'voice-letter' : 'letter'
    return message.gesture === 'flame' ? 'flame' : 'gesture'
  }
  if (message.replyTo && message.kind === 'text') return 'reply'
  return message.kind
}

const mutedByPause = (memberId) => Boolean(db.paused) && memberId !== OWNER

// Only event codes go to the push service. IDs used to acknowledge a visible
// update stay on the authenticated socket, separate from the push payload.
function notifyPartner(me, event, tab = 'chat', relatedId, newMessage = false) {
  const owner = partnerOf(me).id
  if (!push || mutedByPause(owner)) return
  const targets = subscriptions().filter(entry => entry.owner === owner)
  if (!targets.length) return
  const token = newMessage ? relatedId : randomUUID()
  const viewedOn = new Set()
  pendingPush.set(token, { owner, viewedOn })
  if (!newMessage) {
    for (const ws of sockets) {
      if (ws.member.id === owner && ws.readyState === 1) ws.send(JSON.stringify({ type: 'push-check', token, tab }))
    }
  }
  const payload = { event, tab }
  if (event.startsWith('reaction-')) payload.female = publicMember(me).gender === 'f'
  setTimeout(() => {
    pendingPush.delete(token)
    if (mutedByPause(owner)) return
    if (relatedId) {
      const current = db.messages.findLast(item => item.id === relatedId)
      if (!current || current.hiddenFor?.includes(owner) || (current.deleted && event !== 'deleted')) return
    }
    for (const entry of targets) {
      if (subscriptions().includes(entry) && !viewedOn.has(entry.id)) void sendPush(entry, payload)
    }
  }, pushAckDelay)
}

// Copy the array of references once per batch. Only touched messages get
// new objects, and a failed write cannot advance the committed cursor.
function historyDraft() {
  return { seq: db.seq, messages: db.messages.slice() }
}

function updateMessage(draft, index, fields) {
  const updated = { ...draft.messages[index], ...fields, seq: ++draft.seq }
  draft.messages[index] = updated
  return updated
}

/** Представление сообщения для конкретного участника (учёт «удалить у меня»). */
function view(msg, me) {
  if (msg.hiddenFor?.includes(me.id)) return { id: msg.id, seq: msg.seq, hidden: true }
  const { hiddenFor: _hiddenFor, ...rest } = msg
  return rest
}

// ——— Уборка файлов и автокопии ———
// Файл нужен, пока на него ссылается живое сообщение (не удалённое и видимое хотя бы одному),
// воспоминание, профиль, письмо подарка или блок «Наше».
function mediaUses() {
  const uses = new Map()
  const add = (id, where) => { if (id) uses.set(id, [...(uses.get(id) ?? []), where]) }
  const everyone = config.members.map((m) => m.id)
  for (const m of db.messages) {
    if (!m.mediaId || m.deleted || everyone.every((id) => m.hiddenFor?.includes(id))) continue
    add(m.mediaId, { type: 'message', id: m.id, kind: m.kind, author: m.author, at: m.createdAt, name: m.kind === 'file' ? m.text : undefined })
  }
  for (const memory of db.memories ?? []) for (const id of new Set([memory.mediaId, ...(memory.mediaIds ?? [])])) add(id, { type: 'memory', id: memory.id, author: memory.author, at: memory.createdAt })
  for (const [member, profile] of Object.entries(db.profiles ?? {})) add(profile.avatarMediaId, { type: 'avatar', author: member })
  for (const id of new Set(winterMedia(db.winter))) add(id, { type: 'winter' })
  add(db.gift?.photoMediaId, { type: 'gift' })
  for (const box of db.boxes ?? []) add(box.mediaId, { type: 'box', id: box.id, author: box.author, at: box.createdAt })
  return uses
}

// Commit removal of all references before touching the physical files.
// If cleanup fails, the unreferenced entry stays eligible for the next sweep.
async function dropMediaFiles(ids) {
  const media = { ...db.media }
  let removed = 0
  for (const id of ids) {
    const item = media[id]
    if (!item) continue
    try {
      if (hosted) await hosted.deleteMedia(item.file)
      else if (existsSync(join(MEDIA, item.file))) unlinkSync(join(MEDIA, item.file))
    } catch (error) {
      console.error('Не удалось удалить файл', error?.message)
      continue
    }
    forgetPreview(id)
    delete media[id]
    removed++
  }
  if (removed) {
    // Deletion of references is already committed. A failed metadata cleanup
    // must not report that the user's change failed or suppress its events.
    await save({ media }).catch(() => console.error('Уборку записей файлов нужно повторить'))
  }
  return removed
}

// Файлы без ссылок старше суток удаляются: сутки — запас для отправки, которая ждёт сети.
const ORPHAN_AFTER = 24 * 3600_000
async function pruneMedia() {
  const uses = mediaUses()
  const now = Date.now()
  const orphans = Object.entries(db.media).filter(([id, m]) => !uses.has(id) && now - (m.createdAt ?? 0) > ORPHAN_AFTER).map(([id]) => id)
  return orphans.length ? dropMediaFiles(orphans) : 0
}

// Раз в две недели сервер сам сохраняет снимок данных (без файлов) рядом с медиа и хранит четыре последних.
const AUTO_BACKUP_EVERY = 14 * 24 * 3600_000
async function autoBackup(force = false) {
  if (!force && Date.now() - (db.autoBackupAt ?? 0) < AUTO_BACKUP_EVERY) return
  const { keys: _keys, push: _push, autoBackups: _list, ...data } = db
  const name = `backup-${new Date().toISOString().slice(0, 10)}-${randomBytes(3).toString('hex')}.json`
  const bytes = Buffer.from(JSON.stringify({ exportedAt: Date.now(), members: config.members.map(publicMember), ...data }))
  if (hosted) await hosted.putMedia('backups/' + name, 'application/json', bytes)
  else {
    mkdirSync(join(DATA, 'backups'), { recursive: true })
    writeFileSync(join(DATA, 'backups', name), bytes)
  }
  const list = [...(db.autoBackups ?? []), { name, at: Date.now(), size: bytes.length }]
  try {
    await save({ autoBackups: list.slice(-4), autoBackupAt: Date.now() })
  } catch (error) {
    // A remote save might have committed without a reply. Keep that copy.
    if (!hosted) await unlink(join(DATA, 'backups', name)).catch(() => undefined)
    throw error
  }
  for (const old of list.slice(0, -4)) {
    try {
      if (hosted) await hosted.deleteMedia('backups/' + old.name)
      else if (existsSync(join(DATA, 'backups', old.name))) unlinkSync(join(DATA, 'backups', old.name))
    } catch { /* старый снимок уберём в следующий раз */ }
  }
}

function housekeeping() {
  queue = queue.then(async () => {
    if (refreshNeeded) {
      db = await hosted.load()
      refreshNeeded = false
    }
    await pruneMedia()
    await autoBackup()
  }).catch((error) => console.error('Уборка не удалась', error?.message))
}
setTimeout(housekeeping, 60_000)
setInterval(housekeeping, 6 * 3600_000)

// ——— HTTP ———
function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}
async function readJson(req, limit = 64 * 1024) {
  let size = 0
  const chunks = []
  for await (const c of req) {
    size += c.length
    if (size > limit) throw Object.assign(new Error('too large'), { status: 413 })
    chunks.push(c)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  } catch {
    throw Object.assign(new Error('bad json'), { status: 400 })
  }
}

const sockets = new Set()
function broadcast(event, msg) {
  for (const ws of sockets) {
    if (ws.readyState !== 1) continue
    ws.send(JSON.stringify(msg ? { type: event, message: view(msg, ws.member) } : event))
  }
}

// Keep legacy clients on individual updates. Filter before encoding because
// "delete for me" can give two recipients different views of the same read.
const maxReadItems = 128
const maxReadBytes = 64 * 1024
function broadcastReads(changed) {
  if (!changed.length) return
  const prefix = '{"type":"read-batch","messages":['
  const suffix = ']}'
  const budget = maxReadBytes - prefix.length - suffix.length
  for (const ws of sockets) {
    if (ws.readyState !== 1) continue
    const parts = []
    let bytes = 0
    const flush = () => {
      if (!parts.length) return
      ws.send(prefix + parts.join(',') + suffix)
      parts.length = 0
      bytes = 0
    }
    for (const msg of changed) {
      const message = view(msg, ws.member)
      if (!ws.readBatch || changed.length === 1) {
        ws.send(JSON.stringify({ type: 'update', message }))
        continue
      }
      const part = JSON.stringify(message)
      const size = Buffer.byteLength(part)
      if (parts.length >= maxReadItems || bytes + size + parts.length > budget) flush()
      if (size > budget) {
        ws.send(JSON.stringify({ type: 'update', message }))
        continue
      }
      parts.push(part)
      bytes += size
    }
    flush()
  }
}

const routes = []
const route = (method, pattern, handler) => routes.push({ method, pattern, handler })

// Личные закладки не изменяют сообщение, общий курсор истории и уведомления.
const favoritesOf = memberId => db.favorites?.[memberId] ?? { revision: 0, ids: [] }
function pushFavorites(memberId) {
  const event = JSON.stringify({ type: 'favorites', favorites: favoritesOf(memberId) })
  for (const ws of sockets) {
    if (ws.readyState === 1 && ws.member.id === memberId) ws.send(event)
  }
}

route('POST', /^\/api\/session$/, async (req, res, me) => {
  send(res, 200, { me: publicMember(me), partner: publicMember(partnerOf(me)), moods: db.moods ?? {}, admin: isOwner(me), paused: Boolean(db.paused), favorites: favoritesOf(me.id) })
})

// ——— Подарок: обращение и письмо хранятся только в базе, не в Git ———
const GIFT_LIMITS = { title: 80, lead: 300, signature: 80, paragraph: 2000, paragraphs: 12 }
route('GET', /^\/api\/gift$/, async (req, res) => send(res, 200, { gift: db.gift ?? null }))

// ——— Общие блоки: даты со счётчиком, фразы, общее фото ———
const BOX_KINDS = new Set(['date', 'phrase', 'photo'])
route('POST', /^\/api\/boxes$/, async (req, res, me) => {
  const body = await readJson(req, 8192)
  if (!BOX_KINDS.has(body.kind)) return send(res, 400, { error: 'Неизвестный блок' })
  const existing = typeof body.id === 'string' ? (db.boxes ?? []).find((b) => b.id === body.id) : undefined
  if (body.id && !existing) return send(res, 404, { error: 'Блок не найден' })
  let mediaId = existing?.mediaId
  if (body.mediaId !== undefined) {
    const media = typeof body.mediaId === 'string' && db.media[body.mediaId]
    if (body.mediaId !== null && (!media || !media.type.startsWith('image/') || (media.owner !== me.id && body.mediaId !== existing?.mediaId))) {
      return send(res, 400, { error: 'Фото не найдено' })
    }
    mediaId = body.mediaId ?? undefined
  }
  const box = {
    id: existing?.id ?? randomUUID(),
    kind: body.kind,
    title: clean(body.title, 80),
    text: clean(body.text, 600),
    date: isoDate(body.date) ?? undefined,
    mediaId,
    featured: body.featured === true,
    author: existing?.author ?? me.id,
    createdAt: existing?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  }
  if (box.kind === 'date' && !box.date) return send(res, 400, { error: 'Выбери дату' })
  if (box.kind === 'phrase' && !box.text) return send(res, 400, { error: 'Напиши фразу' })
  if (box.kind === 'photo' && !box.mediaId) return send(res, 400, { error: 'Добавь фото' })
  let boxes = (db.boxes ?? []).filter((b) => b.id !== box.id)
  // На главном показывается одна дата и одна фраза: новая отметка снимает прежнюю.
  if (box.featured) boxes = boxes.map((b) => (b.kind === box.kind && b.featured ? { ...b, featured: false } : b))
  await save({ boxes: [...boxes, box].slice(-60) })
  pushShared()
  send(res, 200, { box })
  notifyPartner(me, box.kind === 'date' ? 'date' : box.kind === 'photo' ? 'photo-shared' : 'phrase', 'memory')
})
route('DELETE', /^\/api\/boxes\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  if (!(db.boxes ?? []).some((b) => b.id === id)) return send(res, 404, { error: 'Не найдено' })
  await save({ boxes: db.boxes.filter((b) => b.id !== id) })
  notifyPartner(me, 'box-removed', 'memory')
  pushShared()
  send(res, 200, { ok: true })
})

// ——— Админ-панель владельца ———
const adminRoute = (method, pattern, handler) => route(method, pattern, async (req, res, me, ...rest) => {
  if (!isOwner(me)) return send(res, 403, { error: 'Только для владельца' })
  return handler(req, res, me, ...rest)
})

route('GET', /^\/api\/winter$/, async (req, res) => {
  const now = Date.now()
  const g = db.winter
  if (!available(g, now)) return send(res, 200, { gift: null, checkAfter: g?.scheduled ? g.openAt - now : undefined })
  if (!g.stats) await save({ winter: { ...g, stats: yearStats(db, g.offset, now) } })
  const gift = winterView(db.winter, now)
  send(res, 200, { gift, checkAfter: gift.wishesAt ? gift.wishesAt - now : undefined })
})

adminRoute('GET', /^\/api\/admin\/winter$/, async (req, res) => {
  const { reply: _reply, ...draft } = db.winter ?? {}
  if (draft.wishesAt > Date.now()) draft.wish = ''
  send(res, 200, { draft, locked: available(db.winter), stats: draft.stats ?? yearStats(db, draft.offset) })
})

adminRoute('PUT', /^\/api\/admin\/winter$/, async (req, res, me) => {
  const body = await readJson(req, 100 * 1024)
  if (available(db.winter)) return send(res, 409, { error: 'Подарок уже вручён' })
  if (body?.revision !== (db.winter?.revision ?? 0)) return send(res, 409, { error: 'Черновик изменился. Открой редактор заново' })
  let draft
  try { draft = winterDraft(body, db.media, me.id) }
  catch (error) { return send(res, 400, { error: error.message }) }
  const winter = { ...draft, revision: body.revision + 1 }
  await save({ winter })
  send(res, 200, { draft: winter, locked: false, stats: yearStats(db, winter.offset) })
})

// A shared-screen showing stays private until the owner explicitly archives it.
adminRoute('POST', /^\/api\/admin\/winter\/present$/, async (req, res) => {
  const { revision, reply, defer = false } = await readJson(req, 4096)
  const g = db.winter
  if (!g || g.revision !== revision || g.scheduled)
    return send(res, 409, { error: 'Черновик изменился или вручение уже назначено. Открой мастерскую заново.' })
  if (!g.album.length || !g.notes.length || !g.letter || !g.wish)
    return send(res, 400, { error: 'Добавь кадр, записку, письмо и желание' })
  if (reply != null && (typeof reply !== 'string' || !reply.trim() || reply.length > 500))
    return send(res, 400, { error: 'Проверь второе желание' })
  if (typeof defer !== 'boolean' || (defer && !reply)) return send(res, 400, { error: 'Проверь срок открытия желаний' })
  const now = Date.now()
  const winter = { ...g, together: true, scheduled: true, openAt: now,
    wishesAt: defer ? oneYearLater(now, g.offset) : undefined,
    stats: yearStats(db, g.offset), reply: reply?.trim(), revision: revision + 1 }
  await save({ winter })
  broadcast({ type: 'winter-wishes' })
  send(res, 200, { ok: true })
})

route('POST', /^\/api\/winter\/wish$/, async (req, res, me) => {
  const { wish, defer = false } = await readJson(req, 4096)
  const g = db.winter
  if (isOwner(me) || !available(g)) return send(res, 403, { error: 'Желание пока недоступно' })
  if (typeof wish !== 'string' || !wish.trim() || wish.length > 500) return send(res, 400, { error: 'Напиши желание' })
  if (typeof defer !== 'boolean') return send(res, 400, { error: 'Проверь срок открытия желаний' })
  if (g.reply && (g.reply !== wish.trim() || !!g.wishesAt !== defer)) return send(res, 409, { error: 'Желание уже загадано' })
  if (!g.reply) {
    await save({ winter: { ...g, reply: wish.trim(), wishesAt: defer ? oneYearLater(Date.now(), g.offset) : undefined } })
    broadcast({ type: 'winter-wishes' })
  }
  const { wishes, wishesAt } = winterView(db.winter)
  send(res, 200, { wishes, wishesAt })
})

adminRoute('PUT', /^\/api\/admin\/gift$/, async (req, res, me) => {
  const body = await readJson(req, 32 * 1024)
  const letter = (Array.isArray(body.letter) ? body.letter : [])
    .map((p) => clean(p, GIFT_LIMITS.paragraph)).filter(Boolean).slice(0, GIFT_LIMITS.paragraphs)
  let photoMediaId
  if (body.photoMediaId) {
    const media = db.media[body.photoMediaId]
    if (!media || media.owner !== me.id || !media.type.startsWith('image/')) return send(res, 400, { error: 'Фото не найдено' })
    photoMediaId = body.photoMediaId
  }
  const gift = {
    title: clean(body.title, GIFT_LIMITS.title),
    lead: clean(body.lead, GIFT_LIMITS.lead),
    letter,
    signature: clean(body.signature, GIFT_LIMITS.signature),
    photoMediaId,
    updatedAt: Date.now(),
  }
  await save({ gift })
  send(res, 200, { gift })
})

// Сброс: подарок снова показывает письмо по умолчанию из приложения.
adminRoute('DELETE', /^\/api\/admin\/gift$/, async (req, res) => {
  await save({ gift: null })
  send(res, 200, { gift: null })
})

adminRoute('GET', /^\/api\/admin\/status$/, async (req, res) => {
  const media = Object.values(db.media ?? {})
  send(res, 200, {
    paused: Boolean(db.paused),
    messages: db.messages.filter((m) => !m.deleted).length,
    memories: (db.memories ?? []).length,
    media: media.length,
    mediaBytes: media.reduce((sum, m) => {
      if (Number.isFinite(m.size)) return sum + m.size
      try { return sum + (hosted ? 0 : statSync(join(MEDIA, m.file)).size) } catch { return sum }
    }, 0),
    lastBackupAt: db.lastBackupAt ?? null,
    autoBackupAt: db.autoBackupAt ?? null,
    autoBackups: (db.autoBackups ?? []).length,
    storage: hosted ? 'supabase' : 'disk',
  })
})

adminRoute('PUT', /^\/api\/admin\/pause$/, async (req, res) => {
  const body = await readJson(req, 256)
  await save({ paused: body.paused === true })
  broadcast({ type: 'paused', on: db.paused })
  // Партнёр на паузе отключается: его приложение покажет спокойный экран и будет ждать.
  if (db.paused) for (const ws of sockets) if (!isOwner(ws.member)) ws.close(4423, 'paused')
  send(res, 200, { paused: db.paused })
})

// Новая личная ссылка: старая сразу перестаёт работать на всех устройствах.
adminRoute('POST', /^\/api\/admin\/link$/, async (req, res, me) => {
  const body = await readJson(req, 256)
  const target = body.who === 'me' ? me : partnerOf(me)
  const key = randomBytes(24).toString('base64url')
  await save({ keys: { ...db.keys, [target.id]: createHash('sha256').update(key).digest('hex') } })
  for (const ws of sockets) if (ws.member.id === target.id) ws.close(4401, 'revoked')
  send(res, 200, { key, who: target.id === me.id ? 'me' : 'partner' })
})

// Самые тяжёлые файлы: где используются и сколько весят. Размер старых файлов узнаём один раз.
adminRoute('GET', /^\/api\/admin\/files$/, async (req, res) => {
  const uses = mediaUses()
  let updated
  for (const [id, media] of Object.entries(db.media)) {
    if (Number.isFinite(media.size)) continue
    let bytes
    try {
      if (hosted) {
        const { size, stream } = await hosted.getMedia(media.file)
        stream.destroy()
        bytes = Number(size) || 0
      } else bytes = statSync(join(MEDIA, media.file)).size
    } catch { continue }
    updated ??= { ...db.media }
    updated[id] = { ...media, size: bytes }
  }
  if (updated) await save({ media: updated })
  const files = Object.entries(db.media)
    .map(([id, m]) => ({ id, type: m.type, size: m.size ?? 0, owner: m.owner, createdAt: m.createdAt ?? null, uses: uses.get(id) ?? [] }))
    .sort((a, b) => b.size - a.size)
    .slice(0, 60)
  send(res, 200, { files })
})

// Удаление файла, чтобы освободить место. Сообщение остаётся в переписке с пометкой, что файл удалён.
adminRoute('DELETE', /^\/api\/admin\/files\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  if (winterMedia(db.winter).includes(id)) return send(res, 409, { error: 'Этот файл нужен новогоднему подарку' })
  if (!db.media[id]) return send(res, 404, { error: 'Файл не найден' })
  const draft = historyDraft()
  const changed = []
  db.messages.forEach((m, index) => {
    if (m.mediaId === id) changed.push(updateMessage(draft, index, { mediaId: undefined, mediaRemoved: true }))
  })
  draft.memories = (db.memories ?? []).flatMap((memory) => {
    const ids = [...new Set([memory.mediaId, ...(memory.mediaIds ?? [])])].filter((x) => x && x !== id)
    if (!ids.length && !memory.text) return []
    return [{ ...memory, mediaId: ids[0], mediaIds: ids.length > 1 ? ids : undefined }]
  })
  draft.boxes = (db.boxes ?? []).filter((box) => box.mediaId !== id)
  for (const [key, profile] of Object.entries(db.profiles ?? {})) {
    if (profile.avatarMediaId !== id) continue
    draft.profiles ??= { ...db.profiles }
    draft.profiles[key] = { ...profile, avatarMediaId: null }
  }
  if (db.gift?.photoMediaId === id) draft.gift = { ...db.gift, photoMediaId: undefined }
  await save(draft)
  for (const m of changed) broadcast('update', m)
  await dropMediaFiles([id])
  pushShared()
  for (const member of config.members) broadcast({ type: 'profile', member: publicMember(member) })
  send(res, 200, { ok: true })
})

// Снимок данных сейчас, вне расписания.
adminRoute('POST', /^\/api\/admin\/snapshot$/, async (req, res) => {
  await autoBackup(true)
  send(res, 200, { autoBackupAt: db.autoBackupAt })
})

// Резервная копия: одноразовый токен на 5 минут, затем обычная загрузка ZIP-архива браузером.
const backupTokens = new Map()
adminRoute('POST', /^\/api\/admin\/backup$/, async (req, res, me) => {
  const token = randomBytes(24).toString('base64url')
  backupTokens.set(token, { member: me.id, until: Date.now() + 5 * 60_000 })
  send(res, 200, { url: `/backup/${token}` })
})

route('POST', /^\/api\/profile$/, async (req, res, me) => {
  const body = await readJson(req, 1024)
  const patch = {}
  if (body?.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ').slice(0, 32) : ''
    if (!name) return send(res, 400, { error: 'Имя не может быть пустым' })
    patch.name = name
  }
  if (!Object.keys(patch).length) return send(res, 400, { error: 'Нечего сохранять' })
  const changed = patch.name !== publicMember(me).name
  await save({ profiles: { ...db.profiles, [me.id]: { ...db.profiles?.[me.id], ...patch } } })
  broadcast({ type: 'profile', member: publicMember(me) })
  if (changed) notifyPartner(me, 'profile', 'home')
  send(res, 200, { member: publicMember(me) })
})

route('PUT', /^\/api\/profile\/photo$/, async (req, res, me) => {
  const { mediaId } = await readJson(req, 1024)
  const media = typeof mediaId === 'string' && db.media[mediaId]
  if (mediaId !== null && (!media || media.owner !== me.id || !media.type.startsWith('image/'))) {
    return send(res, 400, { error: 'Фото профиля не найдено' })
  }
  const changed = publicMember(me).avatarMediaId !== mediaId
  await save({ profiles: { ...db.profiles, [me.id]: { ...db.profiles?.[me.id], avatarMediaId: mediaId } } })
  const member = publicMember(me)
  broadcast({ type: 'profile', member })
  if (changed) notifyPartner(me, mediaId ? 'avatar' : 'avatar-removed', 'home')
  send(res, 200, { member })
})

// ——— Общие «Память» и «Планы» ———
// Небольшие списки: при любом изменении обоим уходит свежая копия.
// Derive the order from stored files, including after an attachment is removed.
function withMemoryKinds(memory) {
  const ids = memory.mediaIds ?? (memory.mediaId ? [memory.mediaId] : [])
  const mediaKinds = ids.map(id => {
    const type = db.media[id]?.type ?? ''
    return type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'photo'
  })
  return mediaKinds.some(kind => kind !== 'photo') ? { ...memory, mediaKinds } : memory
}
const shared = () => ({ memories: (db.memories ?? []).map(withMemoryKinds), plans: db.plans ?? [], meetingDate: db.meetingDate ?? null, boxes: db.boxes ?? [] })
const pushShared = () => broadcast({ type: 'shared', ...shared() })
const isoDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

route('GET', /^\/api\/shared$/, async (req, res) => send(res, 200, shared()))

function validCalendarDate(date) {
  const time = isoDate(date) && Date.parse(date + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}

route('POST', /^\/api\/memories$/, saveMemory)
route('PATCH', /^\/api\/memories\/([\w-]+)$/, saveMemory)

async function saveMemory(req, res, me, url, [id]) {
  const body = await readJson(req, 8192)
  const opId = String(body.opId ?? '')
  if (!/^[\w-]{8,64}$/.test(opId)) return send(res, 400, { error: 'Нужен идентификатор операции' })
  const memories = db.memories ?? []
  const current = id && memories.find(m => m.id === id)
  if (id && !current) return send(res, 404, { error: 'Воспоминание уже удалено' })
  const existing = current
    ? current.lastEdit === opId && current.editor === me.id && current
    : memories.find(m => m.opId === opId && m.author === me.id)
  if (existing) return send(res, 200, { memory: withMemoryKinds(existing) })
  if (current && body.revision !== (current.revision ?? 0)) {
    return send(res, 409, { error: 'Воспоминание уже изменилось. Открой его заново.' })
  }

  const date = body.date ?? current?.date ?? new Date().toISOString().slice(0, 10)
  const endDate = body.endDate === undefined ? current?.endDate : body.endDate
  if (!validCalendarDate(date) || (endDate != null && (!validCalendarDate(endDate) || endDate < date))) {
    return send(res, 400, { error: 'Проверь даты воспоминания' })
  }

  // Дополняем альбом только новыми файлами. Уже сохранённые берём с сервера.
  const previous = current?.mediaIds ?? (current?.mediaId ? [current.mediaId] : [])
  const requested = [...new Set([...(Array.isArray(body.mediaIds) ? body.mediaIds : []), ...(body.mediaId ? [body.mediaId] : [])])]
  const ordered = [...new Set([...previous, ...requested])]
  if (ordered.length > 10) return send(res, 400, { error: 'Не больше 10 вложений' })
  for (const mediaId of requested) {
    const media = typeof mediaId === 'string' && db.media[mediaId]
    const fromChat = db.messages.some(m => m.mediaId === mediaId && !m.deleted && !m.hiddenFor?.includes(me.id))
    if (!media || !/^(image|video|audio)\//.test(media.type) || (media.owner !== me.id && !fromChat)) return send(res, 400, { error: 'Вложение недоступно' })
  }
  const text = clean(body.text ?? current?.text, 1000)
  if (!ordered.length && !text) return send(res, 400, { error: 'Добавь файл или пару слов' })
  const memory = {
    ...(current ? { ...current, lastEdit: opId, editor: me.id, revision: (current.revision ?? 0) + 1 } : {
      id: randomUUID(), opId, author: me.id, createdAt: Date.now(),
      messageId: typeof body.messageId === 'string' ? body.messageId.slice(0, 64) : undefined,
    }),
    mediaId: ordered[0], mediaIds: ordered.length > 1 ? ordered : undefined,
    text, date, endDate: endDate && endDate !== date ? endDate : undefined,
  }
  await save({ memories: current ? memories.map(m => m.id === id ? memory : m) : [...memories, memory] })
  pushShared()
  send(res, 200, { memory: withMemoryKinds(memory) })
  notifyPartner(me, current ? 'memory-edited' : 'memory', 'memory')
}

route('DELETE', /^\/api\/memories\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  if (!(db.memories ?? []).some((m) => m.id === id)) return send(res, 404, { error: 'Не найдено' })
  await save({ memories: db.memories.filter((m) => m.id !== id) })
  notifyPartner(me, 'memory-removed', 'memory')
  pushShared()
  send(res, 200, { ok: true })
})

// Одна общая дата встречи, независимая от планов и даты начала отношений.
route('PUT', /^\/api\/meeting$/, async (req, res, me) => {
  const date = (await readJson(req, 256))?.date
  if (date !== null && !validCalendarDate(date)) return send(res, 400, { error: 'Выбери дату встречи' })
  const changed = (db.meetingDate ?? null) !== date
  await save({ meetingDate: date })
  if (changed) notifyPartner(me, date ? 'meeting' : 'meeting-removed', 'plans')
  pushShared()
  send(res, 200, { meetingDate: date })
})

route('POST', /^\/api\/plans$/, async (req, res, me) => {
  const body = await readJson(req, 4096)
  const title = clean(body.title, 80)
  const date = isoDate(body.date)
  if (!title || !date) return send(res, 400, { error: 'Нужны название и дата' })
  const plan = { id: randomUUID(), author: me.id, title, date, note: clean(body.note, 400), createdAt: Date.now() }
  await save({ plans: [...(db.plans ?? []), plan] })
  pushShared()
  send(res, 200, { plan })
  notifyPartner(me, 'plan', 'plans')
})

route('PATCH', /^\/api\/plans\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  const plan = (db.plans ?? []).find((p) => p.id === id)
  if (!plan) return send(res, 404, { error: 'Не найдено' })
  const body = await readJson(req, 4096)
  const title = clean(body.title, 80)
  const date = isoDate(body.date)
  if (!title || !date) return send(res, 400, { error: 'Нужны название и дата' })
  await save({ plans: db.plans.map((p) => (p.id === id ? { ...p, title, date, note: clean(body.note, 400), editedAt: Date.now() } : p)) })
  if (plan.title !== title || plan.date !== date || plan.note !== clean(body.note, 400)) notifyPartner(me, 'plan-edited', 'plans')
  pushShared()
  send(res, 200, { ok: true })
})

route('DELETE', /^\/api\/plans\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  if (!(db.plans ?? []).some((p) => p.id === id)) return send(res, 404, { error: 'Не найдено' })
  await save({ plans: db.plans.filter((p) => p.id !== id) })
  notifyPartner(me, 'plan-removed', 'plans')
  pushShared()
  send(res, 200, { ok: true })
})

// Настроение участника: одно на профиль, видно обоим. null убирает его.
route('POST', /^\/api\/mood$/, async (req, res, me) => {
  const body = await readJson(req, 1024)
  const id = body?.id ?? null
  if (id !== null && !MOOD_IDS.has(id)) return send(res, 400, { error: 'Такого настроения нет' })
  const mood = id ? { id, at: Date.now() } : null
  const changed = (db.moods?.[me.id]?.id ?? null) !== id
  const moods = { ...db.moods }
  if (mood) moods[me.id] = mood
  else delete moods[me.id]
  await save({ moods })
  broadcast({ type: 'mood', from: me.id, mood })
  if (changed) notifyPartner(me, id ? 'mood' : 'mood-removed', 'home')
  send(res, 200, { mood })
})

route('GET', /^\/api\/push$/, async (req, res, me) => {
  const ids = subscriptions().filter(entry => entry.owner === me.id).map(entry => entry.id)
  send(res, 200, { publicKey: push?.publicKey ?? null, ids })
})

route('PUT', /^\/api\/push$/, async (req, res, me) => {
  if (!push) return send(res, 503, { error: 'Уведомления пока недоступны на этом стенде' })
  const subscription = readSubscription(await readJson(req, 4096))
  if (!subscription) return send(res, 400, { error: 'Браузер выдал неподдерживаемую подписку' })
  const id = subscriptionId(subscription.endpoint)
  const others = subscriptions().filter(entry => entry.id !== id)
  if (others.filter(entry => entry.owner === me.id).length >= 8) {
    return send(res, 409, { error: 'Достигнут лимит устройств для уведомлений' })
  }
  await save({ push: [...others, { id, owner: me.id, subscription }] })
  send(res, 200, { id })
})

route('DELETE', /^\/api\/push$/, async (req, res, me) => {
  const endpoint = pushEndpoint((await readJson(req, 4096))?.endpoint)
  if (!endpoint) return send(res, 400, { error: 'Подписка отсутствует' })
  const id = subscriptionId(endpoint)
  const previous = subscriptions()
  const push = previous.filter(entry => entry.id !== id || entry.owner !== me.id)
  if (push.length !== previous.length) await save({ push })
  send(res, 200, { ok: true })
})

route('POST', /^\/api\/push\/test$/, async (req, res, me) => {
  if (!push) return send(res, 503, { error: 'Уведомления пока недоступны на этом стенде' })
  const endpoint = pushEndpoint((await readJson(req, 4096))?.endpoint)
  const id = endpoint && subscriptionId(endpoint)
  const entry = subscriptions().find(item => item.id === id && item.owner === me.id)
  if (!entry) return send(res, 404, { error: 'Включи уведомления на этом устройстве' })
  if (Date.now() - (lastPushTest.get(me.id) ?? 0) < 15000) {
    return send(res, 429, { error: 'Подожди 15 секунд перед повторной проверкой' })
  }
  lastPushTest.set(me.id, Date.now())
  // The provider can take several seconds. Keep the chat queue available.
  void sendPush(entry, { test: true }).then(status => send(res, 200, { accepted: status >= 200 && status < 300, status }))
})

route('GET', /^\/api\/messages$/, async (req, res, me, url) => {
  const after = Number(url.searchParams.get('after') ?? 0)
  if (url.searchParams.get('pages') === '1') {
    // History is append-only. Edits and deletions replace records in place,
    // so an exclusive array offset stays stable even when their seq changes.
    const before = Number(url.searchParams.get('before') ?? db.messages.length)
    if (!Number.isSafeInteger(before) || before < 0 || before > db.messages.length ||
        !Number.isSafeInteger(after) || after < 0) {
      return send(res, 400, { error: 'Неверная граница истории' })
    }
    const limit = !after && !url.searchParams.has('before') ? 384 : 2048
    const rows = []
    let bytes = 128 // envelope
    let i = after === db.seq ? 0 : before
    while (i > 0) {
      const m = db.messages[i - 1]
      if (m.seq > after) {
        if (rows.length === limit) break
        const row = JSON.stringify(view(m, me))
        const size = Buffer.byteLength(row) + 1
        if (rows.length && bytes + size > 512 * 1024) break
        rows.push(row)
        bytes += size
      }
      i--
    }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(`{"seq":${db.seq},"before":${i},"messages":[${rows.reverse().join(',')}]}`)
    return
  }
  const items = db.messages.filter((m) => m.seq > after).map((m) => view(m, me))
  send(res, 200, { seq: db.seq, messages: items })
})

route('POST', /^\/api\/messages$/, async (req, res, me) => {
  const body = await readJson(req)
  const opId = String(body.opId ?? '')
  if (!/^[\w-]{8,64}$/.test(opId)) return send(res, 400, { error: 'Нужен идентификатор операции' })
  // Повтор той же операции возвращает уже сохранённое сообщение — без дубля.
  const existing = db.messages.find((m) => m.opId === opId && m.author === me.id)
  if (existing) return send(res, 200, { message: view(existing, me) })

  const kind = ['voice', 'file', 'photo', 'video', 'circle', 'gesture'].includes(body.kind) ? body.kind : 'text'
  const text = typeof body.text === 'string' ? body.text.slice(0, MAX_TEXT) : ''
  if (kind === 'text' && !text.trim()) return send(res, 400, { error: 'Пустое сообщение' })
  let media
  const letter = kind === 'gesture' && body.gesture === 'openwhen'
  if (letter && !text.trim() && !body.mediaId) return send(res, 400, { error: 'Добавь текст или голосовое' })
  const mediaPrefix = letter && body.mediaId ? 'audio/' : { file: 'application/octet-stream', voice: 'audio/', photo: 'image/', video: 'video/', circle: 'video/' }[kind]
  if (mediaPrefix) {
    media = db.media[body.mediaId]
    if (!media || media.owner !== me.id || !media.type.startsWith(mediaPrefix)) {
      return send(res, 400, { error: 'Файл не найден или не подходит к сообщению' })
    }
  }
  const replyTo = body.replyTo && db.messages.some((m) => m.id === body.replyTo) ? body.replyTo : undefined
  const msg = {
    id: randomUUID(),
    seq: db.seq + 1,
    opId,
    author: me.id,
    kind,
    text,
    mediaId: media ? body.mediaId : undefined,
    duration: Number.isFinite(body.duration) ? Math.min(Math.max(0, body.duration), 600) : undefined,
    wave: kind === 'voice' && typeof body.wave === 'string' && /^[0-9a-v]{1,64}$/.test(body.wave) ? body.wave : undefined,
    shape: typeof body.shape === 'string' ? body.shape.slice(0, 16) : undefined,
    gesture: typeof body.gesture === 'string' ? body.gesture.slice(0, 32) : undefined,
    topic: kind === 'gesture' && typeof body.topic === 'string' ? body.topic.trim().slice(0, 60) || undefined : undefined,
    replyTo,
    createdAt: Date.now(),
    reactions: {},
    readBy: [me.id],
  }
  await save({ seq: msg.seq, messages: db.messages.concat(msg) })
  broadcast('message', msg)
  send(res, 200, { message: view(msg, me) })
  notifyPartner(me, messageEvent(msg), 'chat', msg.id, true)
})

// Пересылаем внутри диалога. Содержимое и автор берутся только из видимых
// оригиналов. Вложения остаются на месте, у копии свои реакции и прочтения.
route('POST', /^\/api\/messages\/forward$/, async (req, res, me) => {
  const { ids, opId } = await readJson(req)
  if (!Array.isArray(ids) || !ids.length || typeof opId !== 'string' || !/^[\w-]{8,48}$/.test(opId))
    return send(res, 400, { error: 'Выбери сообщения' })
  const wanted = new Set(ids)
  const previous = db.messages.filter(m => m.author === me.id && m.opId?.startsWith(opId + ':'))
  if (previous.length) return send(res, 200, { messages: previous.map(m => view(m, me)) })
  const originals = db.messages.filter(m => wanted.has(m.id) && !m.deleted && !m.mediaRemoved && !m.hiddenFor?.includes(me.id))
  if (originals.length !== ids.length) return send(res, 409, { error: 'Сообщение уже недоступно' })
  const draft = historyDraft()
  const createdAt = Date.now()
  const messages = originals.map((m, i) => ({
    id: randomUUID(), seq: ++draft.seq, opId: opId + ':' + i, author: me.id,
    forwardedFrom: m.forwardedFrom ?? m.author, createdAt: createdAt + i,
    kind: m.kind === 'call' ? 'text' : m.kind, text: m.text, mediaId: m.mediaId,
    duration: m.duration, wave: m.wave, shape: m.shape, gesture: m.gesture, topic: m.topic,
    reactions: {}, readBy: [me.id],
  }))
  draft.messages.push(...messages)
  await save(draft)
  for (const msg of messages) broadcast('message', msg)
  send(res, 200, { messages })
  notifyPartner(me, messages.length > 1 ? 'forward-many' : 'forward', 'chat', messages.at(-1).id, true)
})

function findMessageIndex(id, res) {
  const index = db.messages.findIndex((x) => x.id === id)
  if (index < 0) send(res, 404, { error: 'Сообщение не найдено' })
  return index
}

route('PATCH', /^\/api\/messages\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  const index = findMessageIndex(id, res)
  if (index < 0) return
  const m = db.messages[index]
  const editable = m.kind === 'text' || (m.kind === 'photo' && m.text)
  if (m.author !== me.id || !editable || m.deleted || m.forwardedFrom) return send(res, 403, { error: 'Изменять можно только свои сообщения' })
  const body = await readJson(req)
  const text = typeof body.text === 'string' ? body.text.slice(0, MAX_TEXT) : ''
  if (!text.trim()) return send(res, 400, { error: 'Пустое сообщение' })
  const draft = historyDraft()
  const edited = updateMessage(draft, index, { text, editedAt: Date.now() })
  await save(draft)
  broadcast('update', edited)
  if (m.text !== text) notifyPartner(me, 'edited', 'chat', id)
  send(res, 200, { message: view(edited, me) })
})

route('PUT', /^\/api\/messages\/([\w-]+)\/favorite$/, async (req, res, me, url, [id]) => {
  const { saved } = await readJson(req, 256)
  if (typeof saved !== 'boolean') return send(res, 400, { error: 'Укажи состояние закладки' })
  const m = db.messages.find(item => item.id === id)
  if (!m || m.deleted || m.hiddenFor?.includes(me.id)) return send(res, 404, { error: 'Сообщение недоступно' })
  const { ids, revision } = favoritesOf(me.id)
  if (ids.includes(id) !== saved) {
    const updated = { revision: revision + 1, ids: saved ? [id, ...ids] : ids.filter(value => value !== id) }
    await save({ favorites: { ...db.favorites, [me.id]: updated } })
    pushFavorites(me.id)
  }
  send(res, 200, favoritesOf(me.id))
})

route('DELETE', /^\/api\/messages\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  const index = findMessageIndex(id, res)
  if (index < 0) return
  const m = db.messages[index]
  const both = url.searchParams.get('scope') === 'all'
  if (both && m.author !== me.id) return send(res, 403, { error: 'Удалить у обоих можно только своё сообщение' })
  const draft = historyDraft()
  const deleted = updateMessage(draft, index, both
    ? { deleted: true, text: '', mediaId: undefined, reactions: {}, pinned: false }
    : { hiddenFor: [...new Set([...(m.hiddenFor ?? []), me.id])] })
  const changed = []
  for (const member of both ? config.members : [me]) {
    const { ids, revision } = favoritesOf(member.id)
    if (!ids.includes(id)) continue
    draft.favorites ??= { ...db.favorites }
    draft.favorites[member.id] = { revision: revision + 1, ids: ids.filter(value => value !== id) }
    changed.push(member.id)
  }
  await save(draft)
  broadcast('update', deleted)
  changed.forEach(pushFavorites)
  if (both && !m.deleted) notifyPartner(me, 'deleted', 'chat', id)
  if (m.mediaId && !mediaUses().has(m.mediaId)) await dropMediaFiles([m.mediaId])
  send(res, 200, { ok: true })
})

route('POST', /^\/api\/messages\/([\w-]+)\/react$/, async (req, res, me, url, [id]) => {
  const index = findMessageIndex(id, res)
  if (index < 0) return
  const m = db.messages[index]
  if (m.deleted) return send(res, 409, { error: 'Сообщение удалено' })
  const { emoji } = await readJson(req)
  if (typeof emoji !== 'string' || !emoji || emoji.length > 16 || /^[\w$]+$/.test(emoji)) return send(res, 400, { error: 'Неверная реакция' })
  // У каждого одна реакция на сообщение: та же снимается, другая заменяет прежнюю.
  const reactions = {}
  for (const [e, who] of Object.entries(m.reactions)) {
    const remaining = who.filter((x) => x !== me.id)
    if (remaining.length) reactions[e] = remaining
  }
  if (!m.reactions[emoji]?.includes(me.id)) reactions[emoji] = [...(reactions[emoji] ?? []), me.id]
  const draft = historyDraft()
  const reacted = updateMessage(draft, index, { reactions })
  await save(draft)
  broadcast('update', reacted)
  const removed = m.reactions[emoji]?.includes(me.id)
  const changed = Object.values(m.reactions).some(who => who.includes(me.id))
  notifyPartner(me, removed ? 'reaction-removed' : changed ? 'reaction-changed' : 'reaction-added', 'chat', id)
  send(res, 200, { message: view(reacted, me) })
})

// «Прослушано»: получатель включил голосовое. Отправитель видит сердечко вместо галочек.
route('POST', /^\/api\/messages\/([\w-]+)\/heard$/, async (req, res, me, url, [id]) => {
  const index = findMessageIndex(id, res)
  if (index < 0) return
  const m = db.messages[index]
  if (m.kind !== 'voice' || m.author === me.id) return send(res, 400, { error: 'Отметить можно только чужое голосовое' })
  if (m.heardBy?.includes(me.id)) return send(res, 200, { message: view(m, me) })
  const draft = historyDraft()
  const heard = updateMessage(draft, index, { heardBy: [...(m.heardBy ?? []), me.id] })
  await save(draft)
  broadcast('update', heard)
  send(res, 200, { message: view(heard, me) })
})

route('POST', /^\/api\/messages\/([\w-]+)\/pin$/, async (req, res, me, url, [id]) => {
  const index = findMessageIndex(id, res)
  if (index < 0) return
  const m = db.messages[index]
  if (m.deleted) return send(res, 409, { error: 'Сообщение удалено' })
  const draft = historyDraft()
  const changed = []
  if (!m.pinned) db.messages.forEach((other, i) => {
    if (other.pinned) changed.push(updateMessage(draft, i, { pinned: false }))
  })
  const target = updateMessage(draft, index, { pinned: !m.pinned })
  await save(draft)
  for (const other of changed) broadcast('update', other)
  broadcast('update', target)
  notifyPartner(me, target.pinned ? 'pinned' : 'unpinned', 'chat', id)
  send(res, 200, { message: view(target, me) })
})

route('POST', /^\/api\/read$/, async (req, res, me) => {
  const { upTo } = await readJson(req)
  let draft
  const changed = []
  db.messages.forEach((m, index) => {
    if (m.seq <= upTo && m.author !== me.id && !m.readBy.includes(me.id)) {
      draft ??= historyDraft()
      changed.push(updateMessage(draft, index, { readBy: [...m.readBy, me.id] }))
    }
  })
  if (draft) await save(draft)
  broadcastReads(changed)
  send(res, 200, { ok: true })
})

// Keep at most one upload body per participant in memory. An aborted or
// stalled upload must not own the state queue while waiting on either network.
const uploads = new Map()
function queueUpload(req, res, me) {
  const previous = uploads.get(me.id) ?? Promise.resolve()
  const task = previous.then(async () => {
    if (res.destroyed || authorize(req, res) !== me) return
    await receiveUpload(req, res, me)
  }).catch(() => {
    if (res.destroyed || res.headersSent) return
    send(res, hosted ? 503 : 500, { error: 'Не получилось загрузить файл. Попробуйте ещё раз.' })
  }).finally(() => {
    if (uploads.get(me.id) === task) uploads.delete(me.id)
  })
  uploads.set(me.id, task)
  return task
}

async function receiveUpload(req, res, me) {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim()
  if (!Object.hasOwn(MEDIA_TYPES, type)) return send(res, 415, { error: 'Этот формат не поддерживается' })
  const ext = MEDIA_TYPES[type]
  if (Number(req.headers['content-length']) > MAX_MEDIA) return send(res, 413, { error: 'Файл слишком большой' })
  const operation = req.headers['x-forever-operation']
  if (operation !== undefined && (typeof operation !== 'string' || !/^[\w-]{8,64}$/.test(operation))) {
    return send(res, 400, { error: 'Неверный идентификатор загрузки' })
  }
  let size = 0
  const chunks = []
  for await (const c of req) {
    size += c.length
    if (size > MAX_MEDIA) return send(res, 413, { error: 'Файл слишком большой' })
    chunks.push(c)
  }
  const bytes = Buffer.concat(chunks, size)
  chunks.length = 0
  if (!bytes.length) return send(res, 400, { error: 'Пустой файл' })
  if (type.startsWith('image/') && !isImage(type, bytes)) return send(res, 415, { error: 'Не удалось прочитать фото' })
  const digest = operation && sha(bytes).toString('hex')
  const id = operation ? sha(JSON.stringify([me.id, operation, type, digest])).toString('hex') : randomUUID()
  const file = id + ext

  // Both checks run against committed state, including key rotation, pause
  // and a possible reload after a hosted write conflict.
  function canStore() {
    if (authorize(req, res) !== me) return false
    if (!operation) return true
    const existing = Object.entries(db.media).find(([, media]) => media.owner === me.id && media.operation === operation)
    if (!existing) return true
    const [mediaId, media] = existing
    if (media.type === type && media.digest === digest) send(res, 200, { mediaId })
    else send(res, 409, { error: 'Файл этой попытки уже сохранён' })
    return false
  }

  if (!await withState(canStore)) return
  async function commit() {
    if (!canStore()) return
    const item = { type, owner: me.id, file, operation, digest, size, createdAt: Date.now() }
    await save({ media: { ...db.media, [id]: item } })
    send(res, 200, { mediaId: id })
    return true
  }

  let committed = false
  try {
    if (hosted) await hosted.putMedia(file, type, bytes)
    else await writeFile(join(MEDIA, file), bytes)
    committed = await withState(commit)
  } finally {
    // A hosted save can succeed but lose its response. Reload before removing
    // an unreferenced object. If its status is unknown, preserve it for retry.
    if (!committed && await withState(() => !db.media[id]).catch(() => false)) {
      try {
        if (hosted) await hosted.deleteMedia(file)
        else await unlink(join(MEDIA, file))
      } catch {
        console.error('Не удалось очистить незавершённую загрузку')
      }
    }
  }
}

function isImage(type, bytes) {
  if (type === 'image/jpeg') return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
}

route('GET', /^\/api\/media\/([\w-]+)$/, async (req, res, me, url, [id]) => {
  const m = db.media[id]
  const inChat = db.messages.some((msg) => msg.mediaId === id && !msg.deleted && !msg.hiddenFor?.includes(me.id))
  const inMemory = (db.memories ?? []).some((memory) => memory.mediaId === id || memory.mediaIds?.includes(id))
  const inProfile = Object.values(db.profiles ?? {}).some(profile => profile.avatarMediaId === id)
    || ((isOwner(me) || available(db.winter)) && winterMedia(db.winter).includes(id))
    || db.gift?.photoMediaId === id || (db.boxes ?? []).some((box) => box.mediaId === id)
  if (!m || !(inChat || inMemory || inProfile)) {
    return send(res, 404, { error: 'Файл не найден' })
  }
  const path = join(MEDIA, m.file)
  const read = () => hosted ? hosted.getMedia(m.file) : { size: statSync(path).size, stream: createReadStream(path) }
  if (url.searchParams.get('preview') === '1' && m.type === 'image/jpeg') {
    // Do not block messages or calls while the separate preview queue runs.
    void preview(id, read, () => !res.destroyed && db.media[id] === m).then(data => {
      if (res.destroyed) return
      if (!data || db.media[id] !== m) return send(res, 404, { error: 'Файл не найден' })
      res.writeHead(200, {
        'content-type': m.type, 'content-length': data.length,
        'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
      })
      res.end(data)
    }).catch(() => res.destroy())
    return
  }
  const media = await read()
  res.writeHead(200, {
    'content-type': m.type, ...(media.size == null ? {} : { 'content-length': media.size }),
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
  })
  // Release the request queue once the private download has started.
  void pipeline(media.stream, res).catch(() => res.destroy())
})

// ——— Статика (собранный клиент) ———
const STATIC_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' }
function serveStatic(req, res, pathname) {
  const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let file = join(DIST, safe)
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
    // A missing chunk must fail the download, not cache the SPA fallback as a script.
    if (pathname.startsWith('/assets/')) return send(res, 404, { error: 'Файл сборки недоступен' })
    file = join(DIST, 'index.html')
  }
  if (!existsSync(file)) return send(res, 503, { error: 'Клиент не собран: npm run build' })
  const immutable = file.includes(`${join(DIST, 'assets')}`) || file.includes(`${join(DIST, 'emoji')}`)
  res.writeHead(200, {
    'content-type': STATIC_TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  })
  createReadStream(file).pipe(res)
}

async function sendBackup(req, res, token) {
  const entry = backupTokens.get(token)
  backupTokens.delete(token)
  if (!entry || entry.until < Date.now()) return send(res, 404, { error: 'Ссылка на копию устарела. Создай новую в админ-панели.' })
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  res.writeHead(200, {
    'content-type': 'application/zip',
    'content-disposition': `attachment; filename="forever-backup-${stamp}.zip"`,
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  })
  const zip = createZip(res)
  try {
    // Ключи ссылок и адреса push-подписок в копию не попадают.
    const { keys: _keys, push: _push, favorites: _favorites, ...data } = db
    if (data.winter && !available(data.winter)) data.winter = { ...data.winter, reply: undefined }
    await zip.add('forever.json', Buffer.from(JSON.stringify({ exportedAt: Date.now(), members: config.members.map(publicMember), ...data }, null, 1)))
    for (const [id, media] of Object.entries(data.media ?? {})) {
      // Пропавший файл не ломает всю копию: его просто нет в архиве.
      if (!hosted && !existsSync(join(MEDIA, media.file))) continue
      const source = hosted ? await hosted.getMedia(media.file).catch(() => null) : { stream: createReadStream(join(MEDIA, media.file)) }
      if (source) await zip.add(`media/${id}${extname(media.file)}`, source.stream)
    }
    await zip.finish()
    const lastBackupAt = Date.now()
    void withState(() => save({ lastBackupAt })).catch(() => undefined)
  } catch (error) {
    console.error('Резервная копия не собралась', error?.message)
    res.destroy()
  }
}

function authorize(req, res, session = false) {
  const me = memberByKey(req.headers['x-forever-key'])
  if (!me) return send(res, 401, { error: 'Откройте свою личную ссылку ещё раз' })
  if (db.paused && !isOwner(me) && !session) return send(res, 423, { error: 'Forever отдыхает', paused: true })
  return me
}

async function refreshState() {
  if (!refreshNeeded) return
  db = await hosted.load()
  refreshNeeded = false
  for (const ws of sockets) ws.close(1012, 'refresh')
}

function serialize(action) {
  const result = queue.then(action)
  queue = result.catch(() => {})
  return result
}

function withState(action) {
  return serialize(async () => {
    await refreshState()
    return action()
  })
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local')
  if (url.pathname === '/health' && req.method === 'GET') return send(res, 200, { ok: true })
  // Legacy clients reload automatically if they discover a new version during
  // the 3.25 s intro. Let the intro finish so they show their manual button.
  if (url.pathname === '/app-build.json' && !url.searchParams.has('manual')) {
    const timer = setTimeout(() => serveStatic(req, res, url.pathname), 4500)
    res.once('close', () => clearTimeout(timer))
    return
  }
  if (url.pathname.startsWith('/backup/') && req.method === 'GET') return sendBackup(req, res, url.pathname.slice(8))
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname)
  const me = authorize(req, res, url.pathname === '/api/session')
  if (!me) return
  if (req.method === 'POST' && url.pathname === '/api/media') return queueUpload(req, res, me)
  for (const r of routes) {
    const m = req.method === r.method && url.pathname.match(r.pattern)
    if (!m) continue
    const handle = async () => {
      try {
        await refreshState()
        await r.handler(req, res, me, url, m.slice(1))
      } catch (error) {
        console.error(req.method, r.pattern.source, error.status ?? (hosted ? 503 : 500))
        if (res.headersSent) return res.destroy()
        send(res, error.status ?? (hosted ? 503 : 500), { error: 'Не получилось. Попробуйте ещё раз.' })
      }
    }
    // The first winter read persists the final annual totals.
    if (!hosted && req.method === 'GET' && url.pathname !== '/api/winter') return handle()
    return serialize(handle)
  }
  send(res, 404, { error: 'Не найдено' })
})

function recordCall(call, attempts = 3) {
  queue = queue.then(async () => {
    if (refreshNeeded) {
      db = await hosted.load()
      refreshNeeded = false
    }
    const opId = 'call-' + call.id
    if (db.messages.some(message => message.kind === 'call' && message.author === call.caller && message.opId === opId)) return
    const duration = call.startedAt === undefined ? undefined : Math.max(0, Math.floor((call.endedAt - call.startedAt) / 1000))
    const outcome = duration !== undefined ? 'answered' : call.reason === 'declined' ? 'declined'
      : call.reason === 'ended' ? 'cancelled' : 'missed'
    const text = call.kind === 'video' ? 'Видеозвонок' : 'Аудиозвонок'
    const message = {
      id: randomUUID(), opId, seq: db.seq + 1, kind: 'call', author: call.caller, text,
      callKind: call.kind, outcome, duration, createdAt: call.endedAt, reactions: {}, readBy: [call.caller],
    }
    await save({ seq: message.seq, messages: db.messages.concat(message) })
    broadcast('message', message)
  }).catch(() => {
    if (attempts > 1) setTimeout(() => recordCall(call, attempts - 1), 1500)
    else console.error('Не удалось сохранить вызов')
  })
}

// ——— WebSocket: обновления чата и кратковременные статусы ———
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 })
const calls = createCalls(sockets, (callerId, call, visibleDevices) => {
  if (!push) return
  for (const entry of subscriptions()) {
    if (entry.owner !== callerId && !visibleDevices.has(entry.id) && !mutedByPause(entry.owner)) void sendPush(entry, { call })
  }
}, recordCall)
const onlineMembers = new Map()
const lastPresenceSignal = new Map()
const recentLastSeen = new Map()
const PRESENCE_LEASE_MS = 30_000
const PRESENCE_GRACE_MS = 4000
const TYPING_IDLE_MS = 2500

function presenceEvent(memberId) {
  const on = onlineMembers.has(memberId)
  const lastSeenAt = Math.max(recentLastSeen.get(memberId) ?? 0, db.lastSeen?.[memberId] ?? 0)
  return { type: 'presence', from: memberId, on, lastSeenAt: on ? null : lastSeenAt || null }
}

function sendPartnerStatus(memberId, status) {
  const event = JSON.stringify({ from: memberId, ...status })
  for (const socket of sockets) {
    if (socket.member.id !== memberId && socket.readyState === 1) socket.send(event)
  }
}

function hasActiveSocket(memberId, timer) {
  return [...sockets].some(socket => socket.member.id === memberId && socket[timer])
}

function saveLastSeen(memberId, at, attempts = 3) {
  queue = queue.then(async () => {
    if (refreshNeeded) {
      db = await hosted.load()
      refreshNeeded = false
    }
    if ((db.lastSeen?.[memberId] ?? 0) >= at) return
    await save({ lastSeen: { ...db.lastSeen, [memberId]: at } })
  }).catch(() => {
    if (attempts > 1) setTimeout(() => saveLastSeen(memberId, at, attempts - 1), 2000)
    else console.error('Не удалось сохранить время последнего визита')
  })
}

function setPresence(socket, visible, at = Date.now()) {
  const { id } = socket.member
  const wasActive = Boolean(socket.presenceTimer)
  if (visible || wasActive) lastPresenceSignal.set(id, Math.max(at, lastPresenceSignal.get(id) ?? 0))
  clearTimeout(socket.presenceTimer)
  socket.presenceTimer = visible
    ? setTimeout(() => setPresence(socket, false, at), PRESENCE_LEASE_MS)
    : undefined
  if (visible) {
    const wasOnline = onlineMembers.has(id)
    clearTimeout(onlineMembers.get(id))
    onlineMembers.set(id, null)
    if (!wasOnline) sendPartnerStatus(id, presenceEvent(id))
  } else if (wasActive && !hasActiveSocket(id, 'presenceTimer')) {
    onlineMembers.set(id, setTimeout(() => {
      onlineMembers.delete(id)
      const lastSeenAt = lastPresenceSignal.get(id)
      lastPresenceSignal.delete(id)
      recentLastSeen.set(id, lastSeenAt)
      sendPartnerStatus(id, presenceEvent(id))
      saveLastSeen(id, lastSeenAt)
    }, PRESENCE_GRACE_MS))
  }
}

function setTyping(socket, typing) {
  const { id } = socket.member
  const wasTyping = hasActiveSocket(id, 'typingTimer')
  clearTimeout(socket.typingTimer)
  socket.typingTimer = typing ? setTimeout(() => setTyping(socket, false), TYPING_IDLE_MS) : undefined
  const isTyping = hasActiveSocket(id, 'typingTimer')
  if (isTyping !== wasTyping) sendPartnerStatus(id, { type: 'typing', on: isTyping })
}

// «Касание»: пока один держит сердце, у второго на экране оно бьётся. Ничего не сохраняется.
// Клиент повторяет сигнал раз в секунду, без повтора касание гаснет само у получателя.
function relayTouch(socket, on) {
  const now = Date.now()
  if (on && now - (socket.lastTouch ?? 0) < 300) return
  socket.lastTouch = on ? now : 0
  sendPartnerStatus(socket.member.id, { type: 'touch', on })
}

wss.on('connection', (ws, req) => {
  const params = new URL(req.url ?? '', 'http://local').searchParams
  const me = memberByKey(params.get('key'))
  if (!me) return ws.close(4401, 'unauthorized')
  if (db.paused && !isOwner(me)) return ws.close(4423, 'paused')
  ws.member = me
  ws.readBatch = params.get('readBatch') === '1'
  sockets.add(ws)
  const partner = partnerOf(me)
  ws.send(JSON.stringify(presenceEvent(partner.id)))
  if (hasActiveSocket(partner.id, 'typingTimer')) ws.send(JSON.stringify({ type: 'typing', from: partner.id, on: true }))
  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(String(raw))
      if (data.type === 'call') return calls.receive(ws, data)
      if (data.type === 'push-seen') {
        const pending = pendingPush.get(data.messageId)
        if (pending?.owner === me.id && subscriptions().some(entry => entry.owner === me.id && entry.id === data.subscriptionId)) {
          pending.viewedOn.add(data.subscriptionId)
        }
      }
      if (data.type === 'presence') {
        setPresence(ws, data.on === true)
        if (data.on === true) calls.show(ws)
        else {
          setTyping(ws, false)
          calls.hide(ws)
        }
      }
      if (data.type === 'typing') setTyping(ws, data.on === true)
      if (data.type === 'touch') relayTouch(ws, data.on === true)
      if (data.type === 'recording')
        for (const other of sockets) if (other.member.id !== me.id && other.readyState === 1) other.send(JSON.stringify({ type: 'recording', from: me.id, on: !!data.on,
          kind: data.kind === 'circle' ? 'circle' : 'voice',
          phase: data.phase === 'uploading' ? 'uploading' : 'recording',
        }))
    } catch {
      /* игнорируем мусор */
    }
  })
  ws.on('close', () => {
    setPresence(ws, false)
    setTyping(ws, false)
    sockets.delete(ws)
    calls.remove(ws)
  })
})

server.listen({ port: PORT, host: process.env.FOREVER_HOST }, () => console.log(`forever. сервер: http://localhost:${PORT}`))
