import { networkInterfaces } from 'node:os'
import { pathToFileURL } from 'node:url'
import { inviteOrigin } from '../server/network.mjs'

export function chooseLAN(interfaces, preferred) {
  const entries = Object.entries(interfaces)
    .filter(([name]) => !/^(bridge|docker|veth|tun|utun|awdl|llw|vmnet|vboxnet)/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((i) => i.family === 'IPv4' && !i.internal && inviteOrigin({ address: i.address, port: 3056 }))
  if (preferred && !['127.0.0.1', 'localhost', '0.0.0.0', '::', '::1'].includes(preferred)) {
    return entries.find((i) => i.address === preferred)?.address
  }
  return entries[0]?.address
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = chooseLAN(networkInterfaces(), process.env.HOST)
  if (!host)
    throw Error('이 컴퓨터의 사설 네트워크 주소를 찾지 못했어요. Wi-Fi 연결과 HOST 설정을 확인해 주세요.')
  // Login cookies are never sent to a raw HTTP LAN address.
  const { createServer } = await import('../server/http.mjs')
  const port = Number(process.env.PORT || 3056)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT 설정을 확인해 주세요.')
  const game = createServer(undefined, {}, {})
  game.listen(port, host, () => {
    console.log('루프 아일랜드 · 같은 네트워크에서 친구와 함께')
    console.log('두 기기에서 이 주소를 여세요  http://' + host + ':' + port)
    console.log('손님 모드입니다. 신뢰하는 네트워크에서만 사용하고, 끝나면 Ctrl+C를 누르세요.')
  })
}
