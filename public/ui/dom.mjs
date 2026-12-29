import { icon } from './icons.mjs'

export const $ = (id) => document.getElementById(id)
export const pad = (n) => String(n).padStart(2, '0')
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export function esc(text) {
  return String(text).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
}
export const rich = (text) =>
  esc(text).replace(
    /(\b[a-zA-Z]\w*\(\)|\b(?:true|false|repeat|const|let|fn|Bool|Number|String)\b)/g,
    '<code class="inline">$1</code>',
  )
export const dialog = /** @type {HTMLDialogElement} */ ($('dialog'))
export function modal(title, content, css = '') {
  dialog.className = css
  $('dialogBody').onclick = null
  $('dialogBody').innerHTML =
    '<div class="dialog-head"><h2 id="dialogTitle">' +
    esc(title) +
    '</h2><button class="dialog-x" id="close" aria-label="닫기">' +
    icon('x', 19) +
    '</button></div>' +
    content
  $('close').onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) {
    const r = dialog.getBoundingClientRect()
    if (
      event.clientX < r.left ||
      event.clientY < r.top ||
      event.clientX > r.right ||
      event.clientY > r.bottom
    )
      dialog.close()
  }
})
export function confirmAction(title, text, button, callback) {
  modal(
    title,
    '<p class="description">' +
      esc(text) +
      '</p><div class="dialog-actions"><button id="reject" class="plain">취소</button><button id="accept" class="primary">' +
      esc(button) +
      '</button></div>',
    'confirm',
  )
  $('reject').onclick = () => dialog.close()
  $('accept').onclick = () => {
    dialog.close()
    callback()
  }
}
let timeout
export function toast(text) {
  const el = $('toast')
  clearTimeout(timeout)
  el.textContent = text
  el.hidden = false
  timeout = setTimeout(() => {
    el.hidden = true
  }, 3100)
}
export function action(id, symbol, text) {
  $(id).innerHTML = icon(symbol, 19) + esc(text)
}
export function activate(container, selector, handler) {
  for (const btn of container.querySelectorAll(selector)) btn.onclick = () => handler(btn.dataset, btn)
}
