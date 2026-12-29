const facing = ['북', '동', '남', '서']
const location = ({ x, z }) => z + 1 + '행 ' + (x + 1) + '열'

// Text uses map coordinates, independent of the current camera rotation.
export function describeBoard(level, map, frame) {
  const { rows } = level.cases[map]
  const bots = frame.bots || [frame]
  const players = bots.map(
    (p, i) => (i ? '나리 ' : '모리 ') + location(p) + ', ' + facing[p.dir] + '쪽을 봐요.',
  )
  const remaining = new Set(frame.stars.map(location))
  const overview = rows.map((row, z) => {
    const words = [...row].map((tile, x) => {
      if (tile === ' ') return '빈칸'
      if (tile === 'G') return '모리 도착'
      if (tile === 'H') return '나리 도착'
      if (tile === 'S') return '스위치'
      if (tile === 'B') return frame.bridge ? '열린 다리' : '닫힌 다리'
      return remaining.has(location({ x, z })) ? '별빛' : '길'
    })
    return z + 1 + '행. ' + words.join(', ') + '.'
  })
  return [
    ...players,
    '별빛 ' + frame.stars.length + '개 남음.',
    '북쪽부터 한 행씩 서쪽에서 동쪽으로 읽어요.',
    ...overview,
  ].join('\n')
}
