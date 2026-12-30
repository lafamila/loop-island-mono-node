// Chat and emotes share increasing IDs. Count retained messages, not gaps in the sequence.
export function chatReceipt(state, previous, read = false) {
  const { code, slot, chat } = state
  const latest = chat.at(-1)?.id ?? 0
  const sameSeat = previous?.code === code && previous?.slot === slot
  const seen = read || !sameSeat ? latest : previous.seen
  const unread = chat.filter(msg => msg.id > seen && msg.slot !== slot)
  return { code, slot, seen, count: unread.length, newest: unread.at(-1)?.id ?? 0 }
}

// A room can have finished this mission before either of the current players joined.
// Only credit the specific run the local player actually took part in.
export function wonMission(state, previous) {
  const win = state.lastWin
  if (!previous && state.recoveredWin && win) return win.mission
  return win && previous?.run?.id === win.id && previous.mission === win.mission &&
    previous.code === state.code && previous.slot === state.slot ? win.mission : null
}

export function partnerNotice(state, previous) {
  const peer = state.players[1 - state.slot]
  const old = previous?.players[1 - state.slot]
  if (peer?.online) {
    if (!previous || (old?.online && old.name === peer.name)) return ''
    return peer.name + (old?.name === peer.name ? ' 님이 다시 연결됐어요.' : ' 님이 왔어요!')
  }
  if (peer && old?.online) return peer.name + ' 님의 연결이 끊겼어요. 다시 들어올 수 있어요.'
  if (!peer && old) return old.name + (old.online ? ' 님이 방을 나갔어요.' : ' 님의 재접속 시간이 끝났어요.')
  return ''
}
