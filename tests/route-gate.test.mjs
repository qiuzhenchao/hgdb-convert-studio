import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const host = readFileSync(new URL('index.js', root), 'utf8')
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))

test('every route goes through the guarded registration', () => {
  const direct = host.match(/ctx\.webServer\.register\(/g) ?? []
  assert.equal(direct.length, 1, 'routes must register through the single guarded wrapper')
  const routed = host.match(/ctx\.effect\(\(\) => registerRoute\(/g) ?? []
  assert.ok(routed.length >= 10, `expected every route to use registerRoute, found ${routed.length}`)
})

test('the host Connection gate is applied before the local fallback', () => {
  const gate = host.indexOf('connectionRejection(connection, req)')
  const fallback = host.indexOf('if (!isSameOrigin(req))')
  assert.ok(gate > 0, 'connection gate call missing')
  assert.ok(fallback > gate, 'local origin check must run after the connection gate')
  assert.match(host, /ctx\.get\(['"]connection['"]\)/)
})

test('engines.dsh admits the host that already ships the connection gate', () => {
  // 0.2.3 尚未发布；latest 是 0.2.2-rc.5，它已带 ctx.connection.requestRejection。
  // 收紧到 >=0.2.3 会让包在唯一的正式版本上装不上。
  assert.equal(pkg.engines?.dsh, '>=0.2.2-rc.5')
})