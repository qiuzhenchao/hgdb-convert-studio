// @ts-check
// npm 在 `npm version` 里只会改 package.json；client.js 的兜底字面量必须同步，
// 否则 tests/version-sync.test.mjs 会失败（这条测试就是为了挡住这种漂移）。
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
const file = new URL('client.js', root)
const source = readFileSync(file, 'utf8')

const pattern = /const PLUGIN_VERSION = '([^']*)'/
const match = pattern.exec(source)
if (!match) {
  console.error('sync-version: PLUGIN_VERSION not found in client.js')
  process.exit(1)
}
if (match[1] === pkg.version) {
  console.log(`sync-version: already ${pkg.version}`)
  process.exit(0)
}

writeFileSync(file, source.replace(pattern, `const PLUGIN_VERSION = '${pkg.version}'`))
console.log(`sync-version: client.js ${match[1]} -> ${pkg.version}`)