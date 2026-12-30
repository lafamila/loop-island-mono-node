import { missions } from '../game/duo-missions.mjs'
import { icon } from './icons.mjs'
import { activate, esc, pad } from './dom.mjs'

const groups = ['전체', '기본', '심화', '도전']
const groupOf = id => id <= 8 ? 1 : id <= 14 ? 2 : 3

export function missionList(state) {
  const filters = groups.map((title, i) =>
    '<button data-difficulty="' + i + '" aria-pressed="' + (i === 0) + '">' + title + '</button>',
  ).join('')
  const rows = missions.map(m =>
    '<button class="duoRoute ' + (state.mission === m.id ? 'selected' : '') +
    '" data-pick="' + m.id + '" data-group="' + groupOf(m.id) + '">' +
    '<img src="/art/zone' + m.chapter + '.png" alt=""><span><small>' + pad(m.id) +
    ' · ' + esc(m.concept) + '</small>' + esc(m.title) + '</span><b class="missionMark"></b></button>',
  ).join('')
  return '<div class="missionShelf"><div class="difficultyNav" role="group" aria-label="미션 난이도">' +
    filters + '</div><div class="missionList">' + rows + '</div></div>'
}

export function markMissions(state, cleared) {
  for (const el of document.querySelectorAll('[data-my-score]')) {
    el.textContent = '내 기록 ' + cleared.length + '/' + missions.length
  }
  for (const row of document.querySelectorAll('.duoRoute')) {
    const id = Number(row.getAttribute('data-pick'))
    const mine = cleared.includes(id)
    const roomOnly = !mine && state.completed.includes(id)
    row.classList.toggle('cleared', mine)
    row.querySelector('.missionMark').innerHTML = mine
      ? icon('check', 15) + '클리어'
      : roomOnly ? '이 방 완료' : icon('chev', 17)
  }
}

export function bindMissions(parent, select) {
  const list = parent.querySelector('.missionList')
  const current = list.querySelector('.selected')
  if (current) {
    list.scrollTop = current.offsetTop - list.offsetTop - (list.clientHeight - current.offsetHeight) / 2
  }
  activate(parent, '[data-pick]', ({ pick }) => select(+pick))
  activate(parent, '[data-difficulty]', ({ difficulty }) => {
    for (const button of parent.querySelectorAll('[data-difficulty]'))
      button.setAttribute('aria-pressed', String(button.dataset.difficulty === difficulty))
    for (const row of list.children) row.hidden = difficulty !== '0' && row.dataset.group !== difficulty
    list.scrollTop = 0
  })
}

export function nextMission(parent, cleared) {
  const options = [...parent.querySelectorAll('[data-pick]:not([hidden])')].map(el => Number(el.dataset.pick))
  return options.find(id => !cleared.includes(id)) ?? options[0] ?? 1
}
