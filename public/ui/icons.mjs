// The toolbar and command keys use a shared set of rounded line icons.
const paths = {
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-1a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v1',
  friends:
    'M12 8a3.7 3.7 0 1 1-7.4 0A3.7 3.7 0 1 1 12 8M2 20v-1a5.4 5 0 0 1 5.4-5h1.8a5.4 5 0 0 1 5.4 5v1M16 5a3.3 3.3 0 0 1 0 6.6M17.5 14.2A5.1 5 0 0 1 22 19v1',
  book: 'M12 6c-3-2-7-2.7-10-1.3v14c3-1.4 7-.7 10 1.3 3-2 7-2.7 10-1.3v-14C19 3.3 15 4 12 6v14',
  sound: 'M11.5 3.7L6 8.4H2.8v7.2H6l5.5 4.7zM15.5 8a5.6 5.6 0 0 1 0 8M18.5 4.6a10 10 0 0 1 0 14.8',
  mute: 'M11.5 3.7L6 8.4H2.8v7.2H6l5.5 4.7zM16 9.4l5.4 5.4m0-5.4L16 14.8',
  settings:
    'M10 2h4l.7 2.7 1.8 1 2.7-.8 2 3.4-2 2 .1 2.8 2 2-2 3.4-2.8-.8-1.8 1L14 22h-4l-.7-3-1.8-1.1-2.7.8-2-3.4 2-2v-2.6l-2-2 2-3.5 2.7.8 1.8-1z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0',
  check: 'M4 12l5 5L20 6',
  x: 'M5.5 5.5l13 13m0-13l-13 13',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  up: 'M12 20V4M5 11l7-7 7 7',
  next: 'M3 12h18m-7-7 7 7-7 7',
  back: 'M21 12H3m7-7-7 7 7 7',
  down: 'M6 9l6 6 6-6',
  chev: 'M9 6l6 6-6 6',
  step: 'M12 21V4M5 11l7-7 7 7',
  right: 'M4 20v-6c0-4 2-6 6-6h10m-5-5 5 5-5 5',
  left: 'M20 20v-6c0-4-2-6-6-6H4m5-5L4 8l5 5',
  jump: 'M3 17C6-2 17-1 21 16m-6-3 6 4 1-7M3 21h4m10 0h4',
  center:
    'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  camera:
    'M9 7l3-3h4l2.5 3h2q1.5 0 1.5 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2z M16.4 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  leftCam: 'M6.5 6.5l-4 4 4 4M3 10.5c5.1-4 18-2.8 18 2 0 2.7-5.1 5.3-11.6 4.4',
  rightCam: 'M17.5 6.5l4 4-4 4M21 10.5c-5.1-4-18-2.8-18 2 0 2.7 5.1 5.3 11.6 4.4',
  top: 'M2 8l10-5 10 5-10 5z M2 12l10 5 10-5M2 16l10 5 10-5',
  reset: 'M4 4v6h6M4.3 9.2A8.3 8.3 0 1 1 5 16',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2zM7 10V7a5 5 0 0 1 10 0v3M12 14v3',
  prev: 'M20 5L9.1 12 20 19zM5 5v14',
  undo: 'M9 5L3 11l6 6M3 11h10a7 7 0 0 1 7 7',
  redo: 'M15 5l6 6-6 6M21 11H11a7 7 0 0 0-7 7',
  code: 'M6.4 6.8L1 12l5.4 5.2M17.6 6.8L23 12l-5.4 5.2M14.3 3l-4.5 18',
  compile: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.3 9.1C9.9 5.8 15 6 15 9.4c0 2.3-3 2-3 4.8M12 17.3v.1',
  chip: 'M8 3v3m8-3v3m-8 12v3m8-3v3M3 8h3m-3 8h3m12-8h3m-3 8h3M6 6h12v12H6zM10 10h4v4h-4z',
  terminal: 'M4 5l7 6-7 6M12 18h8',
  puzzle: 'M4 13H2v-3h2V4h6a2 2 0 1 1 4 0h6v6a2 2 0 1 1 0 4v6h-6a2 2 0 1 0-4 0H4z',
  bulb: 'M9.5 17.4h5C14.5 14 19 13.4 19 8.9a7 7 0 1 0-14 0c0 4.5 4.5 5.1 4.5 8.5zM10 21h4M12 17v-5l-2-2m2 2 2-2',
  play: 'M6 4.7q0-2 1.8-.9l12 7q2 1.2 0 2.4l-12 7q-1.8 1.1-1.8-.9z',
  stop: 'M6 5h12q1 0 1 1v12q0 1-1 1H6q-1 0-1-1V6q0-1 1-1z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  skip: 'M4 5l10.9 7L4 19zM19 5v14',
  speed: 'M2 16a10 10 0 1 1 20 0M12 14l5-6M12 15v1M2 18h20',
  star: 'M12 2.7l3.1 6.1 6.8 1L17 14.5l1.2 6.8-6.2-3.2-6.2 3.2L7 14.5 2.1 9.8l6.8-1z',
  flag: 'M4 22V3M4 4c5-5 11 5 16 0v10c-6 5-11-5-16 0',
  sprout: 'M12 21v-5C4 16 2 12 2 7c6 0 10 3 10 9 0-8 3-13 10-13 0 6-3 10-10 10',
  link: 'M10 13a5 5 0 0 0 7.1.2l3-3a5 5 0 0 0-7.1-7l-1.6 1.6 M14 11a5 5 0 0 0-7.1-.2l-3 3a5 5 0 1 0 7.1 7l1.6-1.6',
  save: 'M6 9H4q-1 0-1 1v10q0 1 1 1h16q1 0 1-1V10q0-1-1-1h-2M12 2v13m-4-4 4 4 4-4',
  copy: 'M8 8h12v13H8zM4 16H3V3h12v1',
  chat: 'M21 11q0 8-9 8H9l-6 3 1.4-6Q2 14 2 11q0-8 9.5-8T21 11M8 11h.1m4 0h.1m4 0h.1',
  home: 'M3 10l9-8 9 8M5 9v12h5v-7h4v7h5V9',
  bag: 'M4 20v-9q0-6 8-6t8 6v9q0 1-1 1H5q-1 0-1-1zM9 5V4q0-2 3-2t3 2v1M8 21v-6q0-2 2-2h4q2 0 2 2v6M10 9h4',
  exit: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  bug: 'M6 13a6 7 0 0 0 12 0V8H6zM9 8V6a3 3 0 1 1 6 0v2M4 6l2 2m14-2-2 2M3 13h3m12 0h3M4 20l3-3m13 3-3-3M12 12v8',
  full: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5',
  wave: 'M3 14c3 0 3-4 6-4s3 4 6 4 3-4 6-4M3 19c3 0 3-4 6-4s3 4 6 4 3-4 6-4M3 9c3 0 3-4 6-4s3 4 6 4 3-4 6-4',
  send: 'M3 4l18 8-18 8 2-8zM5 12h8',
}
export function icon(name, size = 20) {
  const fill = ['play', 'stop', 'pause', 'star', 'skip', 'prev'].includes(name) ? 'currentColor' : 'none'
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="' +
    fill +
    '" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    (paths[name] || paths.code) +
    '"/></svg>'
  )
}
export function addIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el instanceof HTMLElement) el.innerHTML = icon(el.dataset.icon, +el.dataset.size || 20)
  }
}
