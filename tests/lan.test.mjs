import { chooseLAN } from '../scripts/lan.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
const net = (address, internal = false) => ({ address, family: 'IPv4', internal })
const fixture = {
  lo0: [net('127.0.0.1', true)],
  bridge0: [net('192.168.64.1')],
  utun0: [net('10.20.20.1')],
  en0: [net('192.168.71.3')],
  en1: [net('10.14.4.1')],
}
test('LAN play chooses a single private address and never falls back to a public listener', () => {
  assert.equal(chooseLAN(fixture), '192.168.71.3')
  assert.equal(chooseLAN(fixture, '0.0.0.0'), '192.168.71.3')
  assert.equal(chooseLAN(fixture, '10.14.4.1'), '10.14.4.1')
  assert.equal(chooseLAN(fixture, '192.168.64.1'), undefined)
  assert.equal(chooseLAN({ en0: [net('203.0.113.7')] }), undefined)
  assert.equal(chooseLAN({}), undefined)
})
