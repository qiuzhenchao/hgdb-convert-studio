import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { runInNewContext } from 'node:vm'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
let definition
runInNewContext(client, { window: { __ModuleLoader__: { load(value) { definition = value } } } })
const { __convertLocally: convert } = definition.factory(() => ({}))
const encode = text => Buffer.from(text, 'utf8').toString('base64')
const cases = [
  ['mysql.jsonExtract', 'JSON root',
    `SELECT JSON_EXTRACT(j, '$.key') FROM (SELECT CAST('{"key":"x"}' AS JSON) AS j) q;`, 'x'],
  ['mysql.jsonExtract', 'JSON nested',
    `SELECT JSON_EXTRACT(q.j, '$.a.b') FROM (SELECT CAST('{"a":{"b":17}}' AS JSON) AS j) q;`, '17'],
  ['mysql.collation0900', 'Collation downgrade',
    "SELECT CASE WHEN ('a' COLLATE utf8mb4_0900_ai_ci) = 'a' THEN 1 ELSE 0 END;", '1'],
]

if (process.argv.includes('--objects')) {
  const objects = [
    ['VIEW', 'CREATE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW %NAME% AS SELECT 17 AS n;',
      name => 'SELECT n FROM ' + name, '17', 'mysql.viewOptions'],
    ['FUNCTION', 'CREATE FUNCTION %NAME%(n INT) RETURNS INT BEGIN IF n > 0 THEN RETURN n+1; ELSE RETURN 0; END IF; END;',
      name => 'SELECT ' + name + '(5)', '6'],
    ['PROCEDURE', 'CREATE PROCEDURE %NAME%(IN n INT, OUT result INT) BEGIN SET result = n + 2; END;',
      name => 'CALL ' + name + '(5,NULL)', '7'],
    ['TEMPORARY TABLE', "CREATE TABLE %NAME% (v SET('A','B'));",
      name => 'SELECT CAST(pg_typeof(v) AS CHAR) FROM (SELECT v FROM ' + name + ' UNION ALL SELECT NULL) q',
      'character varying', 'mysql.setType'],
    ['TEMPORARY TABLE', 'CREATE TABLE %NAME% (v POINT, SPATIAL KEY idx_spatial(v));',
      name => 'SELECT CAST(pg_typeof(v) AS CHAR) FROM (SELECT v FROM ' + name + ' UNION ALL SELECT NULL) q',
      'bytea', 'mysql.spatialIndex'],
    ['TEMPORARY TABLE', 'CREATE TABLE %NAME%(v INT) PARTITION BY HASH(v) PARTITIONS 2;',
      name => 'SELECT CAST(pg_typeof(v) AS CHAR) FROM (SELECT v FROM ' + name + ' UNION ALL SELECT NULL) q',
      'integer', 'mysql.partition'],
  ]
  for (const [kind, source, query, expected, ruleId] of objects) {
    const name = 'dsh_verify_' + randomBytes(7).toString('hex')
    const result = convert(source.replace('%NAME%', name), { engine: 'mysql', target: 'mysql' })
    const valid = ruleId ? result.applied.some(rule => rule.id === ruleId) : /LANGUAGE plmysql/i.test(result.text)
    if (!valid) throw new Error('Missing expected HGDB MySQL conversion for ' + kind)
    const ddl = kind === 'TEMPORARY TABLE'
      ? result.text.replace(/^CREATE TABLE\b/i, 'CREATE TEMPORARY TABLE') : result.text
    console.log([kind, name, encode(ddl), encode(query(name)), expected].join('\t'))
  }
} else for (const [ruleId, name, source, expected] of cases) {
  const result = convert(source, { engine: 'mysql', target: 'mysql', compat: false })
  if (!result.applied.some(rule => rule.id === ruleId)) throw new Error('Expected ' + ruleId + ' in ' + name)
  console.log([name, encode(result.text.trim()), encode(expected)].join('\t'))
}
