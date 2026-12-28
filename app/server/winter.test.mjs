import { oneYearLater } from './wish-time.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { winterDraft, winterMedia, winterView, yearStats } from './winter.mjs'

const now = Date.parse('2026-12-26')
const openAt = Date.parse('2027-01-01T00:00:00+03:00')
const media = { pic: { type: 'image/webp', owner: 'a' }, recording: { type: 'audio/webm', owner: 'a' } }
const body = {
  album: [{ mediaId: 'pic', kind: 'image' }], voice: 'recording', notes: ['1'],
  letter: '2', wish: '3', scheduled: true, offset: -180, openAt,
}
test('Only scheduled, due gifts are visible, both wishes appear together upon reply', () => {
  const draft = winterDraft(body, media, 'a', now)
  const sent = { ...draft, reply: '4' }
  assert.equal(winterView({ ...draft, scheduled: false }, openAt), null)
  assert.equal(winterView(sent, openAt - 1), null)
  const view = winterView(sent, openAt)
  assert.equal(view.letter, '2')
  assert.equal(winterView(draft, openAt).wishes, undefined)
  assert.equal(view.wish, '')
  assert.equal(view.reply, undefined)
  const later = Date.parse('2028-01-02')
  assert.equal(winterView(draft, later).wishes, undefined)
  assert.deepEqual(view.wishes, ['3', '4'])
  assert.deepEqual(winterView(sent, later).wishes, ['3', '4'])
})
test('Incomplete draft cannot be handed over or take another member’s files', () => {
  const draft = winterDraft({ album: [], notes: [] }, media, 'a', now)
  assert.equal(draft.scheduled, false)
  assert.deepEqual(winterMedia(winterDraft(body, media, 'a', now)), ['recording', 'pic'])
  assert.throws(() => winterDraft(body, media, 'b', now))
  for (const patch of [{ wish: '' }, { notes: [] }, { openAt: now }, { voice: 'pic' }, { album: [] }]) {
    assert.throws(() => winterDraft({ ...body, ...patch }, media, 'a', now))
  }
})
test('Paired album keeps the original clip, captions and closing cards private until delivery', () => {
  const files = { ...media, clip: { type: 'video/mp4', owner: 'a' } }
  const still = { ...body.album[0], label: '1 мая', caption: '1' }
  const film = { mediaId: 'clip', kind: 'video', paired: true, caption: '2', previewSeconds: 15 }
  const input = { ...body, album: [still, film], albumTitle: 'A', albumReveal: 'B', albumFuture: 'C' }
  const gift = winterDraft(input, files, 'a', now)
  assert.equal(winterView(gift, now), null)
  const view = winterView(gift, openAt)
  assert.deepEqual(winterMedia(view), ['recording', 'pic', 'clip'])
  assert.equal(view.album[0].label, still.label)
  assert.deepEqual(view.album[1], { ...film, label: '' })
  const zoomed = winterDraft({ ...input, album: [still, { ...film, zoomPercent: 135 }] }, files, 'a', now)
  assert.equal(winterView(zoomed, openAt).album[1].zoomPercent, 135)
  assert.equal(winterView(zoomed, openAt).album[0].zoomPercent, undefined)
  assert.deepEqual([view.albumTitle, view.albumReveal, view.albumFuture], ['A', 'B', 'C'])
  for (const album of [[film], [still, film, film], [still, { ...film, previewSeconds: -1 }],
    [{ ...still, zoomPercent: 120 }], [still, { ...film, zoomPercent: 151 }], [still, { ...film, zoomPercent: 95 }],
    [{ ...still, previewSeconds: 1 }], [still, { ...film, mediaId: 'pic' }]]) {
    assert.throws(() => winterDraft({ ...input, album }, files, 'a', now))
  }
})
test('Year story stays private, dates and short lines are validated', () => {
  const input = { ...body, yearStart: '2024-02-29', yearLines: [' 1 ', '2'] }
  const gift = winterDraft(input, media, 'a', now)
  assert.equal(winterView(gift, now), null)
  assert.deepEqual(winterView(gift, openAt).yearLines, ['1', '2'])
  assert.equal(gift.yearStart, input.yearStart)
  for (const yearStart of ['2025-02-29', '2025-2-2', '2027-01-01', '2026-13-31']) {
    assert.throws(() => winterDraft({ ...input, yearStart }, media, 'a', now))
  }
  for (const yearLines of ['1', Array(7).fill('1'), ['1'.repeat(81)]]) {
    assert.throws(() => winterDraft({ ...input, yearLines }, media, 'a', now))
  }
})
test('Annual totals use local year boundaries, visible history and answered call duration', () => {
  const message = { createdAt: openAt - 1, kind: 'text', reactions: { '❤️': ['a','b'] } }
  const messages = [message, { ...message, createdAt: openAt }, { ...message, deleted: true },
    { ...message, hiddenFor: ['b'] }, { createdAt: openAt - 100, kind: 'gesture' },
    { createdAt: openAt - 200, kind: 'call', duration: 71 }]
  assert.deepEqual(yearStats({ messages, boxes: [{ kind: 'date', featured: true, date: '2026-12-30' }] }, -180, openAt),
    { days: 2, messages: 1, gestures: 1, seconds: 71, hearts: 2 })
})

test('Both wishes stay sealed until the anniversary, even on replay', () => {
  const wishesAt = oneYearLater(openAt, body.offset)
  assert.equal(wishesAt, Date.parse('2028-01-01T00:00:00+03:00'))
  const gift = { ...body, reply: '4', wishesAt }
  const pending = winterView(gift, wishesAt - 1)
  assert.equal(pending.wishesAt, wishesAt)
  assert.equal(pending.wish, '')
  assert.equal(pending.reply, undefined)
  assert.equal(pending.wishes, undefined)
  assert.deepEqual(winterView(gift, wishesAt).wishes, ['3', '4'])
  assert.equal(winterView(gift, wishesAt).wishesAt, undefined)
  assert.equal(oneYearLater(Date.parse('2028-02-29T01:00:00+03:00'), -180), Date.parse('2029-02-28T01:00:00+03:00'))
})
