import assert from 'node:assert/strict'
import { randomUUID, webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import { apply } from '../index.js'

const config = {
  kind: 'hgdb-pg',
  host: process.env.HGS_TEST_HOST,
  port: Number(process.env.HGS_TEST_PORT),
  database: process.env.HGS_TEST_DATABASE,
  user: process.env.HGS_TEST_USER,
  password: process.env.DSH_RULE_TEST_PASSWORD,
}
assert.ok(config.host && config.port && config.database && config.user && config.password,
  'Set HGS_TEST_HOST, HGS_TEST_PORT, HGS_TEST_DATABASE, HGS_TEST_USER and DSH_RULE_TEST_PASSWORD')

const routes = new Map()
const host = {
  webServer: { register(options) { routes.set(options.path, options.handler); return () => {} } },
  effect(callback) { callback() },
}
apply(host)
const server = http.createServer((req, res) => {
  const handler = routes.get(new URL(req.url, 'http://localhost').pathname)
  if (!handler) { res.writeHead(404).end(); return }
  void handler(req, res)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const base = 'http://127.0.0.1:' + server.address().port + '/api/hgdb-convert-studio/'
const request = async (route, body) => {
  const response = await fetch(base + route, body === undefined ? {} : {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.ok(response.ok, route + ' returned HTTP ' + response.status)
  return response.json()
}

const schema = 'dsh_verify_' + randomUUID().replaceAll('-', '')
const jobId = 'smoke-' + randomUUID()
const batchId = jobId + ':1'
const progressRoute = 'job-progress?' + new URLSearchParams({ jobId, batchId })
let interrupted
try {
  let definition
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(
    '__convertLocally: convertLocally,',
    '__convertLocally: convertLocally, makeTaskBackup, parseTaskBackup, sealTaskBackup, verifyTaskBackup, canReplaceManualResult, deploymentExpectations, deploymentCatalog,',
  )
  runInNewContext(client, { crypto: webcrypto, TextEncoder, window: { __ModuleLoader__: { load(value) { definition = value } } } })
  const plugin = definition.factory(() => ({}))
  const source = 'CREATE TABLE sale (id NUMBER PRIMARY KEY, note VARCHAR2(12));'
  const result = plugin.__convertLocally(source, { target: 'pg', engine: 'oracle', compat: false }).text
  const edited = result.replace('VARCHAR(12)', 'VARCHAR(24)')
  assert.notEqual(edited, result)
  const file = { id: 'sale', taskId: 'smoke', name: 'sale.sql', sql: source, result: edited, manualResult: true }
  assert.equal(plugin.canReplaceManualResult(file, { result }), false)
  const backup = await plugin.sealTaskBackup(plugin.makeTaskBackup({ id: 'smoke', name: 'Smoke' }, [file]))
  assert.equal(await plugin.verifyTaskBackup(plugin.parseTaskBackup(JSON.stringify(backup))), true)

  const executed = await request('execute-batch', { ...config, schema, items: [{ id: file.id, sql: file.result }] })
  assert.equal(executed.ok, true)
  const verified = await request('execute-batch', { ...config, schema, verify: true })
  assert.ok(verified.entries.some(row => row.slice(0, 5).join(':') === 'COLUMN:sale:note:character varying:24'))
  assert.ok(verified.entries.some(row => row.join(':') === 'PRIMARY:sale'))
  console.log('PASS manual SQL, sealed backup, execution and catalog verification')
  const expected = plugin.deploymentExpectations(edited.replace('VARCHAR(24)', 'VARCHAR(24), extra VARCHAR(20)'))
  const remediation = plugin.deploymentCatalog(verified.entries, false)(expected)
  assert.equal(remediation.remedies.length, 1)
  const repaired = await request('execute-batch', {
    ...config, schema, items: [{ id: 'remediation', sql: remediation.remedies[0].sql }],
  })
  assert.equal(repaired.ok, true)
  const audited = await request('execute-batch', { ...config, schema, verify: true })
  assert.equal(plugin.deploymentCatalog(audited.entries, false)(expected).status, 'ok')
  console.log('PASS reviewed missing-column SQL and repeat catalog verification')

  interrupted = request('execute-batch', { ...config, schema, jobId, batchId, items: [
    { id: 'done', sql: 'SELECT 1;' },
    { id: 'in-flight', sql: 'SELECT pg_sleep(20);' },
    { id: 'queued', sql: 'SELECT 2;' },
  ] })
  let snapshot
  for (let attempt = 0; attempt < 40; attempt++) {
    snapshot = await request(progressRoute)
    if (snapshot.started.includes('in-flight')) break
    await delay(250)
  }
  assert.deepEqual(snapshot.started, ['done', 'in-flight'])
  await request('cancel', { jobId })
  await interrupted
  const restarted = await import('../index.js?release-smoke-restart')
  restarted.apply(host)
  const recovered = await request(progressRoute)
  assert.deepEqual(recovered.started, ['done', 'in-flight'])
  assert.deepEqual(recovered.results.map(item => [item.id, item.ok]), [['done', true]])
  console.log('PASS interruption, host reload and execution journal recovery')
} finally {
  try {
    if (interrupted) {
      await request('cancel', { jobId })
      await interrupted.catch(() => {})
    }
    const cleanup = await request('execute-batch', { ...config, items: [{ id: 'cleanup', sql: 'DROP SCHEMA IF EXISTS ' + schema + ' CASCADE;' }] })
    assert.equal(cleanup.ok, true)
    const audit = await request('execute-batch', { ...config, schema, preflight: true })
    assert.deepEqual(audit.names, [])
  } finally { server.close() }
}
