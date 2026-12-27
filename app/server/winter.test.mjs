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
test('Only scheduled, due gifts are visible, both wishes stay sealed for a year', () => {
  const draft = winterDraft(body, media, 'a', now)
  const sent = { ...draft, reply: '4' }
  assert.equal(winterView({ ...draft, scheduled: false }, openAt), null)
  assert.equal(winterView(sent, openAt - 1), null)
  const view = winterView(sent, openAt)
  assert.equal(view.letter, '2')
  assert.equal(view.sealed, true)
  assert.equal(view.wish, '')
  assert.equal(view.reply, undefined)
  assert.equal(view.unlockAt, Date.parse('2028-01-01T00:00:00+03:00'))
  assert.equal(winterView(sent, view.unlockAt - 1).wishes, undefined)
  assert.deepEqual(winterView(sent, view.unlockAt).wishes, ['3', '4'])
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
test('Annual totals use local year boundaries, visible history and answered call duration', () => {
  const message = { createdAt: openAt - 1, kind: 'text', reactions: { '❤️': ['a','b'] } }
  const messages = [message, { ...message, createdAt: openAt }, { ...message, deleted: true },
    { ...message, hiddenFor: ['b'] }, { createdAt: openAt - 100, kind: 'gesture' },
    { createdAt: openAt - 200, kind: 'call', duration: 71 }]
  assert.deepEqual(yearStats({ messages, boxes: [{ kind: 'date', featured: true, date: '2026-12-30' }] }, -180, openAt),
    { days: 2, messages: 1, gestures: 1, seconds: 71, hearts: 2 })
})
