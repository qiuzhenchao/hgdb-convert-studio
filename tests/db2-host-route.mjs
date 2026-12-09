// @ts-check
// 可选集成检查：直接调用 Host 侧路由处理器，验证 Db2 连接测试、读取对象与依赖。
// 需要本机可用的 Db2 实例：DSH_DB2_URL / DSH_DB2_USER / DSH_DB2_PASSWORD / DSH_DB2_SCHEMA。
// 用法：node tests/db2-host-route.mjs
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const jdbcUrl = process.env.DSH_DB2_URL ?? 'jdbc:db2://127.0.0.1:50000/test'
const [, host, portText, databaseFromUrl] = /^jdbc:db2:\/\/([^:/]+):(\d+)\/(.+)$/.exec(jdbcUrl) ?? []
const port = Number(portText)
const database = process.env.DSH_DB2_DATABASE ?? databaseFromUrl ?? 'test'
const user = process.env.DSH_DB2_USER ?? 'db2admin'
const password = process.env.DSH_DB2_PASSWORD ?? ''
const schema = process.env.DSH_DB2_SCHEMA ?? 'DB2ADMIN'
if (!host || !Number.isInteger(port) || password === '') {
  console.error('需要 DSH_DB2_URL / DSH_DB2_PASSWORD（例如 jdbc:db2://127.0.0.1:50000/test）')
  process.exit(2)
}

/** @type {Map<string, (req: any, res: any) => Promise<unknown>>} */
const routes = new Map()
const ctx = {
  get: () => undefined,
  effect: (/** @type {() => unknown} */ register) => register(),
  webServer: {
    register: (/** @type {{path: string, handler: (req: any, res: any) => Promise<unknown>}} */ route) => {
      routes.set(route.path, route.handler)
      return route
    },
  },
}
apply(ctx)

async function call(/** @type {string} */ path, /** @type {unknown} */ body) {
  const handler = routes.get(path)
  assert.ok(handler, `route ${path} is registered`)
  const request = {
    method: 'POST',
    headers: { host: '127.0.0.1', 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify(body))
    },
  }
  let payload = ''
  const response = {
    statusCode: 0,
    setHeader() {},
    end(/** @type {string} */ text) { payload = text },
  }
  await handler(request, response)
  return JSON.parse(payload)
}

const base = { kind: 'db2', host, port, database, user, password, schema }

const tested = await call('/api/hgdb-convert-studio/test', base)
assert.equal(tested.ok, true, `connection test failed: ${tested.message}`)
console.log('PASS connection test:', tested.message)

const version = await call('/api/hgdb-convert-studio/version', {})
console.log('PASS version route:', version.version)

const read = await call('/api/hgdb-convert-studio/read-objects', { ...base, types: ['TABLE'], limit: 50 })
assert.equal(read.ok, true, `read failed: ${read.message}`)
const names = read.objects.map((/** @type {{name: string}} */ item) => item.name)
assert.ok(names.includes('CUSTOMER'), `CUSTOMER missing from ${names.join(',')}`)
console.log('PASS read objects:', names.join(', '))

const deps = await call('/api/hgdb-convert-studio/dependencies', { ...base, name: 'ORDERS' })
assert.equal(deps.ok, true, `dependencies failed: ${deps.message}`)
const depNames = deps.items.map((/** @type {{name: string}} */ item) => item.name)
assert.ok(depNames.includes('CUSTOMER'), `CUSTOMER missing from dependencies ${depNames.join(',')}`)
console.log('PASS dependencies:', depNames.join(', '))

// 空密码：Host 必须给出可操作提示，而不是让 Db2 驱动抛“密码长度为 0”
const emptyPassword = await call('/api/hgdb-convert-studio/read-objects', { ...base, password: '', types: ['TABLE'], limit: 10 })
assert.equal(emptyPassword.ok, false)
assert.match(emptyPassword.message, /密码为空/)
console.log('PASS empty password guard:', emptyPassword.message)