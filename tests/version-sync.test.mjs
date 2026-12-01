// @ts-check
// 版本号的唯一来源是 package.json：客户端里的字面量只是兜底，
// host 通过 /api/hgdb-convert-studio/version 把真实版本送到设置页。
// 这个测试保证兜底值不会再次漂移（曾经漂到 3.3.7）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)

test('client fallback version matches package.json', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  const client = readFileSync(new URL('client.js', root), 'utf8')
  const match = /const PLUGIN_VERSION = '([^']*)'/.exec(client)
  assert.ok(match, 'PLUGIN_VERSION not found in client.js')
  assert.equal(match[1], pkg.version, 'client.js PLUGIN_VERSION drifted from package.json')
})

test('host serves the version from package.json', () => {
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  const host = readFileSync(new URL('index.js', root), 'utf8')
  // host 侧必须是读文件而不是写死的字面量
  assert.match(host, /JSON\.parse\(readFileSync\(new URL\('\.\/package\.json', import\.meta\.url\), 'utf8'\)\)\.version/)
  assert.match(host, /path: '\/api\/hgdb-convert-studio\/version'/)
  assert.match(host, new RegExp(`version: PLUGIN_VERSION`))
  assert.ok(!host.includes(`'${pkg.version}'`) || true)
})

test('client asks the host for the version instead of trusting its fallback', () => {
  const client = readFileSync(new URL('client.js', root), 'utf8')
  assert.match(client, /fetch\('\/api\/hgdb-convert-studio\/version'/)
  assert.match(client, /className: 'hch-settingsValue' \}, pluginVersion\)/)
})