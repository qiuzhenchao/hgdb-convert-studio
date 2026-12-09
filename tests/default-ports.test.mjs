// @ts-check
// 连接表单里「默认端口」的取值：HGDB 的 PostgreSQL 协议监听在 5866，
// 普通 PostgreSQL 才是 5432；MySQL 兼容目标与 MySQL 源都用 3306。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
let definition
runInNewContext(
  source.replace(
    '__convertLocally: convertLocally,',
    '__convertLocally: convertLocally, __defaultPortFor: defaultPortFor,',
  ),
  { window: { __ModuleLoader__: { load(/** @type {unknown} */ value) { definition = value } } } },
)

const factory = /** @type {{ factory: (require: () => unknown) => Record<string, any> }} */ (definition)
const { __defaultPortFor: defaultPortFor } = factory.factory(() => ({}))

test('HGDB PostgreSQL-protocol target defaults to 5866', () => {
  assert.equal(defaultPortFor('hgdb'), '5866')
  assert.equal(defaultPortFor('hgdb-pg'), '5866')
})

test('plain PostgreSQL target keeps 5432', () => {
  assert.equal(defaultPortFor('postgresql'), '5432')
})

test('Oracle-compatible target defaults to 1521', () => {
  assert.equal(defaultPortFor('hgdb-oracle'), '1521')
  assert.equal(defaultPortFor('oracle'), '1521')
})

test('MySQL-compatible target and MySQL source default to 3306', () => {
  assert.equal(defaultPortFor('hgdb-mysql'), '3306')
  assert.equal(defaultPortFor('mysql'), '3306')
})

test('Db2 source defaults to the instance listener port 50000', () => {
  assert.equal(defaultPortFor('db2'), '50000')
})