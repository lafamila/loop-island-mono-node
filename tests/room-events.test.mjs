import test from 'node:test'
import assert from 'node:assert/strict'
import { chatReceipt, partnerNotice, wonMission } from '../public/ui/room-events.mjs'

const room = { code: 'ABCD23', slot: 0, chat: [{ id: 1, slot: 1 }], players: [{ name: '나', online: true }, null] }

test('chat skips existing history and my messages, counts a batch, and survives changing missions', () => {
  const arrived = chatReceipt(room, null)
  assert.equal(arrived.count, 0)
  const state = { ...room, chat: [...room.chat, { id: 4, slot: 1 }, { id: 5, slot: 1 }, { id: 8, slot: 0 }] }
  const unread = chatReceipt(state, arrived)
  assert.equal(unread.count, 2)
  assert.equal(unread.newest, 5)
  assert.deepEqual(chatReceipt({ ...state, mission: 8 }, unread), unread)
  assert.equal(chatReceipt({ ...state, slot: 1 }, unread).count, 0)
  assert.equal(chatReceipt({ ...state, code: 'CDEF24' }, unread).count, 0)
  const opened = chatReceipt(state, unread, true)
  assert.equal(opened.count, 0)
  assert.equal(chatReceipt(state, opened).count, 0)
  const own = { ...state, chat: [{ id: 9, slot: 0 }] }
  assert.equal(chatReceipt(own, opened).count, 0)
})

test('disconnect, explicit exit, seat timeout, return and first arrival have distinct notices', () => {
  const active = { ...room, players: [room.players[0], { online: true, name: '보리' }] }
  const lost = { ...active, players: [room.players[0], { online: false, name: '보리' }] }
  assert.match(partnerNotice(active, room), /왔어요/)
  assert.match(partnerNotice(lost, active), /보리.*끊겼/)
  assert.equal(partnerNotice(lost, lost), '')
  assert.match(partnerNotice(active, lost), /다시 연결/)
  assert.match(partnerNotice({ ...active, players: [room.players[0], { online: true, name: '호두' }] }, active), /호두.*왔어요/)
  assert.match(partnerNotice(room, active), /나갔/)
  assert.match(partnerNotice(room, lost), /시간이 끝났/)
})

test('only the winning pair gets credit even when the next mission loads in the same update', () => {
  const old = { ...room, mission: 3, completed: [3], lastWin: { id: 12, mission: 3 } }
  const playing = { ...old, run: { id: 14 } }
  assert.equal(wonMission(old, null), null)
  assert.equal(wonMission({ ...old, recoveredWin: true }, null), 3)
  assert.equal(wonMission(old, playing), null)
  const newWin = { ...old, lastWin: { id: 14, mission: 3 } }
  assert.equal(wonMission(newWin, playing), 3)
  assert.equal(wonMission({ ...newWin, mission: 4 }, playing), 3)
  assert.equal(wonMission({ ...newWin, code: 'QQQQ22' }, playing), null)
  assert.equal(wonMission(newWin, old), null)
})
