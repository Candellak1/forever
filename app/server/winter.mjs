// One private edition. Never put its content in /api/sync or a push payload.
export const available = (gift, now = Date.now()) => !!gift?.scheduled && gift.openAt <= now
export const winterMedia = g => g ? [g.voice, g.music, ...g.album.map(item => item.mediaId)].filter(Boolean) : []

export function winterDraft(body, media, owner, now = Date.now()) {
  function text(value, limit) {
    if (value == null) return ''
    if (typeof value !== 'string' || value.length > limit) throw new Error('Проверь длину текста')
    return value.trim()
  }
  function file(id, kind) {
    if (!id) return ''
    const item = typeof id === 'string' && media[id]
    if (!item || item.owner !== owner || !item.type.startsWith(kind + '/')) throw new Error('Проверь вложения')
    return id
  }
  if (!Array.isArray(body.album) || body.album.length > 24 || !Array.isArray(body.notes) || body.notes.length > 24) throw new Error('Можно добавить до 24 кадров и 24 записок')
  const album = body.album.map((row, i) => {
    const kind = row?.kind === 'video' ? 'video' : 'image'
    const mediaId = file(row?.mediaId, kind)
    if (!mediaId) throw new Error('Не хватает файла')
    const paired = row.paired === true
    const previous = body.album[i - 1]
    if (paired && (!previous || previous.paired || previous.kind === 'video')) throw new Error('В паре первым должно быть отдельное фото')
    const seconds = row.previewSeconds
    if (seconds != null && (kind !== 'video' || !Number.isInteger(seconds) || seconds < 1 || seconds > 60)) throw new Error('Проверь длину отрывка')
    const zoomPercent = row.zoomPercent
    if (zoomPercent != null && (kind !== 'video' || !Number.isInteger(zoomPercent) || zoomPercent < 100 || zoomPercent > 150)) throw new Error('Проверь масштаб видео')
    return { kind, mediaId, caption: text(row.caption, 240), label: text(row.label, 80), paired, previewSeconds: seconds,
      ...(zoomPercent != null && { zoomPercent }) }
  })
  const openAt = Number.isSafeInteger(body.openAt) && body.openAt > 0 && body.openAt < 4102444800000 ? body.openAt : 0
  const offset = Number.isInteger(body.offset) && Math.abs(body.offset) <= 840 ? body.offset : 0
  const yearLines = body.yearLines ?? []
  if (!Array.isArray(yearLines) || yearLines.length > 6) throw new Error('В истории можно оставить до шести фраз')
  const yearStart = text(body.yearStart, 10)
  if (yearStart && (!/^\d{4}-\d{2}-\d{2}$/.test(yearStart) || !Number.isFinite(Date.parse(yearStart)) ||
    new Date(yearStart).toISOString().slice(0, 10) !== yearStart || yearStart >= '2027-01-01')) {
    throw new Error('Проверь дату начала вашей истории')
  }
  const gift = {
    yearLines: yearLines.map(line => text(line, 80)).filter(Boolean), yearStart,
    scheduled: body.scheduled === true, openAt, offset,
    greeting: text(body.greeting, 80), letter: text(body.letter, 6000), signature: text(body.signature, 80),
    finale: text(body.finale, 450), fireworksTitle: text(body.fireworksTitle, 80), fireworksMessage: text(body.fireworksMessage, 80),
    wish: text(body.wish, 500), notes: body.notes.map(n => text(n, 300)).filter(Boolean),
    album, voice: file(body.voice, 'audio'), music: file(body.music, 'audio'),
    albumTitle: text(body.albumTitle, 80), albumReveal: text(body.albumReveal, 80), albumFuture: text(body.albumFuture, 240),
  }
  if (gift.scheduled && openAt <= now) throw new Error('Укажи будущее время вручения')
  if (gift.scheduled && !(gift.album.length && gift.notes.length && gift.letter && gift.wish)) throw new Error('Добавь кадр, записку, письмо и желание')
  return gift
}

export function yearStats(db, offset = 0, now = Date.now()) {
  const end = Date.UTC(2027, 0, 1) + offset * 60000
  const start = Date.UTC(2026, 0, 1) + offset * 60000
  const date = db.boxes?.find(b => b.kind === 'date' && b.featured)?.date
  const days = date ? Math.max(0, Math.floor((Math.min(now, end) - offset * 60000 - Date.parse(date)) / 86400000)) : 0
  const stats = { days, messages: 0, hearts: 0, gestures: 0, seconds: 0 }
  for (const m of db.messages) {
    if (m.deleted || m.hiddenFor?.length || m.createdAt < start || m.createdAt >= end || m.createdAt > now) continue
    if (m.kind === 'call') stats.seconds += m.duration || 0
    else if (m.kind === 'gesture') stats.gestures++
    else stats.messages++
    stats.hearts += (m.reactions?.['❤️']?.length || 0) + (m.reactions?.['❤']?.length || 0)
  }
  return stats
}

export function winterView(g, now = Date.now()) {
  if (!available(g, now)) return null
  const { wish, reply, wishesAt, ...rest } = g
  if (reply && wishesAt > now) return { ...rest, wish: '', wishesAt }
  return { ...rest, wish: '', wishes: reply ? [wish, reply] : undefined }
}
