import { $, esc, toast, modal, dialog, confirmAction } from './dom.mjs'
import { icon } from './icons.mjs'
import { progress } from './progress.mjs'
import { missions } from '../game/duo-missions.mjs'

function backup(data) {
  const blob = new Blob([JSON.stringify(progress(data), null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob),
    link = document.createElement('a')
  link.href = url
  link.download = 'loop-island.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2500)
}

export function accountControl(save, one, inRoom, disconnect) {
  const { remote, data, cloud } = save
  const me = remote.account
  const button = $('account')
  const label = me?.name || '로그인'
  button.innerHTML = icon('user', 19) + '<span>' + esc(label) + '</span>'
  button.setAttribute('aria-label', me ? '내 계정 ' + label : 'OhAuth 로그인')
  button.title = me ? label + ' · 내 계정' : 'OhAuth 로그인'
  function state() {
    const current = cloud?.status()
    if (!current) return
    button.classList.toggle('unsynced', Boolean(current.failure || current.conflict))
    if (inRoom()) return
    const el = $('save')
    const failed = current.failure || current.conflict
    el.classList.toggle('warning', !!failed)
    el.innerHTML = failed
      ? '<button>저장 확인</button>'
      : current.dirty
        ? '계정에 저장 중…'
        : icon('check', 14) + '계정에 저장됨'
    el.onclick = failed ? open : null
  }
  function open() {
    if (!me) {
      if (remote.configured && remote.loginUrl) {
        location.assign(remote.loginUrl)
        return
      }
      modal(
        'OhAuth 로그인',
        '<p class="description">지금은 손님으로 플레이하고 있어요. 스테이지와 풀이가 이 브라우저에 저장됩니다.</p>' +
          '<div class="authNote"><h3>계정으로 시작하려면</h3><p>이 서버에 OhAuth 연결 정보가 설정되지 않았어요. 로컬에서 로그인까지 체험하려면 게임 폴더에서 아래 명령으로 실행하고, 터미널에 표시되는 주소와 임시 계정을 사용하세요.</p><pre>npm run dev:auth</pre></div>' +
          '<div class="dialog-actions"><button class="primary" id="guestPlay">손님으로 계속하기</button></div>',
        'login',
      )
      $('guestPlay').onclick = () => dialog.close()
      return
    }
    const info = cloud.status()
    let details = ''
    if (info.conflict) {
      details =
        '<div class="authNote"><h3>다른 탭에서 풀이가 바뀌었어요</h3><p>스테이지 ' +
        esc(info.conflict.conflicts.join(', ')) +
        '의 코드를 확인하고 남길 버전을 골라 주세요. 두 버전의 완료 기록은 함께 보존해요.</p>' +
        info.conflict.conflicts
          .map(
            (id) =>
              '<b>' +
              id +
              '단계 · 이 탭</b><pre>' +
              esc(data.drafts[id] ?? '시작 코드') +
              '</pre><b>서버</b><pre>' +
              esc(info.conflict.other.drafts[id] ?? '시작 코드') +
              '</pre>',
          )
          .join('') +
        '<div class="dialog-actions"><button id="takeServer" class="plain">서버 풀이</button><button id="takeHere" class="primary">이 탭 풀이</button></div></div>'
    } else if (info.failure) {
      details =
        '<div class="authNote"><p>' +
        esc(info.failure) +
        '</p><button class="plain" id="retryCloud">다시 저장</button></div>'
    }
    modal(
      '내 계정',
      '<div class="accountCard"><img src="/art/mori.png" alt=""><div><b>' +
        esc(me.name) +
        '</b><p>OhAuth · ' +
        (me.role === 'superadmin' ? '관리자' : '모험가') +
        '</p></div></div>' +
        '<p class="description">스테이지 ' +
        Object.keys(data.best).length +
        '/24 · 협동 미션 ' +
        data.duo.length +
        '/' + missions.length + '</p>' +
        '<p class="caption">싱글 플레이의 진행도와 풀이, 내가 클리어한 협동 미션을 이 계정에 저장해요. 손님 기록은 별도로 남아요. 협동 파일과 대화는 방이 열려 있는 동안만 공유해요.</p>' +
        details +
        '<div class="dialog-actions"><button id="backup" class="plain">' +
        icon('save', 16) +
        '기록 내려받기</button><button class="secondary" id="logout">로그아웃</button></div>',
      'profile',
    )
    $('backup').onclick = () => backup(data)
    if (info.conflict) {
      const resolve = async (here) => {
        await cloud.resolve(here)
        dialog.close()
        if (!inRoom()) one.load(data.current)
        state()
      }
      $('takeServer').onclick = () => resolve(false)
      $('takeHere').onclick = () => resolve(true)
    }
    if ($('retryCloud'))
      $('retryCloud').onclick = async () => {
        await cloud.flush()
        open()
      }
    $('logout').onclick = async () => {
      const leave = async () => {
        try {
          const r = await fetch('/auth/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId: me.id }),
          })
          if (!r.ok) throw Error()
          if (inRoom()) await disconnect().catch(() => {})
          location.reload()
        } catch {
          dialog.close()
          toast('로그아웃을 완료하지 못했어요. 연결을 확인해 주세요.')
        }
      }
      if (await cloud.flush()) {
        if (inRoom())
          confirmAction(
            '월드를 나가고 로그아웃할까요?',
            '공유하던 자리에서 나갑니다. 마지막 사람이 떠나면 방의 코드와 대화가 지워져요.',
            '로그아웃',
            leave,
          )
        else await leave()
      } else
        confirmAction(
          '저장하지 않고 나갈까요?',
          '저장하지 못한 코드는 로그아웃하면 사라져요. 내 계정에서 기록을 먼저 내려받을 수 있어요.',
          '로그아웃',
          leave,
        )
    }
  }
  button.onclick = open
  if (remote.error) toast(remote.error)
  save.listen(state)
  state()
}
