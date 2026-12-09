// @ts-check
// 把 tests/db2full-parity.sql（Db2 侧）用本地规则转成目标库侧的查询，便于两边对比结果。
// 用法：node tests/build-db2-parity-pg.mjs [targetSchema]，默认 schema 为 db2full。
import { readFileSync, writeFileSync } from 'node:fs'
import { loadClientConverter } from './load-client-converter.mjs'

const schema = process.argv[2] ?? 'db2full'
const source = readFileSync(new URL('./db2full-parity.sql', import.meta.url), 'utf8')
const statements = source.split(/;\s*\n/).map(item => item.trim()).filter(Boolean)
const converter = loadClientConverter()
const converted = statements.map((sql) => {
  const result = converter.__convertLocally(sql + ';', { engine: 'db2', target: 'pg', compat: false, schema })
  if (result.text.trim() === '') throw new Error(`conversion produced no SQL: ${sql.slice(0, 80)}`)
  return result.text.trim()
})
const out = new URL('./db2full-parity.pg.sql', import.meta.url)
writeFileSync(out, converted.join('\n') + '\n', 'utf8')
console.log(`wrote ${out.pathname} (${converted.length} statements, schema ${schema})`)