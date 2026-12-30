import { $, activate, esc, modal, dialog, toast, confirmAction } from './dom.mjs'
import { icon } from './icons.mjs'
import { missionList, markMissions, bindMissions, nextMission } from './mission-list.mjs'
import { chatReceipt, partnerNotice } from './room-events.mjs'

export const names = ['모리', '나리']
const faces = ['mori', 'nari']
const emotes = ['안녕!', '고마워', '뛰어!', '여기야', '성공!', '준비됐어']
const profile = (n) => '<img src="/art/' + faces[n] + '.png" alt="">'
const attr = (n) => (n ? 'pink' : 'green')

function chatButton(id) {
  return '<button id="' + id + '" class="openChat" aria-label="대화">' + icon('chat', 17) +
    (id === 'fileChat' ? '' : '대화') + '<b class="unreadCount" aria-hidden="true" hidden></b></button>'
}
function chatForm() {
  return (
    '<div class="chatBox"><div id="messages" role="log" aria-label="대화"></div><form id="sendForm"><input id="chatInput" autocomplete="off" aria-label="친구에게 메시지" placeholder="친구에게 메시지 보내기" maxlength="140" required><button type="submit" aria-label="보내기">' +
    icon('send', 17) +
    '</button></form></div>'
  )
}
function updateMessages(state) {
  const container = $('messages')
  if (!container || !state) return
  container.innerHTML = state.chat.length
    ? state.chat
        .map(
          (msg) => '<p><b class="' + attr(msg.slot) + '">' + esc(msg.name) + '</b>' + esc(msg.text) + '</p>',
        )
        .join('')
    : '<p class="empty">함께 풀 방법을 이야기해 보세요.</p>'
  container.scrollTop = container.scrollHeight
}

function playerCard(player, i, state) {
  return (
    '<div class="partner ' +
    attr(i) +
    '">' +
    profile(i) +
    '<span><b>' +
    esc(player?.name ?? '기다리는 중') +
    '</b><small>' +
    names[i] +
    (state.slot === i ? ' · 나' : player && !player.online ? ' · 연결 끊김' : '') +
    '</small></span>' +
    '<i class="light ' +
    (player?.online ? 'online' : '') +
    '" title="' +
    (player?.online ? '접속 중' : '미접속') +
    '"></i></div>'
  )
}

export function roomPanels(client, world, save, sound) {
  const receiptKey = 'loop-island.chat-read.v1'
  const title = document.title
  const presence = document.createElement('div')
  presence.id = 'peerNotice'
  presence.setAttribute('role', 'status')
  presence.hidden = true
  let receipt, departure = ''
  try { receipt = JSON.parse(sessionStorage.getItem(receiptKey)) } catch {}
  function reading() {
    if (document.hidden || !client.state) return false
    return dialog.open ? dialog.classList.contains('chatDialog') : $('hubChat')?.hidden === false
  }
  function updateInbox(state, announce = false) {
    const old = receipt
    receipt = chatReceipt(state, old, reading())
    if (old?.seen !== receipt.seen || old?.code !== state.code || old?.slot !== state.slot) {
      // Only a watermark is stored. Message text stays in the room.
      const { code, slot, seen } = receipt
      try { sessionStorage.setItem(receiptKey, JSON.stringify({ code, slot, seen })) } catch {}
    }
    const { count, newest } = receipt
    const arrived = announce && newest > (old?.newest ?? 0)
    document.title = count ? '(' + count + ') ' + title : title
    for (const button of document.querySelectorAll('.openChat')) {
      const badge = /** @type {HTMLElement} */ (button.querySelector('.unreadCount'))
      button.classList.toggle('unread', count > 0)
      badge.hidden = !count
      badge.textContent = count > 9 ? '9+' : String(count)
      button.setAttribute('aria-label', count ? '대화, 읽지 않은 메시지 ' + count + '개' : '대화')
      if (arrived && !save.data.settings.reduced && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        button.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(1.09) translateY(-2px)' }, { transform: 'scale(1)' }],
          { duration: 460, iterations: 2, easing: 'ease-in-out' },
        )
      }
    }
    if (arrived) {
      const msg = state.chat.find(m => m.id === newest)
      sound.fx('pulse')
      toast(msg.name + '  ·  ' + msg.text)
    }
  }
  function readChat() {
    if (reading()) updateInbox(client.state)
  }
  document.addEventListener('visibilitychange', readChat)
  dialog.addEventListener('close', readChat)
  function reset() {
    receipt = null
    departure = ''
    presence.remove()
    document.title = title
    try { sessionStorage.removeItem(receiptKey) } catch {}
  }
  function refreshMarks() {
    if (client.state) markMissions(client.state, save.data.duo)
  }
  save.listen(refreshMarks)
  const safe = (promise) => promise.catch((error) => toast(error.message))
  const select = (id) => {
    dialog.close()
    safe(client.select(+id))
  }
  function chatEvents() {
    updateMessages(client.state)
    $('sendForm').onsubmit = async (e) => {
      e.preventDefault()
      const field = /** @type {HTMLInputElement} */ ($('chatInput'))
      if (!field.value.trim()) return
      try {
        await client.say(field.value)
        field.value = ''
      } catch (error) {
        toast(error.message)
      }
    }
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      $('shareInfo').textContent = '클립보드에 복사했어요.'
    } catch {
      const field = /** @type {HTMLInputElement} */ ($('shareText'))
      field.value = text
      field.select()
      $('shareInfo').textContent = '선택한 내용을 복사해 친구에게 보내 주세요.'
    }
  }
  function leave() {
    confirmAction(
      '협동 월드를 나갈까요?',
      '내 자리가 비워져요. 두 사람 모두 나가면 방과 공유 코드가 사라져요. 싱글 플레이 기록은 그대로 남아요.',
      '나가기',
      () => safe(client.leave()),
    )
  }
  function share() {
    const state = client.state
    if (!state) return
    const url = location.origin + '/#world=' + state.code
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
    modal(
      '친구 초대',
      '<p class="description">같은 게임 주소에서 초대 코드를 입력하거나 아래 링크를 열면 이 방에 합류해요.</p>' +
        '<button class="codeCopy" id="copyCode">' +
        esc(state.code) +
        icon('copy', 21) +
        '</button>' +
        '<div class="linkField"><input readonly id="shareText" value="' +
        esc(url) +
        '" aria-label="초대 링크"><button id="copyLink">' +
        icon('link', 17) +
        '링크 복사</button></div>' +
        '<p class="caption">' +
        (local
          ? '이 주소는 이 컴퓨터의 새 탭에서 열 수 있어요. 다른 기기와 함께하려면 신뢰할 수 있는 같은 네트워크에서 <code>npm run dev:lan</code>으로 새 게임을 열어 주세요.'
          : '방에 입장할 수 있는 링크예요. 함께할 친구에게만 알려 주세요.') +
        '</p><p id="shareInfo" role="status" class="caption"></p>' +
        '<div class="dialog-actions"><button id="leave" class="plain">' +
        icon('exit', 16) +
        '방 나가기</button><button class="primary" id="shareDone">돌아가기</button></div>',
      'share',
    )
    $('copyCode').onclick = () => copy(state.code)
    $('copyLink').onclick = () => copy(url)
    $('shareDone').onclick = () => dialog.close()
    $('leave').onclick = leave
  }
  function entry(code = '') {
    if (client.state) {
      share()
      return
    }
    if (typeof code !== 'string') code = ''
    modal(
      '협동 월드',
      '<div class="meetArt">' +
        profile(0) +
        '<span>' +
        icon('friends', 27) +
        '</span>' +
        profile(1) +
        '</div>' +
        '<p class="description">모리와 나리의 코드를 함께 완성하세요. 둘이 동시에 편집하고, 준비가 되면 한 박자씩 같이 움직여요.</p>' +
        '<form id="entrance"><label>내 이름<input id="nickname" name="nickname" maxlength="12" autocomplete="off" placeholder="닉네임 입력" required value="' +
        esc(save.data.name) +
        '"></label>' +
        '<button type="submit" id="createRoom" class="primary">' +
        icon('plus', 18) +
        '새 월드 만들기</button>' +
        '<div class="or">또는 친구와 합류</div><div class="joinWrap"><input id="roomCode" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="초대 코드 6자리" aria-label="초대 코드 6자리" value="' +
        esc(code) +
        '">' +
        '<button type="submit" id="joinRoom" class="secondary">입장하기' +
        icon('next', 17) +
        '</button></div><p id="enterError" role="alert"></p></form>' +
        '<p class="caption">2인 전용 · 같은 서버에서 만나요. 방이 비면 공유 코드는 사라져요.</p>',
      'entry',
    )
    const nickname = /** @type {HTMLInputElement} */ ($('nickname'))
    const roomCode = /** @type {HTMLInputElement} */ ($('roomCode'))
    roomCode.oninput = () => {
      roomCode.value = roomCode.value.toUpperCase().replace(/[^A-Z2-9]/g, '')
    }
    let busy = false
    $('entrance').onsubmit = async (event) => {
      event.preventDefault()
      if (busy) return
      const name = nickname.value.trim()
      const join = code || event.submitter?.id === 'joinRoom' || (event.submitter == null && roomCode.value)
      const error = $('enterError')
      if (!name) {
        error.textContent = '친구에게 보일 이름을 입력해 주세요.'
        return
      }
      if (join && roomCode.value.trim().length !== 6) {
        error.textContent = '초대 코드 6자리를 확인해 주세요.'
        return
      }
      busy = true
      error.textContent = '월드에 연결하고 있어요…'
      save.data.name = name
      save.write()
      try {
        if (join) await client.join(roomCode.value, name)
        else await client.create(name)
        dialog.close()
        sound.fx('switch')
      } catch (e) {
        error.textContent = e.message
      } finally {
        busy = false
      }
    }
    $('entrance').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.target instanceof HTMLInputElement && roomCode.value) {
        e.preventDefault()
        $('joinRoom').click()
      }
    }
    if (code) {
      $('createRoom').hidden = true
      $('entrance').querySelector('.or').textContent = '초대받은 월드'
      $('joinRoom').className = 'primary'
      $('roomCode').classList.add('given')
      nickname.focus()
    }
  }
  function pick() {
    const state = client.state
    if (!state) return
    modal(
      '협동 미션',
      '<p class="description">미션을 선택하면 친구도 함께 이동해요. 지금까지 쓴 코드는 방이 열려 있는 동안 남아 있어요.</p>' +
        '<div class="myScore" data-my-score></div>' + missionList(state) +
        '<div class="dialog-actions"><button class="plain" id="backHome">' +
        icon('home', 17) +
        '만남의 섬으로</button></div>',
      'missions',
    )
    bindMissions($('dialogBody'), select)
    refreshMarks()
    $('backHome').onclick = () => select(0)
  }
  function chat() {
    if (!client.state) return
    modal('친구와 대화', chatForm(), 'chatDialog')
    chatEvents()
    $('chatInput').focus()
    readChat()
  }
  function updatePeers(state) {
    if ($('partners')) $('partners').innerHTML = state.players.map((p, i) => playerCard(p, i, state)).join('')
    for (const [i, p] of state.players.entries()) {
      const name = $('visitor' + i)
      if (name) {
        name.textContent = p ? p.name + (state.slot === i ? ' · 나' : '') : ''
        name.title = name.textContent
        name.hidden = !p?.online
      }
    }
  }
  function lobby() {
    const state = client.state
    document.body.dataset.season = '1'
    $('hub').innerHTML =
      '<div class="hubTop"><div><small>협동 월드</small><h2>만남의 섬</h2></div><button class="invite" id="invite" title="초대 링크 복사">' +
      icon('link', 18) +
      esc(state.code) +
      '</button></div>' +
      '<div id="partners"></div><div class="hubNav"><button id="missionsTab" class="active">공동 미션 <span data-my-score></span></button>' +
      chatButton('chatTab') + '</div>' +
      '<div class="hubList">' +
      missionList(state) +
      '</div><div id="hubChat" hidden>' +
      chatForm() +
      '</div>' +
      '<div id="hubFoot"><button id="leaveRoom">' +
      icon('exit', 17) +
      '나가기</button><button class="primary" id="chooseDuo">미션 시작' +
      icon('play', 16) +
      '</button></div>'
    $('floating').innerHTML =
      '<div id="visitor0" class="visitor green" hidden></div><div id="visitor1" class="visitor pink" hidden></div><button id="portal" class="visitor gate-label">미션 선택 ' +
      icon('chev', 14) +
      '</button>'
    $('roomHUD').innerHTML =
      '<div id="walkHelp">방향키 또는 섬을 눌러 이동</div><div id="emotes">' +
      emotes.map((s, i) => '<button data-emote="' + i + '">' + s + '</button>').join('') +
      '</div>'
    activate($('roomHUD'), '[data-emote]', ({ emote }) => safe(client.emote(+emote)))
    const label = (el, p) => {
      if (!p || !el) return
      el.style.left = (1 + p[0]) * 50 + '%'
      el.style.top = (1 - p[1]) * 50 + '%'
    }
    world.meeting(
      (x, z, dir) => client.move(x, z, dir),
      pick,
      (p, gate) => {
        const [a, b] = p
        const near = a && b && Math.abs(a[0] - b[0]) < 0.48 && Math.abs(a[1] - b[1]) < 0.22
        for (const [i, point] of p.entries()) {
          const tag = $('visitor' + i)
          if (!tag || !point) continue
          label(tag, point)
          tag.classList.toggle('toLeft', near && (a[0] <= b[0]) === (i === 0))
          tag.classList.toggle('toRight', near && (a[0] <= b[0]) !== (i === 0))
        }
        label($('portal'), gate)
      },
    )
    updatePeers(state)
    $('partners').after(presence)
    world.players(state.players, state.slot)
    $('portal').onclick = pick
    $('invite').onclick = share
    $('leaveRoom').onclick = leave
    const showChat = (active) => {
      $('hubChat').hidden = !active
      $('hub').querySelector('.hubList')['hidden'] = active
      $('chatTab').classList.toggle('active', active)
      $('missionsTab').classList.toggle('active', !active)
      if (active) {
        updateMessages(client.state)
        $('chatInput').focus()
        readChat()
      }
    }
    $('chatTab').onclick = () => showChat(true)
    $('missionsTab').onclick = () => showChat(false)
    $('chooseDuo').onclick = () => select(nextMission($('hub'), save.data.duo))
    bindMissions($('hub'), select)
    refreshMarks()
    chatEvents()
  }
  function hud() {
    $('hub').textContent = $('floating').textContent = ''
    $('roomHUD').innerHTML =
      '<div id="duoBar" class="glass"><button id="home" aria-label="만남의 섬">' +
      icon('home', 17) +
      '<span>만남의 섬</span></button>' + chatButton('say') + '<button id="roomShare">' +
      icon('link', 17) +
      esc(client.state.code) +
      '</button></div>'
    $('home').onclick = () => select(0)
    $('say').onclick = chat
    $('files').insertAdjacentHTML('beforeend', chatButton('fileChat'))
    $('fileChat').onclick = chat
    $('files').after(presence)
    $('roomShare').onclick = share
  }
  function notice(state, prev) {
    const other = 1 - state.slot
    const peer = state.players[other],
      old = prev?.players[other]
    const change = partnerNotice(state, prev)
    if (peer) departure = ''
    else if (old) departure = change
    if (change && state.connected) {
      sound.fx(peer?.online ? 'switch' : 'fail')
      toast(change)
    }
    const text = !state.connected ? '내 연결을 복구하고 있어요…'
      : peer && !peer.online ? peer.name + ' 님 연결 끊김 · 재접속 대기 중'
        : departure
    if (presence.textContent !== text) presence.textContent = text
    presence.hidden = !text
    if (prev && state.connected && !prev.connected) toast('다시 연결했어요.')
    if (prev && peer?.emoteId && peer.emoteId !== old?.emoteId) toast(peer.name + '  ·  ' + emotes[peer.emote])
    const incoming = prev && state.chat.at(-1)?.id !== prev.chat.at(-1)?.id
    if (incoming || !prev || state.epoch !== prev.epoch) {
      updateMessages(state)
      updateInbox(state, incoming)
    }
  }
  function conflict() {
    const copy = client.state?.conflict
    if (!copy) return
    modal(
      '코드 사본 보관 중',
      '<p class="description">공동 편집 중 서로 다른 버전이 생겼어요. 임무 ' +
        copy.mission +
        '의 ' +
        names[copy.file] +
        ' 파일에서 적용하거나 직접 복사할 수 있어요.</p>' +
        '<pre class="sample" tabindex="0">' +
        esc(copy.text) +
        '</pre><div class="dialog-actions"><button id="keepRemote" class="plain">공유본 유지</button><button id="keepMine" class="primary">내 사본 적용</button></div>',
      'copy',
    )
    $('keepRemote').onclick = () =>
      confirmAction('사본을 지울까요?', '공유 중인 코드는 그대로 유지돼요.', '사본 지우기', () =>
        client.resolveConflict(false),
      )
    $('keepMine').onclick = () => {
      if (client.state.mission !== copy.mission) {
        select(copy.mission)
        return
      }
      confirmAction(
        '내 사본을 적용할까요?',
        '친구와 공유 중인 이 파일이 내 사본으로 바뀌어요.',
        '적용하기',
        () => client.resolveConflict(true),
      )
    }
  }
  return { entry, share, pick, select, lobby, hud, updatePeers, notice, conflict, leave, reset }
}
