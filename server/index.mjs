import { createServer } from './http.mjs'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3056)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT는 1~65535 사이의 정수입니다.')

createServer().listen(port, host, () => {
  const address = host.includes(':') ? '[' + host + ']' : host
  console.log('루프 아일랜드  http://' + address + ':' + port)
})
