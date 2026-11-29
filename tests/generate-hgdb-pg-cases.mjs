import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
let definition
runInNewContext(client, { window: { __ModuleLoader__: { load(value) { definition = value } } } })
const { __convertLocally: convert } = definition.factory(() => ({}))
const cases = JSON.parse(readFileSync(new URL('./hgdb-pg-conversion-cases.json', import.meta.url), 'utf8'))
const encode = text => Buffer.from(text, 'utf8').toString('base64')

cases.push(
  ['oracle', 'GUID distinct and valid',
    'SELECT CASE WHEN SYS_GUID() <> SYS_GUID() AND LENGTH(CAST(SYS_GUID() AS TEXT)) = 36 THEN 1 ELSE 0 END FROM dual;', ['1']],
  ['oracle', 'Oracle time functions',
    'SELECT CASE WHEN SYSDATE IS NOT NULL AND SYSTIMESTAMP IS NOT NULL THEN 1 ELSE 0 END FROM dual;', ['1']],
  ['oracle', 'Oracle USER mapping',
    "SELECT CASE WHEN LOWER(USER) = 'highgo' THEN 1 ELSE 0 END FROM dual;", ['1']],
  ['mysql', 'Date and time agreement',
    'SELECT CASE WHEN NOW()::date = CURDATE() AND NOW()::time = CURTIME() THEN 1 ELSE 0 END;', ['1']],
)
for (let precision = 0; precision <= 6; precision += 1) {
  const step = 10 ** (6 - precision)
  cases.push(['mysql', `MySQL time precision ${precision}`, `SELECT CASE
    WHEN NOW(${precision}) = LOCALTIMESTAMP(${precision})
    AND NOW(${precision})::time = CURTIME(${precision})
    AND MOD(EXTRACT(MICROSECONDS FROM NOW(${precision}))::integer,${step}) = 0
    THEN 1 ELSE 0 END;`, ['1']])
}

for (const [engine, name, source, expected] of cases) {
  const result = convert(source, { engine, compat: false, target: 'pg' })
  console.log([name, encode(result.text.trim()), ...expected.map(encode)].join('\t'))
}
