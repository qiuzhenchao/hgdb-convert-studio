import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
let definition
runInNewContext(client.replace('__convertLocally: convertLocally,', '__convertLocally: convertLocally, __regexRules: [LOCAL_RULES, MYSQL_RULES], executionRevision, executionDestination, canRecoverExecution, makeTaskBackup, parseTaskBackup, sealTaskBackup, verifyTaskBackup, canReplaceManualResult, workbenchFileState, executionDropImpact, deploymentExpectations, deploymentCatalog, missingExecutionDependency, compareExecutionRuns,'), {
  crypto: webcrypto, TextEncoder,
  window: { __ModuleLoader__: { load(value) { definition = value } } },
})
const { __convertLocally: convert, __regexRules: rules, executionRevision, executionDestination, canRecoverExecution, __deps, __drop } = definition.factory(() => ({}))
test('AI conversion only accepts collected output after the session becomes idle', async () => {
  let collect
  let calls = 0
  let archived = 0
  let finishes = false
  let malformed = false
  definition.factory(() => ({})).apply({
    effect: callback => callback(),
    locale: { register() {}, bind: () => key => key },
    slots: {
      inject(name, callback) { if (name === 'main') callback() },
      register(slot) { collect = slot.inject().collect },
    },
    remote: { session: { async wait() {
      calls += 1
      if (malformed) return { state: { cursor: calls }, reason: 'idle', output: {} }
      return {
        state: { cursor: calls },
        reason: finishes && calls === 30 ? 'idle' : 'timeout',
        output: { records: calls === 1 ? [{
          event: { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'SELECT 1;' }] } } },
        }] : [] },
      }
    } } },
    workspaces: { async archiveSession() { archived += 1 } },
  })
  const timedOut = await collect('test-session')
  assert.equal(calls, 30)
  assert.equal(timedOut.ok, false)
  assert.equal(timedOut.message, 'conversionWaitTimeout')
  assert.equal(timedOut.text, undefined)
  calls = 0
  finishes = true
  const completed = await collect('test-session')
  assert.equal(calls, 30)
  assert.equal(completed.ok, true)
  assert.equal(completed.text, 'SELECT 1;')
  malformed = true
  const invalid = await collect('test-session')
  assert.equal(invalid.ok, false)
  assert.equal(invalid.message, 'conversionInvalidResponse')
  assert.equal(archived, 3)
})
test('execution history only compares objects included in the selected run', () => {
  const { compareExecutionRuns } = definition.factory(() => ({}))
  const before = { objects: [{ id: 'a', status: 'error' }, { id: 'b', status: 'ok' }, { id: 'old', status: 'error' }] }
  const after = { objects: [{ id: 'a', status: 'ok' }, { id: 'b', status: 'error' }, { id: 'c', status: 'unknown' }] }
  const compared = compareExecutionRuns(after, before)
  assert.equal(compared.recovered.map(item => item.id).join(), 'a')
  assert.equal(compared.failures.map(item => item.id).join(), 'b')
  assert.equal(compared.unknown.map(item => item.id).join(), 'c')
})
test('remediation suggests a qualified ADD COLUMN only for simple missing columns', () => {
  const { deploymentExpectations, deploymentCatalog } = definition.factory(() => ({}))
  const expected = deploymentExpectations('CREATE TABLE test.t (id INT PRIMARY KEY, "note" VARCHAR(20), required INT NOT NULL);')
  const compare = deploymentCatalog([['SCOPE', 'test'], ['OBJECT', 't', 'TABLE'], ['COLUMN', 't', 'id'], ['PRIMARY', 't']], false)
  const result = compare(expected)
  assert.equal(result.remedies.length, 1)
  assert.equal(result.remedies[0].sql, 'ALTER TABLE "test"."t" ADD COLUMN "note" VARCHAR(20);')
  assert.equal(result.missing.join(), 'test.t."note",test.t.required')
})
test('workbench distinguishes execution success, verification differences and stale manual SQL', () => {
  const { workbenchFileState } = definition.factory(() => ({}))
  const file = { status: 'ok', manualResult: true, execStatus: 'ok', deploymentCheck: { status: 'missing' } }
  const valid = workbenchFileState(file)
  assert.equal(valid.conversion, 'manual')
  assert.equal(valid.execution, 'ok')
  assert.equal(valid.verificationDifference, true)
  const stale = workbenchFileState({ ...file, requiresReconversion: true })
  assert.equal(stale.conversion, 'stale')
  assert.equal(stale.converted, false)
  assert.equal(stale.execution, 'idle')
  assert.equal(stale.verificationDifference, false)
  assert.equal(workbenchFileState({ ...file, execStatus: 'unknown' }).execution, 'unknown')
  assert.equal(workbenchFileState({ ...file, execStatus: 'deleted' }).execution, 'deleted')
})
test('upstream failure lookup requires a named missing database object', () => {
  const { missingExecutionDependency } = definition.factory(() => ({}))
  assert.equal(missingExecutionDependency('relation "test.parent" does not exist'), 'parent')
  assert.equal(missingExecutionDependency("Table 'test.parent' doesn't exist"), 'parent')
  assert.equal(missingExecutionDependency('function test.calculate(integer) does not exist'), 'calculate')
  assert.equal(missingExecutionDependency('permission denied for table parent'), '')
})
test('deployment checks distinguish missing columns and keys from an unchecked cross-schema object', () => {
  const { deploymentExpectations, deploymentCatalog } = definition.factory(() => ({}))
  const expected = deploymentExpectations('CREATE TABLE test.t (id int PRIMARY KEY, "Tag" text DEFAULT \'a,(b)\'); CREATE VIEW other.v AS SELECT 1;')
  const check = deploymentCatalog([['SCOPE', 'test'], ['OBJECT', 't', 'TABLE'], ['COLUMN', 't', 'id']], false)
  const result = check(expected)
  assert.equal(result.status, 'missing')
  assert.equal(result.missing.join(','), 'test.t."Tag",test.t PRIMARY KEY')
  assert.equal(result.skipped, 1)
})
test('deployment checks report type, length, nullability, default and foreign-key differences', () => {
  const { deploymentExpectations, deploymentCatalog } = definition.factory(() => ({}))
  const expected = deploymentExpectations("CREATE TABLE t (name varchar(12) NOT NULL DEFAULT 'new', id int REFERENCES test.parent(id));")
  const check = deploymentCatalog([
    ['SCOPE', 'test'], ['OBJECT', 't', 'TABLE'],
    ['COLUMN', 't', 'name', 'character varying', '32', 'YES', "'old'::character varying"],
    ['COLUMN', 't', 'id', 'bigint', '', 'YES', ''],
  ], false)
  const result = check(expected)
  assert.equal(result.missing.join('; '), "t.name LENGTH 12 → 32; t.name NOT NULL; t.name DEFAULT 'new' → 'old'::character varying; t.id TYPE int → bigint; t.id REFERENCES test.parent(id)")
})
test('task backups keep SQL and execution history without connection fields', () => {
  const { makeTaskBackup, parseTaskBackup } = definition.factory(() => ({}))
  const task = { id: 'task', name: 'Example', schema: 'test', sourceId: 'source', targetId: 'target', password: 'omit' }
  const files = [{ taskId: 'task', name: 'a.sql', sql: 'SELECT 1', result: 'SELECT 1', execStatus: 'ok', password: 'omit' }]
  const raw = JSON.stringify(makeTaskBackup(task, files))
  assert.doesNotMatch(raw, /password|sourceId|targetId|omit/)
  assert.equal(parseTaskBackup(raw).files[0].execStatus, 'ok')
  assert.throws(() => parseTaskBackup(raw.replace('"version":1', '"version":3')))
})
test('task backups retain SQL entered into automatically created files', () => {
  const { makeTaskBackup } = definition.factory(() => ({}))
  const blank = { taskId: 't', autoBlank: true, sql: '', result: '' }
  const backup = makeTaskBackup({ id: 't', name: 'Backup' }, [
    { ...blank, name: 'sql-01.sql' },
    { ...blank, name: 'sql-02.sql', sql: 'SELECT 1;', sourceObjectUnconfirmed: true },
    { ...blank, name: 'renamed.sql' },
  ])
  assert.equal(backup.files.map(file => file.name).join(','), 'sql-02.sql,renamed.sql')
  assert.equal(backup.files[0].sql, 'SELECT 1;')
  assert.equal(backup.files[0].sourceObjectUnconfirmed, true)
})
test('sealed backup rejects changed SQL and missing objects while legacy backups remain readable', async () => {
  const { makeTaskBackup, parseTaskBackup, sealTaskBackup, verifyTaskBackup } = definition.factory(() => ({}))
  const legacy = makeTaskBackup({ id: 't', name: 'Backup' }, [
    { taskId: 't', name: 'x.sql', sql: 'SELECT 1', result: 'SELECT 2', manualResult: true },
  ])
  assert.equal(await verifyTaskBackup(legacy), false)
  const sealed = parseTaskBackup(JSON.stringify(await sealTaskBackup(legacy)))
  assert.equal(await verifyTaskBackup(sealed), true)
  assert.equal(sealed.files[0].manualResult, true)
  await assert.rejects(verifyTaskBackup({ ...sealed, files: [] }))
  await assert.rejects(verifyTaskBackup({ ...sealed, files: [{ ...sealed.files[0], sql: 'SELECT 3' }] }))
})
test('automatic conversion cannot replace a manual result without explicit approval', () => {
  const { canReplaceManualResult } = definition.factory(() => ({}))
  const file = { manualResult: true }
  assert.equal(canReplaceManualResult(file, { status: 'ok' }), false)
  assert.equal(canReplaceManualResult(file, { status: 'error' }), false)
  assert.equal(canReplaceManualResult(file, { status: 'ok', replaceManual: true }), true)
  assert.equal(canReplaceManualResult(file, { status: 'ok', manualResult: true }), true)
  assert.equal(canReplaceManualResult({}, { status: 'ok' }), true)
})
test('drop impact detects quoted objects and excludes comments and string literals', () => {
  const { executionDropImpact } = definition.factory(() => ({}))
  const sql = "-- DROP TABLE skip;\nSELECT 'DROP TABLE skip';\nDROP TABLE IF EXISTS \"test\".\"inventory\"; DROP VIEW IF EXISTS old_view;"
  assert.equal(executionDropImpact(sql).map(drop => drop.type + ' ' + drop.name).join(','),
    'TABLE "test"."inventory",VIEW old_view')
})
test('package drop export separates leading DROP statements with comments', () => {
  const { __drop: { dropPreambleOf }, executionDropImpact } = definition.factory(() => ({}))
  const sql = '-- Migration note\nDROP PACKAGE BODY "TEST"."PKG_ERP_CCT";\n/* package spec */\n'
    + 'DROP PACKAGE IF EXISTS "TEST"."PKG_ERP_CCT";\nCREATE OR REPLACE PACKAGE test.pkg_erp_cct AS\nEND;'
  const { drops, rest } = dropPreambleOf(sql)
  assert.deepEqual(Array.from(drops), [
    'DROP PACKAGE BODY "TEST"."PKG_ERP_CCT";',
    'DROP PACKAGE IF EXISTS "TEST"."PKG_ERP_CCT";',
  ])
  assert.match(rest, /Migration note[\s\S]*package spec[\s\S]*CREATE OR REPLACE PACKAGE/)
  assert.equal(executionDropImpact(rest).length, 0)
  assert.equal(dropPreambleOf('SELECT 1;\nDROP PACKAGE test.pkg_erp_cct;').drops.length, 0)
})
test('PG trigger is dropped before its function even if the stored SQL only drops the function', () => {
  const { orderPgTriggerDrops } = definition.factory(() => ({})).__drop
  const routine = 'DROP FUNCTION IF EXISTS test.trg_order_items_ai_fn() CASCADE;'
  const trigger = 'DROP TRIGGER IF EXISTS trg_order_items_ai ON test.order_items;'
  const create = 'CREATE OR REPLACE FUNCTION test.trg_order_items_ai_fn() RETURNS trigger AS $$ BEGIN RETURN NEW; END; $$ LANGUAGE plpgsql;\n'
    + 'CREATE TRIGGER trg_order_items_ai AFTER INSERT ON test.order_items\nFOR EACH ROW EXECUTE FUNCTION test.trg_order_items_ai_fn();'
  assert.deepEqual(Array.from(orderPgTriggerDrops([routine], create)), [trigger, routine])
  assert.deepEqual(Array.from(orderPgTriggerDrops([routine, trigger], create)), [trigger, routine])
  assert.deepEqual(Array.from(orderPgTriggerDrops([routine], create.replace('EXECUTE FUNCTION test.', 'EXECUTE FUNCTION another.'))), [routine])
})
test('execution order follows created object names inside arbitrary SQL filenames', () => {
  const { planDependencyOrder } = definition.factory(() => ({})).__drop
  const child = { id: 'child', name: 'import1.sql', result: 'CREATE VIEW child AS SELECT * FROM parent;' }
  const parent = { id: 'parent', name: 'import2.sql', result: 'CREATE TABLE parent (id int);' }
  assert.equal(planDependencyOrder([child, parent], file => file === child ? ['parent'] : []).map(file => file.id).join(','), 'parent,child')
  let cycle
  planDependencyOrder([child, parent], file => file === child ? ['parent'] : ['child'], path => { cycle = path })
  assert.equal(cycle.map(file => file.id).join(','), 'child,parent,child')
})
test('a package body is always ordered after its package spec', () => {
  const { planDependencyOrder } = definition.factory(() => ({})).__drop
  const spec = { id: 'spec', name: 'PKG_ERP_PL.sql', result: 'CREATE OR REPLACE PACKAGE test.pkg_erp_pl AS\n  FUNCTION count_rows RETURN NUMBER;\nEND;\n' }
  const body = { id: 'body', name: 'PKG_ERP_PL.sql', result: 'CREATE OR REPLACE PACKAGE BODY test.pkg_erp_pl AS\n  FUNCTION count_rows RETURN NUMBER IS\n  BEGIN\n    RETURN 1;\n  END;\nEND;\n' }
  const unrelated = { id: 'other', name: 'OTHER.sql', result: 'CREATE TABLE other (id int);' }
  assert.equal(planDependencyOrder([body, spec], () => []).map(file => file.id).join(','), 'spec,body')
  const mixed = planDependencyOrder([body, unrelated, spec], () => []).map(file => file.id)
  assert.ok(mixed.indexOf('spec') < mixed.indexOf('body'), mixed.join(','))
  // 规范与包体在同一个文件里时不要自依赖
  const both = { id: 'both', name: 'PKG.sql', result: 'CREATE OR REPLACE PACKAGE test.p AS END;\nCREATE OR REPLACE PACKAGE BODY test.p AS END;\n' }
  assert.equal(planDependencyOrder([both], () => []).map(file => file.id).join(','), 'both')
})
test('a trigger function is unblocked by dropping its trigger first', () => {
  const create = 'CREATE OR REPLACE FUNCTION trg_order_items_ai_fn() RETURNS trigger LANGUAGE plpgsql AS $trg$\n'
    + 'BEGIN\n  RETURN NEW;\nEND;\n$trg$;\n'
    + 'CREATE TRIGGER trg_order_items_ai AFTER INSERT ON public.sales_order_items FOR EACH ROW EXECUTE FUNCTION trg_order_items_ai_fn();'
  const drops = ['DROP FUNCTION IF EXISTS trg_order_items_ai_fn();']
  assert.deepEqual(Array.from(__drop.withTriggerFunctionDrops(drops, create, 'postgresql')), [
    'DROP TRIGGER IF EXISTS trg_order_items_ai ON public.sales_order_items;',
    'DROP FUNCTION IF EXISTS trg_order_items_ai_fn();',
  ])
  // MySQL 兼容目标不接受 DROP TRIGGER，改用 CASCADE 连触发器一起删
  assert.deepEqual(Array.from(__drop.withTriggerFunctionDrops(drops, create, 'mysql')),
    ['DROP FUNCTION IF EXISTS trg_order_items_ai_fn() CASCADE;'])
  // 没有 CREATE TRIGGER 绑定时保持原样
  assert.deepEqual(Array.from(__drop.withTriggerFunctionDrops(drops, 'CREATE TABLE t (id int);', 'postgresql')), drops)
})
test('execution planner handles a chain of 10,000 objects without recursive stack growth', () => {
  const { planDependencyOrder } = definition.factory(() => ({})).__drop
  const files = Array.from({ length: 10000 }, (_, index) => ({
    id: index, name: `object_${index}.sql`, result: `CREATE TABLE object_${index} (id int);`,
  }))
  const ordered = planDependencyOrder(files, file => file.id < 9999 ? [`object_${file.id + 1}`] : [])
  assert.equal(ordered.length, 10000)
  assert.equal(ordered[0].id, 9999)
  assert.equal(ordered.at(-1).id, 0)
})
test('execution recovery rejects stale conversions and newer attempts', () => {
  const file = { id: 'file', taskId: 'task', result: 'SELECT 1;', convertedAt: 10 }
  const record = { taskId: 'task', at: 20, revisions: { file: executionRevision(file) } }
  const outcome = { execStatus: 'ok', execAt: 25 }
  assert.equal(canRecoverExecution(file, record, outcome), true)
  assert.equal(canRecoverExecution({ ...file, result: 'SELECT 2;' }, record, outcome), false)
  assert.equal(canRecoverExecution({ ...file, execAttemptAt: 30 }, record, outcome), false)
  const conn = { id: 'target', kind: 'hgdb-pg', host: 'localhost', port: 5432, database: 'test', user: 'user' }
  assert.notEqual(executionDestination(conn, 'first'), executionDestination(conn, 'second'))
  assert.notEqual(executionDestination(conn, 'first'), executionDestination({ ...conn, database: 'other' }, 'first'))
})
const cases = JSON.parse(readFileSync(new URL('./local-rule-cases.json', import.meta.url), 'utf8'))
const options = engine => ({ engine, compat: false, target: 'pg' })

for (const [engine, id, sql, expected] of cases) {
  test(id + ' · ' + sql, () => {
    const result = convert(sql, options(engine))
    assert.ok(result.applied.some(rule => rule.id === id), result.text)
    assert.ok(result.text.includes(expected), result.text)
  })
  test(id + ' preserves native syntax on the matching compatibility link · ' + sql, () => {
    const config = engine === 'oracle'
      ? { engine, compat: true, target: 'pg' }
      : { engine, compat: false, target: 'mysql' }
    const result = convert(sql, config)
    const normalize = value => value.trim().replace(/\(\s*\n\s*/g, '(')
      .replace(/\s*\n\s*\)/g, ')').replace(/\s+/g, ' ')
    assert.equal(normalize(result.text), normalize(sql))
    assert.ok(!result.applied.some(rule => rule.id === id))
  })
}
for (const [index, engine] of ['oracle', 'mysql'].entries()) {
  test(engine + ' rule inventory has positive fixtures', () => {
    const covered = new Set(cases.filter(row => row[0] === engine).map(row => row[1]))
    assert.deepEqual([...new Set(rules[index].map(rule => rule.id))].filter(id => !covered.has(id)), [])
  })
  for (const [, id, sample] of cases.filter(row => row[0] === engine)) {
    test(id + ' leaves comments and string literals untouched · ' + sample, () => {
      const literal = "'" + sample.replaceAll("'", "''") + "'"
      const comment = '-- ' + sample
      const block = '/* ' + sample + ' */'
      const result = convert(comment + '\n' + block + '\nSELECT ' + literal + ';', options(engine))
      assert.ok(!result.applied.some(rule => rule.id === id), result.text)
      assert.ok(result.text.includes(comment), result.text)
      assert.ok(result.text.includes(block), result.text)
      assert.ok(result.text.includes(literal), result.text)
    })
  }
}

const pg = sql => convert(sql, options('oracle'))
const mysqlPg = sql => convert(sql, options('mysql'))
const mysqlCompat = sql => convert(sql, { ...options('mysql'), target: 'mysql' })

test('Oracle dynamic SQL with bind placeholders requires review on the PG link', () => {
  const source = "BEGIN EXECUTE IMMEDIATE 'SELECT :1 + :other FROM dual' INTO n USING 2,3; END;"
  assert.ok(pg(source).warnings.includes('needsAgent'))
  assert.ok(!pg("BEGIN EXECUTE IMMEDIATE 'SELECT '':1'''; END;").warnings.includes('needsAgent'))
  assert.ok(!convert(source, { engine: 'oracle', compat: true, target: 'pg' }).warnings.includes('needsAgent'))
})

test('Oracle FORCE VIEW reports the PG dependency requirement', () => {
  const source = 'CREATE OR REPLACE FORCE VIEW v AS SELECT id FROM missing_table;'
  assert.ok(pg(source).warnings.includes('forceViewDependencies'))
  assert.ok(!pg(source.replace('FORCE', 'NOFORCE')).warnings.includes('forceViewDependencies'))
  assert.ok(!pg("SELECT 'CREATE FORCE VIEW v AS SELECT 1';").warnings.includes('forceViewDependencies'))
  assert.ok(!convert(source, { engine: 'oracle', compat: true, target: 'pg' }).warnings.includes('forceViewDependencies'))
})

test('HGDB MySQL FOUND_ROWS requires a rewrite when used as code', () => {
  assert.ok(mysqlCompat('SELECT FOUND_ROWS();').warnings.includes('mysql.foundRows'))
  assert.ok(mysqlCompat('CREATE PROCEDURE p() BEGIN SELECT FOUND_ROWS(); END;').warnings.includes('mysql.foundRows'))
  assert.ok(!mysqlCompat("CREATE PROCEDURE p() BEGIN SELECT 'FOUND_ROWS()'; END;").warnings.includes('mysql.foundRows'))
  assert.ok(!mysqlCompat("SELECT 'FOUND_ROWS()';").warnings.includes('mysql.foundRows'))
  assert.ok(!mysqlCompat('-- FOUND_ROWS()\nSELECT 1;').warnings.includes('mysql.foundRows'))
})

test('MySQL temporal zero defaults require review on the PG link', () => {
  const date = "CREATE TABLE t (d DATE DEFAULT '0000-00-00');"
  const timestamp = "CREATE TABLE t (d DATETIME DEFAULT '0000-00-00 00:00:00');"
  assert.ok(mysqlPg(date).warnings.includes('needsAgent'))
  assert.ok(mysqlPg(timestamp).warnings.includes('needsAgent'))
  assert.ok(!mysqlPg("CREATE TABLE t (s VARCHAR(20) DEFAULT '0000-00-00');").warnings.includes('needsAgent'))
  assert.ok(!mysqlCompat(date).warnings.includes('needsAgent'))
})

test('explicit definer rights require review before PG execution', () => {
  const routine = 'CREATE FUNCTION f() RETURN NUMBER AUTHID DEFINER IS BEGIN RETURN 1; END;'
  assert.ok(pg(routine).warnings.includes('needsAgent'))
  assert.ok(!pg(routine.replace('DEFINER', 'CURRENT_USER')).warnings.includes('needsAgent'))
  assert.ok(!pg("SELECT 'AUTHID DEFINER';").warnings.includes('needsAgent'))
  const native = convert(routine, { engine: 'oracle', compat: true, target: 'pg' })
  assert.match(native.text, /AUTHID DEFINER/)
  assert.ok(!native.warnings.includes('needsAgent'))
})

test('Oracle synonyms require rewrite on the PG link and stay native on the Oracle link', () => {
  const source = 'CREATE OR REPLACE SYNONYM probe_alias FOR probe_base;'
  assert.ok(pg(source).warnings.includes('needsAgent'))
  assert.ok(pg('CREATE SYNONYM probe_alias FOR probe_base;').warnings.includes('needsAgent'))
  assert.ok(!pg("SELECT 'CREATE SYNONYM probe_alias FOR probe_base';").warnings.includes('needsAgent'))
  const native = convert(source, { engine: 'oracle', compat: true, target: 'pg' })
  assert.equal(native.text.trim(), source)
  assert.ok(!native.warnings.includes('needsAgent'))
})

for (let precision = 0; precision <= 6; precision += 1) {
  test(`MySQL timestamp default and functions share statement time at precision ${precision}`, () => {
    const ddl = `CREATE TABLE t (stamp TIMESTAMP(${precision}) DEFAULT CURRENT_TIMESTAMP(${precision}));`
    const expression = mysqlPg(`SELECT NOW(${precision});`).text.trim().slice('SELECT '.length, -1)
    assert.match(expression, /statement_timestamp\(\)/)
    assert.ok(mysqlPg(ddl).text.includes(`DEFAULT ${expression}`))
    assert.ok(mysqlPg(`SELECT CURTIME(${precision});`).text.includes(`(${expression})::time`))
    assert.match(mysqlCompat(ddl).text, /DEFAULT CURRENT_TIMESTAMP\(\d\)/i)
  })
}

test('a routine declaration in a leading comment cannot shadow the real routine', () => {
  const comment = '/* CREATE FUNCTION fake() RETURN NUMBER IS BEGIN RETURN 9; END; */'
  const { text } = pg(comment + '\nCREATE FUNCTION real_fn() RETURN NUMBER IS BEGIN RETURN 1; END;')
  assert.ok(text.includes(comment), text)
  assert.match(text, /CREATE OR REPLACE FUNCTION real_fn\(\) RETURNS NUMERIC/)
  assert.match(text, /RETURN 1;/)
})

test('XML conversion preserves explicit tag spelling without changing neighboring literals', () => {
  const source = `SELECT XMLELEMENT(NAME item, NULL).getClobVal(),
    XMLELEMENT("MixedCase", '<&').getClobVal(), 'XMLELEMENT(item, 1).getClobVal()' FROM dual;`
  const { text } = pg(source)
  assert.match(text, /XMLELEMENT\(NAME "ITEM", NULL\)::text/)
  assert.match(text, /XMLELEMENT\(NAME "MixedCase", '<&'\)::text/)
  assert.ok(text.includes("'XMLELEMENT(item, 1).getClobVal()'"), text)
})

test('sequence clamps both signed bigint limits and translates cache and cycle options', () => {
  const { text } = pg('CREATE SEQUENCE s MINVALUE -999999999999999999999 MAXVALUE 999999999999999999999 NOCACHE NOCYCLE NOORDER;')
  assert.match(text, /MINVALUE -9223372036854775808 MAXVALUE 9223372036854775807 CACHE 1 NO CYCLE/)
  assert.doesNotMatch(text, /NOORDER/)
  assert.match(pg('CREATE SEQUENCE s MINVALUE -42 MAXVALUE 1024 CACHE 3 CYCLE;').text, /MINVALUE -42 MAXVALUE 1024 CACHE 3 CYCLE/)
})
test('collection domains preserve element typmods and generate a domain drop', () => {
  const { text } = convert('CREATE TYPE t AS TABLE OF VARCHAR2(20);', { ...options('oracle'), drop: true })
  assert.match(text, /DROP DOMAIN IF EXISTS t;/i)
  assert.match(text, /CREATE DOMAIN t AS VARCHAR\(20\)\[\];/i)
})
test('Oracle compatibility converts schema-qualified nested table types into array domains', () => {
  const { text } = convert('CREATE OR REPLACE TYPE test.t_erp_product_tab AS TABLE OF t_erp_product_row;', {
    ...options('oracle'), compat: true, drop: true,
  })
  assert.match(text, /DROP DOMAIN IF EXISTS test\.t_erp_product_tab;/i)
  assert.match(text, /CREATE DOMAIN test\.t_erp_product_tab AS t_erp_product_row\[\];/i)
})
test('ERP cursor collections and pipelined functions convert to PG shapes', () => {
  const fixture = readFileSync(new URL('../sql/06-erp-advanced.sql', import.meta.url), 'utf8')
  function convertFunction(name) {
    const pattern = new RegExp('^CREATE OR REPLACE FUNCTION ' + name + '\\b[\\s\\S]*?(?=^/)', 'im')
    return pg(fixture.match(pattern)[0]).text
  }
  const count = convertFunction('fn_erp_so_count')
  assert.match(count, /v_statuses VARCHAR\(10\)\[\] := ARRAY/)
  assert.match(count, /cardinality\(v_statuses\)/)
  assert.match(count, /v_statuses\[i\]/)
  assert.match(count, /FETCH v_rc INTO v_row;\s*EXIT WHEN NOT FOUND;/)
  const pipeline = convertFunction('fn_erp_top_products')
  assert.match(pipeline, /RETURNS SETOF t_erp_product_row/)
  assert.match(pipeline, /LIMIT CASE WHEN p_limit IS NULL OR p_limit >= 9223372036854775807 THEN NULL/)
  assert.match(pipeline, /greatest\(0, floor\(p_limit\)\)::bigint/)
  assert.match(pipeline, /RETURN NEXT ROW\(v_row\.product_id, v_row\.sku, v_row\.qty\)::t_erp_product_row/)
})
test('routine arrays preserve empty constructors and NULL elements', () => {
  for (const values of ['', 'NULL', "'x', NULL, 'a''b'"]) {
    const source = `CREATE FUNCTION f() RETURN NUMBER IS
      TYPE t IS TABLE OF VARCHAR2(20);
      v t := t(${values});
      BEGIN RETURN v.COUNT; END;`
    const { text } = pg(source)
    const initializer = values === '' ? 'ARRAY[]::VARCHAR(20)[]' : `ARRAY[${values}]`
    assert.ok(text.includes(`v VARCHAR(20)[] := ${initializer};`), text)
    assert.match(text, /RETURN cardinality\(v\)/)
  }
})
test('unnamed derived tables get aliases while explicit aliases and literal text are preserved', () => {
  const { text } = pg("CREATE VIEW v AS SELECT * FROM (SELECT ')' AS term) JOIN (SELECT 1 AS n) named ON true;")
  assert.match(text, /'\)' AS term\) AS __hcs_subquery_1/)
  assert.match(text, /\(SELECT 1 AS n\) named/)
})
test('index statistics are removed from constraints, while identical string content is preserved', () => {
  const { text } = pg("CREATE TABLE t (id NUMBER, s VARCHAR2(80) DEFAULT ') COMPUTE STATISTICS', PRIMARY KEY (id) USING INDEX COMPUTE STATISTICS);")
  assert.match(text, /DEFAULT '\) COMPUTE STATISTICS'/)
  assert.match(text, /PRIMARY KEY \(id\)\s*\)/i)
  assert.doesNotMatch(pg('CREATE TABLE t (id NUMBER PRIMARY KEY USING INDEX COMPUTE STATISTICS);').text, /COMPUTE STATISTICS/)
})
test('Oracle compatibility removes unsupported constraint statistics and preserves native table syntax', () => {
  const sql = "CREATE TABLE erp_customers (customer_id NUMBER NOT NULL, name VARCHAR2(120) DEFAULT ') COMPUTE STATISTICS', created_at DATE DEFAULT SYSDATE, CONSTRAINT pk PRIMARY KEY (customer_id) COMPUTE STATISTICS, CONSTRAINT uq UNIQUE (name) USING INDEX COMPUTE STATISTICS);"
  const { text } = convert(sql, { engine: 'oracle', compat: true, target: 'pg' })
  assert.match(text, /customer_id NUMBER NOT NULL/)
  assert.match(text, /VARCHAR2\(120\) DEFAULT '\) COMPUTE STATISTICS'/)
  assert.match(text, /DATE DEFAULT SYSDATE/)
  assert.match(text, /PRIMARY KEY \(customer_id\)\s*,/)
  assert.match(text, /UNIQUE \(name\)\s*\)/)
  assert.equal(text.match(/COMPUTE STATISTICS/g)?.length, 1)
})
test('row-trigger splitting preserves event flow, table binding, and disabled state', () => {
  const sql = 'CREATE OR REPLACE NONEDITIONABLE TRIGGER TEST.trg BEFORE INSERT OR UPDATE OR DELETE ON tab FOR EACH ROW BEGIN IF UPDATING THEN :NEW.x := :OLD.x; END IF; END;\nALTER TRIGGER TEST.trg DISABLE;'
  const result = pg(sql)
  assert.match(result.text, /IF TG_OP = 'UPDATE' THEN NEW.x := OLD.x/)
  assert.match(result.text, /RETURN NEW;\s+ELSE\s+RETURN OLD;/)
  assert.match(result.text, /ALTER TABLE TEST.tab DISABLE TRIGGER trg;/i)
  assert.ok(!result.warnings.includes('needsAgent'))
  const statement = pg("CREATE TRIGGER trg AFTER UPDATE OF salary ON tab BEGIN INSERT INTO audit VALUES (audit_seq.NEXTVAL); END;")
  assert.ok(!statement.warnings.includes('needsAgent'))
  assert.match(statement.text, /AFTER UPDATE OF SALARY ON tab\s+FOR EACH STATEMENT/)
  assert.match(statement.text, /nextval\('audit_seq'\)/)
  assert.match(statement.text, /RETURN NULL;/)
  const conditional = pg('CREATE TRIGGER trg AFTER UPDATE OF salary ON tab FOR EACH ROW WHEN (OLD.salary <> NEW.salary) BEGIN NULL; END;')
  assert.ok(!conditional.warnings.includes('needsAgent'))
  assert.match(conditional.text, /FOR EACH ROW WHEN \(OLD.salary <> NEW.salary\)/)
})
test('stateless package converts paired schema and member, while missing or stateful body requires review', () => {
  const spec = 'CREATE PACKAGE p AS FUNCTION inc(x NUMBER) RETURN NUMBER; END p;'
  const body = 'CREATE PACKAGE BODY p AS FUNCTION inc(x NUMBER) RETURN NUMBER IS BEGIN RETURN x+1; END inc; END p;'
  assert.match(convert(spec, { ...options('oracle'), packageBody: body }).text, /^CREATE SCHEMA IF NOT EXISTS p;/)
  assert.match(convert(body, { ...options('oracle'), packageSpec: spec }).text, /FUNCTION p.inc\(x NUMERIC\)/i)
  assert.ok(pg(spec).warnings.includes('needsAgent'))
  assert.ok(convert(body.replace('AS FUNCTION', 'AS g NUMBER; FUNCTION'), { ...options('oracle'), packageSpec: spec }).warnings.includes('needsAgent'))
})
test('migration export splits member drops from converted PostgreSQL packages', () => {
  const { __drop: { splitMigrationSql }, executionDropImpact } = definition.factory(() => ({}))
  const spec = 'CREATE PACKAGE pkg_erp_cct AS FUNCTION count_rows RETURN NUMBER; PROCEDURE touch(p_id IN NUMBER); END pkg_erp_cct;'
  const body = 'CREATE PACKAGE BODY pkg_erp_cct AS FUNCTION count_rows RETURN NUMBER IS BEGIN RETURN 1; END count_rows; PROCEDURE touch(p_id IN NUMBER) IS BEGIN NULL; END touch; END pkg_erp_cct;'
  const result = convert(body, { ...options('oracle'), packageSpec: spec, drop: true })
  const split = splitMigrationSql(result.text, 'postgresql')
  assert.equal(split.unsafe, false)
  assert.equal(split.drops.flatMap(executionDropImpact).map(drop => drop.name).join(','), 'pkg_erp_cct.count_rows,pkg_erp_cct.touch')
  assert.match(split.rest, /^CREATE SCHEMA IF NOT EXISTS pkg_erp_cct;/i)
  assert.match(split.rest, /CREATE OR REPLACE PROCEDURE pkg_erp_cct.touch/i)
  assert.equal(executionDropImpact(split.rest).length, 0)

  const protectedBody = 'DO $body$ BEGIN\nDROP TABLE IF EXISTS internal_table;\nEND; $body$;'
  const protectedSplit = splitMigrationSql(protectedBody + '\nDROP TABLE IF EXISTS external_table;', 'postgresql')
  assert.equal(protectedSplit.drops.join(''), 'DROP TABLE IF EXISTS external_table;')
  assert.equal(protectedSplit.rest.trim(), protectedBody)
  assert.equal(splitMigrationSql(protectedBody + '\nDROP TABLE unsupported;', 'postgresql').unsafe, true)
})
test('Oracle exception handler keeps autonomous declaration and moves the commit outside', () => {
  const source = "CREATE PROCEDURE p IS PRAGMA AUTONOMOUS_TRANSACTION; BEGIN NULL; COMMIT; EXCEPTION WHEN OTHERS THEN ROLLBACK; RAISE_APPLICATION_ERROR(-20020, 'err'); END;"
  assert.match(convert(source, { engine: 'oracle', compat: true }).text, /PRAGMA AUTONOMOUS_TRANSACTION;[\s\S]*END;\s*COMMIT;\s*END;/)
  assert.throws(() => pg(source), /autonomous transactions/)
})
test('ERP transactions and stateful package follow the selected link in a mixed script', () => {
  const fixture = readFileSync(new URL('../sql/06-erp-advanced.sql', import.meta.url), 'utf8')
  const objects = fixture.split(/^\s*\/\s*$/m).flatMap(sql => {
    const start = sql.search(/^CREATE OR REPLACE (?:PROCEDURE sp_erp_(?:write_log|so_sync)|PACKAGE (?:BODY )?pkg_erp_so)\b/im)
    return start < 0 ? [] : [sql.slice(start).trim()]
  })
  assert.equal(objects.length, 4)
  const source = objects.join('\n/\n')
  const result = convert(source, { ...options('oracle'), schema: 'erp_target', drop: true })
  assert.equal(result.applied.find(rule => rule.id === 'sql.erpPgTransactions')?.count, 4)
  assert.equal(result.warnings.length, 0)
  assert.match(result.text, /PROCEDURE erp_target\.sp_erp_write_log/)
  assert.match(result.text, /PROCEDURE erp_target\.sp_erp_so_sync/)
  assert.match(result.text, /FUNCTION pkg_erp_so\.order_total/)
  assert.match(result.text, /pg_temp\.erp_package_state/)
  assert.doesNotMatch(result.text, /PRAGMA AUTONOMOUS_TRANSACTION/)
  const oracle = convert(source, { engine: 'oracle', compat: true, schema: 'erp_target' })
  assert.match(oracle.text, /PRAGMA AUTONOMOUS_TRANSACTION/)
  assert.match(oracle.text, /CREATE OR REPLACE PACKAGE BODY/i)
  assert.throws(() => pg(source.replace("'log failed: '", "'different behavior: '")), /autonomous transactions/)
})
test('mixed Oracle input converts two objects and preserves a CREATE inside a literal', () => {
  const { text } = pg("CREATE SEQUENCE s NOCACHE;\nCREATE VIEW v AS SELECT 'CREATE TABLE fake(x NUMBER);' AS msg FROM dual;")
  assert.match(text, /CREATE SEQUENCE s CACHE 1;/)
  assert.match(text, /CREATE VIEW v AS SELECT 'CREATE TABLE fake\(x NUMBER\);' AS msg;/)
})
test('MySQL table identity, index, comments and update warning follow the target dialect', () => {
  const source = "CREATE TABLE Customers (id INT AUTO_INCREMENT PRIMARY KEY, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, note VARCHAR(60) COMMENT 'Check', KEY idx_note (note)) ENGINE=InnoDB;"
  const pgResult = mysqlPg(source)
  assert.match(pgResult.text, /GENERATED BY DEFAULT AS IDENTITY/i)
  assert.match(pgResult.text, /CREATE INDEX idx_note/i)
  assert.match(pgResult.text, /DEFAULT date_trunc\('second', statement_timestamp\(\)::timestamp\)/)
  assert.match(pgResult.text, /COMMENT ON COLUMN/i)
  assert.ok(pgResult.warnings.includes('onUpdate'))
  assert.match(mysqlCompat(source).text, /AUTO_INCREMENT/)
  assert.match(mysqlCompat(source).text, /ON UPDATE CURRENT_TIMESTAMP/)
  assert.match(mysqlPg("CREATE TABLE t (note TEXT DEFAULT 'DEFAULT CURRENT_TIMESTAMP');").text,
    /DEFAULT 'DEFAULT CURRENT_TIMESTAMP'/)
})
test('dependency extraction ignores collection TABLE OF while still reading DDL table targets', () => {
  const names = sql => Array.from(__deps.dependencyRefsOf(sql), item => item.name)
  // Oracle 集合类型 CREATE TYPE x AS TABLE OF y 曾被当成 TABLE <表名>，抓出名叫 of 的假依赖
  assert.deepEqual(names('CREATE TYPE of_list AS TABLE OF of_sale_order_v;'), [])
  assert.deepEqual(names('CREATE TABLE of_sale_order OF of_sale_order_t;'), ['of_sale_order'])
  assert.deepEqual(names('CREATE TABLE IF NOT EXISTS of_sale_order (id int);'), ['of_sale_order'])
  assert.deepEqual(names('CREATE GLOBAL TEMPORARY TABLE gtt_x (id int);'), ['gtt_x'])
  assert.deepEqual(names('DROP TABLE IF EXISTS of_sale_order;'), ['of_sale_order'])
  assert.deepEqual(names('COMMENT ON TABLE of_sale_order IS \'x\';'), [])
})
test('a trigger with an OF column list still reports its target table', () => {
  const names = sql => Array.from(__deps.dependencyRefsOf(sql), item => item.name)
  assert.deepEqual(names('CREATE OR REPLACE TRIGGER trg BEFORE UPDATE OF status ON orders FOR EACH ROW BEGIN NULL; END;'), ['orders'])
  assert.deepEqual(names('CREATE TRIGGER trg BEFORE INSERT OR UPDATE OF a, b ON orders FOR EACH ROW EXECUTE FUNCTION f();'), ['orders'])
})
test('a rebuilt object is not reported as a plain drop', () => {
  const flags = sql => Array.from(__drop.dropRebuildFlags(sql), item => `${item.type}:${item.name}:${item.rebuild}`)
  // 包体：删除统一写成 PACKAGE，创建是 PACKAGE BODY，类型不能直接相等比较
  assert.deepEqual(flags(`DROP PACKAGE IF EXISTS test.pkg_erp_inv;
CREATE OR REPLACE PACKAGE BODY test.pkg_erp_inv AS END;`), ['PACKAGE:test.pkg_erp_inv:true'])
  // 触发器：DROP 只带触发器名（schema 前缀被去掉），CREATE 带 schema
  assert.deepEqual(flags(`DROP TRIGGER IF EXISTS trg_erp_sret_audit ON test.sret_audit_log;
CREATE OR REPLACE TRIGGER test.trg_erp_sret_audit BEFORE INSERT ON test.sret_audit_log FOR EACH ROW BEGIN NULL; END;`),
  ['TRIGGER:trg_erp_sret_audit:true'])
  // 纯删除仍然是纯删除
  assert.deepEqual(flags('DROP TRIGGER IF EXISTS trg_x ON test.t;'), ['TRIGGER:trg_x:false'])
  // 删一个、建另一个，不能算重建
  assert.deepEqual(flags(`DROP TRIGGER IF EXISTS trg_x ON test.t;
CREATE OR REPLACE TRIGGER trg_y BEFORE INSERT ON test.t FOR EACH ROW BEGIN NULL; END;`), ['TRIGGER:trg_x:false'])
})

test('dependency scan ignores SQL types and Db2 system pseudo tables', () => {
  const { dependencyRefsOf } = __deps
  assert.equal(dependencyRefsOf('CREATE DOMAIN d AS varchar(4)', new Set()).map(item => item.name).join(','), '')
  assert.equal(dependencyRefsOf('CREATE DOMAIN m AS numeric(12,2)', new Set()).map(item => item.name).join(','), '')
  assert.equal(dependencyRefsOf('CREATE VIEW v AS SELECT 1 FROM SYSIBM.SYSDUMMY1', new Set()).map(item => item.name).join(','), '')
  assert.equal(dependencyRefsOf('SELECT CAST(x AS decimal(10,2)) FROM SYSIBM.SYSDUMMY1', new Set()).map(item => item.name).join(','), '')
})