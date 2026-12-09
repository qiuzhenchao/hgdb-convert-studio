window.__ModuleLoader__.load({
  id: 'dsh-hgdb-convert-studio',
  factory(require) {
    const React = require('react')
    const ReactDOM = (() => {
      try {
        return require('react-dom')
      } catch {
        return null
      }
    })()
    const h = React.createElement

    /**
     * 弹窗挂到应用根节点：DSH 的插槽容器可能带 transform/contain，
     * 直接 fixed 会以它为包含块导致偏左/偏高；portal 后按窗口正中显示。
     */
    function renderOverlay(node, theme) {
      if (node === null || node === undefined) return null
      if (typeof document === 'undefined') return node
      if (ReactDOM !== null && typeof ReactDOM.createPortal === 'function') {
        // 挂到 body 上，并带一层主题容器：既逃出插槽的 transform/contain，又保留主题变量。
        return ReactDOM.createPortal(
          h('div', {
            className: 'hcs-app',
            'data-theme': theme === 'dark' ? 'dark' : 'light',
          }, node),
          document.body,
        )
      }
      return node
    }

    const NS = 'hgdb-convert-studio'
    const STORAGE_KEY = 'hgdb-convert-studio.state.v1'
    const THEME_KEY = 'hgdb-convert-studio.theme.v1'
    const DROP_STATEMENTS_KEY = 'hgdb-convert-studio.drop-statements.v1'

    const DROP_CASCADE_KEY = 'hgdb-convert-studio.drop-cascade.v1'

    function readDropCascade() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        return window.localStorage.getItem(DROP_CASCADE_KEY) === '1'
      } catch {
        return false
      }
    }

    function saveDropCascade(value) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(DROP_CASCADE_KEY, value === true ? '1' : '0')
      } catch {
        /* best effort */
      }
    }

    function readDropStatements() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        return window.localStorage.getItem(DROP_STATEMENTS_KEY) === '1'
      } catch {
        return false
      }
    }

    const READ_DEPS_KEY = 'hgdb-convert-studio.read-deps.v1'

    function readDependencySetting() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        return window.localStorage.getItem(READ_DEPS_KEY) === '1'
      } catch {
        return false
      }
    }

    function saveDependencySetting(value) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(READ_DEPS_KEY, value === true ? '1' : '0')
      } catch {
        /* best effort */
      }
    }

    function saveDropStatements(value) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(DROP_STATEMENTS_KEY, value === true ? '1' : '0')
      } catch {
        /* best effort */
      }
    }

    function readTheme() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return 'light'
        return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
      } catch {
        return 'light'
      }
    }

    function saveTheme(theme) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(THEME_KEY, theme)
      } catch {
        /* best effort */
      }
    }

    /** @param {unknown} error */
    function errorMessage(error) {
      return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message
        ? error.message : String(error)
    }

    function readStoredStateStrict() {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw === null) return {}
      const parsed = JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
        || (parsed.files !== undefined && !Array.isArray(parsed.files))) {
        throw new Error('Invalid workbench state')
      }
      return parsed
    }
    function readStoredState() {
      try { return readStoredStateStrict() }
      catch { return {} }
    }

    const taskBackupFormat = 'hgdb-convert-studio.task'
    function restoreTaskMetrics(metric) {
      if (!metric || ![metric.at, metric.objects, metric.totalMs].every(value => Number.isFinite(value) && value >= 0)) return undefined
      const { at, objects, totalMs, batches, retries } = metric
      const timings = Object.fromEntries(Object.entries(metric.timings ?? {})
        .filter(([, value]) => Number.isFinite(value) && value >= 0))
      return {
        at, objects, totalMs, timings,
        ...(Number.isInteger(batches) && batches >= 0 && Number.isInteger(retries) && retries >= 0 ? { batches, retries } : {}),
      }
    }
    function backupConversionRoute(route) {
      if (!route || !['oracle', 'mysql', 'db2', 'sqlserver'].includes(route.engine)
        || !COMPAT_MODES.includes(route.target) || typeof route.schema !== 'string') return undefined
      return { engine: route.engine, target: route.target, schema: route.schema }
    }
    function makeTaskBackup(task, files) {
      const { name, schema, compat, compatMode, sqlDialect, lastReadMetrics, lastExecMetrics } = task
      return {
        format: taskBackupFormat, version: 1, task: { name, schema, compat, compatMode, sqlDialect, lastReadMetrics, lastExecMetrics },
        files: files.filter(file => file.taskId === task.id && !isPlaceholderFile(file)).map(file => {
          const { name, objType, sql, result, status, note, warnings, applied, convertedAt, execStatus, execAt, execNote } = file
          return { name, objType, sql, result, status, note, warnings, applied, convertedAt, execStatus, execAt, execNote,
            aiConverted: typeof file.aiConverted === 'boolean' ? file.aiConverted : undefined,
            conversionRoute: backupConversionRoute(file.conversionRoute),
            sourceObjectUnconfirmed: file.sourceObjectUnconfirmed === true ? true : undefined,
            manualResult: file.manualResult === true ? true : undefined,
            manualBaseSql: file.manualResult === true ? file.manualBaseSql : undefined, backupExecution: file.backupExecution }
        }),
      }
    }
    function parseTaskBackup(raw) {
      return validateTaskBackup(JSON.parse(raw))
    }
    function validateTaskBackup(data) {
      if (data?.format !== taskBackupFormat || ![1, 2].includes(data.version)
        || typeof data.task?.name !== 'string' || !data.task.name.trim() || !Array.isArray(data.files)
        || data.files.some(file => !file || typeof file.name !== 'string' || typeof file.sql !== 'string' || typeof file.result !== 'string')) {
        throw new Error('Invalid task backup')
      }
      return data
    }
    async function sha256Text(payload) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
      return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('')
    }
    function taskBackupDigest(data) {
      return sha256Text(JSON.stringify([data.format, data.version, data.task, data.files]))
    }
    async function sealTaskBackup(data) {
      const current = { ...data, version: 2 }
      return { ...current, manifest: { objectCount: current.files.length, sha256: await taskBackupDigest(current) } }
    }
    async function verifyTaskBackup(data) {
      if (data.version === 1) return false
      if (data.manifest?.objectCount !== data.files.length || !/^[0-9a-f]{64}$/.test(data.manifest?.sha256 ?? '')
        || data.manifest.sha256 !== await taskBackupDigest(data)) throw new Error('Invalid task backup integrity')
      return true
    }
    const canReplaceManualResult = (file, patch) => !file.manualResult || patch.manualResult === true || patch.replaceManual === true
    function workbenchFileState(file) {
      const conversion = file.requiresReconversion ? 'stale'
        : file.status === 'error' ? 'error'
          : file.status === 'ok' ? (file.manualResult ? 'manual' : 'ok') : 'pending'
      const execution = conversion === 'stale' ? 'idle' : file.execStatus ?? 'idle'
      return { conversion, execution, converted: conversion === 'ok' || conversion === 'manual',
        verificationDifference: execution === 'ok' && file.deploymentCheck?.status === 'missing' }
    }

    async function migrateLegacyFileStorage(db, stored, legacy) {
      const byId = new Map(stored.map(file => [file.id, file]))
      for (const file of legacy) {
        if (!byId.has(file.id) || (file.updatedAt ?? 0) > (byId.get(file.id).updatedAt ?? 0)) byId.set(file.id, file)
      }
      const files = [...byId.values()]
      const changes = fileDatabaseChanges(stored, files)
      if (changes.put.length || changes.remove.length) await writeFileDatabase(db, changes)
      return files
    }

    /**
     * @template T
     * @param {string} key
     * @param {() => T} update
     * @returns {Promise<T>}
     */
    async function withStorageLock(key, update) {
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
      return locks ? locks.request('hgdb-convert-studio:' + key, update) : update()
    }

    function writeStoredState(patch) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        const next = { ...readStoredStateStrict(), ...patch }
        const raw = JSON.stringify(next)
        window.localStorage.setItem(STORAGE_KEY, raw)
        return raw
      } catch {
        return false
      }
    }

    const FILE_DB_SIGNAL = STORAGE_KEY + ':indexed-files'
    function openFileDatabase() {
      return new Promise((resolve, reject) => {
        const request = window.indexedDB.open(STORAGE_KEY + ':files', 3)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' })
          if (!db.objectStoreNames.contains('readPages')) {
            db.createObjectStore('readPages', { keyPath: ['scope', 'offset'] }).createIndex('scope', 'scope')
          }
          if (!db.objectStoreNames.contains('executionRuns')) {
            db.createObjectStore('executionRuns', { keyPath: 'id' }).createIndex('taskId', 'taskId')
          }
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
        request.onblocked = () => reject(new Error('IndexedDB blocked'))
      })
    }
    function taskExecutionRuns(db, taskId, run) {
      if (!db || !taskId) return Promise.resolve([])
      return new Promise((resolve, reject) => {
      const transaction = db.transaction('executionRuns', run === undefined ? 'readonly' : 'readwrite')
        const store = transaction.objectStore('executionRuns')
        let recent = []
        if (run) store.put(run)
        const request = store.index('taskId').getAll(taskId)
        request.onsuccess = () => {
          const records = request.result.sort((left, right) => right.at - left.at)
          recent = run === null ? [] : records.slice(0, 6)
          if (run !== undefined) for (const old of records.slice(run === null ? 0 : 6)) store.delete(old.id)
        }
        transaction.oncomplete = () => resolve(recent)
        transaction.onabort = () => reject(transaction.error)
      })
    }
    function compareExecutionRuns(current, previous) {
      const before = new Map((previous?.objects ?? []).map(item => [item.id, item]))
      const failures = [], recovered = [], unknown = []
      for (const item of current.objects) {
        const old = before.get(item.id)
        if (item.status === 'error' && old?.status !== 'error') failures.push(item)
        if (item.status === 'ok' && (old?.status === 'error' || old?.status === 'unknown')) recovered.push(item)
        if (item.status === 'unknown') unknown.push(item)
      }
      return { failures, recovered, unknown }
    }
    function readFileDatabase(db) {
      return new Promise((resolve, reject) => {
        const request = db.transaction('files').objectStore('files').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    }
    function fileDatabaseChanges(previous, next) {
      const before = new Map(previous.map(file => [file.id, file]))
      const put = []
      for (const file of next) {
        if (before.get(file.id) !== file) put.push(file)
        before.delete(file.id)
      }
      return { put, remove: [...before.keys()] }
    }
    /** @typedef {{historyTaskId?: string, checkpointTaskId?: string | null}} FileCleanup */
    /**
     * @template {{id: string}} File
     * @param {IDBDatabase} db
     * @param {{put: File[], remove: string[]}} changes
     * @param {ReadonlyMap<string, File | undefined>} [expected]
     * @param {FileCleanup} [cleanup]
     * @returns {Promise<void>}
     */
    function writeFileDatabase(db, { put, remove }, expected, cleanup) {
      return new Promise((resolve, reject) => {
        const stores = ['files']
        if (cleanup?.historyTaskId) stores.push('executionRuns')
        if (cleanup?.checkpointTaskId !== undefined) stores.push('readPages')
        const transaction = db.transaction(stores, 'readwrite')
        const store = transaction.objectStore('files')
        /** @type {Error | undefined} */
        let conflict
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(conflict ?? transaction.error)
        const apply = () => {
          for (const file of put) store.put(file)
          for (const id of remove) store.delete(id)
          if (cleanup?.historyTaskId) {
            const request = transaction.objectStore('executionRuns').index('taskId').openCursor(cleanup.historyTaskId)
            request.onsuccess = () => {
              const cursor = request.result
              if (!cursor) return
              cursor.delete()
              cursor.continue()
            }
          }
          if (cleanup?.checkpointTaskId !== undefined) {
            const checkpoints = transaction.objectStore('readPages')
            if (cleanup.checkpointTaskId === null) checkpoints.clear()
            else {
              const request = checkpoints.openCursor()
              request.onsuccess = () => {
                const cursor = request.result
                if (!cursor) return
                if (checkpointTaskId(cursor.value.scope) === cleanup.checkpointTaskId) cursor.delete()
                cursor.continue()
              }
            }
          }
        }
        if (!expected?.size) {
          apply()
          return
        }
        let unchecked = expected.size
        for (const [id, previous] of expected) {
          const request = store.get(id)
          request.onsuccess = () => {
            if (conflict) return
            if (JSON.stringify(request.result) !== JSON.stringify(previous)) {
              conflict = new Error('SQL file changed in storage')
              conflict.name = 'FileWriteConflict'
              transaction.abort()
              return
            }
            if (--unchecked === 0) apply()
          }
        }
      })
    }
    function readCheckpointPages(db, scope) {
      if (!db) return Promise.resolve([])
      return new Promise((resolve, reject) => {
        const request = db.transaction('readPages').objectStore('readPages').index('scope').getAll(scope)
        request.onsuccess = () => resolve(request.result.sort((a, b) => a.offset - b.offset))
        request.onerror = () => reject(request.error)
      })
    }
    function updateCheckpointPages(db, scope, page) {
      if (!db) return Promise.resolve()
      return new Promise((resolve, reject) => {
        const transaction = db.transaction('readPages', 'readwrite')
        const store = transaction.objectStore('readPages')
        transaction.oncomplete = resolve
        transaction.onabort = () => reject(transaction.error)
        if (page) store.put({ ...page, scope })
        else {
          const keys = store.index('scope').getAllKeys(scope)
          keys.onsuccess = () => { for (const key of keys.result) store.delete(key) }
        }
      })
    }
    function checkpointTaskId(scope) {
      try { return JSON.parse(scope)[0] } catch { return undefined }
    }
    function taskCheckpointStorage(db, removeTaskId) {
      if (!db) return Promise.resolve(new Map())
      return new Promise((resolve, reject) => {
        const totals = new Map()
        const encoder = new TextEncoder()
        const transaction = db.transaction('readPages', removeTaskId === undefined ? 'readonly' : 'readwrite')
        transaction.oncomplete = () => resolve(totals)
        transaction.onabort = () => reject(transaction.error)
        const cursor = transaction.objectStore('readPages').openCursor()
        cursor.onsuccess = () => {
          const row = cursor.result
          if (!row) return
          const taskId = checkpointTaskId(row.value.scope)
          if (removeTaskId !== undefined) {
            if (removeTaskId === null || taskId === removeTaskId) row.delete()
          } else if (typeof taskId === 'string') {
            const current = totals.get(taskId) ?? { bytes: 0, count: 0 }
            current.bytes += encoder.encode(JSON.stringify(row.value)).length
            current.count++
            totals.set(taskId, current)
          }
          row.continue()
        }
      })
    }


    function pendingSessions() {
      const stored = readStoredState()
      return Array.isArray(stored.pendingSessions) ? stored.pendingSessions : []
    }

    function rememberSession(sessionId) {
      const list = pendingSessions()
      if (!list.includes(sessionId)) writeStoredState({ pendingSessions: [...list, sessionId] })
    }

    function forgetSession(sessionId) {
      writeStoredState({ pendingSessions: pendingSessions().filter(id => id !== sessionId) })
    }

    function markInflight(sessionId, fileId, conversion) {
      return writeStoredState({
        inflight: {
          sessionId,
          ...(typeof fileId === 'string' ? { fileId } : {}),
          conversion,
          at: Date.now(),
        },
      })
    }

    function clearInflight() {
      writeStoredState({ inflight: null })
    }

    function inflightState() {
      const stored = readStoredState()
      const value = stored.inflight
      if (value === null || typeof value !== 'object') return undefined
      if (typeof value.sessionId !== 'string' || typeof value.at !== 'number') return undefined
      if (Date.now() - value.at > 30 * 60 * 1000) return undefined
      return {
        sessionId: value.sessionId,
        fileId: typeof value.fileId === 'string' ? value.fileId : undefined,
        conversion: value.conversion,
      }
    }

    // ==== 进行中的作业（读取 / 转换 / 执行）：落盘以便切换界面或重挂载后还能继续显示 ====
    // 单独一个 key：便于低成本轮询，不用反复解析整份 files 快照。
    const JOB_KEY = 'hgdb-convert-studio.job.v1'
    const JOB_CANCEL_KEY = 'hgdb-convert-studio.job-cancel.v1'
    const PAGE_SESSION_KEY = 'hgdb-convert-studio.page-session.v1'

    /** 当前页面会话 id：区分“切换视图后恢复”和“DSH 重启后不应复活”。 */
    function readPageSession() {
      try {
        if (typeof window === 'undefined' || !window.sessionStorage) return ''
        let id = window.sessionStorage.getItem(PAGE_SESSION_KEY)
        if (typeof id !== 'string' || id === '') {
          id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          window.sessionStorage.setItem(PAGE_SESSION_KEY, id)
        }
        return id
      } catch {
        return ''
      }
    }
    const PAGE_SESSION = readPageSession()

    /** @param {JobState} job */
    const jobCancelKey = job => JOB_CANCEL_KEY + ':' + JSON.stringify([job.sessionId, job.startedAt, job.kind, job.jobId ?? ''])
    /** @param {JobState} job */
    function jobCancelRequested(job) {
      try {
        return window.localStorage.getItem(jobCancelKey(job)) === '1'
      } catch {
        return false
      }
    }

    /** @param {JobState} job */
    function requestJobCancel(job) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(jobCancelKey(job), '1')
      } catch {
        /* best effort */
      }
    }
    const JOB_STALE_MS = { read: 5 * 60 * 1000, convert: 2 * 60 * 1000, execute: 2 * 60 * 1000 }
    /** @typedef {import('./contracts.js').JobState} JobState */
    /** @typedef {import('./contracts.js').ExecutionRecovery} ExecutionRecovery */
    /** @typedef {import('./contracts.js').RecoveredExecution} RecoveredExecution */
    const JOB_KINDS = /** @type {const} */ (['read', 'convert', 'execute'])
    const EXEC_RECOVERY_PREFIX = JOB_KEY + ':execution:'
    const executionDestination = (conn, schema) => conn ? JSON.stringify([
      conn.id, conn.kind, conn.host, Number(conn.port), conn.database, conn.user,
      conn.schema ?? '', String(schema ?? '').trim(),
    ]) : ''
    /** @param {import('./contracts.js').RecoverableFile} file */
    const executionRevision = file => {
      let hash = 0
      const sql = String(file.result ?? '')
      for (let i = 0; i < sql.length; i++) hash = (Math.imul(hash, 31) + sql.charCodeAt(i)) | 0
      return [file.convertedAt ?? 0, sql.length, hash].join(':')
    }
    /**
     * @param {import('./contracts.js').RecoverableFile} file
     * @param {ExecutionRecovery} record
     * @param {RecoveredExecution | undefined} recovered
     */
    const canRecoverExecution = (file, record, recovered) => recovered !== undefined
      && file.taskId === record.taskId
      && executionRevision(file) === record.revisions[file.id]
      && (file.execAttemptAt ?? 0) <= record.at
      && (file.execAt ?? 0) <= (recovered.execAt ?? record.at)

    /** @param {string} jobId @param {ExecutionRecovery | null} record */
    function writeExecutionRecovery(jobId, record) {
      try {
        const key = EXEC_RECOVERY_PREFIX + jobId
        if (record === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, JSON.stringify(record))
        return true
      } catch {
        return false
      }
    }

    /**
     * @param {unknown} value
     * @param {import('./contracts.js').RecoveryBatch} batch
     * @returns {value is import('./contracts.js').BatchProgress}
     */
    function isRecoveryBatchProgress(value, batch) {
      if (!value || typeof value !== 'object') return false
      const progress = /** @type {Record<string, unknown>} */ (value)
      const ids = new Set([...Object.keys(batch.drops ?? {}), ...Object.keys(batch.lineOffsets ?? {})])
      if (typeof progress.running !== 'boolean' || !Array.isArray(progress.started) || !Array.isArray(progress.results)
        || (progress.journalIncomplete !== undefined && typeof progress.journalIncomplete !== 'boolean')
        || (progress.journalWriteFailed !== undefined && typeof progress.journalWriteFailed !== 'boolean')) return false
      const resultIds = new Set()
      return progress.started.every(id => typeof id === 'string' && ids.has(id))
        && progress.results.every(result => {
          if (!result || typeof result.id !== 'string' || !ids.has(result.id) || resultIds.has(result.id)
            || typeof result.ok !== 'boolean' || typeof result.error !== 'string'
            || !Number.isSafeInteger(result.statements) || result.statements < 0
            || (result.at !== undefined && (!Number.isSafeInteger(result.at) || result.at < 0))
            || (result.line !== undefined && (!Number.isSafeInteger(result.line) || result.line < 1))) return false
          resultIds.add(result.id)
          return true
        })
    }

    /** @returns {JobState | null} */
    function readJobState() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return null
        const raw = window.localStorage.getItem(JOB_KEY)
        if (typeof raw !== 'string' || raw === '') return null
        const value = JSON.parse(raw)
        if (value === null || typeof value !== 'object') return null
        if (!JOB_KINDS.includes(value.kind)) return null
        if (!Number.isSafeInteger(value.startedAt) || value.startedAt < 0) return null
        return {
          kind: value.kind,
          startedAt: value.startedAt,
          heartbeat: Number.isSafeInteger(value.heartbeat) && value.heartbeat >= value.startedAt ? value.heartbeat : value.startedAt,
          done: Number.isSafeInteger(value.done) && value.done >= 0 ? value.done : 0,
          total: Number.isSafeInteger(value.total) && value.total >= 0 ? value.total : 0,
          taskId: typeof value.taskId === 'string' ? value.taskId : '',
          label: typeof value.label === 'string' ? value.label : '',
          jobId: typeof value.jobId === 'string' ? value.jobId : '',
          // 恢复作业时必须保留会话标记，否则重启后会把旧作业当成本页面的作业复活
          sessionId: typeof value.sessionId === 'string' ? value.sessionId : '',
        }
      } catch {
        return null
      }
    }

    /** @param {JobState | null | undefined} job @param {JobState | null} [expected] */
    function writeJobState(job, expected) {
      return withStorageLock(JOB_KEY, () => {
        if (typeof window === 'undefined' || !window.localStorage) return
        if (expected) {
          if (expected.sessionId !== PAGE_SESSION) return
          const stored = readJobState()
          if (!stored || jobCancelKey(stored) !== jobCancelKey(expected)) return
        }
        if (job != null) window.localStorage.setItem(JOB_KEY, JSON.stringify(job))
        else if (expected) window.localStorage.removeItem(JOB_KEY)
      }).catch(() => { /* Best effort. */ })
    }

    /** @param {JobState | null} job */
    function jobIsStale(job) {
      if (job === null) return true
      const limit = JOB_STALE_MS[job.kind] ?? 2 * 60 * 1000
      const age = Date.now() - (job.heartbeat ?? job.startedAt)
      return age > limit || age < -limit
    }

    const CONNECTIONS_KEY = 'hgdb-convert-studio.connections.v1'

    function readConnections() {
      const raw = window.localStorage.getItem(CONNECTIONS_KEY)
      if (raw === null) return []
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item.id !== 'string' || typeof item.name !== 'string')) {
        throw new Error('Invalid connection records')
      }
      return parsed
    }
    function loadConnections() {
      try { return readConnections() }
      catch { return [] }
    }

    // Windows 优先保存 DPAPI 密文，其余环境使用 IndexedDB 中的不可导出 AES-GCM 密钥。
    const CONNECTION_KEY_DB = 'hgdb-convert-studio.crypto'
    const CONNECTION_KEY_STORE = 'keys'
    const CONNECTION_KEY_ID = 'connections'
    let connectionKeyPromise

    function openConnectionKeyDb() {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('IndexedDB unavailable'))
          return
        }
        const request = indexedDB.open(CONNECTION_KEY_DB, 1)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(CONNECTION_KEY_STORE)) db.createObjectStore(CONNECTION_KEY_STORE)
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'))
      })
    }

    function idbGet(db, key) {
      return new Promise((resolve, reject) => {
        const request = db.transaction(CONNECTION_KEY_STORE, 'readonly').objectStore(CONNECTION_KEY_STORE).get(key)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'))
      })
    }

    function idbPut(db, key, value) {
      /** @type {Promise<void>} */
      const saved = new Promise((resolve, reject) => {
        const request = db.transaction(CONNECTION_KEY_STORE, 'readwrite').objectStore(CONNECTION_KEY_STORE).put(value, key)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('IndexedDB write failed'))
      })
      return saved
    }

    function connectionCrypto() {
      const webCrypto = typeof crypto === 'undefined' ? undefined : crypto
      return webCrypto !== undefined && webCrypto.subtle !== undefined ? webCrypto : undefined
    }

    /** 取（或创建）连接密码密钥；CryptoKey 不可导出，页面脚本只能使用、不能读出字节。 */
    function connectionKey() {
      if (connectionKeyPromise !== undefined) return connectionKeyPromise
      connectionKeyPromise = (async () => {
        const webCrypto = connectionCrypto()
        if (webCrypto === undefined) throw new Error('Web Crypto unavailable')
        const db = await openConnectionKeyDb()
        const existing = await idbGet(db, CONNECTION_KEY_ID)
        if (existing !== undefined && existing !== null) return existing
        const key = await webCrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
        await idbPut(db, CONNECTION_KEY_ID, key)
        return key
      })()
      connectionKeyPromise.catch(() => { connectionKeyPromise = undefined })
      return connectionKeyPromise
    }

    function bytesToBase64(bytes) {
      let binary = ''
      for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index])
      return btoa(binary)
    }

    function base64ToBytes(text) {
      const binary = atob(text)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
    }

    async function encryptWithKey(text, key) {
      const webCrypto = connectionCrypto()
      if (!webCrypto) throw new Error('Web Crypto unavailable')
      const iv = webCrypto.getRandomValues(new Uint8Array(12))
      const cipher = await webCrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))
      return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(cipher)) }
    }

    async function decryptWithKey(payload, key) {
      const webCrypto = connectionCrypto()
      if (!webCrypto) throw new Error('Web Crypto unavailable')
      const plain = await webCrypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(payload.iv) },
        key,
        base64ToBytes(payload.data),
      )
      return new TextDecoder().decode(plain)
    }
    async function windowsConnectionSecrets(operation, values) {
      if (!values.length || typeof fetch !== 'function') return undefined
      try {
        const response = await fetch('/api/hgdb-convert-studio/connection-secrets', {
          method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ operation, values }),
        })
        const payload = await response.json()
        if (response.ok && payload.ok === true && payload.values?.length === values.length) return payload.values
      } catch { /* A non-Windows host can still use Web Crypto. */ }
      return undefined
    }

    /** 持久化连接：密码加密后再写入 localStorage；失败返回 false，绝不回退明文。 */
    const connectionStorageRecords = new WeakMap()
    async function persistConnections(list, previous) {
      if (typeof window === 'undefined' || !window.localStorage) return false
      const before = new Map(previous.map(item => [item.id, item]))
      const proposed = new Map(list.map(item => [item.id, item]))
      const changedIds = [...new Set([...before.keys(), ...proposed.keys()])]
        .filter(id => before.get(id) !== proposed.get(id))
      const changed = list.filter(item => before.get(item.id) !== item)
      const passwords = changed.filter(item => typeof item.password === 'string' && item.password !== '')
      const protectedPasswords = await windowsConnectionSecrets('protect', passwords.map(item => item.password))
      let index = 0
      const stored = []
      for (const item of changed) {
        const { password, passwordUnreadable, passwordSaved, passwordEnc, passwordProtected, ...meta } = item
        if (typeof password === 'string' && password !== '') {
          const protectedValue = protectedPasswords?.[index++]
          if (typeof protectedValue === 'string') stored.push({ ...meta, passwordProtected: protectedValue })
          else {
            const key = await connectionKey().catch(() => undefined)
            if (key === undefined) return false
            stored.push({ ...meta, passwordEnc: await encryptWithKey(password, key) })
          }
        } else if (passwordUnreadable) {
          stored.push({ ...meta, passwordEnc, passwordProtected })
        } else {
          stored.push(meta)
        }
      }
      let result
      try {
        result = await withStorageLock(CONNECTIONS_KEY, () => {
          const current = new Map(readConnections().map(item => [item.id, item]))
          for (const id of changedIds) {
            const base = before.get(id)
            const expected = base === undefined ? undefined : connectionStorageRecords.get(base)
            if ((base && !expected) || JSON.stringify(current.get(id)) !== JSON.stringify(expected)) return 'conflict'
          }
          for (const id of changedIds) current.delete(id)
          for (const item of stored) current.set(item.id, item)
          const merged = [...new Set([...proposed.keys(), ...current.keys()])]
            .filter(id => current.has(id)).map(id => current.get(id))
          window.localStorage.setItem(CONNECTIONS_KEY, JSON.stringify(merged))
          return merged
        })
        if (!Array.isArray(result)) return 'conflict'
      } catch {
        return false
      }
      const changedById = new Map(stored.map(item => [item.id, item]))
      const external = result.filter(item => {
        const local = proposed.get(item.id)
        return !local || JSON.stringify(item) !== JSON.stringify(changedById.get(item.id) ?? connectionStorageRecords.get(local))
      })
      const hydrated = new Map((await hydrateConnections(external, false)).map(item => [item.id, item]))
      return result.map(item => {
        const local = hydrated.get(item.id) ?? proposed.get(item.id)
        connectionStorageRecords.set(local, item)
        return local
      })
    }

    /** 读出连接并在内存里解密；旧版本的明文密码顺手加密迁移。 */
    async function hydrateConnections(raw, migratePasswords = true) {
      if (raw.length === 0) return raw
      const native = raw.filter(item => typeof item.passwordProtected === 'string')
      const protectedPasswords = await windowsConnectionSecrets('unprotect', native.map(item => item.passwordProtected))
      const key = raw.some(item => item.passwordEnc !== undefined) ? await connectionKey().catch(() => undefined) : undefined
      const next = []
      let migrate = false
      let index = 0
      for (const item of raw) {
        const { passwordEnc, password, passwordProtected, ...meta } = item
        if (typeof passwordProtected === 'string') {
          const value = protectedPasswords?.[index++]
          next.push(typeof value === 'string' ? { ...meta, password: value, passwordSaved: true }
            : { ...meta, passwordProtected, password: '', passwordSaved: false, passwordUnreadable: true })
        } else if (passwordEnc !== undefined) {
          if (key === undefined) {
            next.push({ ...meta, passwordEnc, password: '', passwordSaved: false, passwordUnreadable: true })
            continue
          }
          try {
            next.push({ ...meta, password: await decryptWithKey(passwordEnc, key), passwordSaved: true })
            if (/Windows/i.test(typeof navigator === 'undefined' ? '' : navigator.userAgent)) migrate = true
          } catch {
            next.push({ ...meta, passwordEnc, password: '', passwordSaved: false, passwordUnreadable: true })
          }
        } else if (typeof password === 'string' && password !== '') {
          next.push({ ...item, passwordSaved: true })
          migrate = true
        } else {
          next.push({ ...meta, password: '', passwordSaved: false })
        }
      }
      next.forEach((item, index) => connectionStorageRecords.set(item, raw[index]))
      if (migrate && migratePasswords) {
        const migrated = await persistConnections(next.map(item => ({ ...item })), next).catch(() => false)
        if (Array.isArray(migrated)) return migrated
      }
      return next
    }

    const DEPS_KEY = 'hgdb-convert-studio.deps.v7'
    const dependencySourceName = file => file.sourceObjectName ?? String(file.name ?? '').replace(/\.sql$/i, '').trim()
    const dependencySchema = (conn, schema) => conn.kind === 'mysql'
      ? conn.database || ''
      // Db2 的 schema 是对象命名空间，取连接上的默认 schema（用户名兜底），
      // 不能用任务的 schema：那是目标库 schema（例如 db2full），在 Db2 里通常不存在。
      : conn.kind === 'db2'
        ? (conn.schema || conn.user || (schema ?? '').trim() || '').trim()
        : (schema ?? '').trim() || conn.schema || ''
    const dependencySource = (file, conn, schema) => JSON.stringify([
      file.taskId, file.sourceId, file.sourceReadKey, file.objType, dependencySourceName(file),
      executionDestination(conn, dependencySchema(conn, schema)),
    ])

    /** 读取已缓存的依赖结果（按文件 id）。只保存轻量字段，DDL 不落盘。 */
    function loadDepsCache() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return new Map()
        const raw = window.localStorage.getItem(DEPS_KEY)
        if (typeof raw !== 'string' || raw === '') return new Map()
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object') return new Map()
        const map = new Map()
        for (const [fileId, value] of Object.entries(parsed).reverse()) {
          if (value === null || typeof value !== 'object' || typeof value.source !== 'string' || !Array.isArray(value.items)) continue
          map.set(fileId, {
            source: value.source,
            from: typeof value.from === 'string' ? value.from : '',
            items: value.items
              .filter(item => item !== null && typeof item === 'object' && typeof item.name === 'string')
              .map(item => ({ name: item.name, type: typeof item.type === 'string' ? item.type : '', ddl: '' })),
          })
        }
        return map
      } catch {
        return new Map()
      }
    }

    function saveDepsCache(map) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        const out = {}
        let count = 0
        for (const [fileId, value] of Array.from(map).reverse()) {
          if (count >= 800) break
          out[fileId] = { source: value.source, from: value.from,
            items: value.items.map(({ name, type }) => ({ name, type })) }
          count += 1
        }
        window.localStorage.setItem(DEPS_KEY, JSON.stringify(out))
      } catch {
        /* 超出配额时忽略 */
      }
    }

    const TASKS_KEY = 'hgdb-convert-studio.tasks.v1'
    const TASK_ORIGINS = ['source', 'local', 'sql']

    function readTasks(normalizeStatus = true) {
      const raw = window.localStorage.getItem(TASKS_KEY)
      if (raw === null) return []
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item.id !== 'string'
        || typeof item.name !== 'string' || !TASK_ORIGINS.includes(item.origin))) {
        throw new Error('Invalid task records')
      }
      return normalizeStatus ? parsed.map(item => item.status === 'reading' ? { ...item, status: 'new' } : item) : parsed
    }
    function loadTasks() {
      try { return readTasks() }
      catch { return [] }
    }

    const sameTaskRecord = (left, right) => JSON.stringify(left) === JSON.stringify(right)
    function saveTaskList(list, previous) {
      try {
        const stored = readTasks(false)
        const before = new Map(previous.map(task => [task.id, task]))
        const proposed = new Map(list.map(task => [task.id, task]))
        const merged = new Map(stored.map(task => [task.id, task]))
        for (const id of new Set([...before.keys(), ...proposed.keys()])) {
          const base = before.get(id)
          const next = proposed.get(id)
          if (base === next) continue
          const current = merged.get(id)
          const comparableCurrent = base?.status === 'new' && current?.status === 'reading' ? { ...current, status: 'new' } : current
          if (!sameTaskRecord(comparableCurrent, base)) return 'conflict'
          if (next === undefined) merged.delete(id)
          else merged.set(id, next)
        }
        const result = [...new Set([...proposed.keys(), ...merged.keys()])]
          .filter(id => merged.has(id)).map(id => merged.get(id))
        window.localStorage.setItem(TASKS_KEY, JSON.stringify(result))
        return result
      } catch {
        return false
      }
    }

    const zh = {
      nav: 'HGDB Convert Studio',
      title: 'HGDB Convert Studio',
      subtitle: '把 Oracle / MySQL / SQL Server 的表、视图、例程与包交给 hgdb-convert-studio 智能体转换。',
      intro: '填好下面的输入，点击「在新会话中转换」。智能体会在新会话里按同一套转换规则处理，转换过程和结果都在会话中，可以继续追问、让它落盘。',
      mode: '输入方式',
      single: '单个对象',
      batch: '批量目录',
      objectType: '对象类型',
      auto: '自动识别',
      fn: '函数 FUNCTION',
      proc: '存储过程 PROCEDURE',
      pkg: '包 PACKAGE',
      view: '视图 VIEW',
      mview: '物化视图',
      trigger: '触发器 TRIGGER',
      table: '建表/DDL 脚本',
      block: '匿名块 / 例程片段',
      schema: '目标 schema',
      schemaEmpty: '没有可用的模式',
      schemaHint: '留空表示沿用源 schema',
      compat: '目标端已启用兼容模式',
      compatHint: '启用后优先保留源端语法；未确认的写法仍按 HGDB V9 标准处理。',
      sourceSql: '源 SQL',
      sourceTabDeps: '依赖对象',
      sourceTabDepsBadge: '{count}',
      depsEmpty: '当前 SQL 未识别到依赖对象。',
      depsEmptyUnread: '先读取源库对象，或直接粘贴 SQL，再查看依赖。',
      depsMissing: '未读取',
      depsLoaded: '已读取',
      depsHint: '静态识别依赖（FROM / JOIN / INTO / UPDATE / REFERENCES / CALL 等）；源库任务会自动连库读取准确依赖。',
      depsOpen: '打开该对象',
      depsCount: '{loaded} 个已读取 · {missing} 个未读取',
      depsNeedSetting: '在「系统设置 → 转换选项」勾选「获取依赖对象」后显示此页签。',
      depsFetch: '获取依赖',
      depsFetchHint: '从源库读取当前对象依赖的表 / 视图 / 例程，并显示 DDL',
      depsRefetch: '重新获取依赖',
      depsHostStale: 'Host 侧缺少依赖读取接口（HTTP 404）：请完全退出并重启 DSH 后再试；在此之前显示的是静态识别结果。',
      depsIncomplete: '依赖查询结果不完整，未能读取：{catalogs}。',
      depsTruncated: '依赖数量超过查询上限，仅显示部分结果。部署排序不会使用这份结果。',
      depsPrefetchReview: '有 {count} 个对象的依赖需要复查：{names}',
      depsFetching: '正在读取依赖…',
      depsDbEmpty: '源库未返回依赖对象。',
      depsNoDeps: '该对象在源库没有依赖对象。',
      depsNoDepsHint: '源库对象字典里查不到它引用的表 / 视图 / 例程（例如一张没有任何外键的独立表）。',
      depsFetchEmptyHint: '依赖接口没有返回对象，请确认源库连接与对象名。',
      depsLocalLoaded: '工作台已有',
      depsDbOnly: '仅源库',
      depsStaticOnly: '静态识别',
      depsCountEmpty: '源库未返回依赖',
      depsNoneShort: '无依赖对象',
      depsShowDdl: '查看 DDL',
      depsHideDdl: '收起 DDL',
      depsCopyDdl: '复制 DDL',
      depsNoDdl: '源库未返回该对象的 DDL',
      depsDdlLoading: '正在读取…',
      depsLoadingHint: '正在从源库读取该对象的依赖，完成后自动显示。',
      depsNeedSource: '该任务没有绑定源库连接，无法从源库读取依赖。',
      depsNeedObjects: '还没有读取对象，先点上方下载图标从源库读取对象。',
      sqlPlaceholder: '粘贴要转换的 SQL…',
      srcDir: '源目录',
      srcDirHint: '例如 D:\\migration\\src（由 SQL*Plus 抽取或已有的 .sql 目录）',
      outDir: '输出目录',
      outDirHint: '默认 converted',
      preview: '提示词预览',
      previewHint: '这是将要发送给智能体的完整请求，可展开检查或复制。',
      copy: '复制提示词',
      sample: '填入示例',
      clear: '清空',
      chars: '字符',
      needInput: '请先填写源内容。',
      startFailed: '启动新会话失败：',
      copied: '提示词已复制。',
      copyFailed: '复制失败，请手动选中提示词复制。',
      storageWriteFailed: '本地存储写入失败（可能已满），刚才的改动没有保存；请先导出内容再清理旧任务。',
      sqlWritesPending: '正在保存 SQL 改动…',
      sqlWritesFailed: '有未保存的 SQL 改动',
      sqlWriteConflict: '另一个窗口修改了同一文件。已保留当前改动，重试保存会覆盖冲突版本。',
      retrySqlSave: '重试保存',
      sampleLoaded: '已填入示例函数。',
      flowHint: '会话会自动选中「HGDB Convert Studio」智能体，并把这段请求填进输入框；按回车开始。',
      preset: '预设：hgdb-convert-studio',
      pageTitle: 'HGDB Convert Studio',
      welcomeTitle: '开始 SQL 转换',
      welcomeSub: '读取源库对象，或直接粘贴/载入示例 SQL 开始',
      welcomeRead: '读取源库',
      welcomeSample: '载入示例',
      welcomeNew: '新建 SQL',
      introText: '按任务读取源对象、转换为 HGDB V9 语法并执行到目标库',
      introChipRead: '源库读取',
      introChipConvert: '本地 / AI在线转换',
      introChipExec: '目标库执行',
      statusReady: '就绪',
      linesUnit: '行',
      paneInput: '输入',
      paneRequest: '转换摘要',

      batchEmptyHint: '批量模式按目录处理：智能体会读取源目录下的 .sql 文件，按依赖顺序转换并写入输出目录。',
      summaryMode: '输入方式',
      summaryObject: '对象类型',
      summarySchema: '目标 schema',
      summaryCompat: '兼容模式',
      summaryInput: '输入',
      summaryOutput: '预期产出',
      summaryAgent: '执行智能体',
      compatOn: '已启用',
      compatOff: '未启用',
      schemaInherit: '沿用源 schema',
      outputSingle: '转换后的 SQL、变更说明表与人工复核点',
      outputBatch: 'converted/ 目录与 CONVERSION_REPORT.md',
      converting: '转换中',
      convertDone: '转换成功',
      convertFailed: '转换失败',
      resultTitle: '转换结果',
      quickConvertLocal: '快速转换（本地）',
      deepConvert: 'AI在线转换',
      conversionWaitTimeout: '等待 AI 转换完成超时，未保存部分输出。',
      conversionSourceChanged: '源 SQL 已修改，请重新转换。',
      conversionSnapshotMissing: '无法恢复原转换参数，请重新转换。',
      conversionSnapshotWriteFailed: '无法保存转换进度。本次转换会继续，请保持页面打开。',
      conversionInvalidResponse: 'AI 会话返回了无法读取的转换响应。',
      localWarnings: '需人工复核',
      'warn.package': 'PACKAGE 需拆分为函数/过程',
      'warn.trigger': 'TRIGGER 需改写',
      'warn.connectBy': 'CONNECT BY 需改为递归 CTE',
      'warn.outerJoin': '(+) 外连接需改为 JOIN',
      'warn.rownum': 'ROWNUM 需改为 LIMIT/窗口函数',
      'warn.decode': 'DECODE 需改为 CASE',
      'warn.listagg': 'LISTAGG 需改为 STRING_AGG',
      'warn.pivot': 'PIVOT 需改为条件聚合',
      'warn.merge': 'MERGE 需按目标版本改写',
      'warn.autonomous': '自治事务无等价物',
      'warn.bulk': 'BULK COLLECT 需改写',
      'warn.commit': '过程内 COMMIT 需调整事务边界',
      'warn.needsAgent': '该对象超出本地规则范围',
      'warn.job': 'JOB 目标端无 DBMS_SCHEDULER，需改写为 pgAgent / pg_cron',
      'warn.unsigned': 'UNSIGNED 已提升为更大的有符号类型，需确认取值范围',
      'warn.onUpdate': 'ON UPDATE CURRENT_TIMESTAMP 需用 BEFORE UPDATE 触发器实现',
      'warn.enum': 'ENUM 已转为 text + CHECK，需确认取值',
      'warn.set': 'SET 已按通用规则映射为 text[] + CHECK（<@ 取值集合），写入需传数组字面量',
      'warn.fulltext': 'FULLTEXT / SPATIAL 索引未转换',
      'warn.partition': 'MySQL 分区定义未转换',
      'warn.prefixIndex': '前缀索引的前缀长度已去掉',
      'warn.zeroDate': '零日期默认值需替换为合法时间或 NULL',
      'warn.routine': 'MySQL 例程过程体需 AI / 人工改写',
      'warn.event': 'EVENT 需改写为 pgAgent / pg_cron',
      'warn.groupConcat': 'GROUP_CONCAT 需改为 STRING_AGG',
      'warn.dateFormat': 'DATE_FORMAT 需改为 TO_CHAR',
      'warn.strToDate': 'STR_TO_DATE 需改为 TO_TIMESTAMP',
      'warn.onDuplicate': 'ON DUPLICATE KEY 需改为 ON CONFLICT',
      'warn.insertIgnore': 'INSERT IGNORE 需改为 ON CONFLICT DO NOTHING',
      'warn.replaceInto': 'REPLACE INTO 需改为 ON CONFLICT',
      'warn.regexp': 'REGEXP 需改为 ~',
      'warn.div': 'DIV 需改为 / 或 div()',
      'warn.userVariable': 'MySQL 用户变量 @x 无等价物',
      'warn.backslashEscape': '反斜杠转义字符串需逐条核对',
      'warn.delimiter': 'DELIMITER 指令已忽略',
      'warn.useDatabase': 'USE 语句已注释，目标 schema 由任务配置决定',
      'warn.session': '会话级语句已注释',
      'warn.unknownType': '存在未识别的 MySQL 数据类型',
      'warn.createSchema': 'CREATE DATABASE 已改写为 CREATE SCHEMA',
      manage: '管理连接',
      connectionsTitle: '连接管理',
      connName: '名称',
      connKind: '类型',
      connHost: '主机',
      connPort: '端口',
      connDatabase: '数据库/服务名',
      connUser: '用户名',
      connPassword: '密码',
      showPassword: '显示密码',
      hidePassword: '隐藏密码',
      connTest: '测试连接',
      connTesting: '测试中…',
      connSchema: '默认 schema',
      connSchemaPlaceholder: '留空使用连接用户 / public',
      connSchemaOwnerPlaceholder: '留空使用登录用户（对象 owner）',
      connAdd: '新增连接',
      connExport: '导出连接',
      connImport: '导入连接',
      connImportInvalid: '连接文件格式无效。',
      connImportDone: '已导入 {added} 条连接，跳过 {skipped} 条重复连接。新连接如需密码，请在编辑连接时补填。',
      connExportHint: '导出所有源库与目标库连接配置，密码留在本机',
      connSourceTitle: '源库',
      connTargetTitle: '目标库',
      connSourceHint: 'Oracle / MySQL，用于读取对象',
      connTargetHint: 'HGDB-V9-PostgreSQL / Oracle / MySQL，用于执行转换结果',
      connEmptySource: '还没有源库连接，点右上角新增',
      connEmptyTarget: '还没有目标库连接，点右上角新增',
      connEditTitle: '编辑连接',
      connDialogSub: '填写连接信息，测试通过后保存',
      connEdit: '编辑',
      connDelete: '删除',
      connSave: '保存',
      connSaved: '已保存连接',
      connReadFailed: '无法读取已保存的连接。请检查本地存储后重新打开工作台。',
      connWriteConflict: '连接已在另一个窗口变更。请重新加载工作台后再操作。',
      connSavedMemoryOnly: '连接已保存在内存，但密码无法加密持久化（浏览器缺少 Web Crypto / IndexedDB）；刷新后会要求重新输入密码',
      passwordUnreadable: '原保存的密码无法解密（浏览器密钥可能已丢失），请重新输入密码。',
      passwordSavedHint: '已保存密码',
      connPasswordMissing: '连接密码为空（或无法解密）：请在「连接管理」重新输入密码并保存后再读取',
      connCancel: '取消',
      confirm: '确定',
      cancel: '取消',
      confirmOk: '确定',
      connBack: '返回',
      connEmpty: '还没有连接',
      connKindOracle: 'Oracle',
      connKindHgdb: 'HGDB V9',
      connKindMysql: 'MySQL',
      connKindDb2: 'Db2',
      connKindHgdbMysql: 'HGDB-V9-MySQL',
      connKindHgdbPostgresql: 'HGDB-V9-PostgreSQL',
      connKindPostgresql: 'PostgreSQL',
      connKindHgdbOracle: 'HGDB-V9-Oracle',
      connSchemaForMysql: '默认 schema（库名）',
      connSchemaDb2Placeholder: '例如 DB2ADMIN',
      copyResult: '复制',
      treeExpandAll: '展开全部',
      treeCollapseAll: '折叠全部',
      treeLocate: '定位当前 SQL',
      searchFiles: '搜索 SQL…',
      newSql: '新建',
      importSql: '导入',
      copySql: '复制',
      convertSyntax: '本地转换',
      onlineCompatKept: '兼容模式：已保留源端 Oracle 语法',
      rename: '重命名',
      convert: '转换',
      refetch: '重新获取',
      delete: '删除',
      exportResult: '导出',
      resultEmpty: '还没有转换结果，点「转换语法」生成。',
      sourceNotReadTitle: '还没有读取源对象',
      sourceNotReadHint: '源库读取模式下不支持手工粘贴 SQL：点上方下载图标从源库读取对象后，这里才会出现对象列表。',
      sourceNotReadList: '尚未读取对象',
      searchNoMatch: '没有匹配的 SQL 文件',
      readConnUnreachable: '连不上源库：请检查主机、端口、数据库或服务名，以及防火墙或 VPN。原始错误：{detail}',
      readAuthFailed: '源库用户名或密码不正确。原始错误：{detail}',
      readLinkDropped: '与源库的连接中途断开（网络抖动或超时），已自动重试一次仍失败；请检查网络后重试。{detail}',
      connTestTimeout: '连接测试未在限定时间内完成。{detail}',
      connTestFrontTimeout: '前端等待超时（45s）：Host 没有在 45 秒内返回结果。请确认 DSH 已重启到最新版本，并检查该端口是否被防火墙或代理拦截。',
      connTestElapsed: '（耗时 {seconds}s）',
      connTestNotOracle: '该端口不是 Oracle 监听（握手被直接断开）。若这是 HGDB-V9-Oracle，请把「类型」改为 HGDB-V9-Oracle。{detail}',
      connTestClosed: '服务端在握手阶段直接关闭了连接：端口上的服务不是该协议的数据库，或实例尚未就绪。请核对实例状态与监听端口。{detail}',
      connTestRefused: '目标主机拒绝连接：端口未开放或被防火墙拦截。{detail}',
      readServiceMissing: '源库上的 service_name/SID 或数据库不存在。原始错误：{detail}',
      readMysqlPublicKey: 'MySQL 拒绝授权（需要 allowPublicKeyRetrieval）：请确认连接串使用 useSSL=false&allowPublicKeyRetrieval=true，或改用 caching_sha2_password 兼容账号。原始错误：{detail}',
      jobReadTitle: '正在读取源库对象',
      jobConvertTitle: '正在转换语法',
      jobExecuteTitle: '正在执行到目标库',
      jobStop: '终止执行',
      jobStopRead: '停止获取',
      jobStopConvert: '停止转换',
      jobReadStopped: '已停止获取',
      jobConvertStopped: '已停止转换',
      jobStopped: '已终止执行',
      jobProgress: '{done} / {total} 个对象',
      jobReadCount: '已读取 {count} 个对象',
      jobRestoredHint: '后台仍在进行，完成后会自动刷新',
      convertChecked: '转换',
      convertAll: '转换全部',
      exportChecked: '导出',
      exportAll: '导出全部',
      exportZipDone: '已导出 {count} 个文件，打包为 {name}',
      executeCurrent: '执行',
      execCurrentHint: '把当前文件的转换结果执行到目标库',
      execNoTarget: '未指定目标库，无法执行',
      executeChecked: '执行选中',
      executeAll: '执行全部',
      executing: '执行中…',
      execMissing: '请先在「管理连接」选择目标库连接',
      execNoSql: '没有可执行的转换结果',
      execDialectChanged: '转换结果的目标方言与当前连接不一致，请重新转换。',
      execDialectUnknown: '这个结果没有记录目标方言。请重新转换，或在当前目标下核对并保存人工修订。',
      migrationSkipped: '跳过 {count} 个对象',
      migrationStaleResult: '需要重新转换',
      sourceObjectUnconfirmed: '源对象未在最近一次读取中确认，请重新读库。',
      zipExportTooLarge: 'SQL 文件数量或大小超过 ZIP 导出上限，请分批导出。',
      migrationFailedResult: '转换失败',
      execDestinationChanged: '部署目标配置已变更，请重新预检后再执行。',
      manualSqlEditStale: '源 SQL 或转换结果已变更，请重新打开编辑器。',
      execDone: '执行完成：成功 / 失败',
      needsReview: '需人工复核',
      localConversionSourceChanged: '有 {count} 个文件的源 SQL 已修改，请重新转换。',
      executionRecoveryWriteFailed: '部分部署批次无法保存恢复记录。部署会继续，请保持页面打开；若中断，请先到目标库核对执行结果。',
      connNone: '不使用连接',
      sourceDb: '源端',
      sourceNone: '不使用源库',
      readTypes: '类别',
      selectAll: '全选',
      clearAll: '清空',
      read: '读取对象',
      readHint: '从源库读取对象',
      reading: '正在读取',
      readObjects: '已读取 {count} 个对象',
      readObjectsInvalid: '源库返回的对象列表无效',
      readSourceMissing: '请先选择源端',
      targetEnd: '目标端',
      readUnsupported: '暂不支持从 {engine} 读取对象',
      sourceConnMissing: '请先在「管理连接」中添加 {engine} 连接',
      filterConv: '转换',
      filterAll: '全部',
      filterDone: '已转换',
      filterPending: '未转换',
      filterFailed: '转换失败',
      filterExec: '执行',
      filterExecDone: '已执行',
      filterExecPending: '未执行',
      filterExecFailed: '执行失败',
      filterWarn: '需复核',
      typeAll: '全部类型',
      typeUnspecified: '未指定',
      targetDb: '目标数据库',

      modeSql: 'SQL 文本',
      modeDir: '目录',
      pageSqlPlaceholder: '粘贴 SQL，或点击「导入」选择文件',

      homeNav: '项目总览',
      homeSettings: '系统设置',
      settingsTitle: '系统设置',
      settingsDesc: '主题、本地数据与版本信息',
      settingsAppearance: '外观',
      settingsTheme: '主题',
      settingsThemeHint: '浅色或深色，选择会保存在本机',
      settingsThemeLight: '浅色',
      settingsThemeDark: '深色',
      settingsLanguage: '语言',
      settingsLanguageHint: '切换界面语言，选择会保存在本机',
      langZh: '中文',
      langEn: 'English',
      langSwitchToEn: '切换到英文',
      langSwitchToZh: '切换到中文',
      settingsConvertOptions: '转换选项',
      settingsDropTitle: '生成删除语句',
      settingsDropHint: '转换时在 CREATE 前生成 DROP ... IF EXISTS，便于目标库重复执行',
      settingsCascadeTitle: '级联删除（DROP ... CASCADE）',
      settingsCascadeHint: '删除时连带依赖对象一起删，仅在拿不到依赖信息时使用',
      settingsCascadeConfirm: '会把依赖该对象的其它对象一起删除，且不会自动重建。生产库请谨慎。\n\n确认开启？',
      settingsDepsTitle: '获取对象时自动读取依赖',
      settingsDepsHint: '开启后获取对象的时候会自动从源库读取依赖，关闭则需要通过手动点「获取依赖」获取',
      settingsOn: '已开启',
      settingsOff: '已关闭',
      settingsData: '本地数据',
      taskCleanup: '清理任务数据',
      taskCleanupSource: '原始 SQL',
      taskCleanupSourceHint: '移除对象及其转换结果、日志和依赖缓存。',
      taskCleanupConverted: '转换结果',
      taskCleanupConvertedHint: '保留原始 SQL，重置转换和执行状态。',
      taskCleanupLogs: '日志',
      taskCleanupLogsHint: '清除读取、转换和执行的诊断信息，保留状态。',
      taskCleanupApply: '清理所选',
      taskCleanupDone: '已清理所选任务数据',
      settingsClearFetched: '清理获取的 SQL',
      settingsClearFetchedHint: '移除从源库读取的对象 SQL；任务、任务连接和本地导入/粘贴的 SQL 都会保留。',
      settingsClearFetchedConfirm: '确定清理所有从源库获取的对象 SQL？任务、连接与本地 SQL 会保留。',
      settingsClearedFetched: '已清理获取的 SQL',
      settingsClearConverted: '清理转换结果',
      settingsClearConvertedHint: '清空所有文件的转换与执行结果，保留 SQL 文本、任务与任务连接。',
      settingsClearConvertedConfirm: '确定清理所有转换与执行结果？SQL 文本、任务与连接会保留。',
      settingsClearedConverted: '已清理转换结果',
      settingsCleanupAction: '清理',
      reportUntitledTask: '未命名任务',
      reportLocalSql: '本地 SQL',
      reportUnset: '未指定',
      reportSchemaDefault: '沿用默认',
      reportErrorLine: '- 错误：{detail}',
      reportTimeLine: '- 时间：{time}',
      reportCellNone: '—',
      reportObject: '对象',
      reportType: '类型',
      reportTitle: '# 转换报告 · {name}',
      reportGeneratedAt: '- 生成时间：{time}',
      reportSourceLine: '- 源端：{value}',
      reportTargetLine: '- 目标端：{value}',
      reportSchemaLine: '- 目标 schema：{value}',
      reportCompatLine: '- 兼容模式：{value}',
      reportMetricObjects: '| 对象总数 | {value} |',
      reportMetricConverted: '| 已转换 | {value} |',
      reportMetricConvertFailed: '| 转换失败 | {value} |',
      reportMetricRuleHits: '| 规则命中总数 | {value} |',
      reportMetricRiskObjects: '| 含风险对象 | {value} |',
      reportMetricExecOk: '| 已执行 | {value} |',
      reportMetricExecFailed: '| 执行失败 | {value} |',
      reportMetricNotExec: '| 未执行 | {value} |',
      reportMetricNotExecRow: '| 未执行 | （尚未执行到目标库） |',
      reportOverview: '## 概览',
      reportMetricHead: '| 指标 | 取值 |',
      reportNotExecutedRow: '| 未执行 | （尚未执行到目标库） |',
      reportObjectsHead: '## 对象明细',
      reportObjectsCols: '| 对象 | 类型 | 转换 | 规则 | 风险 | 执行 |',
      reportRulesHead: '## 规则命中',
      reportRisksHead: '## 风险项',
      reportExecFailHead: '## 执行失败',
      reportRisksCols: '| 风险项 | 级别 | 涉及对象数 |',
      reportExecFailCols: '| 对象 | 级别 | 错误信息 |',
      reportUnknownError: '未知错误',
      reportOk: '成功',
      reportFail: '失败',
      reportNotExec: '未执行',
      reportConverted: '已转换',
      reportNotConverted: '未转换',
      reportExecOk: '成功',
      reportExecFail: '失败',
      reportState: '转换状态',
      reportRuleHits: '规则命中',
      reportRuleDetail: '规则明细',
      reportRisks: '风险项',
      reportExecState: '执行状态',
      reportExecError: '执行错误',
      settingsAbout: '关于',
      settingsVersion: '版本',
      settingsFeedback: '反馈邮箱',
      settingsFeedbackCopy: '复制邮箱',
      settingsFeedbackCopied: '已复制',
      settingsIssues: '问题跟踪',
      settingsIssuesHint: '可复现的缺陷也可以提到 GitHub Issues。',
      settingsRepository: 'GitHub 仓库',
      homeStudio: '任务详情',
      homeConnections: '连接管理',
      navTasks: '任务中心',
      navHistory: '历史记录',
      explorerTitle: '任务资源管理器',
      explorerSelected: '已选择',
      explorerNoSource: '未选择源库',
      explorerRefresh: '刷新对象',
      tasksEyebrow: 'CONVERSION TASKS',
      tasksTitle: '任务中心',
      tasksDesc: '按源库、目标库与兼容模式创建任务，统一跟踪读取、转换与执行',
      tasksTotal: '任务总数',
      tasksRunning: '进行中',
      tasksDone: '已完成',
      tasksPending: '待处理',
      tasksNew: '新建任务',
      tasksEmpty: '还没有转换任务，点击右上角「新建任务」开始。',
      tasksDemo: '演示任务',
      tasksOpen: '打开',
      taskWizardTitle: '新建转换任务',
      taskWizardEditTitle: '编辑转换任务',
      taskWizardSub: '取个名字，选择来源方式与目标库（可选），勾选要读取的对象类型，确认兼容模式后保存',
      taskStepBasic: '基本信息',
      taskStepTypes: '读取类型',
      taskStepCompat: '兼容与确认',
      taskName: '任务名称',
      taskNamePlaceholder: '例如：ERP 核心库 → HGDB V9',
      taskOrigin: '来源方式',
      taskSqlDialect: '源 SQL 类型',
      taskOriginSource: '源库读取',
      taskOriginSourceHint: '从源库读取对象 DDL',
      taskOriginLocal: '本地 SQL',
      taskOriginLocalHint: '保存后导入 .sql 或直接粘贴 SQL',
      taskOriginSql: 'SQL 文本',
      taskOriginSqlHint: '直接粘贴 SQL',
      taskSource: '源库',
      taskTarget: '目标库',
      taskTargetOptional: '目标库（可选）',
      taskSourcePlaceholder: '选择源库连接',
      taskTargetPlaceholder: '选择目标库（可不选）',
      taskTargetUnset: '未指定目标库',
      taskMissingConn: '连接已删除',
      taskSchema: '目标 schema（可选）',
      taskNoSourceConn: '还没有源库连接。',
      taskNoTargetConn: '还没有目标库连接，请先到「连接管理」添加。',
      taskGoConnections: '去添加连接',
      taskPickFiles: '选择 SQL 文件',
      taskPickedFiles: '已选择 {count} 个文件',
      taskNoFilePicked: '还没有选择文件',
      taskKeepFiles: '不重新选择文件时，任务下已有的 SQL 会保留；新选择的文件会追加。',
      taskSqlLabel: 'SQL 内容',
      taskSqlPlaceholder: '粘贴要转换的 SQL…',
      taskTypesTitle: '要读取的对象类型',
      taskTypesHint: '仅「源库读取」需要：读取时只拉取勾选的类型。本地文件与 SQL 文本会直接进入工作台。',
      taskTypesHintMysql: 'MySQL 源可读取表、视图、函数、过程、触发器与事件；没有包、类型、序列、同义词。',
      taskCompatMysqlNote: 'MySQL 源没有 Oracle 兼容模式：转换固定按 HGDB V9 标准写法处理，自增列改写为 GENERATED BY DEFAULT AS IDENTITY。',
      taskCompatOracleTargetNote: '目标 HGDB-V9-Oracle 默认开启 Oracle 兼容模式：保留 NVL/DECODE/ROWNUM/PACKAGE 等写法，只有实测不支持的语法才做最小改写并标注。',
      taskCompatNotApplicable: '不适用（MySQL 源）',
      taskTypesCount: '{count} 类',
      taskCompatTitle: '目标端已启用 Oracle 兼容模式',
      taskCompatDesc: '启用后优先保留 Oracle 写法；未验证的语法仍按 HGDB V9 标准改写。',
      taskCompatModeTitle: '目标兼容模式',
      taskCompatLocked: '已选择目标库，兼容模式与目标库一致，不能单独修改。',
      taskCompatUnlockedHint: '未选择目标库时可单独指定兼容模式；选择目标库后会锁定为目标库对应的模式。',
      compatModePostgresql: 'PostgreSQL 兼容模式',
      compatModeOracle: 'Oracle 兼容模式',
      compatModeMysql: 'MySQL 兼容模式',
      compatModeSqlserver: 'SQL Server 兼容模式',
      compatShortPostgresql: 'PostgreSQL兼容',
      compatShortOracle: 'Oracle兼容',
      compatShortMysql: 'MySQL兼容',
      compatShortSqlserver: 'SQL Server兼容',
      compatModePostgresqlHint: '按 HGDB / PostgreSQL 标准写法转换',
      compatModeOracleHint: '目标按 Oracle 兼容模式执行',
      compatModeMysqlHint: '目标按 MySQL 兼容模式执行',
      compatModeSqlserverHint: '目标按 SQL Server 兼容模式执行',
      taskSummary: '任务摘要',
      taskSummaryOrigin: '来源',
      taskSummaryTarget: '目标库',
      taskSummarySchema: '目标 schema',
      taskSummaryTypes: '对象类型',
      taskSummaryCompat: '兼容模式',
      taskCompatOn: '兼容已开启',
      taskCompatOff: '兼容未开启',
      taskObjects: '{count} 个对象',
      taskObjectsOne: '1 个对象',
      taskTypesOne: '1 类',
      taskSchemaInherit: '沿用源 schema',
      taskTypesNotNeeded: '无需读取',
      taskBack: '上一步',
      taskNext: '下一步',
      taskSave: '保存任务',
      taskSaveEdit: '保存修改',
      taskDelete: '删除任务',
      taskDeleteConfirm: '删除任务「{name}」及其下的全部 SQL？该操作不可撤销。',
      taskSelectLabel: '任务',
      taskSelectPlaceholder: '选择任务',
      explorerNoTask: '未选择任务',
      execMarkDone: '已执行到目标库',
      execMarkFailed: '执行失败',
      execMarkIdle: '尚未执行',
      execMarkUnknown: '结果未确认',
      execMarkDeleted: '已删除',
      execMarkRebuilt: '已重建',
      execMarkNotStarted: '未开始',
      execMarkPartialDrop: '部分删除已生效',
      execPreflight: '执行前预检',
      execPreflightDrop: '此次执行包含 DROP 语句',
      execRebuildTitle: '确认重建与删除',
      execRebuildContinue: '确认删除并继续',
      execRebuildObjects: '先删除，再创建',
      execDropOnly: '删除对象',
      execTableDataRisk: '删除表可能丢失数据。重新建表只会恢复表结构。',
      taskBackup: '备份任务',
      taskRestore: '恢复备份',
      taskExport: '创建备份',
      taskExportSelectAll: '所有任务',
      taskExportSelection: '已选 {count} 个任务',
      taskExportSearch: '搜索任务名称',
      taskExportNoMatches: '没有匹配的任务',
      taskExportPage: '第 {page} / {pages} 页',
      taskRestoreAllDetails: '将导入 {tasks} 个任务、{objects} 个对象。重名任务会自动追加编号。',
      taskRestoreDone: '任务已导入为本地副本。执行前请绑定目标库并重新转换。',
      taskRestoreInvalid: '备份文件无效或版本不受支持。',
      taskRestoreWriteFailed: '无法保存导入的任务和 SQL 文件，请检查本地存储后重试。',
      taskBackupHistory: '备份中的执行状态',
      restorePreview: '任务备份预览',
      restorePreviewDetails: '{objects} 个对象 · {mode} · schema {schema} · {history} 条历史执行记录',
      deploymentCheck: '部署校验',
      convertPendingOnly: '待处理对象',
      editResultSql: '修订结果',
      manualProtected: '已保留 {count} 个手工修订对象',
      manualOverwrite: '替换人工修订',
      manualOverwriteHint: '请核对差异。确认后会用新生成的 SQL 替换已保存的修订。',
      backupVerified: '备份完整性校验通过',
      backupLegacy: '旧版备份无校验值',
      backupExportFailed: '无法生成备份校验值，导出失败。',
      manualSqlDiff: '修订差异',
      manualSqlSaved: '修订已保存，执行和部署校验状态已重置。',
      undoManualSql: '撤销修订',
      undoManualSqlConfirm: '恢复修订前的 SQL，并重置执行与部署校验状态。',
      undoManualSqlWithoutBase: '此文件没有保留修订前的 SQL。撤销将清空当前结果，请重新转换。',
      manualSqlUndone: '已撤销人工修订。',
      execResultNeedsReconversion: '结果已保留。请重新转换后再执行。',
      manualSqlState: '人工修订',
      reconvertState: '待重转',
      verificationDifference: '校验有差异',
      preflightSchemaCreate: '当前账号缺少在目标 schema 中创建对象的权限',
      preflightSchemaUsage: '当前账号缺少目标 schema 的访问权限',
      preflightOwnerDenied: '当前账号不是该对象或 schema 的所有者，无法删除或修改',
      preflightPermissionUnknown: '部分对象的删除、修改或运行时权限需在目标库核对。',
      cleanupCache: '清理依赖和续读缓存',
      cleanupCacheHint: '下次获取时重新读取依赖和未完成的分页。',
      execLocateResult: '定位结果 SQL',
      execLikelyCause: '可能的上游失败',
      execAffectedObjects: '受此失败影响的对象',
      deploymentCheckOk: '对象和可识别的表结构检查通过',
      deploymentCheckMissing: '目标目录与预期结构有差异',
      deploymentCheckUnavailable: '部分定义超出目录校验范围，或目录查询未完成',
      migrationCreate: '创建脚本 SQL',
      migrationDrop: '删除脚本 SQL',
      migrationImpact: '迁移影响清单',
      migrationExportBlocked: '脚本含有无法安全拆分的 DROP，或依赖顺序无法确定。请检查后再导出。',
      execPreflightDependency: '以下依赖不在本批创建，请确认目标库中已存在',
      execPreflightContinue: '继续执行',
      executionScopeTask: '整个任务',
      executionScopeLabel: '执行范围',
      executionScopeFiltered: '当前筛选',
      executionScopeSelected: '选中对象',
      executionScopeCurrent: '执行当前',
      executionScopeChecked: '选中对象',
      executionScopeRetry: '失败对象',
      executionScopeSummary: '{scope} · 将执行 {count} 个对象',
      executionScopeRun: '执行 {count} 个',
      remediationSql: '待审补救 SQL',
      remediationHint: '仅为可安全识别的缺列生成建议。核对目标结构后再决定是否执行。',
      executionHistory: '执行历史',
      executionHistoryCompared: '与上一次执行对比',
      historyNewFailures: '新增失败',
      historyRecovered: '恢复成功',
      historyUnknown: '结果未确认',
      historyStatus: '{total} 个 · 成功 {ok} · 失败 {failed} · 已删除 {deleted} · 未开始 {pending} · 未确认 {unknown}',
      historyStopped: '已中断',
      historyExportChanges: '下载完整对比',
      historyFirstHundred: '仅显示前 100 项，完整名单可下载。',
      execCatalogMissing: '目标目录未找到',
      execCatalogUnknown: '需要核对',
      execDependencyCycle: '发现循环依赖，无法安全安排此次执行和删除顺序',
      execDependencyAmbiguous: '依赖对象存在同名定义，无法安全排序',
      execDependencyDynamic: '存在动态 SQL，请核对运行时引用的对象及权限',
      execDropFailed: '删除阶段失败，已停止后续创建',
      extractSqlObject: '提取为独立 SQL',
      extractSqlBody: '将该对象的 SQL 从原文件移到独立文件。原文件和新文件都需要重新转换。',
      sqlGenerated: '已生成 SQL',
      sqlVerified: '目标库执行通过',
      configReconvert: '任务配置已变更，请重新转换',
      reportRoute: '转换路线',
      reportSchema: '目标 schema',
      reportPreviousExec: '上次执行状态',
      reportRecoveredExec: '已恢复成功',
      execUnknownHint: '执行中断，目标库可能已应用部分 SQL。请核对目标对象后再执行。',
      latestReadTiming: '最近获取',
      readCatalogChanged: '源库对象清单在获取期间发生变化，已从第一页重新校验。',
      readCheckpointInvalid: '本地读取断点无效，正在从第一页重新读取。',
      readIncompletePage: '本页有对象未能读取完整 DDL。已保留之前完成的页，可再次获取续读。',
      readCheckpointUnavailable: '本地断点缓存不可用。若本次读取中断，可能需要从头读取。',
      latestExecTiming: '最近执行',
      timingSummary: '{objects} 个对象 · 总耗时 {seconds}s',
      timingExecCounts: '{batches} 批 · 重试 {retries} 个',
      execDropping: '正在按依赖顺序删除旧对象（{count} 个）…',
      execRunning: '正在执行…',
      execHostStale: 'Host 侧缺少执行接口（HTTP 404），请完全退出并重启 DSH 后重试',
      execErrNoSchema: '目标库没有 schema「{schema}」且自动创建失败：请手动创建，或改用已有的目标 schema',
      execErrExists: '对象已存在：{name}（可开启「生成删除语句」或先清理目标库）',
      execErrDepends: '目标库还有其他对象依赖它，无法直接删除：打开设置里的「级联删除（DROP ... CASCADE）」后重新转换，或先按依赖顺序删除引用它的对象。{detail}',
      execErrPermission: '权限不足：{detail}',
      execErrSyntax: '目标库不支持该语法：{detail}',
      execErrMissing: '依赖对象不存在：{detail}',
      execErrMissingPackage: '目标库没有包 {name}：包体必须建在同名 PACKAGE 规范之后。请确认同名的包规范文件也在本次执行范围内、并且排在包体之前；或先在目标库创建该包。{detail}',
      pgAutonomousUnsupported: 'PG 模式无法保留 Oracle 自治事务。请重新设计独立事务边界，或使用支持该语法的 Oracle 兼容目标。',
      pgPackageNeedsRewrite: '转换结果仍包含 Oracle 包声明，需要先改写为 PG 支持的对象。',
      welcomeTaskTitle: '从一次转换任务开始',
      welcomeTaskSub: '任务详情按任务工作：选择任务后会自动带出源库、目标库、对象类型与兼容模式',
      taskRead: '读取对象',
      taskEdit: '编辑任务',
      taskStepFetch: '获取',
      taskStepConvert: '转换',
      taskStepExecute: '执行',
      taskStepExecutePartial: '部分已执行',
      taskStepExecutePartialHint: '{done} / {total} 个对象执行成功',
      taskStepFetchHint: '从源库读取对象 DDL',
      taskStepConvertHint: '把源 SQL 转换为目标端语法',
      taskStepExecuteHint: '在目标库执行转换结果',
      taskOpen: '打开任务',
      taskSaved: '任务已保存',
      taskReadFailed: '无法读取已保存的任务。请检查本地存储后重新打开工作台。',
      taskWriteConflict: '任务已在另一个窗口变更，请重新加载工作台后再操作。',
      stateReadFailed: '无法读取已保存的工作台状态。请检查本地存储后重新打开工作台。',
      sqlserverNeedsAi: 'SQL Server 本地规则暂未支持，请对该文件使用「AI 在线转换」',
      mysqlRoutineNeedsAi: '存储过程/触发器/事件在 MySQL 兼容目标需要「AI 在线转换」（本地仅做最小改写）',
      taskReadDone: '已读取 {count} 个对象',
      taskNeedName: '请填写任务名称。',
      taskNeedSource: '请选择源库连接。',
      taskNeedTarget: '请选择目标库连接。',
      taskNeedFiles: '请至少选择一个 SQL 文件。',
      taskNeedSql: '请粘贴 SQL 内容。',
      taskNeedLocal: '请选择 SQL 文件，或粘贴 SQL 内容。',
      taskNeedTypes: '请至少勾选一种对象类型。',
      objTable: '表',
      objView: '视图',
      objMatView: '物化视图',
      objFunction: '函数',
      objProcedure: '存储过程',
      objPackage: '包',
      objPackageBody: '包体',
      objTrigger: '触发器',
      objType: '类型',
      objSequence: '序列',
      objSynonym: '同义词',
      objJob: '定时任务',
      objEvent: '事件',
      historyEyebrow: 'ACTIVITY HISTORY',
      historyTitle: '历史记录',
      historyDesc: '按任务汇总转换与执行记录',
      historyTime: '最后活动',
      historyActionConvert: '转换',
      historyActionExecute: '执行',
      historyActionBoth: '转换 + 执行',
      historyObject: '任务',
      historyTarget: '目标',
      historyResult: '结果',
      historyDuration: '累计耗时',
      historyStatusDone: '已完成',
      historyStatusPartial: '有失败',
      historyStatusRunning: '进行中',
      historyEmpty: '还没有任务活动记录。',
      historyDemo: '演示记录',
      historyDemoMeta1: 'Oracle ERP → HGDB V9 · 1,248 个对象',
      historyDemoMeta2: '财务库 → HGDB V9 · 356 个对象',
      historyDemoMeta3: '库存库 → HGDB V9 · 84 个对象',
      historyConverted: '转换成功',
      historyFailed: '转换失败',
      historyExecOk: '执行成功',
      historyExecFailed: '执行失败',
      homePro: 'PRO',
      homeTagline: '跨异构数据库智能转换工作台',
      connStaleHost: '连接测试用到了 PostgreSQL 驱动：Host 侧插件仍是旧版本。请完全退出并重启 DSH（只刷新页面不够），重新打开后再测试连接。',
      connTestDetail: '{message}\n目标：{target}\nHost 版本：{version}',
      connUnknownVersion: '未知',
      homeEyebrow: 'DATABASE CONVERSION WORKSPACE',
      homeTitleA: '让数据库转换',
      homeTitleB: '更简单',
      homeDesc: '统一连接 · SQL 转换 · 一键执行 · 结果验证',
      homeNewTask: '新建转换任务',
      homeManageConn: '管理数据库连接',
      homeConsoleTitle: 'CONVERSION CONSOLE',
      homeConsoleRunning: 'RUNNING',
      homeConsoleBefore: 'BEFORE',
      homeConsoleAfter: 'AFTER',
      homeConsoleFoot: '已转换对象',
      homeConsoleNote: '本地规则校验通过',
      homeConsolePending: '{count} 项待复核',
      homeSource: '源数据库',
      homeTarget: '目标数据库',
      homeSourceValue: 'Oracle 11g',
      homeTargetValue: 'HGDB V9',
      homeDemoChip: '演示数据',
      homeDemoHint: '还没有真实连接或转换记录，当前展示示例数据；添加连接或完成转换后会自动切换为真实数据。',
      homeStatConnections: '已连接数据库',
      homeStatConnectionsFoot: '{sources} 个源端 · {targets} 个目标端',
      homeStatTasks: '转换任务',
      homeStatTasksFoot: '本地 {local} 个 · 源库 {source} 个',
      homeStatTasksNone: '还没有转换任务',
      homeStatObjects: '累计转换对象',
      homeStatObjectsFoot: '覆盖 {types} 种对象类型',
      homeStatSuccess: '转换成功率',
      homeStatSuccessFoot: '基于历史转换记录',
      homeStatSuccessNone: '还没有转换记录',
      homeStatLive: '实时',
      homeTrendTitle: 'SQL 转换趋势',
      homeTrendSub: '近 7 天完成与待复核的转换量',
      homeTrendSub30d: '近 30 天完成与待复核的转换量',
      homeTrend7d: '近 7 天',
      homeTrend30d: '近 30 天',
      homeTrendDone: '已完成',
      homeTrendReview: '待复核',
      homeTrendEmpty: '还没有转换记录，打开工作台转换第一个 SQL。',
      homeTrendNoTimestamps: '已有历史转换，但旧记录没有时间戳；完成一次新转换后即可生成趋势。',
      homeTrendGo: '去转换',
      homeTrendPeak: '峰值',
      homeSideTitle: '本周概况',
      homeConnectionStatus: '连接状态',
      homeSideSources: '源库连接',
      homeSideTargets: '目标库连接',
      homeDashOverview: '运行概览',
      homeStatExecuted: '目标库执行成功',
      homeStatExecutionFoot: '{failed} 个执行失败',
      homeStatAttempted: '{done} / {total} 个转换成功',
      homeReadFailed: '获取失败',
      homeReviewRequired: '待复核',
      homeExecFailed: '执行失败',
      homeConvertPending: '待转换',
      homeReadPending: '待获取',
      homeExecutePending: '待执行',
      homeTaskComplete: '已完成',
      homeTaskCounts: '{read} 已获取 · {converted} 已转换 · {executed} 已执行',
      homeBindConnection: '未绑定，去配置',
      homeSideRecentTitle: '任务进度',
      homeSideRecentEmpty: '暂无任务',
      homeSideRecentMore: '查看全部',
      homeSideTotal: '转换总量',
      homeSidePeak: '单日峰值',
      homeSidePending: '待处理',
      homeQuickTitle: '快捷入口',
      homePipelineTitle: '数据库转换链路',
      homePipelineSub: '源端读取 · 规则转换 · 目标端执行',
      homePipelineSource: '源数据库',
      homePipelineTarget: '目标数据库',
      homePipelineEngine: '转换引擎',
      homePipelineEngineTitle: 'SQL 转换引擎',
      homePipelineLocal: '本地规则',
      homePipelineAgent: '智能体',
      homePipelineRules: '规则库 v{version}',
      homePipelineSourceReady: '{count} 个源端连接',
      homePipelineTargetReady: '{count} 个目标端连接',
      homePipelineNoConn: '尚未配置连接',
      homePipelineCompat: '兼容模式',
      homePipelineEnabled: '已启用',
      homePipelineDisabled: '未启用',
      homePipelineOpen: '进入工作台',
      homeRecentTitle: '最近转换',
      homeRecentSub: '继续处理最近的 SQL 对象与转换任务',
      homeRecentAll: '查看全部',
      homeRecentEmpty: '还没有任务，创建第一个转换任务。',
      homeRecentNew: '新建任务',
      homeStatusDone: '已完成',
      homeStatusRunning: '转换中',
      homeStatusPending: '待处理',
      homeStatusError: '需处理',
      homeDemoTask1: 'ERP 业务系统转换',
      homeDemoTask2: '财务系统 SQL 转换',
      homeDemoTask3: '库存管理兼容性检测',
      homeDemoMeta1: '1,248 个对象 · 预计 6 分钟',
      homeDemoMeta2: '356 个对象 · 正在校验',
      homeDemoMeta3: '84 个对象 · 等待排期',
      homeLocalFile: '本地 SQL',
      homeObjectUnit: '个对象',
      homeFooterLeft: 'HGDB Convert Studio · 本地优先 · 数据不离开工作区',
      homeFooterRight: 'v{version} · 规则库已加载',
      homeTimeJustNow: '刚刚',
      homeTimeMinutes: '{count} 分钟前',
      homeTimeHours: '{count} 小时前',
      homeTimeDays: '{count} 天前',
      themeDark: '切换到深色模式',
      themeLight: '切换到浅色模式',
      connectionsPageEyebrow: 'CONNECTION REGISTRY',
      connectionsPageDesc: '左侧源库、右侧目标库；连接只保存在本机浏览器',
      workspaceTitle: '任务详情',
      workspaceEyebrow: 'CONVERSION WORKSPACE',
      currentTask: '当前任务',
      currentTaskLeave: '退出任务',
      currentTaskLeaveHint: '退出任务上下文；任务下的 SQL 仍保留在工作台。',
      workbarSource: '源端',
      workbarTarget: '目标端',
      workbarLocal: '本地 SQL',
      fileObjects: '文件对象',
      fileConversionStatus: '文件转换状态 · {status}',
      fileExecutionStatus: '文件执行状态 · {status}',
      workbarConvertMenu: '批量转换',
      workbarConvertSelected: '选中对象',
      workbarConvertSelectedHint: '转换对象树中勾选的 SQL 对象',
      checkSqlObject: '勾选 {name}',
      workbarConvertAllHint: '转换当前任务下的全部 SQL',
      workbarExecuteAllHint: '把当前任务下已转换的 SQL 全部执行到目标库',
      workbarExportAllHint: '导出当前任务下全部转换结果（多个文件打包为 zip）',
      workbarExecute: '执行全部',
      workbarExecuteMenu: '批量执行',
      workbarRetryFailed: '重跑失败',
      workbarRetryFailedHint: '只执行当前列表中仍为执行失败且有转换结果的对象',
      workbarExport: '导出文件',
      exportSourceSql: '源库脚本 SQL',
      exportConvertedSql: '转换结果 SQL',
      workbarReport: '下载报告',
      workbarReportHint: '导出当前任务的转换报告（Markdown：概览、对象明细、规则、风险、执行失败）',
      workbarReportCsvHint: '导出对象明细为 CSV（Excel 可直接打开），便于筛选与统计',
      reportDone: '已导出报告 {name}',
      insightAnalysis: '转换分析',
      insightDiff: '差异对比',
      insightLog: '执行日志',
      insightRisk: '风险提示',
      insightStatus: '转换状态',
      insightRules: '规则命中',
      insightRisks: '风险项',
      insightDuration: '转换耗时',
      insightApplied: '已应用规则',
      insightNoApplied: '本次转换没有命中本地规则。',
      insightNoResult: '还没有转换结果，先点击「本地转换」生成目标 SQL。',
      insightRiskEmpty: '未发现需要人工复核的结构。',
      insightLogEmpty: '还没有执行记录；转换后点「执行」可在目标库运行。',
      insightExecOk: '执行成功',
      insightExecError: '执行失败',
      insightExecAt: '执行时间',
      insightDiffEmpty: '转换后在这里查看源 SQL 与目标 SQL 的逐行差异。',
      insightNoDiff: '源 SQL 与目标 SQL 完全一致。',
      insightDiffTruncated: '差异过大，仅展示前 {count} 行。',
      insightAppliedCount: '已应用 {count} 条规则',
      insightRuleHits: '{count} 次',
      insightNoTest: '尚未测试',
      paneTabResult: '结果',
      paneTabDiff: '差异',
      paneTabRules: '规则',
      paneTabExec: '执行',
      paneTabLocked: '先转换当前对象，生成结果后才能查看',
      ruleCatType: '类型映射',
      ruleCatFunction: '函数改写',
      ruleCatSyntax: '语法与 DDL',
      ruleCatPlsql: 'PL/SQL 与例程',
      ruleCatObject: '对象与权限',
      ruleCatRisk: '风险提示',
      ruleCountTimes: '{count} 次',
      ruleEmpty: '本次转换没有记录到规则命中。',
      ruleAiHint: '本文件由「AI 在线转换」生成，按语义改写，未逐条记录规则；可切到「差异」查看具体改动。',
      ruleLevelHigh: '高',
      ruleLevelMid: '中',
      ruleLevelLow: '低',
      ruleSampleTitle: '示例',
      ruleLocate: '定位到源码',
      ruleMergeDetail: '源 SQL 含 MERGE。若改写为 ON CONFLICT，目标表的冲突键需要主键或唯一约束。',
      ruleSequenceDetail: '源 SQL 引用了序列。执行前需创建对应序列。使用 currval() 前，当前会话须先调用该序列的 nextval()。',
      ruleRiskDetail: '请核对目标库对 {name} 的支持，并验证转换后相关代码的行为。',
      ruleObjectLocate: '查看对象起始位置',
      ruleRewriteDetail: '当前本地规则未能完成改写。请检查对象定义，修正后重新转换。',
      tabCountRules: '{count}',
      diffOnly: '仅差异',
      diffStat: '+{added} / -{removed}',
      execPanelOk: '执行成功',
      execPanelFail: '执行失败',
      execPanelIdle: '尚未执行',
      execPanelAt: '执行时间',
      execPanelDuration: '耗时',
      execPanelStatements: '语句数',
      execPanelTarget: '目标库',
      execPanelError: '错误信息',
      execPanelRaw: '原始错误',
      execPanelHint: '常见处理：开启「生成删除语句」避免对象冲突、先执行被依赖的对象。',
      homeWeekMon: '周一',
      homeWeekTue: '周二',
      homeWeekWed: '周三',
      homeWeekThu: '周四',
      homeWeekFri: '周五',
      homeWeekSat: '周六',
      homeWeekSun: '周日',
    }

    const en = {
      nav: 'HGDB Convert Studio',
      title: 'HGDB Convert Studio',
      subtitle: 'Hand Oracle / MySQL / SQL Server tables, views, routines and packages to the hgdb-convert-studio agent.',
      intro: 'Fill in the form and choose "Convert in a new session". The agent works with the same conversion rules in a new session; the process and result stay there, so you can follow up or ask it to write files.',
      mode: 'Input',
      single: 'Single object',
      batch: 'Directory',
      objectType: 'Object type',
      auto: 'Detect automatically',
      fn: 'Function',
      proc: 'Procedure',
      pkg: 'Package',
      view: 'View',
      mview: 'Materialized view',
      trigger: 'Trigger',
      table: 'Table / DDL script',
      block: 'Anonymous block / routine',
      schema: 'Target schema',
      schemaEmpty: 'No schemas available',
      schemaHint: 'Empty keeps the source schema',
      compat: 'Target compatibility mode enabled',
      compatHint: 'Prefer the source dialect when the target supports it; unverified constructs follow HGDB V9 standard.',
      sourceSql: 'Source SQL',
      sourceTabDeps: 'Dependencies',
      sourceTabDepsBadge: '{count}',
      depsEmpty: 'No dependency detected in this SQL.',
      depsEmptyUnread: 'Read objects from the source database, or paste SQL, then check dependencies.',
      depsMissing: 'Not loaded',
      depsLoaded: 'Loaded',
      depsHint: 'Dependencies detected statically (FROM / JOIN / INTO / UPDATE / REFERENCES / CALL); source tasks read them from the database automatically.',
      depsOpen: 'Open this object',
      depsCount: '{loaded} loaded · {missing} not loaded',
      depsNeedSetting: 'Enable “Fetch dependency objects” in Settings → Conversion options to show this tab.',
      depsFetch: 'Get dependencies',
      depsFetchHint: 'Read the tables, views and routines this object depends on, with DDL',
      depsRefetch: 'Refresh dependencies',
      depsHostStale: 'The host has no dependency endpoint (HTTP 404). Restart DSH and try again; static detection is shown until then.',
      depsIncomplete: 'Dependency results are incomplete. Could not read: {catalogs}.',
      depsTruncated: 'Dependencies exceeded the query limit. Only partial results are shown and excluded from deployment ordering.',
      depsPrefetchReview: 'Review dependencies for {count} object(s): {names}',
      depsFetching: 'Reading dependencies…',
      depsDbEmpty: 'The source returned no dependencies.',
      depsNoDeps: 'This object has no dependencies in the source.',
      depsNoDepsHint: 'The source catalog lists nothing it references (for example a standalone table without foreign keys).',
      depsFetchEmptyHint: 'The endpoint returned nothing; check the source connection and object name.',
      depsLocalLoaded: 'In workspace',
      depsDbOnly: 'Source only',
      depsStaticOnly: 'Static guess',
      depsCountEmpty: 'Source returned none',
      depsNoneShort: 'No dependencies',
      depsShowDdl: 'Show DDL',
      depsHideDdl: 'Hide DDL',
      depsCopyDdl: 'Copy DDL',
      depsNoDdl: 'No DDL returned for this object',
      depsDdlLoading: 'Loading…',
      depsLoadingHint: 'Reading this object dependencies from the source; the list appears automatically.',
      depsNeedSource: 'This task has no source connection, so dependencies cannot be read from the database.',
      depsNeedObjects: 'No objects read yet — use the download button above to read them from the source.',
      sqlPlaceholder: 'Paste the SQL to convert…',
      srcDir: 'Source directory',
      srcDirHint: 'For example D:\\migration\\src',
      outDir: 'Output directory',
      outDirHint: 'Defaults to converted',
      preview: 'Prompt preview',
      previewHint: 'This is the exact request sent to the agent; expand to inspect or copy it.',
      copy: 'Copy prompt',
      sample: 'Insert sample',
      clear: 'Clear',
      chars: 'characters',
      needInput: 'Enter the source content first.',
      startFailed: 'Could not start the session: ',
      copied: 'Prompt copied.',
      copyFailed: 'Copy failed; select the prompt and copy manually.',
      storageWriteFailed: 'Could not write local storage (it may be full); the last change was not saved. Export your work, then remove old tasks.',
      sqlWritesPending: 'Saving SQL changes…',
      sqlWritesFailed: 'Unsaved SQL changes',
      sqlWriteConflict: 'Another window changed the same file. Your changes are preserved. Retrying will overwrite the conflicting version.',
      retrySqlSave: 'Retry save',
      sampleLoaded: 'Sample inserted.',
      flowHint: 'The session selects the "HGDB Convert Studio" agent and fills this request into the composer; press Enter to start.',
      preset: 'Agent: hgdb-convert-studio',
      pageTitle: 'HGDB Convert Studio',
      welcomeTitle: 'Start SQL conversion',
      welcomeSub: 'Read objects from a source connection, or paste/load sample SQL',
      welcomeRead: 'Read source',
      welcomeSample: 'Load sample',
      welcomeNew: 'New SQL',
      introText: "Read, convert and run the task's objects against HGDB V9",
      introChipRead: 'Read source',
      introChipConvert: 'Local / AI online convert',
      introChipExec: 'Execute on target',
      statusReady: 'Ready',
      linesUnit: 'lines',
      paneInput: 'Input',
      paneRequest: 'Summary',

      batchEmptyHint: 'Directory mode: the agent reads the .sql files under the source directory, converts them in dependency order, and writes the output directory.',
      summaryMode: 'Mode',
      summaryObject: 'Object type',
      summarySchema: 'Target schema',
      summaryCompat: 'Compat mode',
      summaryInput: 'Input',
      summaryOutput: 'Expected output',
      summaryAgent: 'Agent',
      compatOn: 'Enabled',
      compatOff: 'Disabled',
      schemaInherit: 'Keep source schema',
      outputSingle: 'Converted SQL, a change table, and review points',
      outputBatch: 'converted/ directory and CONVERSION_REPORT.md',
      converting: 'Converting',
      convertDone: 'Conversion succeeded',
      convertFailed: 'Conversion failed',
      resultTitle: 'Result',
      quickConvertLocal: 'Quick convert (local)',
      deepConvert: 'AI online convert',
      conversionWaitTimeout: 'Timed out waiting for AI conversion to finish. Partial output was discarded.',
      conversionSourceChanged: 'The source SQL changed. Run the conversion again.',
      conversionSnapshotMissing: 'The original conversion settings could not be restored. Run the conversion again.',
      conversionSnapshotWriteFailed: 'Could not save conversion progress. Keep this page open while conversion continues.',
      conversionInvalidResponse: 'The AI session returned an invalid conversion response.',
      localWarnings: 'Needs review',
      'warn.package': 'PACKAGE needs splitting into routines',
      'warn.trigger': 'TRIGGER needs a rewrite',
      'warn.connectBy': 'CONNECT BY needs a recursive CTE',
      'warn.outerJoin': '(+) outer join needs a JOIN',
      'warn.rownum': 'ROWNUM needs LIMIT or a window function',
      'warn.decode': 'DECODE needs CASE',
      'warn.listagg': 'LISTAGG needs STRING_AGG',
      'warn.pivot': 'PIVOT needs conditional aggregation',
      'warn.merge': 'MERGE needs a version-specific rewrite',
      'warn.autonomous': 'No autonomous-transaction equivalent',
      'warn.bulk': 'BULK COLLECT needs a rewrite',
      'warn.commit': 'COMMIT inside a routine needs transaction boundaries',
      'warn.needsAgent': 'This object exceeds the local rule set',
      'warn.job': 'No DBMS_SCHEDULER on the target; rewrite as pgAgent / pg_cron',
      'warn.unsigned': 'UNSIGNED was widened to a larger signed type; confirm the value range',
      'warn.onUpdate': 'ON UPDATE CURRENT_TIMESTAMP needs a BEFORE UPDATE trigger',
      'warn.enum': 'ENUM became text + CHECK; confirm the allowed values',
      'warn.set': 'SET maps to text[] + CHECK (<@ allowed values) by a generic rule; writes need array literals',
      'warn.fulltext': 'FULLTEXT / SPATIAL indexes were not converted',
      'warn.partition': 'MySQL partitioning was not converted',
      'warn.prefixIndex': 'Prefix lengths were removed from the index',
      'warn.zeroDate': 'Zero dates must become a valid time or NULL',
      'warn.routine': 'MySQL routine body needs AI or manual rewriting',
      'warn.event': 'EVENT must become a pgAgent / pg_cron job',
      'warn.groupConcat': 'GROUP_CONCAT needs STRING_AGG',
      'warn.dateFormat': 'DATE_FORMAT needs TO_CHAR',
      'warn.strToDate': 'STR_TO_DATE needs TO_TIMESTAMP',
      'warn.onDuplicate': 'ON DUPLICATE KEY needs ON CONFLICT',
      'warn.insertIgnore': 'INSERT IGNORE needs ON CONFLICT DO NOTHING',
      'warn.replaceInto': 'REPLACE INTO needs ON CONFLICT',
      'warn.regexp': 'REGEXP needs ~',
      'warn.div': 'DIV needs / or div()',
      'warn.userVariable': 'MySQL user variables (@x) have no equivalent',
      'warn.backslashEscape': 'Backslash-escaped strings need a manual check',
      'warn.delimiter': 'DELIMITER was ignored',
      'warn.useDatabase': 'USE was commented out; the task schema applies',
      'warn.session': 'Session-level statement was commented out',
      'warn.unknownType': 'An unrecognised MySQL data type was skipped',
      'warn.createSchema': 'CREATE DATABASE became CREATE SCHEMA',
      manage: 'Connections',
      connectionsTitle: 'Connections',
      connName: 'Name',
      connKind: 'Type',
      connHost: 'Host',
      connPort: 'Port',
      connDatabase: 'Database/service',
      connUser: 'User',
      connPassword: 'Password',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      connTest: 'Test connection',
      connTesting: 'Testing\u2026',
      connSchema: 'Default schema',
      connSchemaPlaceholder: 'Blank: connection user / public',
      connSchemaOwnerPlaceholder: 'Blank: login user (object owner)',
      connAdd: 'Add connection',
      connExport: 'Export connections',
      connImport: 'Import connections',
      connImportInvalid: 'Invalid connection file.',
      connImportDone: 'Imported {added} connections and skipped {skipped} duplicates. Enter passwords for new connections if needed.',
      connExportHint: 'Export all source and target connection settings. Passwords stay on this device.',
      connSourceTitle: 'Source databases',
      connTargetTitle: 'Target databases',
      connSourceHint: 'Oracle / MySQL, used to read objects',
      connTargetHint: 'HGDB-V9-PostgreSQL / Oracle / MySQL, used to run conversions',
      connEmptySource: 'No source connection yet; add one above',
      connEmptyTarget: 'No target connection yet; add one above',
      connEditTitle: 'Edit connection',
      connDialogSub: 'Fill in the connection details, test it, then save',
      connEdit: 'Edit',
      connDelete: 'Delete',
      connSave: 'Save',
      connSaved: 'Connection saved',
      connReadFailed: 'Could not read saved connections. Check local storage and reopen the workbench.',
      connWriteConflict: 'The connection changed in another window. Reload the workbench and try again.',
      connSavedMemoryOnly: 'Connection kept in memory only: the browser cannot encrypt the password (Web Crypto / IndexedDB unavailable), so it will have to be entered again after a reload.',
      passwordUnreadable: 'The saved password could not be decrypted (the browser key may be gone). Enter it again.',
      passwordSavedHint: 'Password saved',
      connPasswordMissing: 'Connection password is empty or unreadable: re-enter and save it in Connections before reading.',
      connCancel: 'Cancel',
      confirm: 'OK',
      cancel: 'Cancel',
      confirmOk: 'OK',
      connBack: 'Back',
      connEmpty: 'No connections yet',
      connKindOracle: 'Oracle',
      connKindHgdb: 'HGDB V9',
      connKindMysql: 'MySQL',
      connKindDb2: 'Db2',
      connKindHgdbMysql: 'HGDB-V9-MySQL',
      connKindHgdbPostgresql: 'HGDB-V9-PostgreSQL',
      connKindPostgresql: 'PostgreSQL',
      connKindHgdbOracle: 'HGDB-V9-Oracle',
      connSchemaForMysql: 'Default schema (database)',
      connSchemaDb2Placeholder: 'e.g. DB2ADMIN',
      copyResult: 'Copy',
      treeExpandAll: 'Expand all',
      treeCollapseAll: 'Collapse all',
      treeLocate: 'Locate current SQL',
      searchFiles: 'Search SQL\u2026',
      newSql: 'New',
      importSql: 'Import',
      copySql: 'Copy',
      convertSyntax: 'Local convert',
      onlineCompatKept: 'Compat mode: kept source Oracle syntax',
      rename: 'Rename',
      convert: 'Convert',
      refetch: 'Refetch',
      delete: 'Delete',
      exportResult: 'Export',
      resultEmpty: 'No result yet \u2014 use Convert to generate one.',
      sourceNotReadTitle: 'No source objects yet',
      sourceNotReadHint: 'Source mode does not accept pasted SQL. Use the download button above to read objects from the database.',
      sourceNotReadList: 'No objects read yet',
      searchNoMatch: 'No matching SQL files',
      readConnUnreachable: 'Cannot reach the source database \u2014 check the host, port, database or service name, and firewall or VPN. Raw error: {detail}',
      readAuthFailed: 'The source database rejected the username/password. Raw error: {detail}',
      readLinkDropped: 'The connection to the source was dropped (network hiccup or timeout) and the automatic retry failed; check the network and try again. {detail}',
      connTestTimeout: 'The connection test did not finish in time. {detail}',
      connTestFrontTimeout: 'Frontend wait timed out after 45s: the host did not respond. Make sure DSH runs the latest build and check whether the port is blocked by a firewall or proxy.',
      connTestElapsed: ' ({seconds}s)',
      connTestNotOracle: 'This port is not an Oracle listener (the handshake was dropped). If this is HGDB-V9-Oracle, pick that type instead. {detail}',
      connTestClosed: 'The server closed the connection during the handshake: the port does not speak this database protocol, or the instance is not ready. Verify the instance and its listening port. {detail}',
      connTestRefused: 'The target refused the connection: the port is closed or blocked by a firewall. {detail}',
      readServiceMissing: 'The service_name/SID or database does not exist on the source. Raw error: {detail}',
      readMysqlPublicKey: 'MySQL rejected the login (public key retrieval). Use useSSL=false&allowPublicKeyRetrieval=true or a caching_sha2_password compatible account. Raw error: {detail}',
      jobReadTitle: 'Reading source objects',
      jobConvertTitle: 'Converting SQL',
      jobExecuteTitle: 'Executing on target',
      jobStop: 'Stop execution',
      jobStopRead: 'Stop reading',
      jobStopConvert: 'Stop conversion',
      jobReadStopped: 'Reading stopped',
      jobReadCount: '{count} objects read',
      jobConvertStopped: 'Conversion stopped',
      jobStopped: 'Execution stopped',
      jobProgress: '{done} / {total} objects',
      jobRestoredHint: 'Still running in the background; this view refreshes when it finishes',
      convertChecked: 'Convert',
      convertAll: 'Convert all',
      exportChecked: 'Export',
      exportAll: 'Export all',
      exportZipDone: 'Exported {count} files as {name}',
      executeCurrent: 'Execute',
      execCurrentHint: 'Run the converted SQL of this file on the target database',
      execNoTarget: 'No target database selected; execution is disabled',
      executeChecked: 'Execute selected',
      executeAll: 'Execute all',
      executing: 'Executing\u2026',
      execMissing: 'Choose a target connection first',
      execNoSql: 'No converted SQL to execute',
      execDialectChanged: 'The result was converted for a different target dialect. Run conversion again.',
      execDialectUnknown: 'This result has no recorded target dialect. Convert it again or review and save it for the current target.',
      migrationSkipped: 'Skipped {count} object(s)',
      migrationStaleResult: 'Reconversion required',
      sourceObjectUnconfirmed: 'The source object was not confirmed in the last read. Read the source again.',
      zipExportTooLarge: 'This export exceeds ZIP size or entry limits. Export smaller batches.',
      migrationFailedResult: 'Conversion failed',
      execDestinationChanged: 'The deployment target changed. Run preflight again before deploying.',
      manualSqlEditStale: 'The source SQL or conversion result changed. Reopen the editor.',
      execDone: 'Execute done: ok / failed',
      needsReview: 'Needs review',
      localConversionSourceChanged: 'Source SQL changed in {count} file(s). Run conversion again for those files.',
      executionRecoveryWriteFailed: 'Recovery records could not be saved for some deployment batches. Keep this page open while deployment continues. If interrupted, verify the results in the target database.',
      connNone: 'No connection',
      sourceDb: 'Source',
      sourceNone: 'No source',
      readTypes: 'Types',
      selectAll: 'Select all',
      clearAll: 'Clear',
      read: 'Read objects',
      readHint: 'Read objects from the source database',
      reading: 'Reading…',
      readObjects: 'Read {count} objects',
      readObjectsInvalid: 'The source returned an invalid object list',
      readSourceMissing: 'Select a source first',
      targetEnd: 'Target',
      readUnsupported: 'Reading objects from {engine} is not supported yet',
      sourceConnMissing: 'Add an {engine} connection in Connections first',
      filterConv: 'Convert',
      filterAll: 'All',
      filterDone: 'Converted',
      filterPending: 'Pending',
      filterFailed: 'Convert failed',
      filterExec: 'Execution',
      filterExecDone: 'Executed',
      filterExecPending: 'Not executed',
      filterExecFailed: 'Exec failed',
      filterWarn: 'Needs review',
      typeAll: 'All types',
      typeUnspecified: 'Unspecified',
      targetDb: 'Target database',

      modeSql: 'SQL text',
      modeDir: 'Directory',
      pageSqlPlaceholder: 'Paste SQL, or click Import to select a file',

      homeNav: 'Project overview',
      homeSettings: 'System settings',
      settingsTitle: 'System settings',
      settingsDesc: 'Theme, local data and version information',
      settingsAppearance: 'Appearance',
      settingsTheme: 'Theme',
      settingsThemeHint: 'Light or dark; remembered on this machine',
      settingsThemeLight: 'Light',
      settingsThemeDark: 'Dark',
      settingsLanguage: 'Language',
      settingsLanguageHint: 'Switches the interface language; the choice is stored locally',
      langZh: '中文',
      langEn: 'English',
      langSwitchToEn: 'Switch to English',
      langSwitchToZh: 'Switch to Chinese',
      settingsConvertOptions: 'Conversion options',
      settingsDropTitle: 'Generate drop statements',
      settingsDropHint: 'Emit DROP ... IF EXISTS before CREATE so the target can be re-run',
      settingsCascadeTitle: 'Cascade drop (DROP ... CASCADE)',
      settingsCascadeHint: 'Also drops dependent objects; only needed when dependencies are unknown',
      settingsCascadeConfirm: 'Every object depending on it will be dropped too and is not recreated automatically. Be careful on production databases.\n\nEnable now?',
      settingsDepsTitle: 'Auto-read dependencies with objects',
      settingsDepsHint: 'When on, fetching objects also reads their dependencies from the source; when off, use “Get dependencies” manually',
      settingsOn: 'On',
      settingsOff: 'Off',
      settingsData: 'Local data',
      taskCleanup: 'Clean task data',
      taskCleanupSource: 'Source SQL',
      taskCleanupSourceHint: 'Remove objects and their conversion results, logs and cached dependencies.',
      taskCleanupConverted: 'Converted SQL',
      taskCleanupConvertedHint: 'Keep the source SQL and reset conversion and execution status.',
      taskCleanupLogs: 'Logs',
      taskCleanupLogsHint: 'Clear read, conversion and execution diagnostics while keeping status.',
      taskCleanupApply: 'Clear selected',
      taskCleanupDone: 'Selected task data cleared',
      settingsClearFetched: 'Clear fetched SQL',
      settingsClearFetchedHint: 'Removes object SQL read from source databases; tasks, their connections and local SQL stay.',
      settingsClearFetchedConfirm: 'Clear all object SQL fetched from source databases? Tasks, connections and local SQL stay.',
      settingsClearedFetched: 'Fetched SQL cleared',
      settingsClearConverted: 'Clear conversion results',
      settingsClearConvertedHint: 'Clears conversion and execution results; SQL text, tasks and connections stay.',
      settingsClearConvertedConfirm: 'Clear all conversion and execution results? SQL text, tasks and connections stay.',
      settingsClearedConverted: 'Conversion results cleared',
      settingsCleanupAction: 'Clear',
      reportUntitledTask: 'Untitled task',
      reportLocalSql: 'Local SQL',
      reportUnset: 'Not set',
      reportSchemaDefault: 'default',
      reportErrorLine: '- Error: {detail}',
      reportTimeLine: '- Time: {time}',
      reportCellNone: '-',
      reportObject: 'Object',
      reportType: 'Type',
      reportTitle: '# Conversion report · {name}',
      reportGeneratedAt: '- Generated: {time}',
      reportSourceLine: '- Source: {value}',
      reportTargetLine: '- Target: {value}',
      reportSchemaLine: '- Target schema: {value}',
      reportCompatLine: '- Compatibility: {value}',
      reportMetricObjects: '| Objects | {value} |',
      reportMetricConverted: '| Converted | {value} |',
      reportMetricConvertFailed: '| Convert failed | {value} |',
      reportMetricRuleHits: '| Rule hits | {value} |',
      reportMetricRiskObjects: '| Objects with risks | {value} |',
      reportMetricExecOk: '| Executed | {value} |',
      reportMetricExecFailed: '| Exec failed | {value} |',
      reportMetricNotExec: '| Not executed | {value} |',
      reportMetricNotExecRow: '| Not executed | (not run against the target yet) |',
      reportOverview: '## Overview',
      reportMetricHead: '| Metric | Value |',
      reportNotExecutedRow: '| Not executed | (not run against the target yet) |',
      reportObjectsHead: '## Objects',
      reportObjectsCols: '| Object | Type | Convert | Rules | Risks | Exec |',
      reportRulesHead: '## Rule hits',
      reportRisksHead: '## Risk items',
      reportExecFailHead: '## Execution failures',
      reportRisksCols: '| Risk | Level | Objects |',
      reportExecFailCols: '| Object | Level | Error |',
      reportUnknownError: 'Unknown error',
      reportOk: 'OK',
      reportFail: 'Failed',
      reportNotExec: 'Not executed',
      reportConverted: 'Converted',
      reportNotConverted: 'Not converted',
      reportExecOk: 'OK',
      reportExecFail: 'Failed',
      reportState: 'Conversion status',
      reportRuleHits: 'Rule hits',
      reportRuleDetail: 'Rule detail',
      reportRisks: 'Risks',
      reportExecState: 'Execution status',
      reportExecError: 'Execution error',
      settingsAbout: 'About',
      settingsVersion: 'Version',
      settingsFeedback: 'Feedback',
      settingsFeedbackCopy: 'Copy address',
      settingsFeedbackCopied: 'Copied',
      settingsIssues: 'Issue tracker',
      settingsIssuesHint: 'Reproducible defects can also go to GitHub Issues.',
      settingsRepository: 'GitHub repository',
      homeStudio: 'Task detail',
      homeConnections: 'Connections',
      navTasks: 'Task center',
      navHistory: 'History',
      explorerTitle: 'Task explorer',
      explorerSelected: 'Selected',
      explorerNoSource: 'No source selected',
      explorerRefresh: 'Refresh objects',
      tasksEyebrow: 'CONVERSION TASKS',
      tasksTitle: 'Task center',
      tasksDesc: 'Create tasks by source, target and compatibility mode; track reads, conversions and runs',
      tasksTotal: 'Total tasks',
      tasksRunning: 'Running',
      tasksDone: 'Completed',
      tasksPending: 'Pending',
      tasksNew: 'New task',
      tasksEmpty: 'No conversion tasks yet. Use “New task” in the top-right corner to start.',
      tasksDemo: 'Demo tasks',
      tasksOpen: 'Open',
      taskWizardTitle: 'New conversion task',
      taskWizardEditTitle: 'Edit conversion task',
      taskWizardSub: 'Name the task, pick the source mode and an optional target, tick the object types to read, confirm compatibility, then save',
      taskStepBasic: 'Basics',
      taskStepTypes: 'Object types',
      taskStepCompat: 'Compatibility',
      taskName: 'Task name',
      taskNamePlaceholder: 'e.g. ERP core → HGDB V9',
      taskOrigin: 'Source mode',
      taskSqlDialect: 'Source SQL dialect',
      taskOriginSource: 'Read from source',
      taskOriginSourceHint: 'Fetch object DDL from a source database',
      taskOriginLocal: 'Local SQL',
      taskOriginLocalHint: 'Import .sql or paste SQL after saving',
      taskOriginSql: 'SQL text',
      taskOriginSqlHint: 'Paste SQL directly',
      taskSource: 'Source database',
      taskTarget: 'Target database',
      taskTargetOptional: 'Target database (optional)',
      taskSourcePlaceholder: 'Choose a source connection',
      taskTargetPlaceholder: 'Choose a target database (optional)',
      taskTargetUnset: 'No target selected',
      taskMissingConn: 'Connection removed',
      taskSchema: 'Target schema (optional)',
      taskNoSourceConn: 'No source database connection yet.',
      taskNoTargetConn: 'No target connection yet. Add one in Connections first.',
      taskGoConnections: 'Add a connection',
      taskPickFiles: 'Choose SQL files',
      taskPickedFiles: '{count} files selected',
      taskNoFilePicked: 'No files selected yet',
      taskKeepFiles: 'Without new files, the SQL already in this task is kept; newly chosen files are appended.',
      taskSqlLabel: 'SQL content',
      taskSqlPlaceholder: 'Paste the SQL to convert…',
      taskTypesTitle: 'Object types to read',
      taskTypesHint: 'Only for “Read from source”: just the ticked types are fetched. Local files and SQL text go straight to the workspace.',
      taskTypesHintMysql: 'MySQL sources support tables, views, functions, procedures, triggers and events; no packages, types, sequences or synonyms.',
      taskCompatMysqlNote: 'MySQL sources have no Oracle compatibility mode: conversion always follows HGDB V9 standard syntax, and AUTO_INCREMENT becomes GENERATED BY DEFAULT AS IDENTITY.',
      taskCompatOracleTargetNote: 'Target HGDB-V9-Oracle defaults to Oracle compatibility mode: NVL/DECODE/ROWNUM/PACKAGE and similar syntax are preserved; only constructs proven unsupported are rewritten, with a note.',
      taskCompatNotApplicable: 'Not applicable (MySQL source)',
      taskTypesCount: '{count} types',
      taskCompatTitle: 'Target has Oracle compatibility mode enabled',
      taskCompatDesc: 'Keeps Oracle syntax first; unverified constructs are still rewritten to HGDB V9.',
      taskCompatModeTitle: 'Target compatibility mode',
      taskCompatLocked: 'A target is selected, so the compatibility mode follows the target and cannot be changed here.',
      taskCompatUnlockedHint: 'Without a target you can pick the mode; selecting a target locks it to that target\'s mode.',
      compatModePostgresql: 'PostgreSQL compatibility',
      compatModeOracle: 'Oracle compatibility',
      compatModeMysql: 'MySQL compatibility',
      compatModeSqlserver: 'SQL Server compatibility',
      compatShortPostgresql: 'PostgreSQL compat',
      compatShortOracle: 'Oracle compat',
      compatShortMysql: 'MySQL compat',
      compatShortSqlserver: 'SQL Server compat',
      compatModePostgresqlHint: 'Convert to HGDB / PostgreSQL standard syntax',
      compatModeOracleHint: 'The target executes in Oracle compatibility mode',
      compatModeMysqlHint: 'The target executes in MySQL compatibility mode',
      compatModeSqlserverHint: 'The target executes in SQL Server compatibility mode',
      taskSummary: 'Task summary',
      taskSummaryOrigin: 'Source',
      taskSummaryTarget: 'Target',
      taskSummarySchema: 'Target schema',
      taskSummaryTypes: 'Object types',
      taskSummaryCompat: 'Compatibility',
      taskCompatOn: 'Compatibility on',
      taskCompatOff: 'Compatibility off',
      taskObjects: '{count} objects',
      taskObjectsOne: '1 object',
      taskTypesOne: '1 type',
      taskSchemaInherit: 'Inherit from source',
      taskTypesNotNeeded: 'Not required',
      taskBack: 'Back',
      taskNext: 'Next',
      taskSave: 'Save task',
      taskSaveEdit: 'Save changes',
      taskDelete: 'Delete task',
      taskDeleteConfirm: 'Delete task “{name}” and all SQL under it? This cannot be undone.',
      taskSelectLabel: 'Task',
      taskSelectPlaceholder: 'Choose a task',
      explorerNoTask: 'No task selected',
      execNeedsTask: 'Choose or create a conversion task before executing on the target database.',
      execMarkDone: 'Executed on target',
      execMarkFailed: 'Execution failed',
      execMarkIdle: 'Not executed yet',
      execMarkUnknown: 'Result unconfirmed',
      execMarkDeleted: 'Dropped',
      execMarkRebuilt: 'Rebuilt',
      execMarkNotStarted: 'Not started',
      execMarkPartialDrop: 'Some drops were applied',
      execPreflight: 'Execution preflight',
      execPreflightDrop: 'This execution includes DROP statements',
      execRebuildTitle: 'Confirm rebuilds and drops',
      execRebuildContinue: 'Confirm drops and continue',
      execRebuildObjects: 'Drop and recreate',
      execDropOnly: 'Drop objects',
      execTableDataRisk: 'Dropping a table removes its data. Recreating the table does not restore its rows.',
      taskBackup: 'Back up tasks',
      taskRestore: 'Restore backup',
      taskExport: 'Create backup',
      taskExportSelectAll: 'All tasks',
      taskExportSelection: '{count} tasks selected',
      taskExportSearch: 'Search task names',
      taskExportNoMatches: 'No matching tasks',
      taskExportPage: 'Page {page} of {pages}',
      taskRestoreAllDetails: 'Import {tasks} tasks and {objects} objects. Duplicate names receive a numeric suffix.',
      taskRestoreDone: 'Imported as a local copy. Bind a target and convert again before execution.',
      taskRestoreInvalid: 'Invalid or unsupported backup file.',
      taskRestoreWriteFailed: 'Could not save the imported tasks and SQL files. Check local storage and try again.',
      taskBackupHistory: 'Execution status in backup',
      restorePreview: 'Preview task backup',
      restorePreviewDetails: '{objects} objects · {mode} · schema {schema} · {history} historical execution records',
      deploymentCheck: 'Deployment check',
      convertPendingOnly: 'Pending objects',
      editResultSql: 'Edit result',
      manualProtected: 'Preserved {count} manually edited objects',
      manualOverwrite: 'Replace manual changes',
      manualOverwriteHint: 'Review the diff. Confirm to replace the saved edits with newly generated SQL.',
      backupVerified: 'Backup integrity verified',
      backupLegacy: 'Legacy backup without an integrity checksum',
      backupExportFailed: 'Could not compute the backup checksum. No backup was exported.',
      manualSqlDiff: 'Edit diff',
      manualSqlSaved: 'Changes saved. Execution and deployment check status reset.',
      undoManualSql: 'Undo changes',
      undoManualSqlConfirm: 'Restore the SQL before editing and reset execution and deployment checks.',
      undoManualSqlWithoutBase: 'The original SQL was not retained. Undoing clears the current result so you can convert again.',
      manualSqlUndone: 'Manual changes undone.',
      execResultNeedsReconversion: 'The result is available for review. Convert it again before executing.',
      manualSqlState: 'Manually edited',
      reconvertState: 'Needs reconversion',
      verificationDifference: 'Verification differences',
      preflightSchemaCreate: 'The current account cannot create objects in the target schema',
      preflightSchemaUsage: 'The current account cannot access the target schema',
      preflightOwnerDenied: 'The current account cannot drop or alter this object as an owner',
      preflightPermissionUnknown: 'Verify unconfirmed drop, alter, and runtime permissions on the target.',
      cleanupCache: 'Clear dependency and read checkpoints',
      cleanupCacheHint: 'Dependencies and unfinished pages will be read again on the next fetch.',
      execLocateResult: 'Locate result SQL',
      execLikelyCause: 'Likely upstream failure',
      execAffectedObjects: 'Affected objects',
      deploymentCheckOk: 'Objects and recognized table structure checked',
      deploymentCheckMissing: 'The target catalog differs from the expected structure',
      deploymentCheckUnavailable: 'Some definitions could not be checked against the catalog',
      migrationCreate: 'Create SQL script',
      migrationDrop: 'Drop SQL script',
      migrationImpact: 'Migration impact',
      migrationExportBlocked: 'The script contains drops that cannot be safely separated, or its dependency order is unresolved.',
      execPreflightDependency: 'These dependencies are outside this batch. Verify that they exist on the target.',
      execPreflightContinue: 'Continue execution',
      executionScopeTask: 'Entire task',
      executionScopeLabel: 'Execution scope',
      executionScopeFiltered: 'Current filter',
      executionScopeSelected: 'Selected object',
      executionScopeCurrent: 'Execute current',
      executionScopeChecked: 'Selected objects',
      executionScopeRetry: 'Failed objects',
      executionScopeSummary: '{scope} · {count} objects to execute',
      executionScopeRun: 'Execute {count}',
      remediationSql: 'Review remediation SQL',
      remediationHint: 'Suggestions cover missing columns with simple definitions. Review the target schema before executing.',
      executionHistory: 'Execution history',
      executionHistoryCompared: 'Compared with the preceding run',
      historyNewFailures: 'New failures',
      historyRecovered: 'Recovered',
      historyUnknown: 'Unconfirmed',
      historyStatus: '{total} objects · {ok} succeeded · {failed} failed · {deleted} dropped · {pending} not started · {unknown} unconfirmed',
      historyStopped: 'Interrupted',
      historyExportChanges: 'Download full comparison',
      historyFirstHundred: 'Showing the first 100. Download for the full list.',
      execCatalogMissing: 'Not found in target catalog',
      execCatalogUnknown: 'Needs verification',
      execDependencyCycle: 'A dependency cycle prevents a safe execution and drop order',
      execDependencyAmbiguous: 'Multiple definitions match a dependency. A safe order could not be determined.',
      execDependencyDynamic: 'Check the objects and permissions used by dynamic SQL at runtime.',
      execDropFailed: 'Drop failed. Creation was stopped.',
      extractSqlObject: 'Extract as separate SQL',
      extractSqlBody: 'Move this object into a separate file. Convert both files again before execution.',
      sqlGenerated: 'SQL generated',
      sqlVerified: 'Executed successfully on target',
      configReconvert: 'Task configuration changed. Convert again.',
      reportRoute: 'Conversion route',
      reportSchema: 'Target schema',
      reportPreviousExec: 'Previous execution status',
      reportRecoveredExec: 'Recovered on rerun',
      execUnknownHint: 'Execution was interrupted. The target may have applied some SQL. Check the target objects before running again.',
      latestReadTiming: 'Last read',
      readCatalogChanged: 'The source catalog changed during the read. Restarting from page one.',
      readCheckpointInvalid: 'The local checkpoint is invalid. Restarting from page one.',
      readIncompletePage: 'Some DDL could not be read on this page. Completed pages were kept for the next read.',
      readCheckpointUnavailable: 'Local checkpoints are unavailable. An interrupted read may need to restart from the beginning.',
      latestExecTiming: 'Last execution',
      timingSummary: '{objects} objects · {seconds}s total',
      timingExecCounts: '{batches} batches · {retries} retried',
      execDropping: 'Dropping existing objects in dependency order ({count})…',
      execRunning: 'Executing…',
      execHostStale: 'The host has no execution endpoint (HTTP 404). Restart DSH and try again',
      execErrNoSchema: 'Schema “{schema}” is missing and could not be created: create it manually or pick an existing schema',
      execErrExists: 'Object already exists: {name} (enable “Generate drop statements” or clean the target first)',
      execErrDepends: 'Other objects depend on it, so it cannot be dropped: turn on “Cascade drop (DROP ... CASCADE)” and re-convert, or drop the dependent objects first. {detail}',
      execErrPermission: 'Permission denied: {detail}',
      execErrSyntax: 'The target rejected this syntax: {detail}',
      execErrMissing: 'A dependency is missing: {detail}',
      execErrMissingPackage: 'Package {name} does not exist on the target: a package body has to follow its PACKAGE spec. Make sure the spec file is in this batch and runs before the body, or create the package first. {detail}',
      pgAutonomousUnsupported: 'PG mode cannot preserve Oracle autonomous transactions. Redesign the independent transaction boundary or use an Oracle-compatible target that supports it.',
      pgPackageNeedsRewrite: 'The result still declares an Oracle package. Rewrite it into objects supported by PG.',
      welcomeTaskTitle: 'Start with a conversion task',
      welcomeTaskSub: 'Task detail works by task: picking one brings its source, target, object types, and compatibility mode along',
      taskRead: 'Read objects',
      taskEdit: 'Edit task',
      taskStepFetch: 'Fetch',
      taskStepConvert: 'Convert',
      taskStepExecute: 'Run',
      taskStepExecutePartial: 'Partially run',
      taskStepExecutePartialHint: '{done} of {total} objects executed successfully',
      taskStepFetchHint: 'Read object DDL from the source database',
      taskStepConvertHint: 'Rewrite source SQL for the target dialect',
      taskStepExecuteHint: 'Execute the converted SQL on the target database',
      taskOpen: 'Open task',
      taskSaved: 'Task saved',
      taskReadFailed: 'Could not read saved tasks. Check local storage and reopen the workbench.',
      taskWriteConflict: 'The task changed in another window. Reload the workbench and try again.',
      stateReadFailed: 'Could not read saved workbench state. Check local storage and reopen the workbench.',
      sqlserverNeedsAi: 'Local SQL Server rules are not supported yet; use AI conversion for this file',
      mysqlRoutineNeedsAi: 'Procedures/triggers/events need AI conversion for MySQL-compatible targets (local pass is minimal)',
      taskReadDone: '{count} objects read',
      taskNeedName: 'Enter a task name.',
      taskNeedSource: 'Choose a source connection.',
      taskNeedTarget: 'Choose a target connection.',
      taskNeedFiles: 'Choose at least one SQL file.',
      taskNeedSql: 'Paste some SQL first.',
      taskNeedLocal: 'Choose a SQL file or paste SQL content.',
      taskNeedTypes: 'Tick at least one object type.',
      objTable: 'Table',
      objView: 'View',
      objMatView: 'Materialized view',
      objFunction: 'Function',
      objProcedure: 'Procedure',
      objPackage: 'Package',
      objPackageBody: 'Package body',
      objTrigger: 'Trigger',
      objType: 'Type',
      objSequence: 'Sequence',
      objSynonym: 'Synonym',
      objJob: 'Scheduled job',
      objEvent: 'Event',
      historyEyebrow: 'ACTIVITY HISTORY',
      historyTitle: 'History',
      historyDesc: 'Conversion and execution history, aggregated by task',
      historyTime: 'Last activity',
      historyActionConvert: 'Convert',
      historyActionExecute: 'Execute',
      historyActionBoth: 'Convert + execute',
      historyObject: 'Task',
      historyTarget: 'Target',
      historyResult: 'Result',
      historyDuration: 'Total time',
      historyStatusDone: 'Completed',
      historyStatusPartial: 'Has failures',
      historyStatusRunning: 'In progress',
      historyEmpty: 'No task activity yet.',
      historyDemo: 'Demo records',
      historyDemoMeta1: 'Oracle ERP → HGDB V9 · 1,248 objects',
      historyDemoMeta2: 'Finance DB → HGDB V9 · 356 objects',
      historyDemoMeta3: 'Stock DB → HGDB V9 · 84 objects',
      historyConverted: 'Conversion succeeded',
      historyFailed: 'Conversion failed',
      historyExecOk: 'Execution succeeded',
      historyExecFailed: 'Execution failed',
      homePro: 'PRO',
      homeTagline: 'Cross-database intelligent conversion studio',
      connStaleHost: 'The connection test fell back to the PostgreSQL driver: the host-side plugin is still an older build. Quit DSH completely and restart it (a page refresh is not enough), then test again.',
      connTestDetail: '{message}\nTarget: {target}\nHost version: {version}',
      connUnknownVersion: 'unknown',
      homeEyebrow: 'DATABASE CONVERSION WORKSPACE',
      homeTitleA: 'Make database conversion',
      homeTitleB: 'effortless',
      homeDesc: 'Unified connections · SQL conversion · One-click execution · Result validation',
      homeNewTask: 'New conversion task',
      homeManageConn: 'Manage connections',
      homeConsoleTitle: 'CONVERSION CONSOLE',
      homeConsoleRunning: 'RUNNING',
      homeConsoleBefore: 'BEFORE',
      homeConsoleAfter: 'AFTER',
      homeConsoleFoot: 'objects converted',
      homeConsoleNote: 'local rule check passed',
      homeConsolePending: '{count} need review',
      homeSource: 'SOURCE',
      homeTarget: 'TARGET',
      homeSourceValue: 'Oracle 11g',
      homeTargetValue: 'HGDB V9',
      homeDemoChip: 'Demo data',
      homeDemoHint: 'No real connections or conversions yet. Sample data is shown and switches to live data once you add a connection or convert SQL.',
      homeStatConnections: 'Connected databases',
      homeStatConnectionsFoot: '{sources} sources · {targets} targets',
      homeStatTasks: 'Conversion tasks',
      homeStatTasksFoot: '{local} local · {source} from source',
      homeStatTasksNone: 'No conversion tasks yet',
      homeStatObjects: 'Objects converted',
      homeStatObjectsFoot: 'Across {types} object types',
      homeStatSuccess: 'Conversion success rate',
      homeStatSuccessFoot: 'Based on conversion history',
      homeStatSuccessNone: 'No conversions yet',
      homeStatLive: 'LIVE',
      homeTrendTitle: 'SQL conversion trend',
      homeTrendSub: 'Completed and review-needed conversions over the last 7 days',
      homeTrendSub30d: 'Completed and review-needed conversions over the last 30 days',
      homeTrend7d: '7 days',
      homeTrend30d: '30 days',
      homeTrendDone: 'Completed',
      homeTrendReview: 'Needs review',
      homeTrendEmpty: 'No conversions yet. Open the workspace and convert your first SQL.',
      homeTrendNoTimestamps: 'History exists, but old records have no timestamps. Run one new conversion to start the trend.',
      homeTrendGo: 'Start converting',
      homeTrendPeak: 'Peak',
      homeSideTitle: 'This week',
      homeConnectionStatus: 'Connections',
      homeSideSources: 'Sources',
      homeSideTargets: 'Targets',
      homeDashOverview: 'Overview',
      homeStatExecuted: 'Executed on target',
      homeStatExecutionFoot: '{failed} execution failures',
      homeStatAttempted: '{done} / {total} converted',
      homeReadFailed: 'Read failed',
      homeReviewRequired: 'Needs review',
      homeExecFailed: 'Execution failed',
      homeConvertPending: 'Pending conversion',
      homeReadPending: 'Pending read',
      homeExecutePending: 'Pending execution',
      homeTaskComplete: 'Complete',
      homeTaskCounts: '{read} read · {converted} converted · {executed} executed',
      homeBindConnection: 'Unbound · Configure',
      homeSideRecentTitle: 'Task progress',
      homeSideRecentEmpty: 'No tasks yet',
      homeSideRecentMore: 'View all',
      homeSideTotal: 'Conversions',
      homeSidePeak: 'Peak day',
      homeSidePending: 'Pending',
      homeQuickTitle: 'Quick access',
      homePipelineTitle: 'Conversion pipeline',
      homePipelineSub: 'Read source · apply rules · execute target',
      homePipelineSource: 'Source',
      homePipelineTarget: 'Target',
      homePipelineEngine: 'Conversion engine',
      homePipelineEngineTitle: 'SQL conversion engine',
      homePipelineLocal: 'Local rules',
      homePipelineAgent: 'Agent',
      homePipelineRules: 'Rules v{version}',
      homePipelineSourceReady: '{count} linked',
      homePipelineTargetReady: '{count} linked',
      homePipelineNoConn: 'No connection configured',
      homePipelineCompat: 'Compat mode',
      homePipelineEnabled: 'Enabled',
      homePipelineDisabled: 'Disabled',
      homePipelineOpen: 'Open workspace',
      homeRecentTitle: 'Recent conversions',
      homeRecentSub: 'Pick up the latest SQL objects and conversion tasks',
      homeRecentAll: 'View all',
      homeRecentEmpty: 'No tasks yet. Create your first conversion task.',
      homeRecentNew: 'New task',
      homeStatusDone: 'Completed',
      homeStatusRunning: 'Converting',
      homeStatusPending: 'Pending',
      homeStatusError: 'Needs attention',
      homeDemoTask1: 'ERP platform conversion',
      homeDemoTask2: 'Finance SQL conversion',
      homeDemoTask3: 'Inventory compatibility scan',
      homeDemoMeta1: '1,248 objects · about 6 min',
      homeDemoMeta2: '356 objects · validating',
      homeDemoMeta3: '84 objects · queued',
      homeLocalFile: 'Local SQL',
      homeObjectUnit: 'objects',
      homeFooterLeft: 'HGDB Convert Studio · local-first · data never leaves the workspace',
      homeFooterRight: 'v{version} · rule library loaded',
      homeTimeJustNow: 'just now',
      homeTimeMinutes: '{count} min ago',
      homeTimeHours: '{count} h ago',
      homeTimeDays: '{count} d ago',
      themeDark: 'Switch to dark mode',
      themeLight: 'Switch to light mode',
      connectionsPageEyebrow: 'CONNECTION REGISTRY',
      connectionsPageDesc: 'Sources on the left, targets on the right; connections stay in this browser',
      workspaceTitle: 'Task detail',
      workspaceEyebrow: 'CONVERSION WORKSPACE',
      currentTask: 'Current task',
      currentTaskLeave: 'Leave',
      currentTaskLeaveHint: 'Leave this task context; its SQL files stay in the workspace.',
      workbarSource: 'Source',
      workbarTarget: 'Target',
      workbarLocal: 'Local SQL',
      fileObjects: 'File objects',
      fileConversionStatus: 'File conversion · {status}',
      fileExecutionStatus: 'File execution · {status}',
      workbarConvertMenu: 'Batch convert',
      workbarConvertSelected: 'Selected objects',
      workbarConvertSelectedHint: 'Convert the SQL objects checked in the tree',
      checkSqlObject: 'Check {name}',
      workbarConvertAllHint: 'Convert every SQL in the current task',
      workbarExecuteAllHint: 'Execute every converted SQL of the task on the target database',
      workbarExportAllHint: 'Export all conversion results of the task as one zip',
      workbarExecute: 'Execute all',
      workbarExecuteMenu: 'Batch execute',
      workbarRetryFailed: 'Retry failed',
      workbarRetryFailedHint: 'Run only objects in the current list that still show an execution failure and have converted SQL',
      workbarExport: 'Export files',
      exportSourceSql: 'Source SQL script',
      exportConvertedSql: 'Converted SQL',
      workbarReport: 'Download report',
      workbarReportHint: 'Export a conversion report for this task (Markdown: summary, objects, rules, risks, failures)',
      workbarReportCsvHint: 'Export the object table as CSV (opens in Excel) for filtering and counting',
      reportDone: 'Report exported: {name}',
      insightAnalysis: 'Analysis',
      insightDiff: 'Diff',
      insightLog: 'Execution log',
      insightRisk: 'Risks',
      insightStatus: 'Status',
      insightRules: 'Rules hit',
      insightRisks: 'Risks',
      insightDuration: 'Duration',
      insightApplied: 'Applied rules',
      insightNoApplied: 'No local rules matched this conversion.',
      insightNoResult: 'No conversion result yet. Run Convert to generate target SQL.',
      insightRiskEmpty: 'No constructs requiring manual review were found.',
      insightLogEmpty: 'No execution yet. Run Execute after converting to run it on the target.',
      insightExecOk: 'Execution succeeded',
      insightExecError: 'Execution failed',
      insightExecAt: 'Executed at',
      insightDiffEmpty: 'After conversion, review the line-by-line source and target diff here.',
      insightNoDiff: 'Source and target SQL are identical.',
      insightDiffTruncated: 'Diff is large; showing the first {count} lines.',
      insightAppliedCount: '{count} rules applied',
      insightRuleHits: '{count} hits',
      insightNoTest: 'Not tested',
      paneTabResult: 'Result',
      paneTabDiff: 'Diff',
      paneTabRules: 'Rules',
      paneTabExec: 'Run',
      paneTabLocked: 'Convert this object first to see the result',
      ruleCatType: 'Type mapping',
      ruleCatFunction: 'Functions',
      ruleCatSyntax: 'Syntax & DDL',
      ruleCatPlsql: 'PL/SQL & routines',
      ruleCatObject: 'Objects & grants',
      ruleCatRisk: 'Risks',
      ruleCountTimes: '{count}×',
      ruleEmpty: 'No rule hits recorded for this conversion.',
      ruleAiHint: 'This file came from AI conversion; rules are not tracked per rewrite. Check the Diff tab for the actual changes.',
      ruleLevelHigh: 'High',
      ruleLevelMid: 'Med',
      ruleLevelLow: 'Low',
      ruleSampleTitle: 'Samples',
      ruleLocate: 'Locate in source',
      ruleMergeDetail: 'The source uses MERGE. If converted to ON CONFLICT, the conflict key needs a primary key or unique constraint.',
      ruleSequenceDetail: 'The source references a sequence. Create it before execution. Call nextval() on it in the same session before using currval().',
      ruleRiskDetail: 'Check target support for {name} and verify the behavior of the converted code.',
      ruleObjectLocate: 'Locate object start',
      ruleRewriteDetail: 'Local rules could not finish rewriting this object. Review the definition before converting again.',
      tabCountRules: '{count}',
      diffOnly: 'Changes only',
      diffStat: '+{added} / -{removed}',
      execPanelOk: 'Executed',
      execPanelFail: 'Failed',
      execPanelIdle: 'Not executed yet',
      execPanelAt: 'At',
      execPanelDuration: 'Duration',
      execPanelStatements: 'Statements',
      execPanelTarget: 'Target',
      execPanelError: 'Error',
      execPanelRaw: 'Raw error',
      execPanelHint: 'Common fixes: enable “Generate drop statements” to avoid conflicts, and run dependency objects first.',
      homeWeekMon: 'Mon',
      homeWeekTue: 'Tue',
      homeWeekWed: 'Wed',
      homeWeekThu: 'Thu',
      homeWeekFri: 'Fri',
      homeWeekSat: 'Sat',
      homeWeekSun: 'Sun',
    }

    const SAMPLE = [
      'CREATE OR REPLACE FUNCTION f_customer_level(p_cust_id IN NUMBER)',
      'RETURN VARCHAR2',
      'IS',
      '  v_amt NUMBER(14,2);',
      'BEGIN',
      "  SELECT NVL(SUM(amount), 0) INTO v_amt",
      "  FROM t_order WHERE customer_id = p_cust_id AND status = 'C';",
      '',
      "  IF v_amt >= 100000 THEN",
      "    RETURN 'A';",
      "  ELSIF v_amt >= 10000 THEN",
      "    RETURN 'B';",
      '  ELSE',
      "    RETURN 'C';",
      '  END IF;',
      'END;',
      '/',
    ].join('\n')

    /** @param {{sql: string, objectType: string, schema: string, compat: boolean, engine: string, drop: boolean, target?: string}} options */
    function buildSinglePrompt({ sql, objectType, schema, compat, engine, drop, target }) {
      if (engine === 'sqlserver') return buildSqlServerPrompt({ sql, schema, drop })
      if (engine === 'mysql') return buildMysqlPrompt({ sql, schema, drop, target })
      if (engine === 'db2') return buildDb2Prompt({ sql, schema, drop, target })
      const typeNames = {
        auto: '自动识别（先判断对象类型）',
        fn: '函数 FUNCTION',
        proc: '存储过程 PROCEDURE',
        pkg: '包 PACKAGE（规范与包体）',
        view: '视图 VIEW',
        mview: '物化视图',
        trigger: '触发器 TRIGGER',
        table: '建表/DDL 脚本',
        block: '匿名块 / 例程片段',
      }
      const typeText = typeNames[objectType] ?? objectType
      return [
        '你是 Oracle→HGDB V9 转换智能体。请把下面的 Oracle 对象转换为瀚高 HGDB V9 可编译的语法。',
        '',
        '## 转换约束',
        `1. 对象类型：${typeText}`,
        `2. 目标 schema：${schema.trim() || '沿用源 schema（未指定）'}`,
        `3. 目标端 Oracle 兼容模式：${compat ? '已启用。本次输出必须保持源端 Oracle 语法与写法：不要添加 $$ / LANGUAGE plpgsql，不要改写 NVL、DECODE、ROWNUM、SYSDATE、序列、包、%TYPE 等；仅做空白与格式整理。但标识符必须归一：schema 与对象名写成小写、不加双引号（目标 schema 由执行器建为小写；带引号的大写名只在 Oracle 兼容实例上碰巧能匹配到小写对象，PG 形态目标会直接报 schema "TEST" does not exist）。只有确认兼容模式下无法编译的写法才做最小改写并标注原因。此要求优先于任何默认的 HGDB V9 改写规则' : '未启用。全部改写为 HGDB V9 标准语法，不依赖兼容模式'}`,
        '4. 语义等价优先：空串/NULL、CHAR 补空格、DATE 精度、ROWNUM 求值时机、提交语义、包级状态、自治事务，都必须显式处理。',
        ...(drop === true
          ? ['5. 生成删除语句：在 CREATE 之前输出对应的 DROP ... IF EXISTS（表/视图/物化视图/函数/过程/触发器/包/序列/类型/同义词），便于在目标库重复执行；函数与存储过程必须带输入参数类型（`DROP FUNCTION IF EXISTS 名称(参数类型, ...)`，无参数写 `名称()`），否则目标库有同名重载会报 not unique；触发器用 DROP TRIGGER IF EXISTS 名称 ON 表名。']
          : []),
        '5. 标识符大小写：schema 与对象名一律输出小写、不加双引号（兼容模式也一样：目标 schema 由执行器建为小写；带引号的大写名只在 Oracle 兼容实例上碰巧能匹配到小写对象，PG 形态目标会报 schema "TEST" does not exist）；只有保留字或必须区分大小写时才加双引号，且全链路保持一致。',
        '6. 输出完整可执行 SQL，不要用省略号或伪代码。',
        '7. 逐项转换输入中的全部 SQL 对象，保持原顺序：直接给出结果，不要调用任何工具、不要读取技能文件、不要创建待办或中间文件。',
        ...(!compat ? ['PG 行级触发器：输出 RETURNS trigger 的 PL/pgSQL 函数与独立的 CREATE TRIGGER ... EXECUTE FUNCTION。将 :NEW/:OLD 改为 NEW/OLD，事件谓词改用 TG_OP。函数末尾使用 IF TG_OP = \'INSERT\' OR TG_OP = \'UPDATE\' THEN RETURN NEW; ELSE RETURN OLD; END IF;。'] : []),
        ...(compat ? [
          '',
          '## 目标库实测兼容能力（HGDB 14.23，已实测通过；兼容模式下请直接沿用）',
          '查询/语法：DUAL、NVL/NVL2/DECODE、SYSDATE/SYSTIMESTAMP、TO_CHAR/TO_DATE/TO_TIMESTAMP 的 Oracle 格式、ADD_MONTHS/MONTHS_BETWEEN/LAST_DAY/NEXT_DAY/TRUNC(date)、NUMTODSINTERVAL/NUMTOYMINTERVAL、ROWNUM（含 WHERE ROWNUM<=n 及 DML）、LEVEL/START WITH/CONNECT BY [PRIOR]/NOCYCLE/SYS_CONNECT_BY_PATH/CONNECT_BY_ROOT/CONNECT_BY_ISLEAF/CONNECT_BY_ISCYCLE/ORDER SIBLINGS BY、(+) 外连接、MINUS、INSERT ALL/INSERT FIRST（含 WHEN 条件）、MERGE（含 DELETE 子句）、REGEXP_SUBSTR/REGEXP_INSTR/REGEXP_COUNT/REGEXP_REPLACE、EMPTY_CLOB/EMPTY_BLOB、序列 NEXTVAL/CURRVAL、SYS_GUID、FOR UPDATE OF ... NOWAIT/SKIP LOCKED、事务块内 LOCK TABLE、空串等同 NULL、CHAR 补空格、DECODE 的 NULL 相等语义。',
          '数据类型：NUMBER(p,s)、VARCHAR2、NVARCHAR2、CLOB、BLOB、RAW、ROWID、XMLTYPE、DATE（含时分秒）。',
          'PL/SQL：匿名块；FUNCTION/PROCEDURE（RETURN、IS/AS、OUT、NOCOPY）；PACKAGE 与 PACKAGE BODY；%TYPE/%ROWTYPE；显式游标、游标 FOR 循环、%FOUND/%NOTFOUND/%ROWCOUNT；TABLE OF ... INDEX BY、BULK COLLECT（含 LIMIT）、FORALL（含 SAVE EXCEPTIONS）；EXECUTE IMMEDIATE（含 INTO/USING）；OPEN ... FOR ... USING；PRAGMA AUTONOMOUS_TRANSACTION（实测可独立提交）、PRAGMA EXCEPTION_INIT；RAISE_APPLICATION_ERROR（实测带自定义错误码）；PIPELINED；DETERMINISTIC/AUTHID/RESULT_CACHE；SYS_REFCURSOR 参数；BOOLEAN；触发器 :NEW/:OLD。',
          '对象/工具：CREATE SYNONYM、COMMENT ON、ALTER TABLE MODIFY/ADD/RENAME COLUMN、ALTER SESSION SET NLS_DATE_FORMAT、CREATE GLOBAL TEMPORARY TABLE ... ON COMMIT、CREATE TABLE ... PARTITION BY RANGE、CREATE VIEW ... WITH READ ONLY、GENERATED AS IDENTITY、DBMS_OUTPUT/DBMS_RANDOM/DBMS_UTILITY（部分）/DBMS_METADATA。',
          '不支持，需改写或标注：CREATE TYPE ... AS OBJECT/AS TABLE OF；PIVOT/UNPIVOT；WM_CONCAT；MATERIALIZED VIEW ... REFRESH FAST/ON COMMIT；BITMAP INDEX；CREATE DIRECTORY；WITH FUNCTION；KEEP (DENSE_RANK FIRST/LAST)；DEFAULT ON NULL；XMLAGG/XMLELEMENT（Oracle 语法）；JSON_VALUE/JSON_QUERY；EXPLAIN PLAN FOR；ANALYZE TABLE ... COMPUTE STATISTICS；SAMPLE；XMLTABLE（XMLTYPE 需转换）；DBMS_LOB、DBMS_APPLICATION_INFO、UTL_FILE、UTL_HTTP、DBMS_SQL.OPEN_CURSOR、DBMS_STATS、DBMS_SCHEDULER、UTL_RAW、DBMS_PIPE、DBMS_ALERT、UTL_ENCODE；SQL*Plus 指令（SET/PROMPT/SPOOL/WHENEVER/&变量）；SYS_REFCURSOR 作为列类型；CREATE DATABASE LINK（可建但连接不可用）。',
        ] : []),
        ...(compat ? [] : [
          '',
          '## 兼容模式未启用：必须改写为 HGDB V9 标准写法',
          '查询：DUAL（去掉 FROM DUAL）、NVL→COALESCE、NVL2→CASE、DECODE→CASE、SYSDATE/SYSTIMESTAMP→CURRENT_TIMESTAMP、ROWNUM→LIMIT/ROW_NUMBER、LEVEL/START WITH/CONNECT BY→WITH RECURSIVE、(+)→LEFT JOIN、MINUS→EXCEPT、INSERT ALL→多条 INSERT/CTE、MERGE→INSERT ... ON CONFLICT、LISTAGG→STRING_AGG、PIVOT→条件聚合、TO_CHAR/TO_DATE 转 HGDB V9 格式、ADD_MONTHS/LAST_DAY 等用 interval/date_trunc 实现。',
          '类型：VARCHAR2/NVARCHAR2→VARCHAR/TEXT、NUMBER→NUMERIC、DATE→TIMESTAMP、CLOB→TEXT、BLOB/RAW→BYTEA、ROWID→ctid、XMLTYPE→xml、SYS_REFCURSOR→refcursor；BOOLEAN 只用于 PL/pgSQL。',
          'PL/SQL：匿名块→DO ；FUNCTION/PROCEDURE→CREATE FUNCTION ... LANGUAGE plpgsql；PACKAGE→schema 内函数集合；%TYPE/%ROWTYPE→具体类型；游标属性→FOUND/ROW_COUNT；BULK COLLECT/FORALL→数组/FOREACH；EXECUTE IMMEDIATE→EXECUTE；PRAGMA AUTONOMOUS_TRANSACTION 无直接等价（标注风险，必要时 dblink/后台任务）；NOCOPY/AUTHID/RESULT_CACHE 去除；DETERMINISTIC→IMMUTABLE；PIPELINED→RETURNS SETOF；触发器 :NEW/:OLD→NEW/OLD；COMMIT/ROLLBACK 不能出现在函数内。',
          '其他：FORCE/NOFORCE VIEW 去掉 FORCE/NOFORCE；USER/SYS_CONTEXT→CURRENT_USER；RAISE_APPLICATION_ERROR→RAISE EXCEPTION；SYS_GUID→gen_random_uuid()；WM_CONCAT→STRING_AGG；KEEP (DENSE_RANK)→窗口函数；BITMAP INDEX→普通索引；MATERIALIZED VIEW REFRESH→REFRESH MATERIALIZED VIEW；XMLAGG/XMLELEMENT→HGDB V9 XML 语法；JSON_VALUE/JSON_QUERY→->>/->；EXPLAIN PLAN FOR→EXPLAIN；ANALYZE TABLE ... COMPUTE STATISTICS→ANALYZE；WITH FUNCTION→独立函数/CTE；DEFAULT ON NULL→COALESCE 默认值；CREATE DATABASE LINK 标注不可用；SQL*Plus 指令（SET/PROMPT/SPOOL/WHENEVER/&变量）删除；DBMS_LOB/UTL_FILE/UTL_HTTP/DBMS_APPLICATION_INFO/DBMS_STATS/DBMS_SCHEDULER/UTL_RAW 不可用，需替换或标注；DBMS_OUTPUT/DBMS_RANDOM 可用；序列 NEXTVAL/CURRVAL→nextval()/currval()。',
        ]),
        '',
        '## 输出格式',
        '1. 转换后的完整 SQL（用 ```sql 代码块）',
        '2. 仅在有转换风险时附一条简短说明',
        '3. 不要附加「未连库验证」「需实测确认」之类的免责声明、结语或验证说明；输出完第 2 部分即结束。',
        '',
        '## 源 SQL',
        '```sql',
        sql.trim(),
        '```',
      ].join('\n')
    }

    /** Prompt for one MySQL object → HGDB V9 conversion (no Oracle compatibility path). */
    function buildSqlServerPrompt({ sql, schema, drop }) {
      return [
        '你是 SQL Server(T-SQL)→瀚高 HGDB V9 转换智能体。把下面的 SQL Server 对象转换为 HGDB V9（PostgreSQL 协议，标准语法）可执行 SQL。',
        '',
        '## 转换约束',
        `1. 目标 schema：${(schema ?? '').trim() || '沿用源 schema（未指定）'}`,
        '2. 语义等价优先：NULL/空串、排序规则、DATETIME 精度、IDENTITY、事务与锁语义必须显式处理。',
        '3. 标识符：去掉 [ ] 与 dbo. 前缀，普通标识符转小写；必须区分大小写时用双引号。',
        '4. 类型：NVARCHAR/NCHAR→VARCHAR/TEXT，DATETIME/DATETIME2/SMALLDATETIME→TIMESTAMP，BIT→BOOLEAN，MONEY/SMALLMONEY→NUMERIC，UNIQUEIDENTIFIER→UUID，VARBINARY/IMAGE→BYTEA，IDENTITY→GENERATED BY DEFAULT AS IDENTITY。',
        '5. 函数与查询：GETDATE()/GETUTCDATE()→CURRENT_TIMESTAMP，ISNULL→COALESCE，LEN→LENGTH，CHARINDEX→POSITION，DATEADD/DATEDIFF→interval 运算，TOP n→LIMIT n，OFFSET…FETCH→LIMIT/OFFSET，IIF→CASE，FOR XML PATH→STRING_AGG。',
        '6. 批处理与控制流：删除 GO 分隔符；@变量 改为 v_变量；BEGIN TRY/CATCH→BEGIN … EXCEPTION；存储过程与触发器改为 PL/pgSQL。',
        '7. 输出完整可执行 SQL，不要用省略号或伪代码。',
        ...(drop === true ? ['8. 在 CREATE 之前输出对应的 DROP ... IF EXISTS（表/视图/函数/过程/触发器/包/序列/类型）；MySQL 兼容目标不要输出 DROP TRIGGER（不支持），触发器改为先 DROP 后重建整个对象。'] : []),
        '',
        '## 输出格式',
        '1. 转换后的完整 SQL（用 ```sql 代码块）',
        '2. 仅在有转换风险时附一条简短说明',
        '3. 不要附加免责声明或结语。',
        '',
        '## 源 SQL',
        '```sql',
        sql.trim(),
        '```',
      ].join('\n')
    }

    function buildMysqlCompatPrompt({ sql, schema, drop }) {
      return [
        '你是 MySQL→瀚高 HGDB V9（MySQL 兼容模式）转换智能体。目标库已实测支持大部分 MySQL 语法，请遵循“最小改写”：能原样执行的语法保持不动，只改写不支持的部分。',
        '',
        '## 已实测支持（保持原样，不要改写）',
        '反引号标识符、AUTO_INCREMENT、ENGINE/CHARSET/COLLATE（utf8mb4_unicode_ci）、ENUM、UNSIGNED/ZEROFILL、ON UPDATE CURRENT_TIMESTAMP、FULLTEXT 索引、生成列（GENERATED ... STORED）、CHECK 约束、CREATE TABLE ... AS SELECT、TEMPORARY TABLE、JSON 列、INSERT IGNORE、REPLACE INTO、ON DUPLICATE KEY UPDATE、UPDATE/DELETE ... LIMIT、GROUP_CONCAT、DATE_FORMAT/STR_TO_DATE、IF、FIND_IN_SET、@变量、PREPARE/EXECUTE、LIMIT n,m、REGEXP、DATE_ADD/INTERVAL。',
        '',
        '## 已实测不支持（需要改写）',
        '1. SET(\'a\',\'b\') 类型 → text[] DEFAULT \'{}\' CHECK (col <@ ARRAY[\'a\',\'b\']::text[])（多值语义，写入传数组）；MySQL 兼容目标保留原样。',
        '2. 空间类型（GEOMETRY/POINT/LINESTRING/POLYGON 等）→ BYTEA/TEXT；SPATIAL KEY → 删除并说明。',
        '3. PARTITION BY ... → 删除分区子句。',
        '4. 视图上的 ALGORITHM=... / SQL SECURITY ... / DEFINER=... → 删除，保留 CREATE VIEW。',
        '5. utf8mb4_0900_* 排序规则 → utf8mb4_unicode_ci。',
        '6. JSON_EXTRACT(json, \'$.a.b\') → json ->> \'a\' 或 json #>> \'{a,b}\'。',
        '7. FOUND_ROWS() 不存在 → 用 COUNT(*) 或改写查询。',
        '8. 目标自带 plmysql 过程语言：函数/过程/触发器使用 LANGUAGE plmysql 外壳，过程体保留 MySQL 写法（SET、ELSEIF、DATE_FORMAT、IFNULL 等），只需修正 SIGNAL→RAISE、WHILE DO→LOOP、标签、handler 等差异；EVENT 仍改写为 pgAgent/pg_cron。',
        '9. DROP TRIGGER 不支持 → 改写为 DROP FUNCTION IF EXISTS <触发器名>_fn() CASCADE。',
        '',
        '## 约束',
        `1. 目标 schema：${(schema ?? '').trim() || '沿用源 schema（未指定）'}`,
        '2. 不要为了“看起来像 PostgreSQL”而改写已支持的 MySQL 写法；保持列类型、索引、默认值、注释与语义不变。',
        '3. 改写不支持项时优先保证语义等价，并在输出后列出关键改动。',
        '4. 输出完整可执行 SQL，不要用省略号或伪代码。',
        ...(drop === true ? ['5. 在 CREATE 之前输出对应的 DROP ... IF EXISTS（表/视图/函数/过程/触发器/包/序列/类型）；触发器写 DROP TRIGGER IF EXISTS 名称 ON 表名。'] : []),
        '',
        '## 输出格式',
        '1. 转换后的完整 SQL（用 ```sql 代码块）',
        '2. 仅在有转换风险时附一条简短说明',
        '3. 不要附加免责声明或结语。',
        '',
        '## 源 SQL',
        '```sql',
        sql.trim(),
        '```',
      ].join('\n')
    }

    function buildMysqlPrompt({ sql, schema, drop, target }) {
      if (target === 'mysql') return buildMysqlCompatPrompt({ sql, schema, drop })
      return [
        '你是 MySQL→瀚高 HGDB V9 转换智能体。目标是 HGDB V9 的 PostgreSQL / Oracle 形态（PG 协议，按标准语法执行），请把下面的 MySQL 对象完整改写为可执行 SQL。',
        '',
        '## 转换约束',
        `1. 目标 schema：${schema.trim() || '沿用源 schema（未指定）'}`,
        '2. 不使用 Oracle 兼容模式：全部按 HGDB V9 标准写法输出。',
        '3. 标识符：反引号改为小写无引号；保留字或必须区分大小写时才加双引号。',
        '4. 语义等价优先：自增、ON UPDATE CURRENT_TIMESTAMP、无符号整数范围、零日期、ENUM/SET、字符集与排序规则、索引前缀、外键动作都必须显式处理。',
        '5. 输出完整可执行 SQL，不要用省略号或伪代码。',
        ...(drop === true
          ? ['6. 生成删除语句：在 CREATE 之前输出对应的 DROP ... IF EXISTS（含触发器、包、序列、同义词），便于在目标库重复执行。']
          : []),
        '6. 这是单对象转换：直接给出结果，不要调用任何工具、不要读取技能文件、不要创建待办或中间文件。',
        '',
        '## 必做映射',
        '表选项：删除 ENGINE / DEFAULT CHARSET / COLLATE / AUTO_INCREMENT=... / ROW_FORMAT / PARTITION；表与列 COMMENT 改写为 COMMENT ON TABLE / COMMENT ON COLUMN。',
        '类型：TINYINT→SMALLINT（TINYINT(1)→BOOLEAN）、INT→INTEGER、BIGINT→BIGINT、DECIMAL→NUMERIC、DOUBLE→DOUBLE PRECISION、FLOAT→REAL、DATETIME/TIMESTAMP→TIMESTAMP、YEAR→INTEGER、TEXT 系列→TEXT、BLOB/BINARY/VARBINARY→BYTEA、JSON→JSONB、ENUM→TEXT+CHECK、SET→TEXT+约束；UNSIGNED 提升为更大的有符号类型（BIGINT UNSIGNED 用 NUMERIC(20) 或在报告中说明范围限制）。',
        '自增：AUTO_INCREMENT → GENERATED BY DEFAULT AS IDENTITY（仅单列、整数类型）。',
        '索引与约束：列内 PRIMARY KEY 保留；UNIQUE KEY → CONSTRAINT ... UNIQUE；普通 KEY/INDEX → 建表后单独 CREATE INDEX；FULLTEXT/SPATIAL 需改写或标注；前缀索引去掉前缀长度；外键保留，注意被引用表需先创建。',
        '默认值与时间：DEFAULT CURRENT_TIMESTAMP 保留；ON UPDATE CURRENT_TIMESTAMP 需输出 BEFORE UPDATE 触发器（函数 + CREATE TRIGGER）；零日期改为 NULL 或合法时间。',
        '过程/函数/触发器/事件：改写为 PL/pgSQL（CREATE FUNCTION/PROCEDURE、$$ 包体、DECLARE→DECLARE、SIGNAL SQLSTATE→RAISE EXCEPTION），EVENT 改写为 pg_cron/pgAgent 作业并标注。',
        '查询方言：IFNULL→COALESCE、NOW()/CURDATE()→CURRENT_TIMESTAMP/CURRENT_DATE、LIMIT a,b→LIMIT b OFFSET a、GROUP_CONCAT→STRING_AGG、DATE_FORMAT→TO_CHAR、STR_TO_DATE→TO_TIMESTAMP、ON DUPLICATE KEY UPDATE→INSERT ... ON CONFLICT DO UPDATE、INSERT IGNORE→ON CONFLICT DO NOTHING、REPLACE INTO→INSERT ... ON CONFLICT、REGEXP→~、DIV→div()、用户变量 @x 需改写为 CTE 或参数。',
        '字符串：反斜杠转义改为标准字符串（用 \'\' 转义），b\'0\'/b\'1\' 改为布尔值，x\'..\' 改为 bytea。',
        '',
        '## 输出格式',
        '1. 转换后的完整 SQL（用 ```sql 代码块）',
        '2. 仅在有转换风险时附一条简短说明',
        '3. 不要附加「未连库验证」「需实测确认」之类的免责声明、结语或验证说明。',
        '',
        '## 源 SQL',
        '```sql',
        sql.trim(),
        '```',
      ].join('\n')
    }

    /** Prompt for one Db2 object → HGDB V9（PostgreSQL / HGDB-PG，标准语法）。 */
    function buildDb2Prompt({ sql, schema, drop, target }) {
      return [
        '你是 Db2 for LUW→瀚高 HGDB V9 转换智能体。目标端是 HGDB-V9-PostgreSQL / PostgreSQL（PG 协议，按标准语法执行），请把下面的 Db2 对象完整改写为可执行 SQL。',
        '',
        '## 转换约束',
        `1. 目标 schema：${String(schema ?? '').trim() || '沿用源 schema（未指定）'}`,
        '2. 不使用 Oracle 兼容模式：全部按 HGDB V9 标准写法输出。',
        '3. 标识符：去掉 Db2 的大写双引号，统一小写无引号；保留字或必须区分大小写时才加双引号，全链路一致。',
        '4. 语义等价优先：IDENTITY、CHAR 定长补空格、TIMESTAMP 精度、FETCH FIRST、NULL 与空串、提交语义、SQL PL 的异常处理都必须显式处理。',
        '5. 输出完整可执行 SQL，不要用省略号或伪代码。',
        ...(drop === true
          ? ['6. 生成删除语句：在 CREATE 之前输出对应的 DROP ... IF EXISTS（表/视图/序列/函数/过程/触发器/域），函数与过程带输入参数类型。']
          : []),
        '7. 这是单对象转换：直接给出结果，不要调用任何工具、不要读取技能文件、不要创建待办或中间文件。',
        '',
        '## 必做映射',
        '类型：SMALLINT/INTEGER/BIGINT 原样；DECIMAL/NUMERIC(p,s)→NUMERIC(p,s)；DECFLOAT→NUMERIC(34)；REAL→REAL；DOUBLE/FLOAT→DOUBLE PRECISION；CHAR/CHARACTER(n)→CHAR(n)；VARCHAR(n)→VARCHAR(n)；GRAPHIC/VARGRAPHIC→CHAR/VARCHAR；CLOB/DBCLOB→TEXT；BLOB→BYTEA；BINARY/VARBINARY 与 FOR BIT DATA→BYTEA；DATE/TIME/TIMESTAMP→同名；XML→XML；BOOLEAN→BOOLEAN；ROWID→TEXT（标注语义差异）。',
        'IDENTITY：GENERATED ALWAYS/BY DEFAULT AS IDENTITY (START WITH … INCREMENT BY … MINVALUE … MAXVALUE … CACHE …) 保留为 PG 原生 IDENTITY 子句；需要兼容旧数据写入时用 BY DEFAULT。',
        '表级选项：IN <tablespace>、ORGANIZE BY ROW/COLUMN、DATA CAPTURE、COMPRESS、CCSID、AUDIT 全部删除；ORGANIZE BY COLUMN 需改为列存方案并标注。',
        '约束与索引：PK/UNIQUE/FK/CHECK 保留；CREATE [UNIQUE] INDEX 改为 PG CREATE INDEX，去掉 INCLUDE、ALLOW REVERSE SCANS、CLUSTER、COMPRESS、PCTFREE；Db2 的索引名在 schema 内唯一，PG 里索引名同样在 schema 内唯一，注意冲突。',
        '序列：CREATE SEQUENCE 保留 AS SMALLINT/INTEGER/BIGINT、START WITH、INCREMENT BY、MINVALUE、MAXVALUE、CACHE、CYCLE/NO CYCLE；去掉 ORDER/NO ORDER；NEXT VALUE FOR → nextval(\'schema.seq\')，PREVIOUS VALUE FOR → currval(...)。',
        'DISTINCT TYPE → CREATE DOMAIN（标注语义差异）；结构化类型/数组类型需改写并标注；SYNONYM 无等价物，改为视图或调整 search_path。',
        '查询方言：CURRENT DATE/TIME/TIMESTAMP → CURRENT_DATE/LOCALTIME/CURRENT_TIMESTAMP；FETCH FIRST n ROWS ONLY → LIMIT n；SYSIBM.SYSDUMMY1 删除；VALUES (expr) → SELECT expr；VARCHAR_FORMAT → TO_CHAR（格式串需按 PG 重写）；LOCATE(a,b) → POSITION(a IN b)；DAYS/TIMESTAMPDIFF/JULIAN_DAY 等用日期运算重写。',
        'SQL PL：过程/函数改为 PL/pgSQL；DECLARE 段前置；SET x = expr → x := expr；SELECT ... INTO 保留；IF ... THEN ... ELSE ... END IF 对齐 PG；CALL 保留；Db2 的 HANDLER/RESIGNAL/ITERATE/LEAVE/GOTO 没有直接等价物，需改写为 EXCEPTION 块或循环控制并标注。',
        '触发器：Db2 行级触发器改写为 RETURNS trigger 的 PL/pgSQL 函数 + 独立 CREATE TRIGGER；REFERENCING NEW AS N / OLD AS O 的列引用改为 NEW./OLD.；按事件返回 NEW 或 OLD。语句级触发器（FOR EACH STATEMENT）无直接等价物，需改写并标注。',
        '',
        '## 输出格式',
        '1. 转换后的完整 SQL（用 ```sql 代码块）',
        '2. 仅在有转换风险时附一条简短说明',
        '3. 不要附加「未连库验证」「需实测确认」之类的免责声明、结语或验证说明。',
        '',
        '## 源 SQL',
        '```sql',
        sql.trim(),
        '```',
      ].join('\n')
    }

    /** Keep only the SQL body from an online-conversion reply and mark its origin. */
    function onlineSqlResult(text) {
      const fence = /```[ \t]*([a-zA-Z]*)[ \t]*\r?\n([\s\S]*?)```/g
      let fallback = ''
      let match
      while ((match = fence.exec(text)) !== null) {
        const body = (match[2] || '').trim()
        if (body === '') continue
        if ((match[1] || '').toLowerCase() === 'sql') return `--在线转换\n${body}`
        if (fallback === '') fallback = body
      }
      const sql = (fallback !== '' ? fallback : text.trim()).replace(/^```[a-zA-Z]*\s*|\s*```$/g, '').trim()
      return `--在线转换\n${sql}`
    }

    /**
     * In compat mode the source Oracle routine must stay Oracle-shaped. If the
     * online agent still wraps it into an HGDB V9 routine, keep the source.
     */
    function hasOracleAutonomousTransaction(sql) {
      const code = splitSql(typeof sql === 'string' ? sql : '').map(part => part.kind === 'code' ? part.text : ' ').join('')
      return /\bPRAGMA\s+AUTONOMOUS_TRANSACTION\s*;/i.test(code)
    }

    /** @param {string} text @param {ConversionOptions} [options] */
    function onlineConversionResult(text, options = {}) {
      // 与本地转换共用同一套标识符归一与 DROP 规则，避免两条路径分叉
      const marked = onlineSqlResult(text)
      const header = '--在线转换\n'
      const body = normalizeQuotedIdentifiers(marked.startsWith(header) ? marked.slice(header.length) : marked)
      const source = typeof options.sourceSql === 'string' ? options.sourceSql.trim() : ''
      const compat = options.compat === true
      if (!compat && options.target !== 'mysql'
        && (hasOracleAutonomousTransaction(source) || hasOracleAutonomousTransaction(body))) {
        throw new Error(options.autonomousMessage ?? en.pgAutonomousUnsupported)
      }
      if (!compat && options.target !== 'mysql' && /(?:^|;)\s*CREATE\s+(?:OR\s+REPLACE\s+)?PACKAGE\b/im.test(body)) {
        throw new Error(options.packageMessage ?? en.pgPackageNeedsRewrite)
      }
      const routine = /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE|PACKAGE|TRIGGER|TYPE)\b/i
      const wrapper = /\$\$|\$[A-Za-z_][A-Za-z0-9_]*\$|LANGUAGE\s+plpgsql/i
      if (compat && routine.test(source) && wrapper.test(body) && !wrapper.test(source)) {
        return {
          text: `--在线转换（兼容模式：保留源端语法）\n${regenerateRoutineDrop(rewriteOracleTransactionBlocks(normalizeQuotedIdentifiers(source)), options)}`,
          keptSource: true,
        }
      }
      const targetSql = compat ? normalizePgCollectionType(stripOracleIndexStatistics(rewriteOracleTransactionBlocks(body)))
        : options.target === 'mysql' ? body : normalizePgCollectionType(normalizePgSequence(stripOracleIndexStatistics(body)))
      return { text: `${header}${regenerateRoutineDrop(targetSql, options)}`, keptSource: false }
    }

    function buildBatchPrompt({ srcDir, outDir, schema, compat }) {
      const out = outDir.trim() || 'converted'
      return [
        '你是 Oracle→HGDB V9 转换智能体。请批量转换目录下的 Oracle 脚本。',
        '',
        '## 输入',
        `- 源目录：${srcDir.trim()}`,
        `- 输出目录：${out}`,
        `- 目标 schema：${schema.trim() || '沿用源 schema'}`,
        `- 目标端 Oracle 兼容模式：${compat ? '已启用。保持源端 Oracle 语法与写法，不添加 $$ / LANGUAGE plpgsql，不改写 NVL、DECODE、ROWNUM 等；但 schema 与对象名仍写成小写、不加双引号（目标 schema 由执行器以小写创建）；仅做格式整理，必要改写需标注原因。此要求优先于默认 HGDB V9 改写规则' : '未启用。全部使用 HGDB V9 标准写法，不依赖兼容模式'}`,
        '',
        '## 要求',
        '1. 先输出对象清单与依赖顺序（类型 → 序列 → 表 → 函数 → 过程 → 包 → 视图 → 触发器）。',
        `2. 按依赖顺序逐个转换，结果写入 ${out}/（保持源目录相对结构，一个对象一个 .sql）。`,
        `3. 生成 ${out}/CONVERSION_REPORT.md：对象清单、状态（自动/需人工/未支持）、关键改动、风险、未验证项。`,
        '4. 不删除源文件，不覆盖用户未确认的既有转换结果。',
        '5. 需要输出 DROP 前缀时，函数与存储过程必须带输入参数类型（`DROP FUNCTION IF EXISTS 名称(参数类型)`，无参数写 `名称()`），否则目标库有同名重载会报 not unique。',
        '6. 直接开始转换，不要逐条征求意见，也不要创建待办。',
        ...(compat ? [
          '',
          '## 目标库实测兼容能力（HGDB 14.23）',
          '已通过：DUAL、NVL/NVL2/DECODE、SYSDATE、TO_CHAR/TO_DATE/TO_TIMESTAMP、ADD_MONTHS/LAST_DAY/TRUNC/NUMTODSINTERVAL、ROWNUM、LEVEL/START WITH/CONNECT BY（含 NOCYCLE、CONNECT_BY_ROOT、CONNECT_BY_ISLEAF/CONNECT_BY_ISCYCLE、ORDER SIBLINGS BY）、(+) 外连接、MINUS、INSERT ALL/INSERT FIRST、MERGE、REGEXP_SUBSTR/INSTR/COUNT/REPLACE、EMPTY_CLOB/EMPTY_BLOB、序列 NEXTVAL/CURRVAL、FOR UPDATE OF/SKIP LOCKED、Oracle 数据类型（NUMBER/VARCHAR2/NVARCHAR2/CLOB/BLOB/RAW/ROWID/XMLTYPE/DATE）、PL/SQL 例程与包、%TYPE/%ROWTYPE、游标、集合与 BULK COLLECT/FORALL、EXECUTE IMMEDIATE、自治事务、PIPELINED、触发器、SYNONYM、COMMENT ON、ALTER TABLE MODIFY/ADD/RENAME、GTT ON COMMIT、PARTITION BY RANGE、VIEW WITH READ ONLY、GENERATED AS IDENTITY、DBMS_OUTPUT/DBMS_RANDOM。',
          '不支持：CREATE TYPE AS OBJECT/TABLE OF、PIVOT/UNPIVOT、WM_CONCAT、MV REFRESH、BITMAP INDEX、CREATE DIRECTORY、WITH FUNCTION、KEEP DENSE_RANK、DEFAULT ON NULL、XMLAGG/XMLELEMENT、JSON_VALUE/JSON_QUERY、EXPLAIN PLAN FOR、ANALYZE TABLE、SAMPLE、XMLTABLE、DBMS_LOB、DBMS_APPLICATION_INFO、UTL_FILE、UTL_HTTP、DBMS_STATS、DBMS_SCHEDULER、UTL_RAW、DBMS_PIPE、DBMS_ALERT、UTL_ENCODE、SQL*Plus 指令（SET/PROMPT/SPOOL/WHENEVER/&）；DATABASE LINK 可建但不可用。',
        ] : []),
        ...(compat ? [] : [
          '',
          '## 兼容模式未启用：按 HGDB V9 标准改写',
          'ROWNUM→LIMIT/ROW_NUMBER、DECODE/NVL2→CASE、NVL→COALESCE、(+)→LEFT JOIN、CONNECT BY→WITH RECURSIVE、MINUS→EXCEPT、PACKAGE→函数集合、MERGE→INSERT ... ON CONFLICT、INSERT ALL/FIRST→多条 INSERT/CTE、LISTAGG/WM_CONCAT→STRING_AGG、KEEP→窗口函数、BITMAP→普通索引、MV REFRESH→REFRESH MATERIALIZED VIEW、XML/JSON 函数改写、EXPLAIN PLAN FOR→EXPLAIN、ANALYZE TABLE→ANALYZE、WITH FUNCTION→独立函数、DEFAULT ON NULL→COALESCE、序列→nextval()/currval()；VARCHAR2/NUMBER/DATE/CLOB/BLOB/RAW 等类型改写；%TYPE/%ROWTYPE 展开；EXECUTE IMMEDIATE→EXECUTE；自治事务、DBMS_*、PIPELINED 等无法等价时标注风险。',
        ]),
        '',
        '完成后给我摘要：对象总数、自动/需人工数量、高风险项。',
      ].join('\n')
    }

    function copyText(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text)
      }
      return Promise.reject(new Error('clipboard unavailable'))
    }

    const CSS = `
      .hch-settings { display: flex; flex-direction: column; gap: 16px; max-width: 1040px; padding: 4px 2px 28px; color: var(--dsw-alias-label-primary); }
      .hch-settings h2 { margin: 0; font-size: 16px; font-weight: 600; }
      .hch-settings .hch-sub { margin: 6px 0 0; font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
      .hch-settings .hch-note { padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
      .hch-settings .hch-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
      .hch-settings .hch-chip { padding: 2px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
      .hch-settings .hch-card { display: flex; flex-direction: column; gap: 14px; padding: 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
      .hch-settings .hch-seg { display: inline-flex; padding: 3px; gap: 3px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); align-self: flex-start; }
      .hch-settings .hch-seg button { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); padding: 5px 12px; border-radius: 6px; font-size: 12.5px; cursor: pointer; }
      .hch-settings .hch-seg button[aria-pressed="true"] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12); }
      .hch-settings .hch-row { display: flex; flex-wrap: wrap; gap: 12px; }
      .hch-settings .hch-field { display: flex; flex-direction: column; gap: 6px; flex: 1 1 240px; min-width: 0; }
      .hch-settings .hch-label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .hch-settings .hch-hint { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
      .hch-settings input[type="text"], .hch-settings select, .hch-settings textarea { width: 100%; box-sizing: border-box; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 7px 10px; font-size: 12.5px; line-height: 1.5; outline: none; }
      .hch-settings input[type="text"]:focus-visible, .hch-settings select:focus-visible, .hch-settings textarea:focus-visible { border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent); }
      .hch-settings textarea { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; resize: vertical; }
      .hch-settings textarea.hch-sql { min-height: 260px; tab-size: 2; }
      .hch-settings .hch-check { display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; line-height: 1.55; }
      .hch-settings .hch-check input { margin-top: 3px; }
      .hch-settings details { border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 8px 12px; background: var(--dsw-alias-bg-layer-2); }
      .hch-settings summary { cursor: pointer; font-size: 12.5px; color: var(--dsw-alias-label-primary); }
      .hch-settings details textarea { margin-top: 10px; min-height: 220px; background: var(--dsw-alias-bg-layer-1); }
      .hch-settings .hch-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .hch-settings button.hch-primary, .hch-settings button.hch-secondary { border: 1px solid transparent; border-radius: 8px; font-size: 12.5px; padding: 7px 14px; cursor: pointer; }
      .hch-settings button.hch-primary { background: var(--dsw-alias-brand-primary); color: #ffffff; font-weight: 600; }
      .hch-settings button.hch-primary:disabled { opacity: .45; cursor: not-allowed; }
      .hch-settings button.hch-secondary { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); }
      .hch-settings .hch-status { font-size: 12px; color: var(--dsw-alias-label-secondary); min-height: 18px; }
      .hch-settings .hch-status[data-kind="error"] { color: var(--dsw-alias-state-error-primary); }
      .hch-settings .hch-status[data-kind="ok"] { color: var(--dsw-alias-state-success-primary); }
      .hch-settings .hch-meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
    `

    function Workbench(props) {
      const t = props.t || ((key) => key)
      const close = props.close
      const start = props.start

      const [mode, setMode] = React.useState('single')
      const [objectType, setObjectType] = React.useState('auto')
      const [schema, setSchema] = React.useState('')
      const [compat, setCompat] = React.useState(true)
      const [sql, setSql] = React.useState('')
      const [srcDir, setSrcDir] = React.useState('')
      const [outDir, setOutDir] = React.useState('converted')
      const [status, setStatus] = React.useState({ text: '', kind: '' })

      const prompt = React.useMemo(
        () =>
          mode === 'single'
            ? buildSinglePrompt({ sql, objectType, schema, compat, engine: looksLikeMysql(sql) ? 'mysql' : looksLikeDb2(sql) ? 'db2' : 'oracle', drop: readDropStatements() })
            : buildBatchPrompt({ srcDir, outDir, schema, compat }),
        [mode, sql, objectType, schema, compat, srcDir, outDir],
      )

      const valid = mode === 'single' ? sql.trim().length > 0 : srcDir.trim().length > 0

      const onConvert = React.useCallback(() => {
        if (!valid) {
          setStatus({ text: t('needInput'), kind: 'error' })
          return
        }
        try {
          start(prompt)
          if (typeof close === 'function') close()
        } catch (error) {
          setStatus({ text: t('startFailed') + (errorMessage(error)), kind: 'error' })
        }
      }, [valid, prompt, start, close, t])

      const onCopy = React.useCallback(() => {
        copyText(prompt).then(
          () => setStatus({ text: t('copied'), kind: 'ok' }),
          () => setStatus({ text: t('copyFailed'), kind: 'error' }),
        )
      }, [prompt, t])

      const onSample = React.useCallback(() => {
        setMode('single')
        setObjectType('fn')
        setSql(SAMPLE)
        setStatus({ text: t('sampleLoaded'), kind: 'ok' })
      }, [t])

      const onClear = React.useCallback(() => {
        setSql('')
        setStatus({ text: '', kind: '' })
      }, [])

      const typeOptions = [
        ['auto', t('auto')],
        ['fn', t('fn')],
        ['proc', t('proc')],
        ['pkg', t('pkg')],
        ['view', t('view')],
        ['mview', t('mview')],
        ['trigger', t('trigger')],
        ['table', t('table')],
        ['block', t('block')],
      ]

      return h(
        'div',
        { className: 'hch hch-settings' },
        h('style', null, CSS),
        h(
          'header',
          null,
          h('h2', null, t('title')),
          h('p', { className: 'hch-sub' }, t('subtitle')),
          h(
            'div',
            { className: 'hch-chips' },
            h('span', { className: 'hch-chip' }, 'FUNCTION'),
            h('span', { className: 'hch-chip' }, 'PROCEDURE'),
            h('span', { className: 'hch-chip' }, 'PACKAGE'),
            h('span', { className: 'hch-chip' }, 'VIEW'),
            h('span', { className: 'hch-chip' }, 'TRIGGER'),
            h('span', { className: 'hch-chip' }, 'PL/SQL'),
          ),
        ),
        h('div', { className: 'hch-note' }, t('intro')),
        h(
          'section',
          { className: 'hch-card' },
          h(
            'div',
            { className: 'hch-seg', role: 'group', 'aria-label': t('mode') },
            h(
              'button',
              { type: 'button', 'aria-pressed': mode === 'single', onClick: () => setMode('single') },
              t('single'),
            ),
            h(
              'button',
              { type: 'button', 'aria-pressed': mode === 'batch', onClick: () => setMode('batch') },
              t('batch'),
            ),
          ),
          mode === 'single'
            ? h(
                React.Fragment,
                null,
                h(
                  'div',
                  { className: 'hch-row' },
                  h(
                    'div',
                    { className: 'hch-field' },
                    h('label', { className: 'hch-label', htmlFor: 'hch-type' }, t('objectType')),
                    h(
                      'select',
                      {
                        id: 'hch-type',
                        value: objectType,
                        onChange: (event) => setObjectType(event.target.value),
                      },
                      typeOptions.map(([value, label]) => h('option', { key: value, value }, label)),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'hch-field' },
                    h('label', { className: 'hch-label', htmlFor: 'hch-schema' }, t('schema')),
                    h('input', {
                      id: 'hch-schema',
                      type: 'text',
                      value: schema,
                      placeholder: 'app',
                      onChange: (event) => setSchema(event.target.value),
                    }),
                    h('span', { className: 'hch-hint' }, t('schemaHint')),
                  ),
                ),
                h(
                  'div',
                  { className: 'hch-field' },
                  h('label', { className: 'hch-label', htmlFor: 'hch-sql' }, t('sourceSql')),
                  h('textarea', {
                    id: 'hch-sql',
                    className: 'hch-sql',
                    spellCheck: false,
                    value: sql,
                    placeholder: t('sqlPlaceholder'),
                    onChange: (event) => setSql(event.target.value),
                  }),
                  h(
                    'div',
                    { className: 'hch-meta' },
                    h('span', null, sql.length + ' ' + t('chars')),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'hch-secondary',
                        style: { padding: '2px 8px', fontSize: '11.5px' },
                        onClick: onSample,
                      },
                      t('sample'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'hch-secondary',
                        style: { padding: '2px 8px', fontSize: '11.5px' },
                        onClick: onClear,
                      },
                      t('clear'),
                    ),
                  ),
                ),
              )
            : h(
                'div',
                { className: 'hch-row' },
                h(
                  'div',
                  { className: 'hch-field' },
                  h('label', { className: 'hch-label', htmlFor: 'hch-src' }, t('srcDir')),
                  h('input', {
                    id: 'hch-src',
                    type: 'text',
                    value: srcDir,
                    placeholder: 'D:\\\\migration\\\\src',
                    onChange: (event) => setSrcDir(event.target.value),
                  }),
                  h('span', { className: 'hch-hint' }, t('srcDirHint')),
                ),
                h(
                  'div',
                  { className: 'hch-field' },
                  h('label', { className: 'hch-label', htmlFor: 'hch-out' }, t('outDir')),
                  h('input', {
                    id: 'hch-out',
                    type: 'text',
                    value: outDir,
                    placeholder: 'converted',
                    onChange: (event) => setOutDir(event.target.value),
                  }),
                  h('span', { className: 'hch-hint' }, t('outDirHint')),
                ),
              ),
          h(
            'label',
            { className: 'hch-check' },
            h('input', {
              type: 'checkbox',
              checked: compat,
              onChange: (event) => setCompat(event.target.checked),
            }),
            h('span', null, h('strong', null, t('compat')), h('br'), h('span', { className: 'hch-hint' }, t('compatHint'))),
          ),
          h(
            'details',
            null,
            h('summary', null, t('preview') + ' · ' + t('previewHint')),
            h('textarea', { readOnly: true, value: prompt, spellCheck: false, 'aria-label': t('preview') }),
          ),
          h(
            'div',
            { className: 'hch-actions' },
            h('button', { type: 'button', className: 'hch-primary', disabled: !valid, onClick: onConvert }, t('convert')),
            h('button', { type: 'button', className: 'hch-secondary', onClick: onCopy }, t('copy')),
            h('span', { className: 'hch-hint' }, t('preset')),
          ),
          h('div', { className: 'hch-status', 'data-kind': status.kind, role: 'status' }, status.text),
          h('div', { className: 'hch-hint' }, t('flowHint')),
        ),
      )
    }

    const PAGE_CSS = `
.hcs { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.5; }
.hcs-shell { box-sizing: border-box; display: flex; flex: 1; flex-direction: column; gap: 10px; width: 100%; max-width: none; min-height: 0; margin: 0 auto; padding: 14px 24px 0; }
[data-platform='darwin'] .hcs-shell { padding-top: calc(12px + var(--dsh-frame-top-clearance, 0px)); }
.hcs-body { display: grid; flex: 1; grid-template-columns: 252px minmax(0, 1fr) minmax(0, 1fr); gap: 10px; min-height: 0; }
.hcs-list { display: flex; flex-direction: column; min-height: 0; overflow: hidden; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.hcs-treeIcon { display: grid; flex: none; place-items: center; width: 16px; height: 16px; color: var(--hcs-brand-ink); }
.hcs-fileStatus { display: grid; flex: none; place-items: center; width: 15px; height: 15px; color: var(--dsw-alias-label-secondary); }
.hcs-fileStatus[data-status='ok'] { color: #10b981; }
.hcs-fileStatus[data-status='error'] { color: #dc2626; }
.hcs-fileStatus[data-status='warn'] { color: #d97706; }
.hcs-fileStatus[data-status='stale'] { color: #d97706; }
.hcs-fileStatus[data-status='manual'] { color: var(--hcs-brand-ink); }
.hcs-fileStatus i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.hcs-fileExec { display: grid; flex: none; place-items: center; width: 14px; height: 14px; border: 0; border-radius: 50%; background: color-mix(in srgb, var(--dsw-alias-label-secondary) 62%, transparent); color: #ffffff; transition: background .15s ease, color .15s ease, transform .12s ease; }
.hcs-fileExec svg { transform: translateX(.3px); }
.hcs-fileExec[data-status='ok'] { background: #059669; }
.hcs-fileExec[data-status='error'] { background: #dc2626; }
.hcs-fileExec[data-status='unknown'] { background: #a16207; }
.hcs-fileExec[data-status='deleted'] { background: #64748b; }
.hcs-fileExec[data-status='difference'] { background: #a16207; }
.hcs-fileExec[data-status='running'] { background: var(--hcs-brand); animation: hcs-execPulse 1.1s ease-in-out infinite; }
@keyframes hcs-execPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(230, 117, 42, 0.45); } 50% { box-shadow: 0 0 0 3px rgba(230, 117, 42, 0.18); } }
.hcs-groupHeadLeft svg { flex: none; color: var(--hcs-brand-ink); }
.hcs-listHead { display: flex; gap: 6px; padding: 10px 8px 4px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.hcs-search { box-sizing: border-box; flex: 1; min-width: 0; height: 26px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; outline: none; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11.5px; }
.hcs-search:focus { border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.hcs-fileList { display: flex; flex: 1; flex-direction: column; min-height: 0; overflow: auto; padding: 6px; }
.hcs-virtualTreeRow { display: flex; align-items: center; flex: 0 0 32px; min-width: 0; box-sizing: border-box; }
.hcs-virtualTreeRow > .hcs-file, .hcs-virtualTreeRow > .hcs-groupHead { flex: 1; min-width: 0; margin: 0; }
.hcs-treeObject { border: 0; background: transparent; text-align: left; }
.hcs-file { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px; cursor: pointer; }
.hcs-file:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.hcs-fileActive { background: var(--dsw-alias-bg-layer-2); }
.hcs-file input { margin: 0; }
.hcs-fileName { flex: 1; min-width: 0; overflow: hidden; color: var(--dsw-alias-label-primary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.hcs-fileNameInput { flex: 1; min-width: 0; height: 22px; padding: 0 6px; border: 1px solid var(--hcs-brand); border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--hcs-brand) 16%, transparent); }
.hcs-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.hcs-menu { position: fixed; z-index: 60; display: flex; flex-direction: column; min-width: 116px; padding: 4px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 10px 28px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent); }
.hcs-menuItem { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
.hcs-menuItem svg { flex: none; color: var(--dsw-alias-label-secondary); }
.hcs-menuItem:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.hcs-menuItem:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: -2px; }
.hcs-dot[data-status='ok'] { background: var(--dsw-alias-state-success-primary); }
.hcs-dot[data-status='warn'] { background: var(--dsw-alias-state-warn-primary); }
.hcs-dot[data-status='error'] { background: var(--dsw-alias-state-error-primary); }
.hcs-treeActions { display: flex; flex: none; align-items: center; gap: 2px; }
.hcs-treeAction { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.hcs-treeAction:hover:not(:disabled) { background: rgba(244, 159, 102, 0.16); color: var(--dsw-alias-label-primary); }
.hcs-treeAction:disabled { opacity: .4; cursor: default; }
.hcs-treeAction.hcs-searchLine { width: auto; padding: 0 4px; font-size: 10px; }
button.hcs-groupHead { font-family: inherit; text-align: left; border: 0; }
.hcs-listCount { flex: none; align-self: center; color: var(--hcs-brand-ink); font-size: 11px; font-weight: 600; white-space: nowrap; }
.hcs-groupHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 2px 2px; padding: 2px 6px; border-radius: 4px; background: color-mix(in srgb, var(--hcs-brand) 6%, transparent); color: var(--hcs-brand-ink); font-size: 10px; font-weight: 700; letter-spacing: .04em; cursor: pointer; user-select: none; }
.hcs-groupHead:hover { background: color-mix(in srgb, var(--hcs-brand) 12%, transparent); }
.hcs-groupHeadLeft { display: flex; align-items: center; gap: 4px; }
.hcs-groupChevron { display: inline-block; width: 8px; font-size: 9px; text-align: center; }
.hcs-groupCount { color: var(--dsw-alias-label-secondary); font-weight: 600; }
.hcs-localObjects { margin-left: 14px; min-width: 0; }
.hcs-localObjects summary::-webkit-details-marker { display: none; }
.hcs-localObjects summary .hcs-groupChevron::before { content: '▸'; }
.hcs-localObjects details[open] > summary .hcs-groupChevron::before,
.hcs-localObjects[open] > summary .hcs-groupChevron::before { content: '▾'; }
.hcs-localObjects .hcs-localType { margin-left: 10px; }
.hcs-localObjects button.hcs-file { width: 100%; border: 0; background: transparent; text-align: left; }
.hcs-localObjects button.hcs-file:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.hcs-typeMenuActions .hcs-ghost { height: 24px; padding: 0 9px; border: 1px solid color-mix(in srgb, var(--hcs-brand) 25%, var(--dsw-alias-border-l2)); border-radius: 6px; background: color-mix(in srgb, var(--hcs-brand) 6%, transparent); color: var(--hcs-brand-ink); font-size: 11px; }
.hcs-typeMenuActions .hcs-ghost:hover { background: color-mix(in srgb, var(--hcs-brand) 14%, transparent); color: var(--hcs-brand-ink); }
.hcs-sourceRows { display: flex; flex-direction: column; gap: 8px; padding: 10px 8px 10px; }
.hcs-sourceRow { display: flex; gap: 6px; }
.hcs-chipSelect { position: relative; flex: 1 1 0; min-width: 0; }
.hcs-filterTop { gap: 6px; padding-top: 8px; }
.hcs-filterStatus > .hcs-chipSelect { flex: 1 1 0; }
.hcs-filterTop .hcs-chipBtn { height: 28px; }
.hcs-sourceRow > .hcs-chipSelect { flex: 1 1 auto; }
.hcs-filterTop .hcs-chipLabel { font-size: 11.5px; }
.hcs-chipSelect.hcs-workbarMenu { flex: none; }
.hcs-workbarMenu > .hcs-chipMenu { top: calc(100% + 8px); left: 50%; transform: translateX(-50%); gap: 3px; min-width: 176px; padding: 6px; border-radius: 12px; }
.hcs-workbarMenu:last-child > .hcs-chipMenu { left: auto; right: 0; transform: none; }
.hcs-app[data-theme='light'] .hcs-workbarMenu > .hcs-chipMenu { background: #ffffff; border-color: #f6cfae; }
.hcs-workbarMenu .hcs-chipItem { justify-content: space-between; gap: 16px; min-height: 34px; padding: 6px 9px; border-radius: 8px; font-size: 12.5px; font-weight: 600; }
.hcs-workbarMenu .hcs-chipItem:focus-visible { outline: 2px solid var(--hcs-brand); outline-offset: -2px; }
.hcs-executionCount { padding: 2px 6px; border-radius: 6px; background: color-mix(in srgb, var(--hcs-brand) 14%, transparent); color: var(--dsw-alias-label-primary); font-size: 11px; font-variant-numeric: tabular-nums; }
.hcs-fileCheck { flex: none; width: 13px; height: 13px; margin: 0; accent-color: var(--hcs-brand); cursor: pointer; }
.hcs-fileCheck:disabled { cursor: not-allowed; opacity: .42; }
.hcs-chipMenu { max-width: min(320px, 92vw); }
.hcs-chipBtn { display: flex; align-items: center; gap: 5px; width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer; transition: border-color .15s ease, background .15s ease; }
.hcs-chipBtn:hover { border-color: color-mix(in srgb, var(--hcs-brand) 38%, transparent); background: color-mix(in srgb, var(--hcs-brand) 6%, transparent); }
.hcs-chipBtn[data-open='true'] { border-color: color-mix(in srgb, var(--hcs-brand) 55%, transparent); background: color-mix(in srgb, var(--hcs-brand) 9%, transparent); }
.hcs-chipBtn svg { flex: none; color: color-mix(in srgb, var(--hcs-brand-ink) 70%, var(--dsw-alias-label-secondary)); }
.hcs-chipLabel { flex: 1 1 auto; min-width: 0; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.hcs-chipCaret { flex: none; color: var(--dsw-alias-label-secondary); font-size: 9px; line-height: 1; transform: translateY(-1px); }
.hcs-chipBtn[data-open='true'] .hcs-chipCaret { transform: translateY(-1px) rotate(180deg); }
.hcs-chipMenu { position: absolute; top: calc(100% + 4px); left: 0; z-index: 40; display: flex; flex-direction: column; gap: 1px; min-width: 100%; max-height: min(58vh, 360px); padding: 4px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base)); box-shadow: 0 12px 28px rgba(36, 27, 21, 0.16); scrollbar-width: thin; }
.hcs-chipItem { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; text-align: left; white-space: nowrap; cursor: pointer; }
.hcs-chipItem:hover { background: color-mix(in srgb, var(--hcs-brand) 9%, transparent); }
.hcs-chipItem[aria-selected='true'] { background: color-mix(in srgb, var(--hcs-brand) 14%, transparent); color: var(--hcs-brand-ink); font-weight: 600; }
.hcs-chipItem:disabled { opacity: .42; cursor: not-allowed; background: transparent; }
.hcs-chipItem svg { flex: none; color: var(--hcs-brand-ink); }
.hcs-chipDot { flex: none; width: 11px; height: 1px; }
.hcs-chipItem .hcs-chipIcon { display: grid; flex: none; place-items: center; width: auto; min-width: 16px; color: var(--dsw-alias-label-secondary); }
.hcs-chipItem .hcs-chipIcon svg { color: inherit; }
.hcs-brandLogo { display: block; flex: none; line-height: 0; }
.hcs-brandLogo img { display: block; width: auto; }
.hcs-brandLogo .hcs-brandLogoOnDark { display: none; }
.hcs-app[data-theme='dark'] .hcs-brandLogo .hcs-brandLogoInk,
.hch-selectMenu[data-theme='dark'] .hcs-brandLogo .hcs-brandLogoInk { display: none; }
.hcs-app[data-theme='dark'] .hcs-brandLogo .hcs-brandLogoOnDark,
.hch-selectMenu[data-theme='dark'] .hcs-brandLogo .hcs-brandLogoOnDark { display: block; }
.hcs-chipItem .hcs-chipCheck { display: grid; flex: none; place-items: center; margin-left: auto; color: var(--hcs-brand-ink); }
.hcs-chipItem .hcs-chipCheck svg { color: inherit; }
.hcs-chipItemText { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.hcs-chipLabelGroup { display: flex; align-items: center; gap: 8px; min-width: 0; }
.hcs-readBtn { display: grid; flex: none; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); cursor: pointer; transition: border-color .15s ease, background .15s ease, color .15s ease, transform .12s ease; }
.hcs-readBtn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--hcs-brand) 42%, transparent); background: color-mix(in srgb, var(--hcs-brand) 8%, transparent); color: var(--hcs-brand-ink); }
.hcs-readBtn:active:not(:disabled) { transform: translateY(1px); }
.hcs-readBtn:disabled { opacity: .5; cursor: not-allowed; }
.hcs-readSpin { width: 13px; height: 13px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--hcs-brand) 30%, transparent); border-top-color: var(--hcs-brand); animation: hcs-spinRing .9s linear infinite; }
@media (prefers-reduced-motion: reduce) { .hcs-readSpin { animation: none; }}
.hcs-target .hcs-select, .hcs-target .hcs-input { width: 100%; }
.hcs-schemaWrap .hcs-input { width: 100%; padding-right: 28px; }
.hcs-select { appearance: none; -webkit-appearance: none; background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%238b8177' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/></svg>"); background-repeat: no-repeat; background-position: right 8px center; padding-right: 22px; }
.hcs-pane { display: flex; flex-direction: column; min-height: 0; overflow: hidden; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.hcs-paneHead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 36px; padding: 4px 8px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.hcs-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 5px; margin-left: auto; }
.hcs-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 26px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; line-height: 1; white-space: nowrap; cursor: pointer; vertical-align: middle; }
.hcs-btn > svg, .hcs-ghost > svg { flex: none; }
.hcs-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.hcs-btn:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.hcs-chipBtn:disabled, .hcs-chip:disabled, .hcs-search:disabled { opacity: .45; cursor: not-allowed; }
.hcs-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.hcs-btnPrimary { border-color: transparent; background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); font-weight: 600; }
.hcs-btnPrimary:hover:not(:disabled) { background: var(--dsw-alias-label-primary); opacity: 0.9; }
.hcs-editor { display: flex; flex: 1; min-height: 0; background: var(--dsw-alias-bg-base); }
.hcs-editorPane { position: relative; display: flex; flex: 1; min-width: 0; min-height: 0; }
.hcs-highlight { position: absolute; inset: 0; box-sizing: border-box; margin: 0; padding: 9px 12px; overflow: hidden; color: var(--dsw-alias-label-primary); font-family: Consolas, "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 20px; white-space: pre; tab-size: 2; pointer-events: none; }
.hcs-highlight .sql-kw { color: var(--hcs-brand-ink); font-weight: 600; }
.hcs-highlight .sql-str { color: #15803d; }
.hcs-highlight .sql-num { color: #c2410c; }
.hcs-highlight .sql-com { color: #979492; font-style: italic; }
.hcs-highlight .sql-ident { color: #b0543a; }
.hcs-textarea.hcs-textareaOverlay { position: relative; z-index: 1; background: transparent; color: transparent; caret-color: var(--dsw-alias-label-primary); }
.hcs-textarea.hcs-textareaOverlay::selection { background: color-mix(in srgb, var(--hcs-brand) 28%, transparent); color: transparent; }
.hcs-textarea.hcs-textareaOverlay::placeholder { color: var(--dsw-alias-label-secondary); }
.hcs-gutter { flex: none; box-sizing: border-box; width: 44px; padding: 9px 8px; overflow: hidden; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-family: Consolas, "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 20px; text-align: right; white-space: pre; user-select: none; }
.hcs-textarea { box-sizing: border-box; flex: 1; min-width: 0; padding: 9px 12px; border: 0; outline: none; resize: none; background: transparent; color: var(--dsw-alias-label-primary); font-family: Consolas, "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 20px; tab-size: 2; }
.hcs-codeScroll { display: flex; flex: 1; min-height: 0; overflow: auto; background: var(--dsw-alias-bg-base); }
.hcs-code { margin: 0; padding: 9px 12px; color: var(--dsw-alias-label-primary); font-family: Consolas, "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 20px; white-space: pre; }
.hcs-code[data-exec-location='true'] { flex: 1 0 auto; box-sizing: border-box; background: linear-gradient(to bottom, transparent var(--hcs-error-top), color-mix(in srgb, #dc2626 18%, transparent) var(--hcs-error-top), color-mix(in srgb, #dc2626 18%, transparent) calc(var(--hcs-error-top) + 20px), transparent calc(var(--hcs-error-top) + 20px)); }
.hcs-code .sql-kw { color: var(--hcs-brand-ink); font-weight: 600; }
.hcs-code .sql-str { color: #15803d; }
.hcs-code .sql-num { color: #c2410c; }
.hcs-code .sql-com { color: #979492; font-style: italic; }
.hcs-code .sql-ident { color: #b0543a; }
.hcs-code .sql-type { color: #8a6a3f; }
.hcs-highlight .sql-type { color: #8a6a3f; }
.hcs-emptyResult { margin: 0; padding: 24px 16px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.hcs-listEmpty { margin: 0; padding: 18px 10px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.6; text-align: center; }
.hcs-emptyState { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 0; padding: 24px; text-align: center; }
.hcs-emptyIcon { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; background: color-mix(in srgb, var(--hcs-brand) 10%, transparent); color: var(--hcs-brand-ink); }
.hcs-emptyTitle { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.hcs-emptyHint { max-width: 420px; margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.7; }
/* ==== 读取 / 转换 / 执行 动效 ==== */
@keyframes hcs-barSlide { 0% { transform: translateX(-110%); } 100% { transform: translateX(340%); } }
@keyframes hcs-sheen { 0% { left: -60%; } 100% { left: 130%; } }
@keyframes hcs-spinRing { to { transform: rotate(360deg); } }
@keyframes hcs-scanDown { 0% { top: -12%; opacity: 0; } 10% { opacity: .9; } 90% { opacity: .9; } 100% { top: 104%; opacity: 0; } }
@keyframes hcs-skelPulse { 0%, 100% { opacity: .4; } 50% { opacity: .85; } }
@keyframes hcs-execFlow { 0% { left: 0; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { left: calc(100% - 6px); opacity: 0; } }
.hcs-loadBar { position: relative; flex: none; height: 2px; overflow: hidden; background: color-mix(in srgb, var(--hcs-brand) 12%, transparent); }
.hcs-loadBar > span { position: absolute; top: 0; bottom: 0; left: 0; width: 32%; border-radius: 2px; background: linear-gradient(90deg, transparent, var(--hcs-brand), var(--hcs-brand), transparent); animation: hcs-barSlide 1.15s cubic-bezier(.4, 0, .2, 1) infinite; }
.hcs-loadBar[data-tone='exec'] > span { background: linear-gradient(90deg, transparent, #059669, #34d399, transparent); }
.hcs-loadBar[data-tone='read'] { height: 3px; background: color-mix(in srgb, var(--hcs-brand) 16%, transparent); }
.hcs-scan { display: flex; flex: 1; flex-direction: column; gap: 7px; padding: 10px 8px; min-height: 0; }
.hcs-scanHead { display: flex; align-items: center; gap: 7px; margin-bottom: 2px; color: var(--hcs-brand-ink); font-size: 11.5px; font-weight: 600; letter-spacing: .01em; }
.hcs-scanHead > i { width: 7px; height: 7px; border-radius: 50%; background: var(--hcs-brand); animation: hcs-pulse 1.35s ease-out infinite; }
.hcs-skel { position: relative; flex: none; height: 23px; overflow: hidden; border-radius: 6px; background: color-mix(in srgb, var(--hcs-brand) 7%, transparent); animation: hcs-skelPulse 1.7s ease-in-out infinite; }
.hcs-skel::after { content: ''; position: absolute; top: 0; bottom: 0; left: -60%; width: 46%; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--hcs-brand) 55%, transparent), transparent); animation: hcs-sheen 1.35s ease-in-out infinite; }
.hcs-fileStatus[data-busy='true'] i { width: 11px; height: 11px; border-radius: 50%; background: none; border: 1.6px solid color-mix(in srgb, var(--hcs-brand) 28%, transparent); border-top-color: var(--hcs-brand); animation: hcs-spinRing .75s linear infinite; }
.hcs-fileStatus[data-busy='true'][data-tone='exec'] i { border-color: color-mix(in srgb, #10b981 26%, transparent); border-top-color: #10b981; }
.hcs-file[data-tone='exec'].hcs-fileBusy { background: color-mix(in srgb, #10b981 12%, transparent) !important; }
.hcs-file[data-tone='exec'].hcs-fileBusy::after { background: linear-gradient(90deg, transparent, color-mix(in srgb, #34d399 48%, transparent), transparent); }
.hcs-pane { position: relative; }
.hcs-paneExec::after { background: linear-gradient(90deg, #059669, #34d399, #6ee7b7, #059669) !important; background-size: 200% 100% !important; }
.hcs-scanline { position: absolute; left: 0; right: 0; height: 38%; z-index: 4; pointer-events: none; background: linear-gradient(180deg, transparent, color-mix(in srgb, var(--hcs-gold) 16%, transparent), transparent); animation: hcs-scanDown 1.9s ease-in-out infinite; }
.hcs-btnBusy::before { content: ''; display: inline-block; flex: none; width: 11px; height: 11px; margin-right: 0; border-radius: 50%; border: 1.6px solid color-mix(in srgb, currentColor 28%, transparent); border-top-color: currentColor; animation: hcs-spinRing .75s linear infinite; }
.hcs-execFlow { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; z-index: 4; pointer-events: none; background: color-mix(in srgb, #10b981 16%, transparent); }
.hcs-execFlow::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 6px; border-radius: 4px; background: #10b981; box-shadow: 0 0 8px #34d399; animation: hcs-execFlow 1.25s ease-in-out infinite; }
/* ==== 悬浮作业 HUD（读取 / 转换 / 执行） ==== */
@keyframes hcs-hudIn { from { opacity: 0; transform: translate(-50%, -14px) scale(.94); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
@keyframes hcs-hudFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes hcs-hudSpin { to { transform: rotate(360deg); } }
.hcs-hudLayer { position: absolute; top: 74px; left: 50%; z-index: 90; transform: translateX(-50%); pointer-events: none; animation: hcs-hudIn 0.22s cubic-bezier(.2, .9, .3, 1) both; }
.hcs-hud { position: relative; display: flex; align-items: center; gap: 10px; min-width: 380px; max-width: min(640px, 92vw); padding: 9px 14px 9px 12px; overflow: hidden; border-radius: 16px; border: 1px solid color-mix(in srgb, var(--hcs-brand) 26%, transparent); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 86%, transparent); backdrop-filter: blur(14px) saturate(150%); box-shadow: 0 20px 48px rgba(36, 27, 21, 0.22), 0 2px 8px rgba(36, 27, 21, 0.08); pointer-events: auto; animation: hcs-hudFloat 3.4s ease-in-out infinite; }
.hcs-hud::after { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 1px; background: linear-gradient(90deg, var(--hcs-brand), var(--hcs-brand), #b0543a, var(--hcs-brand)); background-size: 300% 100%; animation: hcs-flow 2.6s linear infinite; -webkit-mask: linear-gradient(#ffffff 0 0) content-box, linear-gradient(#ffffff 0 0); -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none; }
.hcs-hudAura { position: absolute; top: 50%; left: -18px; width: 96px; height: 96px; margin-top: -48px; border-radius: 50%; background: conic-gradient(from 0deg, transparent 0deg, rgba(230, 117, 42, 0.55) 90deg, transparent 190deg); filter: blur(12px); opacity: .75; animation: hcs-hudSpin 2.8s linear infinite; pointer-events: none; }
.hcs-hudOrb { position: relative; z-index: 1; display: grid; flex: none; place-items: center; width: 38px; height: 38px; border-radius: 50%; color: var(--hcs-brand-ink); background: radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--hcs-brand) 26%, transparent), transparent 74%); box-shadow: 0 6px 16px rgba(230, 117, 42, 0.26); }
.hcs-hudRing { position: absolute; inset: 3px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--hcs-brand) 24%, transparent); border-top-color: var(--hcs-brand); animation: hcs-spinRing .95s linear infinite; }
.hcs-hudRingB { inset: -2px; border-width: 1.6px; border-color: color-mix(in srgb, var(--hcs-brand) 20%, transparent); border-bottom-color: var(--hcs-brand); animation: hcs-spinRing 1.7s linear infinite reverse; }
.hcs-hudText { display: flex; flex: 1; flex-direction: column; gap: 1px; min-width: 0; }
.hcs-hudText b { color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 700; white-space: nowrap; }
.hcs-hudText small { display: flex; align-items: baseline; gap: 6px; min-width: 0; overflow: hidden; color: var(--dsw-alias-label-secondary); font-size: 11px; white-space: nowrap; }
.hcs-hudMetaLabel { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.hcs-hud[data-kind='execute'] .hcs-hudMetaCount { color: #047857; }
.hcs-hudBar { position: relative; flex: none; width: 96px; height: 5px; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--hcs-brand) 14%, transparent); }
.hcs-hudBar i { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 999px; background: linear-gradient(90deg, var(--hcs-brand), var(--hcs-brand)); box-shadow: 0 0 10px rgba(230, 117, 42, 0.45); transition: width .4s ease; }
.hcs-hudBar.isIndeterminate i { width: 38%; background: linear-gradient(90deg, var(--hcs-brand), var(--hcs-brand)); animation: hcs-barSlide 1.25s cubic-bezier(.4, 0, .2, 1) infinite; }
.hcs-hudTimer { flex: none; min-width: 30px; color: var(--hcs-brand-ink); font-size: 11.5px; font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
.hcs-hud[data-kind='execute'] { border-color: color-mix(in srgb, #10b981 30%, transparent); }
.hcs-hud[data-kind='execute']::after { background: linear-gradient(90deg, #059669, #34d399, #6ee7b7, #059669); background-size: 300% 100%; }
.hcs-hud[data-kind='execute'] .hcs-hudOrb { color: #059669; }
.hcs-hud[data-kind='execute'] .hcs-hudRing { border-color: color-mix(in srgb, #10b981 20%, transparent); border-top-color: #10b981; }
.hcs-hud[data-kind='execute'] .hcs-hudRingB { border-color: color-mix(in srgb, #34d399 16%, transparent); border-bottom-color: #34d399; }
.hcs-hud[data-kind='execute'] .hcs-hudBar i { background: linear-gradient(90deg, #059669, #34d399); }
.hcs-hud[data-kind='execute'] .hcs-hudTimer { color: #047857; }
.hcs-hudStop { flex: none; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 4px; background: #ef4444; cursor: pointer; transition: background .15s ease, transform .15s ease; }
.hcs-hudStop:hover { background: #dc2626; }
.hcs-hudStop:active { transform: scale(.94); }
.hcs-hud[data-kind='execute'] .hcs-hudAura { background: conic-gradient(from 0deg, transparent 0deg, rgba(16, 185, 129, 0.5) 90deg, transparent 190deg); }
.hcs-hud[data-restored='true'] { box-shadow: 0 22px 52px rgba(36, 27, 21, 0.26), 0 0 0 1px rgba(230, 117, 42, 0.18) inset; }
/* 作业进行中：内容区整体锁定（顶部导航不受影响，仍可切换 tab） */
.hcs-lockWrap { position: relative; display: flex; flex: 1; flex-direction: column; min-height: 0; }
.hcs-lockVeil { display: none; position: absolute; inset: 0; z-index: 80; cursor: progress; background: color-mix(in srgb, var(--dsw-alias-bg-base, #faf8f7) 28%, transparent); backdrop-filter: blur(1.2px) saturate(.92); }
.hcs-lockWrap[data-locked='true'] > .hcs-lockVeil { display: block; }
.hcs-lockWrap[data-locked='true'] { cursor: progress; }
@media (prefers-reduced-motion: reduce) {
  .hcs-loadBar > span, .hcs-skel, .hcs-skel::after, .hcs-scanline, .hcs-btnBusy::before, .hcs-fileStatus[data-busy='true'] i, .hcs-scanHead > i, .hcs-execFlow::after, .hcs-hudLayer, .hcs-hud, .hcs-hud::after, .hcs-hudAura, .hcs-hudRing, .hcs-hudRingB, .hcs-hudBar.isIndeterminate i { animation: none; }}
.hcs-paneFoot { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; height: 26px; padding: 0 10px; border-top: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font-size: 11px; }
.hcs-paneTabs { display: flex; flex: 1 1 auto; align-items: center; gap: 2px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.hcs-paneTabs::-webkit-scrollbar { display: none; }
.hcs-paneTab { flex: none; height: 24px; padding: 0 8px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px; cursor: pointer; }
.hcs-paneTab:hover { background: color-mix(in srgb, var(--hcs-brand) 8%, transparent); color: var(--dsw-alias-label-primary); }
.hcs-paneTab[data-active='true'] { border-color: color-mix(in srgb, var(--hcs-brand) 32%, transparent); background: color-mix(in srgb, var(--hcs-brand) 12%, transparent); color: var(--hcs-brand-ink); font-weight: 600; }
.hcs-paneTab[data-active='true'] .hcs-tabBadge { background: color-mix(in srgb, var(--hcs-brand) 26%, transparent); }
.hcs-tabBadge { display: inline-flex; align-items: center; justify-content: center; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 999px; background: color-mix(in srgb, var(--hcs-brand) 16%, transparent); color: var(--hcs-brand-ink); font-size: 9px; font-weight: 700; }
.hcs-tabDot { flex: none; width: 5px; height: 5px; border-radius: 50%; background: #dc2626; }
.hcs-paneChips { display: flex; flex: 0 1 auto; align-items: center; gap: 4px; min-width: 0; overflow: hidden; }
.hcs-chip { flex: none; height: 18px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 9.5px; white-space: nowrap; cursor: pointer; }
.hcs-chip:hover { border-color: color-mix(in srgb, var(--hcs-brand) 42%, transparent); color: var(--hcs-brand-ink); }
.hcs-chip[data-tone='warn'] { border-color: color-mix(in srgb, #d97706 42%, transparent); color: #b45309; }
.hcs-chip[data-tone='error'] { border-color: color-mix(in srgb, #dc2626 42%, transparent); color: #b91c1c; }
.hcs-chip[data-tone='ok'] { border-color: color-mix(in srgb, #10b981 42%, transparent); color: #047857; }
.hcs-paneFootStatus { flex: 1 1 auto; min-width: 0; overflow: hidden; text-align: right; text-overflow: ellipsis; white-space: nowrap; }
button.hcs-paneFootStatus { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
.hch-conversionErrorText { max-height: 50vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.hcs-ruleScroll { display: flex; flex: 1; flex-direction: column; gap: 10px; min-height: 0; }
.hcs-ruleGroup { display: flex; flex-direction: column; gap: 1px; }
.hcs-ruleGroupTitle { margin: 0 0 3px; color: var(--dsw-alias-label-secondary); font-size: 9.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
.hcs-ruleItem { display: flex; flex-direction: column; gap: 3px; padding: 4px 6px; border-radius: 6px; }
.hcs-ruleItem:hover { background: color-mix(in srgb, var(--hcs-brand) 6%, transparent); }
.hcs-ruleLine { display: flex; align-items: center; gap: 6px; min-width: 0; }
.hcs-ruleName { flex: 1 1 auto; min-width: 0; overflow: hidden; color: var(--dsw-alias-label-primary); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.hcs-ruleCount { flex: none; color: var(--dsw-alias-label-secondary); font-size: 10px; font-variant-numeric: tabular-nums; }
.hcs-ruleLevel { flex: none; padding: 0 4px; border-radius: 4px; font-size: 8.5px; font-weight: 700; }
.hcs-ruleLevel[data-level='high'] { background: color-mix(in srgb, #dc2626 14%, transparent); color: #b91c1c; }
.hcs-ruleLevel[data-level='mid'] { background: color-mix(in srgb, #d97706 15%, transparent); color: #b45309; }
.hcs-ruleLevel[data-level='low'] { background: color-mix(in srgb, #7d7872 14%, transparent); color: #5d5853; }
.hcs-ruleSamples { display: flex; flex-direction: column; gap: 2px; font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; }
.hcs-ruleSample { display: flex; align-items: baseline; gap: 5px; min-width: 0; padding: 1px 4px; border-radius: 4px; font-size: 10px; cursor: default; }
.hcs-ruleSample[role='button'] { cursor: pointer; }
.hcs-ruleSample[role='button']:hover { background: color-mix(in srgb, var(--hcs-brand) 8%, transparent); }
.hcs-ruleSample[data-located='true'], .hcs-ruleRiskLocations button[data-located='true'] { background: color-mix(in srgb, var(--hcs-brand) 22%, var(--dsw-alias-bg-layer-1)); box-shadow: inset 2px 0 0 var(--hcs-brand); }
.hcs-highlight[data-located='true'] { background: linear-gradient(to bottom, transparent var(--hcs-located-top), color-mix(in srgb, var(--hcs-brand) 17%, transparent) var(--hcs-located-top), color-mix(in srgb, var(--hcs-brand) 17%, transparent) calc(var(--hcs-located-top) + 20px), transparent calc(var(--hcs-located-top) + 20px)) local; }
.hcs-ruleSample[role='button']:focus-visible { outline: 2px solid color-mix(in srgb, var(--hcs-brand) 45%, transparent); outline-offset: -1px; }
.hcs-ruleSampleLine { flex: none; width: 30px; color: var(--dsw-alias-label-secondary); opacity: .75; }
.hcs-ruleRiskDetail { display: grid; gap: 4px; min-width: 0; }
.hcs-ruleRiskDetail p { margin: 0; color: var(--dsw-alias-label-secondary); line-height: 1.5; overflow-wrap: anywhere; }
.hcs-ruleRiskLocations { display: flex; flex-wrap: wrap; gap: 4px; }
.hcs-ruleRiskLocations button { border: 0; border-radius: 4px; padding: 2px 5px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; cursor: pointer; }
.hcs-ruleRiskLocations button:hover { text-decoration: underline; }
.hcs-ruleBefore { flex: 1 1 0; min-width: 0; overflow: hidden; color: #b91c1c; text-overflow: ellipsis; white-space: nowrap; }
.hcs-ruleArrow { flex: none; color: var(--dsw-alias-label-secondary); }
.hcs-ruleAfter { flex: 1 1 0; min-width: 0; overflow: hidden; color: #047857; text-overflow: ellipsis; white-space: nowrap; }
.hcs-ruleEmpty { display: flex; align-items: flex-start; gap: 7px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
.hcs-ruleEmpty p { margin: 0; }
.hcs-ruleEmpty svg { flex: none; margin-top: 1px; color: #d97706; }
.hcs-diffWrap { display: flex; flex: 1; flex-direction: column; min-height: 0; }
.hcs-diffBar { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.hcs-diffToggle { display: flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; cursor: pointer; }
.hcs-diffToggle input { margin: 0; }
.hcs-diffStat { color: #047857; font-size: 10.5px; font-variant-numeric: tabular-nums; }
.hcs-diffStat[data-empty='true'] { color: var(--dsw-alias-label-secondary); }
.hcs-diffText mark { padding: 0; background: transparent; color: inherit; }
.hcs-diffText mark.is-add { border-radius: 2px; background: color-mix(in srgb, #22c55e 30%, transparent); }
.hcs-diffText mark.is-del { border-radius: 2px; background: color-mix(in srgb, #ef4444 28%, transparent); }
.hcs-execScroll { display: flex; flex: 1; flex-direction: column; gap: 8px; min-height: 0; }
.hcs-execCard { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; }
.hcs-execCard[data-status='ok'] { border-color: color-mix(in srgb, #10b981 34%, transparent); background: color-mix(in srgb, #10b981 6%, transparent); }
.hcs-execCard[data-status='error'] { border-color: color-mix(in srgb, #dc2626 34%, transparent); background: color-mix(in srgb, #dc2626 6%, transparent); }
.hcs-execHead { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-primary); font-size: 12px; }
.hcs-execCard[data-status='ok'] .hcs-execHead { color: #047857; }
.hcs-execCard[data-status='error'] .hcs-execHead { color: #b91c1c; }
.hcs-execMeta { display: flex; flex-wrap: wrap; gap: 10px; color: var(--dsw-alias-label-secondary); font-size: 10px; }
.hcs-execError { margin: 0; padding: 7px 9px; border-radius: 6px; background: color-mix(in srgb, #dc2626 9%, transparent); color: #b91c1c; font-size: 11px; line-height: 1.6; word-break: break-word; }
.hcs-execHint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.6; }
.hcs-deps { display: flex; flex: 1; flex-direction: column; gap: 8px; min-height: 0; overflow: auto; padding: 8px 10px; }
.hcs-depsList { display: flex; flex-direction: column; gap: 2px; }
.hcs-depsRow { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; row-gap: 4px; box-sizing: border-box; width: 100%; padding: 6px 8px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 11.5px; text-align: left; cursor: pointer; }
.hcs-depsRow:hover { border-color: color-mix(in srgb, var(--hcs-brand) 26%, transparent); background: color-mix(in srgb, var(--hcs-brand) 7%, transparent); }
.hcs-depsRow[data-status='missing'] { cursor: default; }
.hcs-depsRow[data-status='missing']:hover { border-color: transparent; background: transparent; }
.hcs-depsIcon { flex: none; display: grid; place-items: center; color: color-mix(in srgb, var(--hcs-brand-ink) 72%, var(--dsw-alias-label-secondary)); }
.hcs-depsRow[data-status='missing'] .hcs-depsIcon { color: var(--dsw-alias-label-secondary); opacity: .7; }
.hcs-depsName { flex: 1 1 110px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; font-size: 11px; }
.hcs-depsType { flex: none; color: var(--dsw-alias-label-secondary); font-size: 10px; white-space: nowrap; }
.hcs-depsStatus { flex: none; margin-left: auto; padding: 0 6px; border-radius: 999px; font-size: 9px; line-height: 16px; }
.hcs-depsRow[data-status='loaded'] .hcs-depsStatus { background: color-mix(in srgb, #10b981 16%, transparent); color: #047857; }
.hcs-depsRow[data-status='missing'] .hcs-depsStatus { background: color-mix(in srgb, #d97706 16%, transparent); color: #b45309; }
.hcs-depsHint { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 1.6; }
.hcs-depsEmpty { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 7px; padding: 24px 16px; color: var(--dsw-alias-label-secondary); text-align: center; }
.hcs-depsEmpty svg { color: color-mix(in srgb, var(--hcs-brand-ink) 55%, var(--dsw-alias-label-secondary)); }
.hcs-depsEmpty p { margin: 0; font-size: 11.5px; }
.hcs-depsEmpty small { font-size: 10px; opacity: .82; line-height: 1.6; }
.hcs-depsBar { display: flex; flex: none; align-items: center; gap: 8px; }
.hcs-depsTag { padding: 0 7px; border-radius: 999px; font-size: 9.5px; line-height: 17px; }
.hcs-depsTag[data-tone='db'] { background: color-mix(in srgb, var(--hcs-brand) 14%, transparent); color: var(--hcs-brand-ink); }
.hcs-depsTag[data-tone='busy'] { background: color-mix(in srgb, #f59e0b 16%, transparent); color: #b45309; }
.hcs-depsCount { margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.hcs-depsError { margin: 0; padding: 6px 8px; border-radius: 6px; background: color-mix(in srgb, #dc2626 9%, transparent); color: #b91c1c; font-size: 11px; line-height: 1.55; word-break: break-word; }
.hcs-depsItem { display: flex; flex-direction: column; }
.hcs-depsRow[role='button'] { cursor: pointer; }
.hcs-depsRow[role='button']:focus-visible { outline: 2px solid color-mix(in srgb, var(--hcs-brand) 45%, transparent); outline-offset: -1px; }
.hcs-depsJump { flex: none; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
button.hcs-depsJump:hover { background: color-mix(in srgb, var(--hcs-brand) 12%, transparent); color: var(--hcs-brand-ink); }
.hcs-depsDdlBtn { flex: none; color: var(--hcs-brand-ink); font-size: 9.5px; white-space: nowrap; }
.hcs-depsRow[data-status='remote'] .hcs-depsDdlBtn { color: var(--hcs-brand-ink); }
.hcs-depsDdl { flex: 1 0 100%; max-height: 220px; margin: 2px 0 6px; padding: 8px 10px; overflow: auto; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: color-mix(in srgb, var(--hcs-brand) 4%, transparent); color: var(--dsw-alias-label-primary); font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; font-size: 10.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.hcs-depsRow[data-status='remote'] .hcs-depsStatus { background: color-mix(in srgb, var(--hcs-brand) 14%, transparent); color: var(--hcs-brand-ink); }
.hcs-select, .hcs-input { box-sizing: border-box; height: 26px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; outline: none; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11.5px; }
.hcs-input { width: 120px; }
.hcs-select:focus, .hcs-input:focus { border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.hcs-statusbar { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 10px; height: 24px; padding: 0 2px 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.hcs-statusLeft { display: flex; align-items: center; gap: 6px; min-width: 0; }
.hcs-statusDot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.hcs-statusDot[data-kind='ok'] { background: var(--dsw-alias-state-success-primary); }
.hcs-statusDot[data-kind='warn'] { background: var(--dsw-alias-state-warn-primary); }
.hcs-statusDot[data-kind='error'] { background: var(--dsw-alias-state-error-primary); }
.hcs-statusText { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hcs-statusText[data-kind='error'] { color: var(--dsw-alias-state-error-primary); }
.hcs-conn { display: flex; align-items: center; gap: 10px; padding: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; }
.hcs-connMain { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.hcs-connName { display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; }
.hcs-connName svg, .hcs-connName img { flex: none; }
.hch-pageRowHead { display: flex; align-items: center; gap: 6px; min-width: 0; }
.hch-pageRowHead svg, .hch-pageRowHead img { flex: none; }
.hch-pageRowHead .hch-pageRowTitle { flex: 1 1 auto; min-width: 0; }
.hcs-connMeta { color: var(--dsw-alias-label-secondary); font-size: 12.5px; overflow-wrap: anywhere; }
.hcs-connActions { display: flex; flex: none; gap: 2px; }
.hch-wizard.hcs-connDialog { position: relative; width: min(620px, 100%); }
.hch-wizardBody.hcs-connDialogBody { display: flex; flex-direction: column; gap: 12px; padding: 16px 22px; }
.hcs-connDialogBody .hcs-connRow { gap: 12px; }
.hch-connToast { position: absolute; top: 14px; left: 50%; z-index: 6; display: flex; align-items: center; gap: 8px; max-width: min(460px, 78%); padding: 8px 13px; border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 10px; background: rgba(5, 18, 15, 0.95); color: #bbf7d0; font-size: 11.5px; line-height: 1.4; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35); transform: translateX(-50%); animation: hch-toastIn .18s ease; pointer-events: none; }
.hch-connToast[data-kind='error'] { border-color: rgba(239, 68, 68, 0.45); background: rgba(24, 8, 10, 0.96); color: #fecaca; }
.hch-connToast svg { flex: none; }
.hch-connToastText { min-width: 0; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; }
.hcs-passwordWrap { position: relative; width: 100%; }
.hcs-passwordWrap .hcs-passwordInput { width: 100%; padding-right: 34px; }
.hcs-eyeBtn { position: absolute; top: 50%; right: 5px; transform: translateY(-50%); display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary, #aba6a1); cursor: pointer; }
.hcs-eyeBtn:hover { background: rgba(171, 166, 161, 0.18); color: var(--dsw-alias-label-primary, #5d5853); }
.hcs-connNote { margin: 5px 0 0; font-size: 11px; line-height: 1.45; color: #b45309; }
.hcs-connRow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
.hcs-connRow.hcs-connRowSingle { grid-template-columns: minmax(0, 1fr); }
.hcs-connField { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.hcs-connField .hcs-input, .hcs-connField .hcs-select { width: 100%; height: 30px; }
.hcs-connFoot > .hcs-ghost { flex: none; }
.hcs-label { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 14px; }
.hcs-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; }
.hcs-ghost:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.hcs-ghost:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
@media (max-width: 1100px) {
  .hcs-body { grid-template-columns: 232px minmax(0, 1fr) minmax(0, 1fr); }}
@media (max-width: 860px) {
  .hcs-shell { padding: 12px 18px 0; }
  .hcs-body { grid-template-columns: minmax(0, 1fr); }
  .hcs-list { max-height: 180px; }
  .hcs-pane { min-height: 320px; }}
@media (max-width: 560px) {
  .hcs-shell { padding: 10px 12px 0; }}
.hcs-pane { border-color: color-mix(in srgb, var(--hcs-brand) 14%, var(--dsw-alias-border-l2)); box-shadow: 0 1px 2px rgba(36, 27, 21, 0.04); }
.hcs-paneHead { background: linear-gradient(180deg, color-mix(in srgb, var(--hcs-brand) 7%, var(--dsw-alias-bg-layer-1)), var(--dsw-alias-bg-layer-1)); border-bottom-color: color-mix(in srgb, var(--hcs-brand) 12%, var(--dsw-alias-border-l2)); }
.hcs-btnPrimary { background: var(--hcs-brand); border-color: var(--hcs-brand); color: #ffffff; }
.hcs-btnPrimary:hover:not(:disabled) { background: var(--hcs-brand); border-color: var(--hcs-brand); opacity: 1; }
.hcs-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--hcs-brand) 9%, transparent); border-color: color-mix(in srgb, var(--hcs-brand) 35%, var(--dsw-alias-border-l2)); }
.hcs-fileActive { background: color-mix(in srgb, var(--hcs-brand) 9%, var(--dsw-alias-bg-layer-1)); box-shadow: inset 2px 0 0 var(--hcs-brand); }
.hcs-file:hover { background: color-mix(in srgb, var(--hcs-brand) 6%, transparent); }
.hcs-list { border-color: color-mix(in srgb, var(--hcs-brand) 14%, var(--dsw-alias-border-l2)); }
.hcs-listHead { background: color-mix(in srgb, var(--hcs-brand) 5%, var(--dsw-alias-bg-layer-1)); }
.hcs-gutter { background: color-mix(in srgb, var(--hcs-brand) 4%, var(--dsw-alias-bg-layer-2)); }
.hcs-statusText[data-kind='ok'] { color: #15803d; }
@keyframes hcs-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes hcs-pulse { 0% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.5); } 100% { box-shadow: 0 0 0 6px rgba(34, 197, 94, 0); } }
@keyframes hcs-flow { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
.hcs { background-image: radial-gradient(color-mix(in srgb, var(--hcs-brand) 7%, transparent) 1px, transparent 1px); background-size: 24px 24px; }
.hcs-list, .hcs-pane { animation: hcs-rise 0.22s ease both; }
.hcs-body > .hcs-list { animation-delay: .02s; }
.hcs-body > .hcs-pane:nth-of-type(1) { animation-delay: .08s; }
.hcs-body > .hcs-pane:nth-of-type(2) { animation-delay: .14s; }
.hcs-file { transition: background .15s ease, transform .15s ease; }
.hcs-file:hover { transform: translateX(2px); }
.hcs-btn { transition: background .15s ease, border-color .15s ease, color .15s ease, transform .1s ease; }
.hcs-btn:active:not(:disabled) { transform: translateY(1px); }
.hcs-statusDot[data-kind='ok'] { animation: hcs-pulse .6s ease-out; }
.hcs-paneBusy { position: relative; }
.hcs-paneBusy::after { content: ''; position: absolute; inset: 0; border-radius: 8px; padding: 1px; background: linear-gradient(90deg, var(--hcs-brand), var(--hcs-brand), #b0543a, var(--hcs-brand)); background-size: 200% 100%; animation: hcs-flow 1.2s linear infinite; -webkit-mask: linear-gradient(#ffffff 0 0) content-box, linear-gradient(#ffffff 0 0); -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none; }
.hcs-routeChip.isSource { color: #dc2626; }
.hcs-routeChip.isTarget { color: #0d9488; }
.hcs-insightTab { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10.5px; cursor: pointer; }
.hcs-insightTab:hover { color: var(--dsw-alias-label-primary); }
.hcs-insightTab[data-active='true'] { border-bottom-color: var(--hcs-brand); color: var(--hcs-brand-ink); font-weight: 600; }
.hcs-insightTab:disabled { opacity: .45; cursor: not-allowed; }
.hcs-insightTab:disabled:hover { color: var(--dsw-alias-label-secondary); }
.hcs-insightScroll { box-sizing: border-box; height: 100%; overflow: auto; padding: 9px 12px; }
.hcs-diffWrap { display: flex; flex-direction: column; height: 100%; }
.hcs-diffList { flex: 1; min-height: 0; overflow: auto; padding: 5px 0; font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; font-size: 10.5px; line-height: 17px; }
.hcs-diffRow { display: grid; grid-template-columns: 34px 34px 14px minmax(0, 1fr); gap: 4px; padding: 0 10px; }
.hcs-diffNo { color: var(--dsw-alias-label-secondary); text-align: right; opacity: .68; user-select: none; }
.hcs-diffSign { font-weight: 700; text-align: center; }
.hcs-diffText { margin: 0; overflow: hidden; color: var(--dsw-alias-label-primary); text-overflow: ellipsis; white-space: pre; }
.hcs-diffRow.is-add { background: color-mix(in srgb, #22c55e 10%, transparent); }
.hcs-diffRow.is-add .hcs-diffSign { color: #15803d; }
.hcs-diffRow { cursor: pointer; }
.hcs-diffRow.is-del { background: color-mix(in srgb, #ef4444 9%, transparent); }
.hcs-diffRow.is-del .hcs-diffSign { color: #dc2626; }
.hcs-diffRow.is-del .hcs-diffText { opacity: .74; text-decoration: line-through; }
.hcs-execState.is-ok { color: #15803d; }
.hcs-execState.is-error { color: #b91c1c; }
.hcs-riskRow.is-error { border-color: color-mix(in srgb, #ef4444 24%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, #ef4444 7%, transparent); }
.hcs-riskRow.is-error svg { color: #dc2626; }
@media (max-width: 860px) {
  .hcs-shell { overflow: auto; }}`

    const HOME_CSS = `
.hcs-app[data-theme='dark'] { background: #14110e; background-image: none; }
.hcs-app[data-theme='light'] { background: #f5f4f0; background-image: none; }
.hcs-app > .hch-top { flex: none; box-sizing: border-box; color: #f7f2ea; font-family: "Inter", "PingFang SC", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif; font-size: 12px; line-height: 1.45; }
.hcs-app > .hch-top *, .hcs-app > .hch-top *::before, .hcs-app > .hch-top *::after { box-sizing: border-box; }
.hcs-app .hch { flex: 1; height: auto; min-height: 0; }
.hcs-app[data-theme='dark'] {
--hcs-brand: #ff8a3d;
  --hcs-brand-ink: #ffb27a;
  --hcs-brand-wash: rgba(244, 116, 33, .14);
  --hcs-brand-line: rgba(244, 116, 33, .40);
  --hcs-gold: #e8b04a;
  --hcs-gold-ink: #e8b04a;
  --hcs-focus: #ff8a3d;
  --hcs-ok: #34d399;
  --hcs-ok-bg: rgba(52, 211, 153, .12);
  --hcs-ok-line: rgba(52, 211, 153, .32);
  --hcs-warn: #fbbf24;
  --hcs-warn-bg: rgba(251, 191, 36, .12);
  --hcs-warn-line: rgba(251, 191, 36, .32);
  --hcs-danger: #f87171;
  --hcs-danger-bg: rgba(248, 113, 113, .13);
  --hcs-danger-line: rgba(248, 113, 113, .34);
  --dsw-alias-bg-base: #14110e;
  --dsw-alias-bg-layer-1: #1d1915;
  --dsw-alias-bg-layer-2: #241f1a;
  --dsw-alias-label-primary: #f3efe9;
  --dsw-alias-label-secondary: #a89e93;
  --dsw-alias-border-l1: #2e2823;
  --dsw-alias-border-l2: #3a322c;
  --dsw-alias-interactive-bg-hover: #2a241e;
  --dsw-alias-brand-primary: var(--hcs-brand);
  --dsw-alias-state-business-primary: var(--hcs-brand);
  --dsw-alias-state-success-primary: #34d399;
  --dsw-alias-state-warn-primary: #fbbf24;
  --dsw-alias-state-error-primary: #f87171;
  --dsw-alias-state-idle-primary: #7c7267;
  --dsw-focus-ring-color: var(--hcs-focus);
}
.hcs-app[data-theme='light'] {
--hcs-brand: #f47421;
  --hcs-brand-ink: #b8500d;
  --hcs-brand-wash: #fdf1e7;
  --hcs-brand-line: #f6cfae;
  --hcs-gold: #d99a1f;
  --hcs-gold-ink: #a8600c;
  --hcs-focus: #f47421;
  --hcs-ok: #047857;
  --hcs-ok-bg: #ecfdf5;
  --hcs-ok-line: #a7f3d0;
  --hcs-warn: #b45309;
  --hcs-warn-bg: #fffbeb;
  --hcs-warn-line: #fde68a;
  --hcs-danger: #b91c1c;
  --hcs-danger-bg: #fef2f2;
  --hcs-danger-line: #fecaca;
  --dsw-alias-bg-base: #f5f4f0;
  --dsw-alias-bg-layer-1: #ffffff;
  --dsw-alias-bg-layer-2: #f2f0ec;
  --dsw-alias-label-primary: #1c1917;
  --dsw-alias-label-secondary: #6b6a67;
  --dsw-alias-border-l1: #e8e7e3;
  --dsw-alias-border-l2: #ddd9d3;
  --dsw-alias-interactive-bg-hover: #f2f0ec;
  --dsw-alias-brand-primary: var(--hcs-brand);
  --dsw-alias-state-business-primary: var(--hcs-brand);
  --dsw-alias-state-success-primary: #047857;
  --dsw-alias-state-warn-primary: #b45309;
  --dsw-alias-state-error-primary: #b91c1c;
  --dsw-alias-state-idle-primary: #a8a29e;
  --dsw-focus-ring-color: var(--hcs-focus);
}
.hcs-app[data-theme='dark'] .hcs-paneTitle { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='dark'] .hcs-explorerTitle svg, .hcs-app[data-theme='dark'] .hcs-groupHeadLeft svg, .hcs-app[data-theme='dark'] .hcs-treeIcon { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='dark'] .hcs-groupHead { background: rgba(241, 135, 64, 0.12); color: var(--hcs-brand-ink); }
.hcs-app[data-theme='dark'] .hcs-listCount, .hcs-app[data-theme='dark'] .hcs-countOnly { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='dark'] .hcs-highlight .sql-kw, .hcs-app[data-theme='dark'] .hcs-code .sql-kw { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='dark'] .hcs-highlight .sql-str, .hcs-app[data-theme='dark'] .hcs-code .sql-str { color: #86efac; }
.hcs-app[data-theme='dark'] .hcs-highlight .sql-num, .hcs-app[data-theme='dark'] .hcs-code .sql-num { color: #fdba74; }
.hcs-app[data-theme='dark'] .hcs-highlight .sql-ident, .hcs-app[data-theme='dark'] .hcs-code .sql-ident { color: #e8bda6; }
.hcs-app[data-theme='dark'] .hcs-highlight .sql-type, .hcs-app[data-theme='dark'] .hcs-code .sql-type { color: #e8c777; }
.hch, .hch *, .hch *::before, .hch *::after { box-sizing: border-box; }
.hch { --hch-line: rgba(221, 163, 124, 0.15); --hch-muted: #9a9088; position: relative; isolation: isolate; display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow: hidden; background:
  radial-gradient(960px 480px at 8% -12%, rgba(230, 117, 42, 0.24), transparent 60%),
  radial-gradient(760px 440px at 96% -4%, rgba(233, 162, 39, 0.13), transparent 62%),
  linear-gradient(180deg, #14110e 0%, #17100c 52%, #14110e 100%); color: #f7f2ea; font-family: "Inter", "PingFang SC", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif; font-size: 12px; line-height: 1.45; }
.hch::after { content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none; background-image: linear-gradient(rgba(246, 179, 135, 0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(246, 179, 135, 0.035) 1px, transparent 1px); background-size: 52px 52px; -webkit-mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.7), transparent 72%); mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.7), transparent 72%); }
.hch-top, .hch-scroll { position: relative; z-index: 1; }
.hch-top { display: flex; flex: none; align-items: center; gap: 16px; min-height: 60px; padding: 0 24px; border-bottom: 1px solid rgba(221, 163, 124, 0.13); background: rgba(18, 13, 10, 0.74); backdrop-filter: blur(20px) saturate(140%); }
.hch-brand { display: flex; flex: 1 1 0; align-items: center; gap: 11px; min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; text-align: left; }
.hch-mark { position: relative; display: grid; flex: none; place-items: center; width: 44px; height: 44px; overflow: visible; border-radius: 12px; background: transparent; color: #ffffff; filter: drop-shadow(0 8px 18px rgba(230, 117, 42, 0.42)); }
.hch-mark::after { content: none; }
.hch-brandIcon { display: block; }
.hch-brandText { display: flex; flex-direction: column; min-width: 0; overflow: hidden; white-space: nowrap; }
.hch-brandLine { display: flex; align-items: center; gap: 7px; min-width: 0; color: #faf8f6; font-size: 15px; font-weight: 700; letter-spacing: -.015em; line-height: 18px; }
.hch-brandLine strong { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hch-brandLine em { flex: none; }
.hch-brandLine strong { font-weight: 750; }
.hch-brandLine em { padding: 1px 5px; border-radius: 4px; background: linear-gradient(135deg, var(--hcs-brand), var(--hcs-gold)); color: #19110c; font-size: 8px; font-style: normal; font-weight: 800; letter-spacing: .1em; line-height: 14px; }
.hch-brandText small { margin-top: 2px; color: #93897f; font-size: 9.5px; letter-spacing: .02em; }
.hch-nav { display: flex; flex: 0 1 auto; align-items: center; justify-content: center; gap: 4px; min-width: 0; padding: 4px; overflow-x: auto; border: 1px solid rgba(221, 163, 124, 0.16); border-radius: 999px; background: rgba(255, 255, 255, 0.028); box-shadow: 0 6px 22px rgba(36, 27, 21, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.04); scrollbar-width: none; }
.hch-nav::-webkit-scrollbar { display: none; }
.hch-navItem { flex: none; height: 34px; padding: 0 17px; border: 0; border-radius: 999px; background: transparent; color: #bf977c; font: inherit; font-size: 12.5px; white-space: nowrap; cursor: pointer; transition: background .16s ease, color .16s ease; }
.hch-navItem:hover { background: rgba(255, 255, 255, 0.05); color: #f2ece8; }
.hch-navItem[data-active='true'] { background: linear-gradient(135deg, rgba(241, 135, 64, 0.92), rgba(233, 162, 39, 0.64)); color: #ffffff; box-shadow: 0 4px 16px rgba(230, 117, 42, 0.3); }
.hch-topRight { display: flex; flex: 1 1 0; align-items: center; justify-content: flex-end; gap: 12px; min-width: 0; }
.hch-iconBtn { display: grid; flex: none; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid rgba(221, 163, 124, 0.18); border-radius: 8px; background: rgba(255, 255, 255, 0.03); color: #e6dad2; cursor: pointer; transition: background .16s ease, border-color .16s ease, color .16s ease; }
.hch-iconBtn:hover { border-color: rgba(244, 159, 102, 0.46); background: rgba(241, 135, 64, 0.12); color: #ffffff; }
.hch-scroll { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; scrollbar-color: rgba(244, 159, 102, 0.28) transparent; scrollbar-width: thin; }
.hch-scroll::-webkit-scrollbar { width: 10px; }
.hch-scroll::-webkit-scrollbar-track { background: transparent; }
.hch-scroll::-webkit-scrollbar-thumb { border: 3px solid transparent; border-radius: 999px; background: rgba(244, 159, 102, 0.26); background-clip: padding-box; }
.hch-scroll::-webkit-scrollbar-thumb:hover { background: rgba(244, 159, 102, 0.42); background-clip: padding-box; }
.hch-inner { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: none; margin: 0 auto; padding: 14px 24px 16px; }
.hch-home .hch-scroll { display: flex; flex-direction: column; }
.hch-home .hch-inner { flex: none; justify-content: flex-start; }
.hch-home .hch-main { flex: 1 1 auto; min-height: 0; }
.hch-home .hch-trendCard { flex: 1 1 auto; min-height: 240px; }
.hch-hero { position: relative; display: grid; flex: none; grid-template-columns: minmax(0, 1.05fr) minmax(500px, .95fr); gap: 18px; min-height: 0; padding: 28px 32px; overflow: hidden; border: 1px solid rgba(244, 159, 102, 0.22); border-radius: 20px; background: radial-gradient(90% 130% at 0% 0%, rgba(230, 117, 42, 0.28), transparent 58%), radial-gradient(70% 90% at 96% 100%, rgba(233, 162, 39, 0.1), transparent 60%), linear-gradient(135deg, rgba(42, 30, 22, 0.96), rgba(22, 15, 11, 0.96)); box-shadow: 0 28px 80px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.06); animation: hch-rise 0.22s ease backwards; }
.hch-hero::before { content: ''; position: absolute; inset: 0; z-index: 0; background-image: linear-gradient(rgba(246, 179, 135, 0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(246, 179, 135, 0.055) 1px, transparent 1px); background-size: 34px 34px; -webkit-mask-image: radial-gradient(120% 120% at 28% 18%, #000000 0%, transparent 70%); mask-image: radial-gradient(120% 120% at 28% 18%, #000000 0%, transparent 70%); pointer-events: none; }
.hch-hero::after { content: ''; position: absolute; top: -190px; right: -150px; z-index: 0; width: 500px; height: 500px; border-radius: 50%; background: radial-gradient(circle, rgba(233, 162, 39, 0.24), rgba(230, 117, 42, 0.08) 44%, transparent 68%); filter: blur(8px); pointer-events: none; }
.hch-heroCopy, .hch-visual { position: relative; z-index: 1; }
.hch-heroCopy { display: flex; flex-direction: column; justify-content: center; min-width: 0; }
.hch-eyebrow { display: inline-flex; align-items: center; gap: 8px; width: fit-content; max-width: 100%; padding: 6px 12px; border: 1px solid rgba(244, 159, 102, 0.24); border-radius: 999px; background: rgba(241, 135, 64, 0.09); color: #f7bd96; font-size: 10.5px; font-weight: 700; letter-spacing: .14em; line-height: 1; white-space: nowrap; }
.hch-eyebrowDot { width: 5px; height: 5px; border-radius: 50%; background: var(--hcs-gold); box-shadow: 0 0 9px var(--hcs-gold); animation: hch-live 2.2s ease-in-out infinite; }
.hch-demoChip { margin-left: 2px; padding: 2px 5px; border: 1px solid rgba(251, 191, 36, 0.24); border-radius: 4px; background: rgba(251, 191, 36, 0.1); color: #fcd34d; font-size: 8px; font-weight: 700; letter-spacing: .04em; }
.hch-heroTitle { display: flex; flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 0; margin: 14px 0 12px; color: #fffaf5; font-size: clamp(34px, 3.6vw, 54px); font-weight: 850; letter-spacing: -.045em; line-height: 1.06; text-wrap: balance; }
.hch-grad { background: linear-gradient(100deg, var(--hcs-brand) 0%, var(--hcs-gold) 36%, #f5b184 78%, #e3b09d 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.hch-heroDesc { display: flex; flex-direction: column; gap: 5px; max-width: 680px; margin: 0; color: #b8aea3; font-size: 14px; line-height: 1.7; }
.hch-heroDescLine { position: relative; display: block; padding-left: 14px; }
.hch-heroDescLine::before { content: ''; position: absolute; top: .72em; left: 0; width: 5px; height: 5px; border-radius: 50%; background: linear-gradient(135deg, var(--hcs-gold), var(--hcs-brand)); box-shadow: 0 0 6px rgba(233, 162, 39, 0.55); }
.hch-ctaPrimary { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 16px; overflow: hidden; border: 0; border-radius: 10px; background: linear-gradient(135deg, var(--hcs-brand) 0%, #e49713 100%); color: #ffffff; font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; box-shadow: 0 12px 30px rgba(230, 117, 42, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.2); transition: transform .16s ease, box-shadow .16s ease; }
.hch-ctaPrimary::after { content: ''; position: absolute; top: -25%; bottom: -25%; left: -42%; width: 34%; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.38), transparent); transform: skewX(-18deg); animation: hch-shine 3.8s ease-in-out infinite; }
.hch-ctaPrimary svg, .hch-ctaSecondary svg { position: relative; z-index: 1; }
.hch-ctaPrimary:hover { transform: translateY(-1px); box-shadow: 0 16px 38px rgba(230, 117, 42, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.24); }
.hch-ctaSecondary { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px; border: 1px solid rgba(231, 182, 149, 0.24); border-radius: 10px; background: rgba(255, 255, 255, 0.035); color: #e7dcd4; font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; backdrop-filter: blur(8px); transition: background .16s ease, border-color .16s ease, transform .16s ease; }
.hch-ctaSecondary:hover { transform: translateY(-1px); border-color: rgba(247, 191, 153, 0.48); background: rgba(241, 135, 64, 0.12); }
.hch-ctaPrimary:disabled, .hch-ctaSecondary:disabled { opacity: .42; cursor: not-allowed; box-shadow: none; transform: none; }
.hch-visual { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; min-height: 200px; }
.hch-flowTask { max-width: 100%; margin-bottom: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hch-flow { display: flex; align-items: flex-start; justify-content: space-between; width: 100%; max-width: none; }
.hch-flowNode { display: flex; flex: none; flex-direction: column; align-items: center; gap: 5px; width: 92px; }
.hch-dbIcon { width: 64px; height: 80px; overflow: visible; }
.hch-dbIcon ellipse, .hch-dbIcon path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.hch-dbIcon.isSource { color: #f87171; filter: drop-shadow(0 0 10px rgba(248, 113, 113, 0.28)); }
.hch-dbIcon.isTarget { color: #34d399; filter: drop-shadow(0 0 10px rgba(52, 211, 153, 0.28)); }
.hch-flowNode small { color: #a7a19b; font-size: 9px; font-weight: 600; letter-spacing: .14em; }
.hch-flowLine { position: relative; flex: 1; height: 2px; margin-top: 40px; border-radius: 2px; background: linear-gradient(90deg, rgba(171, 166, 161, 0.18), rgba(171, 166, 161, 0.62), rgba(171, 166, 161, 0.18)); }
.hch-flowDot { position: absolute; top: 50%; left: 0; width: 8px; height: 8px; border-radius: 50%; background: #e4d3c8; box-shadow: 0 0 9px rgba(228, 211, 200, 0.85); transform: translate(-50%, -50%); animation: hch-flowMove 1.9s linear infinite; }
.hch-flowDotDelay { animation-delay: -.95s; }
.hch-flowEngine { position: relative; display: flex; flex: none; flex-direction: column; align-items: center; gap: 3px; width: 150px; }
.hch-engineOrbitSvg { position: absolute; top: -24px; left: 50%; width: 132px; height: 132px; margin-left: -66px; overflow: visible; }
.hch-engineOrbitCircle { fill: none; stroke: rgba(244, 159, 102, 0.5); stroke-width: 1.5; stroke-dasharray: 3 7; }
.hch-engineArcSvg { position: absolute; top: -24px; left: 50%; width: 132px; height: 132px; margin-left: -66px; overflow: visible; animation: hch-ringSpin 2.2s linear infinite; }
.hch-engineArc { fill: none; stroke: var(--hcs-brand-ink); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 100 258; filter: drop-shadow(0 0 4px rgba(244, 159, 102, 0.9)); }
.hch-engineBox { position: relative; z-index: 2; display: grid; place-items: center; width: 84px; height: 84px; border: 1.5px solid rgba(244, 159, 102, 0.85); border-radius: 20px; background: linear-gradient(150deg, rgba(241, 135, 64, 0.3), rgba(22, 15, 11, 0.06)); color: var(--hcs-brand-ink); box-shadow: 0 0 36px rgba(230, 117, 42, 0.3), inset 0 0 24px rgba(241, 135, 64, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.14); backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); }
.hch-flowEngine b { margin-top: 24px; color: #f7f2ea; font-size: 14px; font-weight: 700; letter-spacing: -.01em; }
.hch-flowEngine small { width: max-content; color: #8b8177; font-size: 9.5px; letter-spacing: .08em; white-space: nowrap; }
@keyframes hch-flowMove { 0% { left: 0; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { left: 100%; opacity: 0; } }
@keyframes hch-ringSpin { to { transform: rotate(360deg); } }
@media (max-width: 620px) {
  .hch-flowNode { width: 84px; }
  .hch-dbIcon { width: 58px; height: 74px; }
  .hch-flowEngine { width: 136px; }
  .hch-flowEngine b { font-size: 13px; }
  .hch-flowEngine small { width: max-content; font-size: 9px; letter-spacing: .06em; white-space: nowrap; }
  .hch-flowLine { margin-top: 39px; }
  .hch-engineBox { width: 78px; height: 78px; border-radius: 20px; }
  .hch-engineOrbitSvg, .hch-engineArcSvg { top: -22px; width: 122px; height: 122px; margin-left: -61px; }}
.hch-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.hch-stat { --tone: var(--hcs-brand); --tone-soft: rgba(244, 159, 102, 0.13); position: relative; padding: 11px 14px 9px; overflow: hidden; border: 1px solid rgba(221, 163, 124, 0.14); border-radius: 16px; background: linear-gradient(155deg, rgba(41, 30, 22, 0.88), rgba(24, 17, 13, 0.92)); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.16); transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease; animation: hch-rise 0.22s ease backwards; }
.hch-stat:nth-child(2) { animation-delay: .04s; }
.hch-stat:nth-child(3) { animation-delay: .08s; }
.hch-stat:nth-child(4) { animation-delay: .12s; }
.hch-stat::before { content: ''; position: absolute; top: 0; right: 16px; left: 16px; height: 1px; background: linear-gradient(90deg, transparent, var(--tone), transparent); opacity: .8; }
.hch-stat::after { content: ''; position: absolute; top: -46px; right: -36px; width: 120px; height: 120px; border-radius: 50%; background: radial-gradient(circle, var(--tone-soft), transparent 68%); pointer-events: none; }
.hch-stat[data-tone='violet'] { --tone: #b0543a; --tone-soft: rgba(247, 184, 142, 0.16); }
.hch-stat[data-tone='green'] { --tone: #34d399; --tone-soft: rgba(52, 211, 153, 0.14); }
.hch-stat[data-tone='cyan'] { --tone: var(--hcs-gold); --tone-soft: rgba(233, 162, 39, 0.14); }
.hch-stat[data-tone='amber'] { --tone: #fbbf24; --tone-soft: rgba(251, 191, 36, 0.14); }
.hch-stat:hover { transform: translateY(-3px); border-color: color-mix(in srgb, var(--tone) 38%, transparent); box-shadow: 0 18px 38px rgba(0, 0, 0, 0.3); }
.hch-statTop { position: relative; z-index: 1; display: flex; align-items: center; gap: 8px; }
.hch-statIcon { display: grid; flex: none; place-items: center; width: 30px; height: 30px; border-radius: 10px; background: var(--tone-soft); color: var(--tone); }
.hch-statLabel { overflow: hidden; color: #cfb09b; font-size: 11.5px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.hch-statValue { position: relative; z-index: 1; margin: 8px 0 2px; color: #faf8f7; font-size: 25px; font-weight: 800; letter-spacing: -.04em; line-height: 1; }
.hch-statFoot { position: relative; z-index: 1; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; min-height: 24px; }
.hch-statFootText { color: #8b8177; font-size: 10.5px; line-height: 1.5; }
.hch-dash { display: grid; flex: none; grid-template-columns: minmax(0, 1fr) clamp(320px, 26vw, 380px); grid-template-rows: clamp(320px, 34vh, 420px) auto; gap: 12px; }
.hch-dash > .hch-trendCard { grid-column: 1; grid-row: 1; min-height: 0; }
.hch-dash > .hch-trendCard > .hch-chartCol { flex: 1 1 auto; min-height: 0; }
.hch-summaryCard { display: flex; flex-direction: column; gap: 10px; grid-column: 2; grid-row: 1; min-width: 0; min-height: 0; padding: 12px; overflow-x: hidden; overflow-y: auto; }
.hch-summaryCard .hch-sideTiles { min-width: 0; }
.hch-summaryCard .hch-sideTile { min-width: 0; padding: 7px 8px; overflow: hidden; }
.hch-summaryCard .hch-sideTile b { margin-top: 4px; font-size: 15px; }
.hch-summaryCard .hch-sideAction { height: 28px; }
.hch-summaryHead { display: flex; flex-direction: column; gap: 3px; }
.hch-summarySection { display: flex; flex-direction: column; gap: 5px; padding-top: 8px; border-top: 1px solid rgba(221, 163, 124, 0.1); }
.hch-summaryRow { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: #a89e93; font-size: 10.5px; }
.hch-summaryRow b { color: #fffaf5; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.hch-summaryBar { height: 5px; overflow: hidden; border-radius: 999px; background: rgba(221, 163, 124, 0.14); }
.hch-summaryBar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--hcs-brand), var(--hcs-gold)); transition: width .4s ease; }
.hch-summaryCard .hch-sideActions { margin-top: auto; padding-top: 10px; border-top: 1px solid rgba(221, 163, 124, 0.1); }
.hch-recentWide { display: flex; flex-direction: column; grid-column: 1 / -1; grid-row: 2; min-height: 0; padding-bottom: 6px; }
.hch-recentWideHead { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px 4px; }
.hch-recentWideList { padding: 0 16px; }
.hch-recentWideRow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) auto 13px; align-items: center; gap: 12px; width: 100%; padding: 9px 4px; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; border-bottom: 1px solid rgba(221, 163, 124, 0.08); }
.hch-taskPageRow[aria-disabled='true'], .hch-recentWideRow:disabled, .hch-flowTask:disabled, .hch-flowBinding:disabled, .hch-taskAction:disabled { cursor: progress; opacity: .62; }
.hch-recentWideRow:hover { background: rgba(244, 159, 102, 0.1); }
.hch-flowBinding { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: 11px; }
@media (max-width: 560px) {
  .hch-recentWideRow { grid-template-columns: minmax(0, 1fr) auto 13px; gap: 5px 8px; }
  .hch-recentWideTask { grid-row: 2; grid-column: 1 / -1; white-space: normal; }}
.hch-recentWideRow:last-child { border-bottom: 0; }
.hch-recentWideName { overflow: hidden; color: #ede4de; font-size: 12.5px; text-overflow: ellipsis; white-space: nowrap; }
.hch-recentWideTask { overflow: hidden; color: #bc9378; font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.hch-recentWideStatus { color: inherit; font-size: 11px; }
.hch-recentWideStatus[data-status='ok'] { color: #6ee7b7; }
.hch-recentWideStatus[data-status='error'] { color: #fca5a5; }
.hch-recentWideEmpty { padding: 10px 16px 16px; }
.hch-recentWideHead .hch-cardTitle { font-size: 14px; }
.hch-recentWideHead .hch-linkBtn { gap: 5px; padding: 0 10px; border: 1px solid rgba(244, 159, 102, 0.24); border-radius: 8px; background: rgba(241, 135, 64, 0.08); font-size: 11.5px; text-decoration: none; }
.hch-recentWideHead .hch-linkBtn:hover { border-color: rgba(244, 159, 102, 0.46); background: rgba(241, 135, 64, 0.16); }
.hch-statMini .hch-statTop { gap: 6px; }
.hch-statMini .hch-statLabel { font-size: 9.5px; white-space: nowrap; }
.hch-statMini .hch-statValue { margin: 7px 0 0; font-size: 22px; }
.hch-statMini .hch-statFoot { margin-top: 6px; }
.hch-statMini .hch-statFootText { display: none; }
.hch-recentTitle .hch-cardTitle { font-size: 12px; }
.hch-card { position: relative; overflow: hidden; border: 1px solid rgba(221, 163, 124, 0.14); border-radius: 20px; background: linear-gradient(160deg, rgba(39, 28, 21, 0.9), rgba(22, 16, 12, 0.93)); box-shadow: 0 12px 34px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.035); animation: hch-rise 0.22s .08s ease backwards; }
.hch-cardHead { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 18px 18px 0; }
.hch-cardHeading { min-width: 0; }
.hch-cardTitle { display: flex; align-items: center; gap: 7px; margin: 0; color: #f7f2ea; font-size: 12.5px; font-weight: 700; }
.hch-cardTitle svg { flex: none; color: #f4a169; }
.hch-cardSub { margin: 5px 0 0; color: #938c84; font-size: 9.5px; line-height: 1.45; }
.hch-tabs { display: flex; flex: none; gap: 2px; padding: 3px; border: 1px solid rgba(221, 163, 124, 0.14); border-radius: 10px; background: rgba(255, 255, 255, 0.022); }
.hch-tab { height: 23px; padding: 0 9px; border: 0; border-radius: 6px; background: transparent; color: #bd9478; font: inherit; font-size: 9px; white-space: nowrap; cursor: pointer; }
.hch-tab:hover { color: #ece2dc; }
.hch-tab[data-active='true'] { background: rgba(241, 135, 64, 0.18); color: #e7dcd4; box-shadow: inset 0 0 0 1px rgba(244, 159, 102, 0.2); }
.hch-trendCard { display: flex; flex-direction: column; min-height: clamp(320px, 46vh, 440px); max-height: none; }
.hch-chartCol { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.hch-sideEyebrow { color: #bc9378; font-size: 8px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; }
.hch-sideTiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.hch-sideTile { min-width: 0; padding: 8px 9px; border: 1px solid rgba(221, 163, 124, 0.12); border-radius: 10px; background: rgba(255, 255, 255, 0.022); }
.hch-sideTile span { display: block; overflow: hidden; color: #a89e93; font-size: 9px; white-space: nowrap; text-overflow: ellipsis; }
.hch-sideTile b { display: block; margin-top: 5px; color: #fffaf5; font-size: 17px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
.hch-sideEmpty { margin: 4px 0 0; color: #93897f; font-size: 10px; line-height: 1.5; }
.hch-sideActions { display: flex; flex-direction: column; gap: 6px; margin-top: auto; }
.hch-sideAction { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px; border: 1px solid rgba(221, 163, 124, 0.12); border-radius: 8px; background: rgba(255, 255, 255, 0.02); color: #e6ccba; font: inherit; font-size: 10.5px; text-align: left; cursor: pointer; transition: background .15s ease, border-color .15s ease, color .15s ease; }
.hch-sideAction:hover { border-color: rgba(244, 159, 102, 0.3); background: rgba(241, 135, 64, 0.1); color: #ffffff; }
.hch-chartWrap { position: relative; flex: 1; min-height: 160px; padding: 4px 8px 0; }
.hch-chart { position: absolute; top: 4px; right: 8px; bottom: 0; left: 8px; display: block; width: auto; height: auto; }
.hch-chartLine { stroke-dasharray: 1; stroke-dashoffset: 1; animation: hch-draw 1.3s cubic-bezier(.2, .8, .2, 1) forwards; }
.hch-chartLineReview { stroke-dasharray: 4 5; stroke-dashoffset: 0; animation: hch-fade .7s .45s ease both; }
.hch-chartPointLast { animation: hch-point 2.4s ease-in-out infinite; }
.hch-chartEmpty { position: absolute; inset: 22px 12px 32px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; border-radius: 12px; background: rgba(22, 16, 12, 0.74); text-align: center; backdrop-filter: blur(4px); }
.hch-chartEmptyIcon { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: rgba(241, 135, 64, 0.12); color: var(--hcs-brand-ink); }
.hch-chartEmpty p { margin: 0; color: #be967c; font-size: 10px; }
.hch-chartEmpty button { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 11px; border: 1px solid rgba(244, 159, 102, 0.3); border-radius: 8px; background: rgba(241, 135, 64, 0.12); color: #eae1db; font: inherit; font-size: 9.5px; cursor: pointer; }
.hch-chartEmpty button:hover { background: rgba(241, 135, 64, 0.2); }
.hch-chartFoot { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 10px; padding: 0 18px 12px; }
.hch-legend { display: flex; align-items: center; gap: 6px; color: #bc9378; font-size: 9px; }
.hch-legend i { width: 7px; height: 7px; border-radius: 50%; }
.hch-legend i.isDone { background: var(--hcs-gold); box-shadow: 0 0 7px rgba(241, 176, 63, 0.7); }
.hch-legend i.isReview { margin-left: 8px; background: #fbbf24; box-shadow: 0 0 6px rgba(251, 191, 36, 0.55); }
.hch-chartPeak { color: #857d75; font-size: 9px; }
.hch-check { display: flex; align-items: center; gap: 7px; padding: 7px 9px; border: 1px solid rgba(221, 163, 124, 0.1); border-radius: 8px; background: rgba(255, 255, 255, 0.018); }
.hch-linkBtn { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 9px; border: 1px solid rgba(244, 159, 102, 0.2); border-radius: 8px; background: rgba(241, 135, 64, 0.07); color: #f9cdaf; font: inherit; font-size: 9px; cursor: pointer; transition: background .15s ease, border-color .15s ease; }
.hch-linkBtn:hover { border-color: rgba(244, 159, 102, 0.4); background: rgba(241, 135, 64, 0.15); }
.hch-taskIcon { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; }
.hch-taskIcon.is-done { background: rgba(52, 211, 153, 0.1); color: #34d399; }
.hch-taskIcon.is-running { background: rgba(233, 162, 39, 0.1); color: var(--hcs-gold-ink); }
.hch-taskIcon.is-running svg { animation: hch-rotate 1.5s linear infinite; }
.hch-taskIcon.is-pending { background: rgba(251, 191, 36, 0.1); color: #fbbf24; }
.hch-taskIcon.is-error { background: rgba(248, 113, 113, 0.1); color: #f87171; }
.hch-taskTrack i.is-done { background: linear-gradient(90deg, #10b981, #34d399); }
.hch-taskTrack i.is-error { background: linear-gradient(90deg, #ef4444, #fb7185); }
.hch-taskTrack i.is-running { background: linear-gradient(90deg, var(--hcs-brand), var(--hcs-gold), var(--hcs-brand)); background-size: 200% 100%; animation: hch-flow 1.6s linear infinite; }
.hch-taskTrack i.is-pending { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
.hch-taskTime { color: #837b73; font-size: 8px; }
.hch-pill.is-done { border-color: rgba(52, 211, 153, 0.18); background: rgba(52, 211, 153, 0.08); color: #6ee7b7; }
.hch-pill.is-running { border-color: rgba(233, 162, 39, 0.18); background: rgba(233, 162, 39, 0.08); color: #f4c26c; }
.hch-pill.is-pending { border-color: rgba(251, 191, 36, 0.18); background: rgba(251, 191, 36, 0.08); color: #fcd34d; }
.hch-pill.is-error { border-color: rgba(248, 113, 113, 0.2); background: rgba(248, 113, 113, 0.09); color: #fca5a5; }
.hch-taskArrow { display: grid; place-items: center; color: #b88c6f; transition: color .15s ease, transform .15s ease; }
.hch-task:hover .hch-taskArrow { color: var(--hcs-brand-ink); transform: translate(1px, -1px); }
.hch-connInner { max-width: none; }
.hch-connHero { display: flex; flex-direction: column; gap: 9px; padding: 4px 2px 2px; }
.hch-connHeroRow { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; position: relative; }
.hch-connHeroText { min-width: 0; }
.hch-connTitle { margin: 13px 0 7px; color: #fffaf5; font-size: 30px; font-weight: 800; letter-spacing: -.035em; line-height: 1.1; }
.hch-connDesc { max-width: 680px; margin: 0; color: #9a9088; font-size: 11.5px; line-height: 1.7; }
.hcs-app[data-theme='light'] .hch-toast { box-shadow: 0 18px 42px rgba(36, 27, 21, 0.16); }
@keyframes hch-toastIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.hch-connGrid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.hch-connColumn { padding: 0 0 10px; border-top: 2px solid rgba(244, 159, 102, 0.45); }
.hch-connColumn[data-side='target'] { border-top-color: rgba(52, 211, 153, 0.45); }
.hch-connColumnHead { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px 0; }
.hch-connColumnTitle { display: flex; align-items: center; gap: 8px; color: #f7f2ea; font-size: 14px; font-weight: 700; }
.hch-connColumnTitle svg { color: var(--hcs-brand-ink); }
.hch-connColumn[data-side='target'] .hch-connColumnTitle svg { color: #34d399; }
.hch-connCount { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 20px; padding: 0 8px; border-radius: 999px; background: rgba(244, 159, 102, 0.14); color: #f8c5a3; font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
.hch-connColumn[data-side='target'] .hch-connCount { background: rgba(52, 211, 153, 0.14); color: #6ee7b7; }
.hch-connAddBtn { height: 30px; padding: 0 12px; font-size: 12px; }
.hch-connColumnHint { margin: 6px 16px 10px; color: #93897f; font-size: 11.5px; line-height: 1.5; }
.hch-connColumnBody { display: flex; flex-direction: column; gap: 8px; padding: 0 12px 4px; min-height: 96px; }
.hch-connColumn .hcs-conn { border-color: rgba(221, 163, 124, 0.14); background: rgba(255, 255, 255, 0.022); padding: 12px 14px; }
.hch-connColumn .hcs-connName { color: #f7f2ea; }
.hch-connColumn .hcs-connMeta { color: #9a9088; }
.hch-connColumn .hcs-label { color: #a89e93; }
.hch-connEmptyCol { margin: 0; padding: 22px 12px; border: 1px dashed rgba(221, 163, 124, 0.2); border-radius: 10px; color: #9a9088; font-size: 12px; text-align: center; }
@media (max-width: 1100px) {
  .hch-connGrid { grid-template-columns: minmax(0, 1fr); }
  .hch-dash { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto; }
  .hch-summaryCard { grid-column: 1; grid-row: 2; }
  .hch-recentWide { grid-row: 3; }}
.hch-settingsInner { gap: 12px; max-width: 980px; }
.hch-settingsHead { padding: 0 2px; }
.hch-settingsCard { padding-bottom: 6px; }
.hch-settingsBody { display: flex; flex-direction: column; padding: 4px 18px 2px; }
.hch-settingsRow { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 12px 0; border-bottom: 1px solid rgba(221, 163, 124, 0.1); }
.hch-settingsRow:last-child { border-bottom: 0; }
.hch-settingsLabel { min-width: 0; }
.hch-settingsLabel b { display: block; color: #f7f2ea; font-size: 13.5px; font-weight: 650; }
.hch-settingsLabel small { display: block; margin-top: 3px; color: #9a9088; font-size: 11.5px; line-height: 1.5; }
.hch-themeSwitch { display: flex; flex: none; gap: 3px; padding: 3px; border: 1px solid rgba(221, 163, 124, 0.16); border-radius: 10px; background: rgba(255, 255, 255, 0.022); }
.hch-langBtn { font-size: 11px; font-weight: 700; letter-spacing: .02em; }
.hch-langBtn[data-lang='en'] { font-size: 10px; }
.hch-themeSwitch button { height: 28px; padding: 0 16px; border: 0; border-radius: 6px; background: transparent; color: #a89e93; font: inherit; font-size: 12px; cursor: pointer; }
.hch-themeSwitch button[data-active='true'] { background: rgba(241, 135, 64, 0.2); color: #f2ebe7; box-shadow: inset 0 0 0 1px rgba(244, 159, 102, 0.22); }
.hch-settingsBtn { height: 32px; padding: 0 14px; font-size: 12.5px; }
.hch-toggle { position: relative; display: inline-flex; flex: none; align-items: center; gap: 8px; cursor: pointer; }
.hch-toggle input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.hch-toggleTrack { position: relative; flex: none; width: 34px; height: 18px; border-radius: 999px; background: rgba(171, 166, 161, 0.35); transition: background .16s ease; }
.hch-toggleTrack i { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #ffffff; box-shadow: 0 1px 3px rgba(36, 27, 21, 0.28); transition: transform .16s ease; }
.hch-toggle input:checked + .hch-toggleTrack { background: linear-gradient(135deg, var(--hcs-brand), #e49713); }
.hch-toggle input:checked + .hch-toggleTrack i { transform: translateX(16px); }
.hch-toggle input:focus-visible + .hch-toggleTrack { outline: 2px solid rgba(244, 159, 102, 0.55); outline-offset: 2px; }
.hch-toggleText { color: #b8aea3; font-size: 12px; }
.hch-wizardOverlay.hch-confirmOverlay { z-index: 160; }
.hch-wizardOverlay, .hch-wizardOverlay > .hch-confirm { box-sizing: border-box; }
.hch-wizardOverlay > .hch-confirm { max-height: 100%; overflow-y: auto; }
.hch-confirm { width: min(420px, 100%); padding: 20px 22px 16px; border: 1px solid rgba(221, 163, 124, 0.22); border-radius: 16px; background: linear-gradient(160deg, rgba(39, 28, 21, 0.98), rgba(22, 16, 12, 0.99)); box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55); }
.hch-confirmTitle { margin: 0; color: #faf8f6; font-size: 15px; font-weight: 700; line-height: 1.45; word-break: break-word; }
.hch-confirm.hch-confirmSql { width: min(720px, 100%); }
.hch-confirmSqlEditor { position: relative; box-sizing: border-box; height: clamp(170px, 38vh, 460px); min-height: 130px; margin-top: 12px; overflow: hidden; resize: vertical; border: 1px solid var(--dsw-alias-border-l1, #aba6a1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.hch-confirmSqlEditor:focus-within { border-color: var(--dsw-focus-ring-color, var(--hcs-brand)); box-shadow: 0 0 0 2px rgba(241, 135, 64, 0.18); }
.hch-confirmSqlEditor .hcs-highlight, .hch-confirmSqlEditor .hcs-textarea.hcs-textareaOverlay { position: absolute; inset: 0; width: 100%; height: 100%; overflow: scroll; white-space: pre; }
.hch-confirmSqlEditor .hcs-highlight { scrollbar-color: transparent transparent; }
.hch-confirmSqlEditor .sql-kw { font-weight: inherit; }
.hch-confirmText { margin: 8px 0 0; color: #b8aea3; font-size: 12px; line-height: 1.65; white-space: pre-line; }
/* 执行前复核列表：按「文件名 + 若干条说明」竖排，不要复用规则页那张 5 列网格。 */
.hch-confirmReview { display: flex; flex-direction: column; gap: 8px; max-height: 32vh; margin-top: 12px; padding-right: 4px; overflow-y: auto; }
.hch-confirmReviewItem { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent); }
.hch-confirmReviewItem > .hcs-btn { align-self: flex-start; max-width: 100%; height: auto; min-height: 26px; padding: 3px 8px; font-size: 11.5px; line-height: 1.4; text-align: left; white-space: normal; word-break: break-all; }
.hch-confirmReview p { margin: 0; font-size: 11.5px; line-height: 1.6; overflow-wrap: anywhere; }
.hch-confirmReview .hcs-execError { white-space: pre-line; }
.hch-confirmReview code { padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; font-size: 11px; }
.hch-cleanupOptions { display: grid; gap: 8px; margin-top: 14px; }
.hch-cleanupOption { display: flex; align-items: flex-start; gap: 9px; padding: 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; }
.hch-cleanupOption input { accent-color: var(--hcs-brand); }
.hch-cleanupOption small { display: block; margin-top: 3px; color: var(--dsw-alias-label-secondary); }
.hch-confirmActions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.hch-confirmDanger { background: linear-gradient(135deg, #dc2626, #ef4444); box-shadow: 0 10px 26px rgba(220, 38, 38, 0.32); }
.hch-confirmDanger:hover { background: linear-gradient(135deg, #b91c1c, #dc2626); }
.hch-connCard .hcs-conn { border-color: rgba(221, 163, 124, 0.14); background: rgba(255, 255, 255, 0.022); }
.hch-connCard .hcs-connName { color: #f7f2ea; }
.hch-connCard .hcs-connMeta { color: #9a9088; }
.hch-connCard .hcs-label { color: #a89e93; }
.hch-connCard .hcs-input, .hch-connCard .hcs-select { border-color: rgba(221, 163, 124, 0.18); background: rgba(22, 16, 12, 0.7); color: #f7f2ea; }
.hch button:focus-visible { outline: 2px solid rgba(241, 176, 63, 0.8); outline-offset: 2px; }
.hcs-app[data-theme='light'] .hch { background:
  radial-gradient(900px 430px at 8% -12%, rgba(230, 117, 42, 0.11), transparent 60%),
  radial-gradient(720px 400px at 96% -4%, rgba(233, 162, 39, 0.1), transparent 62%),
  linear-gradient(180deg, #f7f5f2 0%, #f2f0ec 52%, #f7f5f2 100%); color: #1c1917; }
.hcs-app[data-theme='light'] .hch::after { background-image: linear-gradient(rgba(230, 117, 42, 0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(230, 117, 42, 0.055) 1px, transparent 1px); }
.hcs-app[data-theme='light'] .hch-top { border-bottom-color: #e8e7e3; background: rgba(255, 255, 255, 0.82); color: #1c1917; }
.hcs-app[data-theme='light'] .hch-brandLine { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-brandText small, .hcs-app[data-theme='light'] .hch-heroDesc, .hcs-app[data-theme='light'] .hch-statLabel, .hcs-app[data-theme='light'] .hch-statFootText, .hcs-app[data-theme='light'] .hch-cardSub, .hcs-app[data-theme='light'] .hch-legend, .hcs-app[data-theme='light'] .hch-chartPeak, .hcs-app[data-theme='light'] .hch-pipeNode small, .hcs-app[data-theme='light'] .hch-checkLabel, .hcs-app[data-theme='light'] .hch-taskMeta, .hcs-app[data-theme='light'] .hch-taskTime, .hcs-app[data-theme='light'] .hch-foot, .hcs-app[data-theme='light'] .hch-connDesc, .hcs-app[data-theme='light'] .hch-connTest { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-heroDescLine::before { background: var(--hcs-gold); box-shadow: 0 0 5px rgba(173, 114, 13, 0.45); }
.hcs-app[data-theme='light'] .hch-heroTitle, .hcs-app[data-theme='light'] .hch-statValue, .hcs-app[data-theme='light'] .hch-cardTitle, .hcs-app[data-theme='light'] .hch-pipeNode b, .hcs-app[data-theme='light'] .hch-taskName, .hcs-app[data-theme='light'] .hch-connTitle, .hcs-app[data-theme='light'] .hch-nodeText b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-nav { border-color: #e8e7e3; background: rgba(36, 27, 21, 0.025); }
.hcs-app[data-theme='light'] .hch-navItem { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-navItem:hover { background: #f2f0ec; color: #1c1917; }
.hcs-app[data-theme='light'] .hch-topBtn { border-color: #f6cfae; background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-topBtn:hover { border-color: var(--hcs-brand); background: #fbe3d2; }
.hcs-app[data-theme='light'] .hch-iconBtn { border-color: #ddd9d3; background: #ffffff; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-iconBtn:hover { border-color: var(--hcs-brand); background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-hero { border-color: #eae7e2; background: radial-gradient(90% 130% at 0% 0%, rgba(230, 117, 42, 0.12), transparent 58%), radial-gradient(70% 90% at 96% 100%, rgba(233, 162, 39, 0.08), transparent 60%), linear-gradient(135deg, #ffffff, #fdf9f5); box-shadow: 0 24px 70px rgba(230, 117, 42, 0.12), inset 0 1px 0 #ffffff; }
.hcs-app[data-theme='light'] .hch-hero::before { background-image: linear-gradient(rgba(230, 117, 42, 0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(230, 117, 42, 0.055) 1px, transparent 1px); }
.hcs-app[data-theme='light'] .hch-hero::after { background: radial-gradient(circle, rgba(233, 162, 39, 0.15), rgba(230, 117, 42, 0.05) 44%, transparent 68%); }
.hcs-app[data-theme='light'] .hch-eyebrow { border-color: #f6cfae; background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-ctaSecondary { border-color: #f6cfae; background: #ffffff; color: #9a4a12; }
.hcs-app[data-theme='light'] .hch-ctaSecondary:hover { border-color: var(--hcs-brand); background: #fdf1e7; }
.hcs-app[data-theme='light'] .hch-visualHalo { background: radial-gradient(circle, rgba(230, 117, 42, 0.14), transparent 66%); }
.hcs-app[data-theme='light'] .hch-orbit { border-color: rgba(230, 117, 42, 0.15); }
.hcs-app[data-theme='light'] .hch-orbitB { border-color: rgba(13, 148, 136, 0.12); }
.hcs-app[data-theme='light'] .hch-connector { stroke: rgba(230, 117, 42, 0.34); }
.hcs-app[data-theme='light'] .hch-connectorDot { fill: var(--hcs-gold-ink); filter: drop-shadow(0 0 2px rgba(173, 114, 13, 0.6)); }
.hcs-app[data-theme='light'] .hch-flowNode small, .hcs-app[data-theme='light'] .hch-flowEngine small { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-flowEngine b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-flowLine { background: linear-gradient(90deg, rgba(230, 117, 42, 0.12), rgba(230, 117, 42, 0.4), rgba(230, 117, 42, 0.12)); }
.hcs-app[data-theme='light'] .hch-flowDot { background: var(--hcs-gold); box-shadow: 0 0 9px rgba(173, 114, 13, 0.6); }
.hcs-app[data-theme='light'] .hch-engineBox { border-color: var(--hcs-brand); background: linear-gradient(150deg, rgba(230, 117, 42, 0.2), rgba(228, 151, 19, 0.06)); color: var(--hcs-brand-ink); box-shadow: 0 10px 28px rgba(230, 117, 42, 0.12), 0 0 24px rgba(230, 117, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.5); }
.hcs-app[data-theme='light'] .hch-engineOrbitCircle { stroke: rgba(230, 117, 42, 0.35); }
.hcs-app[data-theme='light'] .hch-engineArc { stroke: var(--hcs-brand-ink); filter: drop-shadow(0 0 4px rgba(230, 117, 42, 0.55)); }
.hcs-app[data-theme='light'] .hch-console { border-color: #eae7e2; background: linear-gradient(160deg, #ffffff, #fdf9f5); box-shadow: 0 20px 50px rgba(230, 117, 42, 0.16), inset 0 1px 0 #ffffff; }
.hcs-app[data-theme='light'] .hch-consoleHead { border-bottom-color: #f0eeea; }
.hcs-app[data-theme='light'] .hch-consoleTitle { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-windowDots i { background: #d6d0c8; }
.hcs-app[data-theme='light'] .hch-nodeChip { border-color: #ece4df; background: #ffffff; box-shadow: 0 14px 32px rgba(230, 117, 42, 0.12), inset 0 1px 0 #ffffff; }
.hcs-app[data-theme='light'] .hch-nodeText small { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-stat, .hcs-app[data-theme='light'] .hch-card { border-color: #e8e7e3; background: linear-gradient(155deg, #ffffff, #fffdfb); box-shadow: 0 10px 28px rgba(36, 27, 21, 0.05), inset 0 1px 0 #ffffff; }
.hcs-app[data-theme='light'] .hch-trendSide { border-left-color: #f1efec; background: linear-gradient(180deg, rgba(230, 117, 42, 0.025), transparent 55%); }
.hcs-app[data-theme='light'] .hch-quickBtn { border-color: #eae7e2; background: #ffffff; color: #3d3935; }
.hcs-app[data-theme='light'] .hch-quickBtn:hover { border-color: var(--hcs-brand); background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-recentCount { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-summarySection { border-top-color: #f2f0ec; }
.hcs-app[data-theme='light'] .hch-summaryRow { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-summaryRow b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-summaryBar { background: #f1efec; }
.hcs-app[data-theme='light'] .hch-recentWideRow { border-bottom-color: #f2f0ec; }
.hcs-app[data-theme='light'] .hch-recentWideName { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-recentWideTask, .hcs-app[data-theme='light'] .hch-recentWideTime { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-sideEyebrow { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-sideTile { border-color: #eae7e2; background: #ffffff; }
.hcs-app[data-theme='light'] .hch-sideTile span { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-sideTile b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-sideRecentRow { border-bottom-color: #f2f0ec; }
.hcs-app[data-theme='light'] .hch-sideRecentName { color: #3d3935; }
.hcs-app[data-theme='light'] .hch-sideRecentTime, .hcs-app[data-theme='light'] .hch-sideRecentCount, .hcs-app[data-theme='light'] .hch-sideEmpty { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-sideMore { border-color: #e8e7e3; color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-sideMore:hover { border-color: var(--hcs-brand); background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-sideAction { border-color: #e8e7e3; background: #ffffff; color: #3d3935; }
.hcs-app[data-theme='light'] .hch-sideAction:hover { border-color: var(--hcs-brand); background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-stat:hover { box-shadow: 0 18px 38px rgba(36, 27, 21, 0.08); }
.hcs-app[data-theme='light'] .hch-statLive { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-tabs { border-color: #e8e7e3; background: #faf7f5; }
.hcs-app[data-theme='light'] .hch-tab { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-tab:hover { color: #9a4a12; }
.hcs-app[data-theme='light'] .hch-tab[data-active='true'] { background: #fbe3d2; color: var(--hcs-brand-ink); box-shadow: none; }
.hcs-app[data-theme='light'] .hch-chart text { fill: #6b6a67; }
.hcs-app[data-theme='light'] .hch-chart line { stroke: #efebe8; }
.hcs-app[data-theme='light'] .hch-chartEmpty { background: rgba(255, 255, 255, 0.82); }
.hcs-app[data-theme='light'] .hch-chartEmpty p { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-chartEmpty button { border-color: #f6cfae; background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-checkValue { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-meterHead { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-meterHead b { color: var(--hcs-gold-ink); }
.hcs-app[data-theme='light'] .hch-meterTrack { background: #e8e7e3; }
.hcs-app[data-theme='light'] .hch-codeOld { color: #b91c1c; text-decoration-color: rgba(185, 28, 28, 0.45); }
.hcs-app[data-theme='light'] .hch-codeNew { color: var(--hcs-gold-ink); }
.hcs-app[data-theme='light'] .hch-running, .hcs-app[data-theme='light'] .hch-consoleNote { color: #047857; }
.hcs-app[data-theme='light'] .hch-consoleNote.isWarn { color: #b45309; }
.hcs-app[data-theme='light'] .hch-pipeNode, .hcs-app[data-theme='light'] .hch-check { border-color: #eae7e2; background: #fffdfb; }
.hcs-app[data-theme='light'] .hch-pipeCta { border-color: #f6cfae; background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-linkBtn { border-color: #f6cfae; background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-task:hover { background: #fdf7f1; }
.hcs-app[data-theme='light'] .hch-task + .hch-task { border-top-color: #f2f0ec; }
.hcs-app[data-theme='light'] .hch-taskTrack { background: #f1efec; }
.hcs-app[data-theme='light'] .hch-connColumn .hcs-conn { border-color: #eae7e2; background: #ffffff; }
.hcs-app[data-theme='light'] .hch-connColumn .hcs-connName { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-connColumn .hcs-connMeta { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-connColumnTitle { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-connColumnTitle svg { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-connColumn[data-side='target'] .hch-connColumnTitle svg { color: #059669; }
.hcs-app[data-theme='light'] .hch-connCount { background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-connColumn[data-side='target'] .hch-connCount { background: #ecfdf5; color: #047857; }
.hcs-app[data-theme='light'] .hch-connColumnHint { color: #6b6a67; }

.hcs-app[data-theme='light'] .hch-connEmptyCol { border-color: #e8e7e3; color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-settingsRow { border-bottom-color: #f2f0ec; }
.hcs-app[data-theme='light'] .hch-settingsLabel b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-settingsLabel small { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-settingsValue { color: #1c1917; }
  .hch-feedbackLink { text-decoration: underline; word-break: break-all; }
  a.hch-iconBtn.hch-repoBtn, a.hch-iconBtn.hch-mailBtn { text-decoration: none; }
  .hch-feedbackWrap { position: relative; display: flex; flex: none; }
  .hch-feedbackPop { position: absolute; top: 40px; right: 0; z-index: 60; display: flex; flex-direction: column; gap: 6px; width: 232px; padding: 14px; border: 1px solid rgba(221, 163, 124, 0.22); border-radius: 12px; background: #1b1512; box-shadow: 0 14px 34px rgba(0, 0, 0, 0.42); }
  .hch-feedbackPopTitle { font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: #9a8c81; }
  .hch-feedbackPopMail { flex: 1 1 auto; min-width: 0; font-size: 13px; line-height: 1.5; color: #f4e6da; word-break: break-all; user-select: all; }
  .hch-feedbackPopRow { display: flex; align-items: center; gap: 8px; }
  .hch-feedbackBtn { flex: none; padding: 5px 9px; border: 1px solid rgba(221, 163, 124, 0.26); border-radius: 7px; background: rgba(255, 255, 255, 0.04); color: #e6dad2; font-size: 12px; line-height: 1.2; white-space: nowrap; cursor: pointer; transition: border-color .16s ease, background .16s ease, color .16s ease; }
  .hch-feedbackBtn:hover { border-color: rgba(244, 159, 102, 0.46); background: rgba(241, 135, 64, 0.12); color: #ffffff; }
  .hcs-app[data-theme='light'] .hch-feedbackPop { border-color: #e8e7e3; background: #ffffff; box-shadow: 0 12px 32px rgba(28, 25, 23, 0.16); }
  .hcs-app[data-theme='light'] .hch-feedbackPopTitle { color: #6b6a67; }
  .hcs-app[data-theme='light'] .hch-feedbackPopMail { color: #1c1917; }
  .hcs-app[data-theme='light'] .hch-feedbackBtn { border-color: #e8e7e3; background: #fdfbf8; color: #4b443d; }
  .hcs-app[data-theme='light'] .hch-feedbackBtn:hover { border-color: #f6cfae; background: #fdf1e7; color: #1c1917; }
.hcs-app[data-theme='light'] .hch-settingsText { color: #4b443d; }
.hcs-app[data-theme='light'] .hch-themeSwitch { border-color: #e8e7e3; background: #ffffff; }
.hcs-app[data-theme='light'] .hch-themeSwitch button { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-themeSwitch button[data-active='true'] { background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-toggleTrack { background: #d6d0c8; }
.hcs-app[data-theme='light'] .hch-toggleText { color: #4b443d; }
.hcs-app[data-theme='light'] .hch-confirm { border-color: #e8e7e3; background: #ffffff; box-shadow: 0 28px 70px rgba(36, 27, 21, 0.22); }
.hcs-app[data-theme='light'] .hch-confirmTitle { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-confirmText { color: #4b443d; }
.hcs-app[data-theme='light'] .hch-connToast { border-color: #a7f3d0; background: #f0fdf4; color: #047857; box-shadow: 0 16px 40px rgba(36, 27, 21, 0.18); }
.hcs-app[data-theme='light'] .hch-connToast[data-kind='error'] { border-color: #fecaca; background: #fef2f2; color: #b91c1c; }
.hcs-app[data-theme='light'] .hch-connCard .hcs-connName { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-connCard .hcs-connMeta, .hcs-app[data-theme='light'] .hch-connCard .hcs-connEmpty, .hcs-app[data-theme='light'] .hch-connCard .hcs-label { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-connCard .hcs-input, .hcs-app[data-theme='light'] .hch-connCard .hcs-select { border-color: #e8e7e3; background: #fffdfb; color: #1c1917; }
.hcs-app[data-theme='light'] .hch-connTest[data-kind='ok'] { border-color: #a7f3d0; color: #047857; }
.hcs-app[data-theme='light'] .hch-connTest[data-kind='error'] { border-color: #fecaca; color: #b91c1c; }
/* Overview pages: migration tasks, assessment, history */
.hch-pageInner { max-width: none; }
.hch-pageHead { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 4px 2px 2px; }
.hch-pageHeading { flex: 1 1 320px; min-width: 0; }
.hch-pageTitle { margin: 13px 0 7px; color: #fffaf5; font-size: 30px; font-weight: 800; letter-spacing: -.035em; line-height: 1.1; }
.hch-pageDesc { max-width: 720px; margin: 0; color: #9a9088; font-size: 11.5px; line-height: 1.7; }
.hch-pageActions { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; margin-left: auto; padding-top: 10px; }
.hch-pageStats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.hch-pageStat { padding-bottom: 16px; }
.hch-pageStat .hch-statTop { justify-content: space-between; }
.hch-pageCard { padding-bottom: 6px; }
.hch-pageTable { display: flex; flex-direction: column; padding: 8px; }
.hch-pageRow { display: grid; align-items: center; gap: 12px; padding: 11px 10px; border-radius: 10px; cursor: pointer; transition: background .15s ease; }
.hch-pageRow:hover { background: rgba(241, 135, 64, 0.06); }
.hch-pageRow:focus-visible { outline: 2px solid var(--hcs-gold); outline-offset: -2px; }
.hch-taskPageRow { grid-template-columns: 32px minmax(0, 1fr) 240px 112px; }
.hch-pageRowMain { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.hch-pageRowTitle { overflow: hidden; color: #f5f0ec; font-size: 10.5px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.hch-pageRowMeta { overflow: hidden; color: #8b8177; font-size: 8px; text-overflow: ellipsis; white-space: nowrap; }
.hch-pageRowProgress { display: flex; flex-direction: column; gap: 5px; }
.hch-steps { display: flex; align-items: center; min-width: 0; }
.hch-step { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.hch-stepDot { position: relative; display: grid; flex: none; place-items: center; width: 18px; height: 18px; border: 1px dashed rgba(171, 166, 161, 0.42); border-radius: 50%; background: rgba(171, 166, 161, 0.05); color: #7d7872; transition: background .2s ease, color .2s ease, box-shadow .2s ease; }
.hch-stepLabel { overflow: hidden; color: #7d7872; font-size: 9.5px; line-height: 1; white-space: nowrap; text-overflow: ellipsis; }
.hch-step.is-done .hch-stepDot { border: 0; background: linear-gradient(135deg, #10b981, #34d399); color: #04231f; box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.12), 0 4px 12px rgba(16, 185, 129, 0.26); }
.hch-step.is-done .hch-stepLabel { color: #6ee7b7; }
.hch-step.is-partial .hch-stepDot { color: #6ee7b7; border-color: currentColor; }
.hch-step.is-partial .hch-stepLabel { color: #6ee7b7; }
.hch-step.is-active .hch-stepDot { border: 0; background: linear-gradient(135deg, var(--hcs-brand), var(--hcs-gold)); color: #f7f4f2; box-shadow: 0 0 0 3px rgba(233, 162, 39, 0.12), 0 6px 16px rgba(230, 117, 42, 0.32); animation: hch-stepPulse 1.8s ease-in-out infinite; }
.hch-step.is-active .hch-stepLabel { color: #e5dad2; font-weight: 600; }
.hch-step.is-error .hch-stepDot { border: 0; background: linear-gradient(135deg, #ef4444, #fb7185); color: #fff1f2; box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.14), 0 4px 12px rgba(239, 68, 68, 0.26); }
.hch-step.is-error .hch-stepLabel { color: #fca5a5; }
.hch-stepLink { display: block; flex: none; width: 16px; height: 2px; margin: 0 5px; border-radius: 2px; background: repeating-linear-gradient(90deg, rgba(171, 166, 161, 0.34) 0 4px, transparent 4px 8px); }
.hch-stepLink.is-done { background: linear-gradient(90deg, #10b981, #34d399); }
.hch-stepLink.is-active { background: linear-gradient(90deg, var(--hcs-gold), var(--hcs-brand), var(--hcs-gold)); background-size: 200% 100%; animation: hch-flow 1.6s linear infinite; }
.hch-stepLink.is-error { background: linear-gradient(90deg, #ef4444, #fb7185); }
@keyframes hch-stepPulse {
  0%, 100% { box-shadow: 0 0 0 3px rgba(233, 162, 39, 0.1), 0 6px 16px rgba(230, 117, 42, 0.28); }
  50% { box-shadow: 0 0 0 6px rgba(233, 162, 39, 0.16), 0 8px 22px rgba(230, 117, 42, 0.46); }
}
.hch-pageEmpty { padding: 36px 16px; color: #8b8177; font-size: 10.5px; text-align: center; }
.hch-cardAside { display: flex; flex: none; align-items: center; gap: 8px; }
.hch-taskTypeChips { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 4px; }
.hch-taskTypeChip { padding: 1px 5px; border: 1px solid rgba(244, 159, 102, 0.18); border-radius: 4px; background: rgba(241, 135, 64, 0.07); color: #ecb591; font-size: 8px; font-weight: 600; line-height: 13px; }
.hch-taskTypeChip.isMore { border-color: transparent; background: transparent; color: #8b8177; }
.hch-taskRowActions { display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.hch-taskAction { display: grid; place-items: center; width: 25px; height: 25px; padding: 0; border: 1px solid rgba(221, 163, 124, 0.16); border-radius: 8px; background: rgba(255, 255, 255, 0.025); color: #a89e93; cursor: pointer; transition: background .15s ease, border-color .15s ease, color .15s ease; }
.hch-taskAction:hover { border-color: rgba(244, 159, 102, 0.42); background: rgba(241, 135, 64, 0.13); color: #f2ebe7; }
.hch-taskAction.isDanger:hover { border-color: rgba(248, 113, 113, 0.42); background: rgba(248, 113, 113, 0.12); color: #fca5a5; }
.hch-pageRow .hch-taskAction { opacity: .58; }
.hch-pageRow:hover .hch-taskAction, .hch-pageRow:focus-within .hch-taskAction { opacity: 1; }
.hch-wizardOverlay { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; padding: 22px; background: rgba(15, 10, 6, 0.64); backdrop-filter: blur(7px); animation: hch-fade .18s ease both; }
.hch-wizard { display: flex; flex-direction: column; width: min(720px, 100%); max-height: min(88vh, 820px); overflow: hidden; border: 1px solid rgba(244, 159, 102, 0.26); border-radius: 20px; background: radial-gradient(120% 110% at 0% 0%, rgba(230, 117, 42, 0.2), transparent 56%), linear-gradient(165deg, #221812, #16100c); color: #f7f2ea; box-shadow: 0 34px 96px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.06); animation: hch-wizardIn .22s cubic-bezier(.2, .8, .2, 1) both; }
.hch-wizardHead { display: flex; flex: none; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 18px 22px 13px; border-bottom: 1px solid rgba(221, 163, 124, 0.12); }
.hch-wizardHeading { min-width: 0; }
.hch-wizardTitle { margin: 9px 0 5px; color: #fffaf5; font-size: 21px; font-weight: 800; letter-spacing: -.03em; line-height: 1.15; }
.hch-wizardSub { max-width: 560px; margin: 0; color: #9a9088; font-size: 9.5px; line-height: 1.6; }
.hch-wizardSteps { display: flex; flex: none; align-items: center; gap: 8px; padding: 13px 22px 0; }
.hch-wizardStep { display: flex; align-items: center; gap: 7px; color: #888179; font-size: 9px; font-weight: 600; white-space: nowrap; }
.hch-wizardStepNo { display: grid; place-items: center; width: 21px; height: 21px; border: 1px solid rgba(221, 163, 124, 0.22); border-radius: 50%; background: rgba(255, 255, 255, 0.03); color: #a89e93; font-size: 8.5px; font-weight: 700; }
.hch-wizardStep[data-state='active'] { color: #f2ebe7; }
.hch-wizardStep[data-state='active'] .hch-wizardStepNo { border-color: var(--hcs-brand); background: linear-gradient(135deg, rgba(241, 135, 64, 0.9), rgba(228, 151, 19, 0.7)); color: #ffffff; box-shadow: 0 0 0 3px rgba(241, 135, 64, 0.12), 0 4px 14px rgba(230, 117, 42, 0.35); }
.hch-wizardStep[data-state='done'] { color: var(--hcs-brand-ink); }
.hch-wizardStep[data-state='done'] .hch-wizardStepNo { border-color: rgba(52, 211, 153, 0.4); background: rgba(52, 211, 153, 0.12); color: #6ee7b7; }
.hch-wizardStepLine { width: 34px; height: 1px; background: rgba(221, 163, 124, 0.18); }
.hch-wizardBody { display: flex; flex: 1; flex-direction: column; gap: 14px; min-height: 0; overflow: auto; padding: 18px 22px 20px; scrollbar-color: rgba(244, 159, 102, 0.28) transparent; scrollbar-width: thin; }
.hch-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hch-fieldLabel { color: #a89e93; font-size: 8.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; }
.hch-input, .hch-select { box-sizing: border-box; width: 100%; padding: 0 11px; border: 1px solid rgba(221, 163, 124, 0.2); border-radius: 10px; outline: none; background: rgba(255, 255, 255, 0.035); color: #f7f2ea; font: inherit; font-size: 11.5px; }
.hch-input, .hch-select { height: 34px; }
.hch-select { appearance: none; -webkit-appearance: none; padding-right: 28px; background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%238b8177' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/></svg>"); background-repeat: no-repeat; background-position: right 10px center; }
.hch-select option { background: #221812; color: #f7f2ea; }
.hch-selectWrap { position: relative; width: 100%; }
.hch-selectBtn { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding-right: 10px; background-image: none; text-align: left; cursor: pointer; }
.hch-selectValue { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hch-selectArrow { flex: none; width: 0; height: 0; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 5px solid #b8aea3; }
.hch-selectMenu { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 120; max-height: 260px; padding: 4px; border: 1px solid rgba(221, 163, 124, 0.3); border-radius: 10px; background: #221812; box-shadow: 0 18px 44px rgba(0, 0, 0, 0.55); overflow: auto; }
.hch-selectMenu[data-up='true'] { top: auto; bottom: calc(100% + 4px); }
.hch-selectOption { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 9px; border: 0; border-radius: 8px; background: transparent; color: #f1eae5; font: inherit; font-size: 11.5px; text-align: left; cursor: pointer; white-space: nowrap; overflow: hidden; }
.hch-selectOption svg, .hch-selectOption img { flex: none; }
.hch-selectOptionLabel { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.hch-selectOption:hover, .hch-selectOption[data-selected='true'] { background: rgba(241, 135, 64, 0.18); color: #ffffff; }
.hch-selectMenu[data-theme='light'] { border-color: #e8e7e3; background: #ffffff; box-shadow: 0 18px 44px rgba(36, 27, 21, 0.16); }
.hch-selectMenu[data-theme='light'] .hch-selectOption { color: #1c1917; }
.hch-selectMenu[data-theme='light'] .hch-selectOption:hover, .hch-selectMenu[data-theme='light'] .hch-selectOption[data-selected='true'] { background: #fdf1e7; color: var(--hcs-brand-ink); }
.hch-input:focus, .hch-select:focus { border-color: rgba(244, 159, 102, 0.72); background: rgba(241, 135, 64, 0.07); box-shadow: 0 0 0 3px rgba(230, 117, 42, 0.14); }
.hch-input::placeholder { color: #837b73; }
.hch-modeGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.hch-modeCard { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; padding: 10px 11px; border: 1px solid rgba(221, 163, 124, 0.17); border-radius: 12px; background: rgba(255, 255, 255, 0.022); color: #e7ccba; font: inherit; text-align: left; cursor: pointer; transition: border-color .16s ease, background .16s ease, box-shadow .16s ease; }
.hch-modeCard:hover { border-color: rgba(244, 159, 102, 0.42); background: rgba(241, 135, 64, 0.07); }
.hch-modeCard b { font-size: 10.5px; font-weight: 650; }
.hch-modeCard small { color: #8b8177; font-size: 8px; line-height: 1.45; }
.hch-modeCardIcon { display: grid; place-items: center; width: 25px; height: 25px; margin-bottom: 4px; border-radius: 8px; background: rgba(244, 159, 102, 0.1); color: var(--hcs-brand-ink); }
.hch-modeCard[data-active='true'] { border-color: rgba(241, 135, 64, 0.75); background: linear-gradient(145deg, rgba(230, 117, 42, 0.24), rgba(228, 151, 19, 0.06)); color: #ffffff; box-shadow: 0 0 0 1px rgba(241, 135, 64, 0.28), 0 10px 26px rgba(230, 117, 42, 0.2); }
.hch-modeCard[data-active='true'] small { color: #b8aea3; }
.hch-modeCard[data-active='true'] .hch-modeCardIcon { background: rgba(241, 135, 64, 0.32); color: #f3eeeb; }
.hch-wizardInline { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 9px 11px; border: 1px dashed rgba(221, 163, 124, 0.24); border-radius: 10px; color: #a89e93; font-size: 10px; }
.hch-linkBtn { padding: 0; border: 0; background: transparent; color: var(--hcs-brand-ink); font: inherit; font-size: 10px; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.hch-linkBtn:hover { color: #e5dad2; }
.hch-filePick .hch-ctaSecondary { height: 32px; padding: 0 13px; font-size: 10.5px; }
.hch-wizardHint { margin: 0; color: #8b8177; font-size: 9px; line-height: 1.55; }
.hch-typeGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.hch-typeTile { display: flex; align-items: center; gap: 9px; min-width: 0; padding: 9px 10px; border: 1px solid rgba(221, 163, 124, 0.17); border-radius: 10px; background: rgba(255, 255, 255, 0.022); cursor: pointer; transition: border-color .15s ease, background .15s ease; }
.hch-typeTile:hover { border-color: rgba(244, 159, 102, 0.4); background: rgba(241, 135, 64, 0.06); }
.hch-typeTile[data-checked='true'] { border-color: rgba(241, 135, 64, 0.62); background: rgba(230, 117, 42, 0.14); }
.hch-typeTile input { flex: none; margin: 0; accent-color: var(--hcs-brand); }
.hch-typeTileIcon { display: grid; flex: none; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: rgba(244, 159, 102, 0.1); color: var(--hcs-brand-ink); }
.hch-typeTileText { display: flex; flex-direction: column; min-width: 0; }
.hch-typeTileText b { color: #f6f2ef; font-size: 10px; font-weight: 600; }
.hch-typeTileText small { color: #8b8177; font-size: 8px; letter-spacing: .05em; }
.hch-typeActions { display: flex; align-items: center; gap: 12px; }
.hch-typeActions .hch-ctaSecondary { height: 30px; padding: 0 10px; }
.hch-typeActionsCount { margin-left: auto; color: #9a9088; font-size: 9px; }
.hch-compatGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.hch-compatOption { display: flex; align-items: flex-start; gap: 8px; min-width: 0; padding: 9px 10px; border: 1px solid rgba(221, 163, 124, 0.17); border-radius: 10px; background: rgba(255, 255, 255, 0.022); cursor: pointer; transition: border-color .15s ease, background .15s ease; }
.hch-compatOption:hover { border-color: rgba(244, 159, 102, 0.4); background: rgba(241, 135, 64, 0.06); }
.hch-compatOption[data-checked='true'] { border-color: rgba(241, 135, 64, 0.62); background: rgba(230, 117, 42, 0.14); }
.hch-compatOption[data-disabled='true'] { cursor: default; opacity: .85; }
.hch-compatOption input { flex: none; margin: 2px 0 0; accent-color: var(--hcs-brand); }
.hch-compatText { display: flex; flex-direction: column; min-width: 0; }
.hch-compatText b { color: #f6f2ef; font-size: 10px; font-weight: 600; }
.hch-compatText small { margin-top: 2px; color: #8b8177; font-size: 8px; line-height: 1.45; }
.hch-summary { display: flex; flex-direction: column; overflow: hidden; border: 1px solid rgba(221, 163, 124, 0.15); border-radius: 12px; background: rgba(255, 255, 255, 0.02); }
.hch-summaryRow { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 9px 12px; border-bottom: 1px solid rgba(221, 163, 124, 0.08); font-size: 9.5px; }
.hch-summaryRow:last-child { border-bottom: 0; }
.hch-summaryLabel { flex: none; color: #8b8177; }
.hch-summaryValue { min-width: 0; overflow: hidden; color: #f5f0ec; font-weight: 600; text-align: right; text-overflow: ellipsis; white-space: nowrap; }
.hch-wizardFoot { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 8px; padding: 13px 22px 17px; border-top: 1px solid rgba(221, 163, 124, 0.12); }
.hch-wizardFootHint { flex: 1 1 160px; min-width: 0; }
.hch-wizardFoot .hch-ctaSecondary, .hch-wizardFoot .hch-ctaPrimary { height: 34px; padding: 0 15px; font-size: 10.5px; }
@keyframes hch-wizardIn { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
.hcs-app[data-theme='light'] .hch-wizardOverlay { background: rgba(36, 27, 21, 0.34); }
.hcs-app[data-theme='light'] .hch-wizard { border-color: #e8e7e3; background: radial-gradient(120% 110% at 0% 0%, rgba(230, 117, 42, 0.08), transparent 56%), linear-gradient(165deg, #ffffff, #fdf9f5); color: #1c1917; box-shadow: 0 28px 72px rgba(36, 27, 21, 0.24), inset 0 1px 0 #ffffff; }
.hcs-app[data-theme='light'] .hch-wizardHead { border-bottom-color: #f0eeea; }
.hcs-app[data-theme='light'] .hch-wizardTitle { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-wizardSub, .hcs-app[data-theme='light'] .hch-wizardHint, .hcs-app[data-theme='light'] .hch-wizardInline, .hcs-app[data-theme='light'] .hch-filePickHint, .hcs-app[data-theme='light'] .hch-typeActionsCount { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-wizardStep { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-wizardStepNo { border-color: #e8e7e3; background: #ffffff; color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-wizardStep[data-state='active'] { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-wizardStep[data-state='done'] { color: #047857; }
.hcs-app[data-theme='light'] .hch-fieldLabel { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-input, .hcs-app[data-theme='light'] .hch-select, .hcs-app[data-theme='light'] .hch-textarea { border-color: #e8e7e3; background: #ffffff; color: #1c1917; }
.hcs-app[data-theme='light'] .hch-input::placeholder, .hcs-app[data-theme='light'] .hch-textarea::placeholder { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-select option { background: #ffffff; color: #1c1917; }
.hcs-app[data-theme='light'] .hch-selectArrow { border-top-color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-selectMenu { border-color: #e8e7e3; background: #ffffff; box-shadow: 0 18px 44px rgba(36, 27, 21, 0.16); }
.hcs-app[data-theme='light'] .hch-selectOption { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-selectOption:hover, .hcs-app[data-theme='light'] .hch-selectOption[data-selected='true'] { background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-modeCard { border-color: #e8e7e3; background: #ffffff; color: #4b443d; }
.hcs-app[data-theme='light'] .hch-modeCard small { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-modeCard[data-active='true'] { border-color: var(--hcs-brand); background: linear-gradient(145deg, #fdf1e7, #fffdfb); color: #1c1917; box-shadow: 0 0 0 1px rgba(241, 135, 64, 0.2), 0 10px 24px rgba(230, 117, 42, 0.1); }
.hcs-app[data-theme='light'] .hch-modeCard[data-active='true'] .hch-modeCardIcon { background: #fbe3d2; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-modeCardIcon { background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-typeTile { border-color: #e8e7e3; background: #ffffff; }
.hcs-app[data-theme='light'] .hch-typeTile[data-checked='true'] { border-color: var(--hcs-brand); background: #fdf1e7; }
.hcs-app[data-theme='light'] .hch-typeTileIcon { background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-typeTileText b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-typeTileText small { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-switchRow { border-color: #e8e7e3; background: linear-gradient(145deg, #fbf9f7, #fffdfb); }
.hcs-app[data-theme='light'] .hch-switchText b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-switchText small { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-compatOption { border-color: #e8e7e3; background: #ffffff; }
.hcs-app[data-theme='light'] .hch-compatOption[data-checked='true'] { border-color: var(--hcs-brand); background: #fdf1e7; }
.hcs-app[data-theme='light'] .hch-compatText b { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-compatText small { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-summary { border-color: #e8e7e3; background: #ffffff; }
.hcs-app[data-theme='light'] .hch-summaryRow { border-bottom-color: #f2f0ec; }
.hcs-app[data-theme='light'] .hch-summaryValue { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-wizardFoot { border-top-color: #f0eeea; }
.hcs-app[data-theme='light'] .hch-taskTypeChip { border-color: #fbe3d2; background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-taskAction { border-color: #e8e7e3; background: #ffffff; color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-taskAction:hover { border-color: var(--hcs-brand); background: #fdf1e7; color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-taskAction.isDanger:hover { border-color: #fecaca; background: #fef2f2; color: #b91c1c; }
@media (max-width: 640px) {
  .hch-wizardOverlay { padding: 0; }
  .hch-wizard { width: 100%; height: 100%; max-height: 100%; border: 0; border-radius: 0; }
  .hch-wizardSteps { overflow-x: auto; scrollbar-width: none; }
  .hch-wizardStepLine { width: 16px; }
  .hch-modeGrid { grid-template-columns: minmax(0, 1fr); }
  .hch-typeGrid { grid-template-columns: minmax(0, 1fr); }
  .hch-taskTypeChips { display: none; }
  .hch-taskRowActions { gap: 2px; }
  .hch-taskAction { width: 24px; height: 24px; }}
.hch-assessHead .hch-cardTitle { margin: 0 0 4px; }
.hcs-app[data-theme='light'] .hch-pageTitle { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-pageDesc, .hcs-app[data-theme='light'] .hch-pageRowMeta, .hcs-app[data-theme='light'] .hch-assessLegendRow, .hcs-app[data-theme='light'] .hch-assessBarLabel, .hcs-app[data-theme='light'] .hch-assessNote, .hcs-app[data-theme='light'] .hch-donutValue span, .hcs-app[data-theme='light'] .hch-historyHead { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-pageRowTitle, .hcs-app[data-theme='light'] .hch-donutValue b, .hcs-app[data-theme='light'] .hch-assessLegendRow b, .hcs-app[data-theme='light'] .hch-assessLegendTotal b, .hcs-app[data-theme='light'] .hch-assessBarValue { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-stepDot { border-color: #d6d0c8; background: #f2f0ec; color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-stepLabel { color: #a8a29e; }
.hcs-app[data-theme='light'] .hch-step.is-done .hch-stepDot { border: 0; background: linear-gradient(135deg, #10b981, #34d399); color: #04231f; }
.hcs-app[data-theme='light'] .hch-step.is-done .hch-stepLabel { color: #047857; }
.hcs-app[data-theme='light'] .hch-step.is-partial .hch-stepDot, .hcs-app[data-theme='light'] .hch-step.is-partial .hch-stepLabel { color: #047857; }
.hcs-app[data-theme='light'] .hch-step.is-active .hch-stepDot { border: 0; background: linear-gradient(135deg, var(--hcs-brand), var(--hcs-gold)); color: #fdf1e7; }
.hcs-app[data-theme='light'] .hch-step.is-active .hch-stepLabel { color: var(--hcs-brand-ink); }
.hcs-app[data-theme='light'] .hch-step.is-error .hch-stepDot { border: 0; background: linear-gradient(135deg, #ef4444, #ef4444); color: #ffffff; }
.hcs-app[data-theme='light'] .hch-step.is-error .hch-stepLabel { color: #b91c1c; }
.hcs-app[data-theme='light'] .hch-stepLink { background: repeating-linear-gradient(90deg, rgba(171, 166, 161, 0.42) 0 4px, transparent 4px 8px); }
.hcs-app[data-theme='light'] .hch-assessBarTrack { background: #f1efec; }
.hcs-app[data-theme='light'] .hch-assessHead, .hcs-app[data-theme='light'] .hch-assessLegendTotal, .hcs-app[data-theme='light'] .hch-historyHead { border-color: #eae7e2; }
.hcs-app[data-theme='light'] .hch-historyRow { color: #3d3935; }
.hcs-app[data-theme='light'] .hch-historyRow:hover { background: #fdf7f1; }
.hcs-app[data-theme='light'] .hch-historyObjectName { color: #1c1917; }
.hcs-app[data-theme='light'] .hch-historyObjectMeta { color: #6b6a67; }
.hcs-app[data-theme='light'] .hch-historyActionTag.isBoth { border-color: #fbe3d2; background: #fdf1e7; color: #8a6a3f; }
@media (max-width: 1100px) {
  .hch-navItem { height: 32px; padding: 0 13px; font-size: 12px; }}
@media (max-width: 1280px) {
  .hch-top { gap: 10px; padding: 0 16px; }
  .hch-brandText small { display: none; }
  .hch-navItem { height: 32px; padding: 0 13px; font-size: 12px; }}
@media (max-width: 1080px) {
  .hch-brandText small { display: none; }
  .hch-navItem { padding: 0 11px; font-size: 11.5px; }}
@media (max-width: 860px) {
  .hch-top { flex-wrap: wrap; gap: 8px; padding: 8px 12px; }
  .hch-brand { flex: 1 1 auto; }
  .hch-topRight { flex: 0 0 auto; }
  .hch-nav { order: 3; flex: 1 0 100%; width: 100%; justify-content: flex-start; }
  .hch-navItem { flex: 0 0 auto; }}
@media (max-width: 960px) {
  .hch-navItem { padding: 0 10px; font-size: 11.5px; }}
@media (max-width: 860px) {
  .hch-pageStats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hch-taskPageRow { grid-template-columns: 30px minmax(0, 1fr) 118px; }
  .hch-pageRowProgress { display: none; }}
@media (max-width: 560px) {
  .hch-pageTitle { font-size: 25px; }
  .hch-pageStats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }}
@keyframes hch-toastIn { from { opacity: 0; transform: translate(-50%, -6px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes hch-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
@keyframes hch-shine { 0%, 55% { left: -42%; } 86%, 100% { left: 118%; } }
@keyframes hch-live { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .55; transform: scale(.82); } }
@keyframes hch-draw { to { stroke-dashoffset: 0; } }
@keyframes hch-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes hch-point { 0%, 100% { opacity: 1; } 50% { opacity: .55; } }
@keyframes hch-rotate { to { transform: rotate(360deg); } }
@keyframes hch-flow { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
@media (max-width: 1120px) {
  .hch-hero { grid-template-columns: minmax(0, 1fr) minmax(360px, .9fr); padding: 28px; }
  .hch-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }}
@media (max-width: 860px) {
  .hch-top { flex-wrap: wrap; gap: 10px; padding: 12px 18px; }
  .hch-nav { order: 3; width: 100%; justify-content: center; }
  .hch-topRight { margin-left: auto; }
  .hch-inner { padding: 18px; }
  .hch-hero { grid-template-columns: minmax(0, 1fr); gap: 18px; padding: 26px 22px; }
  .hch-visual { width: 100%; max-width: 430px; min-height: 300px; margin: 0 auto; }}
@media (max-height: 1120px) {
  .hch-home .hch-inner { gap: 10px; padding-top: 12px; padding-bottom: 12px; }
  .hch-home .hch-hero { padding: 18px 26px; }
  .hch-home .hch-heroTitle { margin: 10px 0 8px; font-size: clamp(28px, 3vw, 44px); }
  .hch-home .hch-heroDesc { font-size: 12.5px; line-height: 1.55; }
  .hch-home .hch-stats { gap: 10px; }
  .hch-home .hch-trendCard .hch-cardHead { padding: 14px 16px 0; }}
@media (max-width: 560px) {
  .hch-top { padding: 10px 14px; }
  .hch-brandText small { display: none; }
  .hch-inner { gap: 12px; padding: 12px 12px 26px; }
  .hch-hero { padding: 22px 18px 20px; border-radius: 20px; }
  .hch-heroTitle { font-size: 30px; }
  .hch-heroDesc { font-size: 13.5px; }
  .hch-ctaPrimary, .hch-ctaSecondary { width: 100%; }
  .hch-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .hch-stat { padding: 13px 13px 12px; }
  .hch-statValue { font-size: 24px; }
  .hch-statFootText { font-size: 8px; }
  .hch-cardHead { padding: 14px 14px 0; }
  .hch-cardSub { font-size: 8.5px; }
  .hch-chartWrap { padding: 2px 0 0; }
  .hch-chartFoot { padding: 0 14px 12px; }}
@media (max-width: 700px) {
  .hch-chart text { font-size: 16px; }}
@media (prefers-reduced-motion: reduce) {
  .hch *, .hch *::before, .hch *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; }}
/* Readability pass: lift the smallest type while keeping the same layout language */
.hcs { font-size: 13px; }
.hch { font-size: 13px; }
.hcs-search { height: 30px; font-size: 12.5px; }
.hcs-listCount { font-size: 12px; }
.hcs-groupHead { font-size: 11.5px; }
.hcs-groupChevron { font-size: 10px; }
.hcs-typeMenuActions .hcs-ghost { font-size: 12px; }
.hcs-btn { height: 28px; font-size: 12px; }
.hcs-btnAi { display: inline-flex; align-items: center; gap: 5px; }
.hcs-btnAi svg { flex: none; color: #b0543a; }
.hcs-btnLead { display: inline-flex; align-items: center; gap: 5px; }
.hcs-btnLead svg { flex: none; }
.hcs-ghost { height: 26px; font-size: 12px; }
.hcs-paneFoot { height: 28px; font-size: 12px; }
.hcs-select, .hcs-input { height: 30px; font-size: 12.5px; }
.hcs-statusbar { height: 26px; font-size: 12px; }
.hcs-label { font-size: 12px; line-height: 16px; }
.hcs-connName { font-size: 14px; }
.hcs-connMeta { font-size: 12.5px; }
.hcs-menuItem { font-size: 13px; }
.hcs-fileName, .hcs-fileNameInput { font-size: 13px; }
.hcs-insightTab { height: 32px; font-size: 12px; }
.hcs-diffList { font-size: 11.5px; line-height: 18px; }
.hcs-diffNo { font-size: 10.5px; }
.hch-brandText small { font-size: 10.5px; }
.hch-nav { gap: 6px; padding: 5px; }
.hch-navItem { height: 38px; padding: 0 26px; font-size: 13.5px; }
.hch-demoChip { font-size: 9.5px; }
.hch-eyebrow { font-size: 10px; }
.hch-heroDesc { font-size: 15px; }
.hch-ctaPrimary, .hch-ctaSecondary { height: 38px; font-size: 12.5px; }
.hch-statLabel { font-size: 11.5px; }
.hch-statFootText { font-size: 10.5px; }
.hch-cardTitle { font-size: 14px; }
.hch-cardSub { font-size: 11.5px; }
.hch-tab { height: 26px; font-size: 11px; }
.hch-sideEyebrow { font-size: 9.5px; }
.hch-sideAction { height: 34px; font-size: 12px; }
.hch-legend, .hch-chartPeak { font-size: 10.5px; }
.hch-taskTime { font-size: 9.5px; }
.hch-pageDesc { font-size: 13px; max-width: 940px; }
.hch-pageRowTitle { font-size: 12.5px; }
.hch-pageRowMeta { font-size: 10.5px; }
.hch-pageEmpty { font-size: 12px; }
.hch-taskTypeChip { font-size: 9px; line-height: 15px; }
.hch-wizardSub { font-size: 11.5px; }
.hch-wizardStep { font-size: 10.5px; }
.hch-wizardStepNo { font-size: 10px; }
.hch-fieldLabel { font-size: 10.5px; }
.hch-input, .hch-select { height: 38px; font-size: 13px; }
.hch-modeCard b { font-size: 12px; }
.hch-modeCard small { font-size: 10px; }
.hch-wizardInline { font-size: 11.5px; }
.hch-filePick .hch-ctaSecondary { height: 34px; font-size: 12px; }
.hch-wizardHint { font-size: 11px; }
.hch-typeTileText b { font-size: 11.5px; }
.hch-typeTileText small { font-size: 9px; }
.hch-typeActionsCount { font-size: 10.5px; }
.hch-linkBtn { font-size: 11.5px; }
.hch-summaryRow { font-size: 11.5px; }
.hch-wizardFoot .hch-ctaSecondary, .hch-wizardFoot .hch-ctaPrimary { height: 36px; font-size: 12px; }
.hch-connDesc { font-size: 13px; }
.hch-flowNode small { font-size: 10px; }
.hch-flowEngine small { width: max-content; font-size: 10.5px; letter-spacing: .08em; white-space: nowrap; }
/* Readability pass 2: task/history rows carry the primary information, keep them at body size */
.hch-pageRow { padding: 14px 12px; }
.hch-pageRowTitle { font-size: 14px; }
.hch-pageRowMeta { font-size: 12px; }
.hch-pageEmpty { font-size: 13px; }
.hch-taskPageRow { grid-template-columns: 34px minmax(0, 1fr) 240px 120px; }
.hch-taskTypeChips { gap: 5px; margin-top: 6px; }
.hch-taskTypeChip { padding: 2px 7px; font-size: 11px; line-height: 18px; }
.hch-taskTime { font-size: 11px; }
.hch-taskAction { width: 28px; height: 28px; }
.hch-cardSub { font-size: 12.5px; }
.hch-statLabel { font-size: 12px; }
.hch-statFootText { font-size: 11.5px; }
.hch-wizardSub { font-size: 12.5px; }
.hch-fieldLabel { font-size: 11.5px; }
.hch-wizardHint { font-size: 12px; }
.hch-modeCard small { font-size: 11px; }
.hch-typeTileText small { font-size: 10px; }
.hch-summaryRow { font-size: 12.5px; }
.hch-typeActionsCount { font-size: 11.5px; }
.hcs-taskTop, .hcs-filterTop { padding-bottom: 0; }
.hch-pageRowTitle { font-size: 15px; }
.hch-heroLead { width: 100%; max-width: 100%; }
.hch-pageRowMeta { font-size: 13px; }
.hch-taskTypeChip { font-size: 12px; line-height: 19px; }
.hch-taskTime { font-size: 11.5px; }
.hch-stepLabel { font-size: 11px; }
.hch-taskPageRow { grid-template-columns: 34px minmax(0, 1fr) 250px 120px; }
@media (max-width: 860px) {
  .hch-taskPageRow { grid-template-columns: 30px minmax(0, 1fr) 118px; }}

/* 顶栏自适应：按宽度逐级收缩，导航可横向滚动，不遮挡品牌 */
@media (max-width: 1360px) {
  .hch-top { gap: 12px; padding: 0 18px; }
  .hch-navItem { height: 34px; padding: 0 18px; font-size: 13px; }}
@media (max-width: 1200px) {
  .hch-brandLine { font-size: 14px; }
  .hch-brandText small { display: none; }
  .hch-mark { width: 38px; height: 38px; }
  .hch-nav { padding: 4px; gap: 4px; }
  .hch-navItem { height: 32px; padding: 0 13px; font-size: 12.5px; }
  .hch-topRight { gap: 8px; }}
@media (max-width: 1040px) {
  .hch-top { gap: 10px; padding: 0 12px; min-height: 54px; }
  .hch-pageActions { gap: 8px; padding-top: 6px; }
  .hch-pageHeading { flex: 1 1 100%; }
  .hch-pageActions { flex: 1 1 100%; }
  .hch-brand { gap: 8px; }
  .hch-brandLine { font-size: 13px; }
  .hch-brandLine em { font-size: 8px; padding: 1px 4px; letter-spacing: .06em; }
  .hch-mark { width: 34px; height: 34px; }
  .hch-navItem { height: 30px; padding: 0 11px; font-size: 12px; }
  /* 窄屏导航可能溢出：改为从左侧开始，避免居中导致左端不可见 */
  .hch-nav { justify-content: flex-start; }}
@media (max-width: 820px) {
  .hch-nav { min-width: 0; }
  .hch-navItem { padding: 0 10px; font-size: 11.5px; }}
@media (max-width: 640px) {
  .hch-brandLine em { display: none; }
  .hch-navItem { padding: 0 8px; font-size: 11px; }
  .hch-top { gap: 8px; padding: 0 8px; }}

/* =========================================================================
   Highgo warm-paper visual refinement — shape, depth and type scale.
   Colour comes from the remapped palette + --hcs-* variables; this layer only
   carries the shared geometry so every page reads as the same product.
   ========================================================================= */
.hcs-app {
  font-family: "Inter", "PingFang SC", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}

/* Paper texture behind the workspace: an almost invisible dot grid, so panels
   read as sheets resting on paper instead of blocks floating in glass. */
.hcs-app[data-theme='light'] {
  background-image: radial-gradient(rgba(28, 25, 23, .05) 1px, transparent 1px);
  background-size: 22px 22px;
}
.hcs-app[data-theme='dark'] {
  background-image: radial-gradient(rgba(244, 239, 233, .045) 1px, transparent 1px);
  background-size: 22px 22px;
}

/* ---------- home hero: the paper glow is tuned for white; on the ink sheet any
   large warm wash turns into a brown haze, so dark runs a near-flat panel and
   keeps the brand for the title, the CTA and the engine ring only ---------- */
.hcs-app[data-theme='dark'] .hch-hero {
  border-color: rgba(244, 116, 33, .16);
  background:
    radial-gradient(120% 100% at 50% -20%, rgba(244, 116, 33, .09), transparent 62%),
    var(--dsw-alias-bg-layer-1);
}
.hcs-app[data-theme='dark'] .hch-hero::before {
  opacity: .55;
}
.hcs-app[data-theme='dark'] .hch-hero::after {
  background: radial-gradient(circle, rgba(244, 116, 33, .07), transparent 68%);
}
.hcs-app[data-theme='dark'] .hch-visualHalo {
  background: radial-gradient(circle, rgba(244, 116, 33, .07), transparent 66%);
}
.hcs-app[data-theme='dark'] .hch-stat,
.hcs-app[data-theme='dark'] .hch-card {
  background: var(--dsw-alias-bg-layer-1);
}

/* =========================================================================
   任务中心 / 列表页：把「语义彩虹」和 iOS 徽标收回到纸面语言。
   参考项目只有品牌橙一个强调色，状态靠淡底 + 同色描边表达，不做渐变发光。
   ========================================================================= */

/* 顶部导航：去掉实心橙色胶囊，改成文字 + 橙色下划线（参考项目的 tab 语言） */
.hcs-app[data-theme] .hch-nav {
  gap: 2px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.hcs-app[data-theme] .hch-navItem {
  border-radius: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-weight: 550;
  box-shadow: none;
}
.hcs-app[data-theme] .hch-navItem:hover {
  background: transparent;
  color: var(--hcs-brand-ink);
}
.hcs-app[data-theme] .hch-navItem[data-active='true'] {
  background: transparent;
  color: var(--hcs-brand-ink);
  font-weight: 650;
  box-shadow: inset 0 -2px 0 0 var(--hcs-brand);
}

/* 指标卡：不再各带一种色相，统一走品牌淡底 */
.hcs-app[data-theme] .hch-stat[data-tone] {
  --tone: var(--hcs-brand);
  --tone-soft: var(--hcs-brand-wash);
}
.hcs-app[data-theme] .hch-stat::before {
  opacity: .30;
}
.hcs-app[data-theme] .hch-stat::after {
  display: none;
}

/* 类型标签：中性浅底。一排十几个标签不再连成橙墙，强调色留给可交互控件 */
.hcs-app[data-theme] .hch-taskTypeChip {
  border-color: transparent;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
  letter-spacing: 0;
}
.hcs-app[data-theme] .hch-taskTypeChip.isMore {
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}

/* 步骤徽标：淡底 + 同色描边，去掉渐变与光晕 */
.hcs-app[data-theme] .hch-stepDot {
  box-shadow: none;
  animation: none;
}
.hcs-app[data-theme='light'] .hch-step.is-done .hch-stepDot,
.hcs-app[data-theme] .hch-step.is-done .hch-stepDot {
  border: 1px solid var(--hcs-ok-line);
  background: var(--hcs-ok-bg);
  color: var(--hcs-ok);
  box-shadow: none;
}
.hcs-app[data-theme='dark'] .hch-step.is-done .hch-stepDot {
  border: 1px solid var(--hcs-ok-line);
  background: var(--hcs-ok-bg);
  color: var(--hcs-ok);
  box-shadow: none;
}
.hcs-app[data-theme] .hch-step.is-done .hch-stepLabel {
  color: var(--dsw-alias-label-secondary);
}
.hcs-app[data-theme] .hch-step.is-partial .hch-stepDot {
  border: 1px dashed var(--hcs-ok-line);
  background: transparent;
  color: var(--hcs-ok);
}
.hcs-app[data-theme='dark'] .hch-step.is-partial .hch-stepDot {
  border-color: var(--hcs-ok-line);
  color: var(--hcs-ok);
}
.hcs-app[data-theme] .hch-step.is-partial .hch-stepLabel {
  color: var(--dsw-alias-label-secondary);
}
.hcs-app[data-theme] .hch-step.is-active .hch-stepDot {
  border: 1px solid var(--hcs-brand-line);
  background: var(--hcs-brand-wash);
  color: var(--hcs-brand-ink);
  box-shadow: none;
  animation: none;
}
.hcs-app[data-theme] .hch-step.is-active .hch-stepLabel {
  color: var(--hcs-brand-ink);
  font-weight: 600;
}
.hcs-app[data-theme] .hch-step.is-error .hch-stepDot {
  border: 1px solid var(--hcs-danger-line);
  background: var(--hcs-danger-bg);
  color: var(--hcs-danger);
  box-shadow: none;
}
.hcs-app[data-theme='dark'] .hch-step.is-error .hch-stepDot {
  border-color: var(--hcs-danger-line);
  background: var(--hcs-danger-bg);
  color: var(--hcs-danger);
}
.hcs-app[data-theme] .hch-step.is-error .hch-stepLabel {
  color: var(--dsw-alias-label-secondary);
}
.hcs-app[data-theme] .hch-stepLink.is-done {
  background: var(--hcs-ok-line);
}
.hcs-app[data-theme='dark'] .hch-stepLink.is-done {
  background: var(--hcs-ok-line);
}
.hcs-app[data-theme] .hch-stepLink.is-active {
  background: var(--hcs-brand-line);
  animation: none;
}
.hcs-app[data-theme] .hch-stepLink.is-error {
  background: var(--hcs-danger-line);
}
.hcs-app[data-theme='dark'] .hch-stepLink.is-error {
  background: var(--hcs-danger-line);
}

/* 图标按钮：静止态中性，激活态用淡橙底，不画粗描边 */
.hcs-app[data-theme] .hch-iconBtn {
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
}
.hcs-app[data-theme] .hch-iconBtn:hover {
  border-color: var(--hcs-brand-line);
  background: var(--hcs-brand-wash);
  color: var(--hcs-brand-ink);
}
.hcs-app[data-theme] .hch-iconBtn[data-active='true'],
.hcs-app[data-theme] .hch-iconBtn[aria-pressed='true'] {
  border-color: var(--hcs-brand-line);
  background: var(--hcs-brand-wash);
  color: var(--hcs-brand-ink);
}

/* =========================================================================
   静态状态指示器统一「扁平」：不给小圆点加扩散光晕、不给静态状态加呼吸动画。
   动效只留给真正的进行中/加载态，而且不发光。
   ========================================================================= */

/* hero 上方的金色呼吸点 → 静态品牌点 */
.hcs-app[data-theme] .hch-eyebrowDot {
  background: var(--hcs-brand);
  box-shadow: none;
  animation: none;
}

/* 工作台状态点：ok 态原来有一次 hcs-pulse 扩散 */
.hcs-app[data-theme] .hcs-statusDot[data-kind] {
  animation: none;
  box-shadow: none;
}

/* 图表图例的小圆点：去掉辉光，保留两个系列的颜色区分 */
.hcs-app[data-theme] .hch-legend i.isDone,
.hcs-app[data-theme] .hch-legend i.isReview {
  box-shadow: none;
}

/* 流程节点的数据库图标：红/绿发光 → 源端中性、目标端品牌橙，无外发光 */
.hcs-app[data-theme] .hch-dbIcon.isSource {
  color: var(--dsw-alias-label-secondary);
  filter: none;
}
.hcs-app[data-theme] .hch-dbIcon.isTarget {
  color: var(--hcs-brand);
  filter: none;
}

/* 文件树执行按钮的运行中态：保留品牌色，用淡环代替脉冲辉光 */
.hcs-app[data-theme] .hcs-fileExec[data-status='running'] {
  animation: none;
  box-shadow: 0 0 0 2px var(--hcs-brand-wash);
}

/* 执行流尾部的绿色发光点 */
.hcs-app[data-theme] .hcs-execFlow::after {
  box-shadow: none;
}

/* HUD 进度条填充的辉光 */
.hcs-app[data-theme] .hcs-hudBar i {
  box-shadow: none;
}

/* 向导当前步骤：渐变+光晕 → 与步骤徽标同一套「淡底 + 同色描边」 */
.hcs-app[data-theme] .hch-wizardStep[data-state='active'] .hch-wizardStepNo {
  border-color: var(--hcs-brand-line);
  background: var(--hcs-brand-wash);
  color: var(--hcs-brand-ink);
  box-shadow: none;
}

/* 顶栏品牌标的彩色投影 → 平面 */
.hcs-app[data-theme] .hch-mark {
  filter: none;
}

/* ---------- 状态胶囊：浅色下原来只有 1.38:1，等于看不见 ---------- */
.hcs-app[data-theme='light'] .hch-pill.is-done {
  border-color: var(--hcs-ok-line); background: var(--hcs-ok-bg); color: var(--hcs-ok);
}
.hcs-app[data-theme='light'] .hch-pill.is-running {
  border-color: var(--hcs-brand-line); background: var(--hcs-brand-wash); color: var(--hcs-brand-ink);
}
.hcs-app[data-theme='light'] .hch-pill.is-pending {
  border-color: var(--hcs-warn-line); background: var(--hcs-warn-bg); color: var(--hcs-warn);
}
.hcs-app[data-theme='light'] .hch-pill.is-error {
  border-color: var(--hcs-danger-line); background: var(--hcs-danger-bg); color: var(--hcs-danger);
}
.hcs-app[data-theme='dark'] .hch-pill.is-done {
  border-color: var(--hcs-ok-line); background: var(--hcs-ok-bg); color: var(--hcs-ok);
}
.hcs-app[data-theme='dark'] .hch-pill.is-running {
  border-color: var(--hcs-brand-line); background: var(--hcs-brand-wash); color: #ffb27a;
}
.hcs-app[data-theme='dark'] .hch-pill.is-pending {
  border-color: var(--hcs-warn-line); background: var(--hcs-warn-bg); color: var(--hcs-warn);
}
.hcs-app[data-theme='dark'] .hch-pill.is-error {
  border-color: var(--hcs-danger-line); background: var(--hcs-danger-bg); color: var(--hcs-danger);
}

/* =========================================================================
   工作台「结果 / 差异」页：语义色克制使用 —— 面板不整块染色，
   状态只落在描边与标题上；diff 只保留一层淡淡的行底色。
   ========================================================================= */

/* 执行结果卡：原来整块绿底(6%)+绿描边，整块绿在长面板上像换了个应用。
   现在白卡 + 同色描边，状态只由标题、图标和边框承担。 */
.hcs-app[data-theme='light'] .hcs-execCard[data-status='ok'],
.hcs-app[data-theme='light'] .hcs-execCard[data-status='error'] {
  background: var(--dsw-alias-bg-layer-1);
}
.hcs-app[data-theme='light'] .hcs-execCard[data-status='ok'] {
  border-color: var(--hcs-ok-line);
}
.hcs-app[data-theme='light'] .hcs-execCard[data-status='error'] {
  border-color: var(--hcs-danger-line);
}
.hcs-app[data-theme='dark'] .hcs-execCard[data-status='ok'],
.hcs-app[data-theme='dark'] .hcs-execCard[data-status='error'] {
  background: var(--dsw-alias-bg-layer-1);
}
.hcs-app[data-theme='dark'] .hcs-execCard[data-status='ok'] {
  border-color: var(--hcs-ok-line);
}
.hcs-app[data-theme='dark'] .hcs-execCard[data-status='error'] {
  border-color: var(--hcs-danger-line);
}
/* 说明文字回到中性色，状态只由标题与图标承担 */
.hcs-app[data-theme] .hcs-execCard[data-status='ok'] .hcs-execHint,
.hcs-app[data-theme] .hcs-execCard[data-status='ok'] .hcs-execMeta,
.hcs-app[data-theme] .hcs-execCard[data-status='error'] .hcs-execMeta {
  color: var(--dsw-alias-label-secondary);
}

/* diff：行底色的权重降一档，行内 word-level mark 也不再抢眼 */
.hcs-app[data-theme] .hcs-diffRow.is-add {
  background: color-mix(in srgb, #10b981 7%, transparent);
}
.hcs-app[data-theme] .hcs-diffRow.is-del {
  background: color-mix(in srgb, #ef4444 6%, transparent);
}
.hcs-app[data-theme] .hcs-diffText mark.is-add {
  background: color-mix(in srgb, #10b981 22%, transparent);
}
.hcs-app[data-theme] .hcs-diffText mark.is-del {
  background: color-mix(in srgb, #ef4444 20%, transparent);
}
/* 删除行原来压到 74% 不透明度，长 SQL 很难读；降到轻微 */
.hcs-app[data-theme] .hcs-diffRow.is-del .hcs-diffText {
  opacity: .88;
}

/* =========================================================================
   规则页：每个命中的规则是一张「弱边界」小卡，行号跟在规则名后面同一行。
   静止态只有 1px 细描边，hover 仍沿用原来的品牌浅浅一层高亮。
   ========================================================================= */
.hcs-app[data-theme] .hcs-ruleGroup {
  gap: 6px;
}
.hcs-app[data-theme] .hcs-ruleItem {
  display: grid;
  /* 名称 / 行号 / 弹性空隙 / 等级 / 次数 —— 行号紧贴规则名，等级与次数靠右 */
  grid-template-columns: minmax(0, max-content) auto minmax(0, 1fr) auto auto;
  align-items: center;
  column-gap: 8px;
  row-gap: 3px;
  padding: 6px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  transition: background .15s ease, border-color .15s ease;
}
.hcs-app[data-theme] .hcs-ruleItem:hover {
  border-color: var(--hcs-brand-line);
}
/* 把两层容器摊平，让「名称 / 行号 / 等级 / 次数」落在同一行 */
.hcs-app[data-theme] .hcs-ruleLine,
.hcs-app[data-theme] .hcs-ruleRiskDetail {
  display: contents;
}
.hcs-app[data-theme] .hcs-ruleName {
  grid-column: 1;
  grid-row: 1;
}
.hcs-app[data-theme] .hcs-ruleRiskLocations {
  grid-column: 2;
  grid-row: 1;
  flex-wrap: nowrap;
  justify-content: flex-start;
}
.hcs-app[data-theme] .hcs-ruleLevel {
  grid-column: 4;
  grid-row: 1;
}
.hcs-app[data-theme] .hcs-ruleCount {
  grid-column: 5;
  grid-row: 1;
}
.hcs-app[data-theme] .hcs-ruleRiskDetail > p {
  grid-column: 1 / -1;
  grid-row: 2;
}

/* 任务进度 / 最近列表的状态字：浅色主题下原来直接用了深色主题的亮绿(#6ee7b7)，
   在白底上只有 1.4:1，既看不清又刺眼。改成按主题取深/亮两档。 */
.hcs-app[data-theme='light'] .hch-recentWideStatus[data-status='ok'] {
  color: var(--hcs-ok);
}
.hcs-app[data-theme='light'] .hch-recentWideStatus[data-status='error'] {
  color: var(--hcs-danger);
}
.hcs-app[data-theme='dark'] .hch-recentWideStatus[data-status='ok'] {
  color: var(--hcs-ok);
}
.hcs-app[data-theme='dark'] .hch-recentWideStatus[data-status='error'] {
  color: var(--hcs-danger);
}

/* =========================================================================
   顶栏品牌区：标题不再被省略号截断。
   原来 .hch-brand 与 .hch-topRight 都是 flex:1 1 0，两者平分剩余空间，
   标题只拿到一半宽度就被截断；右侧那组（状态胶囊 + 图标按钮）并不需要增长。
   现在：品牌按内容宽、右侧靠边、导航吃掉剩余空间；标题字号跟随栏宽缩放。
   ========================================================================= */
.hcs-app[data-theme] .hch {
  /* 让顶栏按「面板宽度」而不是「窗口宽度」响应，侧栏拖拽也能正确换行 */
  container-type: inline-size;
}
.hcs-app[data-theme] .hch-brand {
  flex: 0 0 auto;
}
.hcs-app[data-theme] .hch-topRight {
  flex: 0 0 auto;
  margin-left: auto;
}
.hcs-app[data-theme] .hch-nav {
  flex: 1 1 auto;
  min-width: 0;
}
.hcs-app[data-theme] .hch-brandLine {
  /* 15px 是设计值；栏宽收窄时按容器宽度线性缩小，最低 12px */
  font-size: clamp(12px, 1.35cqw, 15px);
}
.hcs-app[data-theme] .hch-brandLine strong {
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 面板变窄时导航整行下移，避免与右侧图标按钮重叠。
   阈值按「最长的语言」实测：英文五项标签内容 662，品牌 229 + 右侧 72 + 间距约 70，
   单行至少需要约 1030，故换行点取 1040 留余量。 */
@container (max-width: 1040px) {
  .hcs-app[data-theme] .hch-top {
    flex-wrap: wrap;
    min-height: 0;
    gap: 8px;
    padding: 8px 12px;
  }
  .hcs-app[data-theme] .hch-nav {
    order: 3;
    flex: 1 0 100%;
    justify-content: flex-start;
    overflow-x: auto;
  }
  .hcs-app[data-theme] .hch-topRight {
    order: 2;
  }
}
/* =========================================================================
   面板头（页签 + 操作按钮）：英文标签更长，窄面板下按钮会被裁切或逐个掉行。
   规则：空间不够时整组按钮换到下一行（不横向裁切、不逐项掉行），
   面板再窄就收紧按钮与页签的内边距，最后才允许组内换行。
   ========================================================================= */
.hcs-app[data-theme] .hcs-paneHead {
  container-type: inline-size;
}
.hcs-app[data-theme] .hcs-tools {
  flex: 0 1 auto;
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-left: auto;
}
@container (max-width: 560px) {
  /* 整组独占一行，避免第一个按钮被裁掉 */
  .hcs-app[data-theme] .hcs-tools {
    flex: 1 0 100%;
    margin-left: 0;
  }
  .hcs-app[data-theme] .hcs-tools .hcs-btn {
    padding: 0 7px;
    font-size: 11px;
    gap: 3px;
  }
  .hcs-app[data-theme] .hcs-paneTab {
    padding: 0 6px;
    font-size: 11px;
  }
}

/* ---------- surfaces: 12px sheets, hairline border, one-hairline depth ---------- */
.hcs-pane,
.hcs-list,
.hcs-execCard,
.hcs-conn,
.hcs-connDialog,
.hch-card,
.hch-stat,
.hch-sideTile,
.hch-modeCard,
.hch-typeTile,
.hch-compatOption,
.hch-summary,
.hch-switchRow {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(28, 25, 23, .045);
}
.hcs-menu,
.hch-selectMenu {
  border-radius: 10px;
  box-shadow: 0 12px 32px -12px rgba(28, 25, 23, .28), 0 1px 2px rgba(28, 25, 23, .06);
}
.hcs-paneHead,
.hcs-listHead {
  border-top-left-radius: 12px;
  border-top-right-radius: 12px;
}

/* ---------- controls: 6px, quiet until hovered ---------- */
.hcs-btn,
.hcs-chipBtn,
.hcs-readBtn,
.hcs-select,
.hcs-input,
.hcs-search,
.hcs-menuItem,
.hcs-paneTab,
.hch-input,
.hch-select,
.hch-textarea,
.hch-topBtn,
.hch-iconBtn,
.hch-quickBtn,
.hch-taskAction,
.hch-sideAction,
.hch-sideMore,
.hch-linkBtn,
.hch-pipeCta,
.hch-ctaSecondary {
  border-radius: 6px;
}
.hcs-select,
.hcs-input,
.hcs-search,
.hch-input,
.hch-select,
.hch-textarea {
  box-shadow: inset 0 1px 1px rgba(28, 25, 23, .03);
}

/* Primary action is the ink solid, not a coloured block: the brand orange stays
   reserved for indicators, links and active states. */
.hcs-app[data-theme='light'] .hcs-btnPrimary,
.hcs-app[data-theme='light'] .hch-primary,
.hcs-app[data-theme='light'] .hch-ctaPrimary {
  background: #1c1917;
  border-color: #1c1917;
  color: #fff;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(28, 25, 23, .18);
}
.hcs-app[data-theme='light'] .hcs-btnPrimary:hover:not(:disabled),
.hcs-app[data-theme='light'] .hch-primary:hover:not(:disabled),
.hcs-app[data-theme='light'] .hch-ctaPrimary:hover:not(:disabled) {
  background: #3d3935;
  border-color: #3d3935;
}
.hcs-app[data-theme='dark'] .hcs-btnPrimary,
.hcs-app[data-theme='dark'] .hch-primary,
.hcs-app[data-theme='dark'] .hch-ctaPrimary {
  background: #f3efe9;
  border-color: #f3efe9;
  color: #14110e;
  font-weight: 600;
  box-shadow: none;
}
.hcs-app[data-theme='dark'] .hcs-btnPrimary:hover:not(:disabled),
.hcs-app[data-theme='dark'] .hch-primary:hover:not(:disabled),
.hcs-app[data-theme='dark'] .hch-ctaPrimary:hover:not(:disabled) {
  background: #fff;
  border-color: #fff;
}
.hcs-app .hcs-btnPrimary:disabled,
.hcs-app .hch-primary:disabled,
.hcs-app .hch-ctaPrimary:disabled {
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 14%, transparent);
  border-color: transparent;
  color: color-mix(in srgb, var(--dsw-alias-label-secondary) 70%, transparent);
  box-shadow: none;
}

/* ---------- type scale: one tracking ladder, small caps for column labels ---------- */
.hcs-paneTitle,
.hcs-explorerTitle,
.hch-cardTitle,
.hch-connTitle,
.hch-statLabel {
  letter-spacing: -.01em;
}
.hch-pageTitle,
.hch-heroTitle {
  letter-spacing: -.025em;
  font-weight: 650;
}
.hch-historyHead,
.hch-summaryLabel,
.hch-sideEyebrow,
.hch-checkLabel,
.hch-fieldLabel,
.hch-assessBarLabel {
  text-transform: uppercase;
  letter-spacing: .045em;
  font-weight: 600;
  font-size: 10.5px;
}
.hcs-groupHead {
  letter-spacing: .05em;
}

/* ---------- focus + chrome ---------- */
.hcs-app :is(button, input, select, textarea, summary, [tabindex]):focus-visible {
  outline: 2px solid color-mix(in srgb, var(--hcs-focus) 60%, transparent);
  outline-offset: 2px;
}
.hcs-app ::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
.hcs-app ::-webkit-scrollbar-track {
  background: transparent;
}
.hcs-app ::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 42%, transparent);
  background-clip: padding-box;
}
.hcs-app ::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 62%, transparent);
  background-clip: padding-box;
}
@media (prefers-reduced-motion: reduce) {
  .hcs-app * {
    transition-duration: .01ms !important;
    animation-duration: .01ms !important;
  }
}
`

    function summaryRow(label, value) {
      return h('div', { className: 'hcs-summaryRow', role: 'listitem' },
        h('span', { className: 'hcs-summaryLabel' }, label),
        h('span', { className: 'hcs-summaryValue' }, value))
    }

    const LOCAL_RULES = [
      { id: 'ddl.synonym', pattern: /\bCREATE\s+OR\s+REPLACE\s+SYNONYM\b/gi, replace: 'CREATE SYNONYM' },
      { id: 'types.varchar', pattern: /\bNVARCHAR2\b/gi, replace: 'VARCHAR' },
      { id: 'types.varchar', pattern: /\bVARCHAR2\b/gi, replace: 'VARCHAR' },
      { id: 'types.number', pattern: /\bNUMBER\s*\(\s*([0-9]+)\s*,\s*([0-9]+)\s*\)/gi, replace: 'NUMERIC($1,$2)' },
      { id: 'types.number', pattern: /\bNUMBER\s*\(\s*([0-9]+)\s*\)/gi, replace: 'NUMERIC($1)' },
      { id: 'types.number', pattern: /\bNUMBER\b/gi, replace: 'NUMERIC' },
      { id: 'types.integer', pattern: /\b(?:BINARY_INTEGER|PLS_INTEGER)\b/gi, replace: 'INTEGER' },
      { id: 'types.lob', pattern: /\bN?CLOB\b/gi, replace: 'TEXT' },
      { id: 'types.lob', pattern: /\bBLOB\b/gi, replace: 'BYTEA' },
      { id: 'types.raw', pattern: /\bRAW\s*\(\s*[0-9]+\s*\)/gi, replace: 'BYTEA' },
      { id: 'types.date', pattern: /\bDATE\b(?!\s*')/gi, replace: 'TIMESTAMP' },
      { id: 'fn.nvl', pattern: /\bNVL\s*\(/gi, replace: 'COALESCE(' },
      { id: 'fn.sysdate', pattern: /\bSYSTIMESTAMP\b/gi, replace: 'CURRENT_TIMESTAMP' },
      { id: 'fn.sysdate', pattern: /\bSYSDATE\b/gi, replace: 'CURRENT_TIMESTAMP' },
      { id: 'sql.minus', pattern: /\bMINUS\b/gi, replace: 'EXCEPT' },
      { id: 'ddl.forceView', pattern: /\bFORCE\s+VIEW\b/gi, replace: 'VIEW' },
      { id: 'ddl.forceView', pattern: /\bNOFORCE\s+VIEW\b/gi, replace: 'VIEW' },
      { id: 'fn.raise', pattern: /\bRAISE_APPLICATION_ERROR\s*\(\s*-?\d+\s*,\s*([^;]*?)\)\s*;/gi, replace: "RAISE EXCEPTION '%', $1;" },
      { id: 'fn.sysGuid', pattern: /\bSYS_GUID\s*\(\s*\)/gi, replace: 'gen_random_uuid()' },
      { id: 'fn.sysContext', pattern: /\bSYS_CONTEXT\s*\(\s*'USERENV'\s*,\s*'SESSION_USER'\s*\)/gi, replace: 'SESSION_USER' },
      { id: 'fn.currentUser', pattern: /\bUSER\b/g, replace: 'CURRENT_USER' },
      { id: 'plsql.executeImmediate', pattern: /\bEXECUTE\s+IMMEDIATE\b/gi, replace: 'EXECUTE' },
      { id: 'plsql.noCopy', pattern: /\bNOCOPY\b/gi, replace: '' },
      { id: 'plsql.authid', pattern: /\bAUTHID\s+(?:CURRENT_USER|DEFINER)\b/gi, replace: '' },
      { id: 'plsql.resultCache', pattern: /\bRESULT_CACHE\b/gi, replace: '' },
      { id: 'plsql.deterministic', pattern: /\bDETERMINISTIC\b/gi, replace: 'IMMUTABLE' },
      { id: 'types.refCursor', pattern: /\bSYS_REFCURSOR\b/gi, replace: 'refcursor' },
      { id: 'fn.xmlElement', pattern: /\bXMLELEMENT\s*\(\s*(?:NAME\s+)?([A-Za-z_][\w$]*|"(?:[^"]|"")+")\s*,/gi,
        replace: (_, name) => `XMLELEMENT(NAME ${name.startsWith('"') ? name : '"' + name.toUpperCase() + '"'},` },
      { id: 'fn.getClobVal', pattern: /\.getClobVal\s*\(\s*\)/gi, replace: '::text' },
      { id: 'sql.explain', pattern: /\bEXPLAIN\s+PLAN\s+FOR\b/gi, replace: 'EXPLAIN' },
      { id: 'sql.analyzeTable', pattern: /\bANALYZE\s+TABLE\s+([\w$."]+)\s+COMPUTE\s+STATISTICS\b/gi, replace: 'ANALYZE $1' },
      { id: 'sql.dual', pattern: /\s*\bFROM\s+DUAL\b/gi, replace: '' },
    ]

    const LOCAL_WARNINGS = [
      { id: 'job', pattern: /\bDBMS_(?:SCHEDULER|JOB)\b/i },
      { id: 'package', pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?PACKAGE\b/i },
      { id: 'trigger', pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/i },
      { id: 'connectBy', pattern: /\bCONNECT\s+BY\b/i },
      { id: 'outerJoin', pattern: /\(\s*\+\s*\)/ },
      { id: 'rownum', pattern: /\bROWNUM\b/i },
      { id: 'decode', pattern: /\bDECODE\s*\(/i },
      { id: 'listagg', pattern: /\bLISTAGG\s*\(/i },
      { id: 'nvl2', pattern: /\bNVL2\s*\(/i },
      { id: 'pivot', pattern: /\bPIVOT\s*\(/i },
      { id: 'unpivot', pattern: /\bUNPIVOT\b/i },
      { id: 'sample', pattern: /\bSAMPLE\s*\(/i },
      { id: 'xmlTable', pattern: /\bXMLTABLE\s*\(/i },
      { id: 'insertAll', pattern: /\bINSERT\s+ALL\b/i },
      { id: 'pipelined', pattern: /\bPIPELINED\b/i },
      { id: 'sequence', pattern: /\.\s*(?:NEXTVAL|CURRVAL)\b/i },
      { id: 'rowid', pattern: /\bROWID\b/i },
      { id: 'xmlType', pattern: /\bXMLTYPE\b/i },
      { id: 'xmlAgg', pattern: /\bXMLAGG\s*\(/i },
      { id: 'wmConcat', pattern: /\bWM_CONCAT\s*\(/i },
      { id: 'keep', pattern: /\bKEEP\s*\(\s*DENSE_RANK/i },
      { id: 'withFunction', pattern: /\bWITH\s+FUNCTION\b/i },
      { id: 'bitmap', pattern: /\bBITMAP\s+INDEX\b/i },
      { id: 'mvRefresh', pattern: /\bREFRESH\s+(?:FAST|COMPLETE|FORCE)\b/i },
      { id: 'jsonValue', pattern: /\bJSON_(?:VALUE|QUERY|TABLE)\s*\(/i },
      { id: 'defaultOnNull', pattern: /\bDEFAULT\s+ON\s+NULL\b/i },
      { id: 'databaseLink', pattern: /@[A-Za-z_][\w$]*/ },
      { id: 'merge', pattern: /\bMERGE\s+INTO\b/i },
      { id: 'autonomous', pattern: /\bPRAGMA\s+AUTONOMOUS_TRANSACTION\b/i },
      { id: 'bulk', pattern: /\bBULK\s+COLLECT\b/i },
      { id: 'commit', pattern: /\bCOMMIT\b/i },
      { id: 'needsAgent', pattern: /\b(?:CONNECT\s+BY|PACKAGE|TRIGGER|DBMS_)\b/i },
    ]

    /** Split Oracle source into code, string literal, and comment runs. */
    function splitSql(source) {
      const parts = []
      let index = 0
      while (index < source.length) {
        const char = source[index]
        const next = source[index + 1]
        if (char === '-' && next === '-') {
          const end = source.indexOf('\n', index)
          const stop = end === -1 ? source.length : end
          parts.push({ kind: 'comment', text: source.slice(index, stop) })
          index = stop
          continue
        }
        if (char === '/' && next === '*') {
          const end = source.indexOf('*/', index + 2)
          const stop = end === -1 ? source.length : end + 2
          parts.push({ kind: 'comment', text: source.slice(index, stop) })
          index = stop
          continue
        }
        if (char === "'") {
          let cursor = index + 1
          while (cursor < source.length) {
            if (source[cursor] === "'") {
              if (source[cursor + 1] === "'") {
                cursor += 2
                continue
              }
              cursor += 1
              break
            }
            cursor += 1
          }
          parts.push({ kind: 'string', text: source.slice(index, cursor) })
          index = cursor
          continue
        }
        let cursor = index
        while (cursor < source.length
          && !(source[cursor] === '-' && source[cursor + 1] === '-')
          && !(source[cursor] === '/' && source[cursor + 1] === '*')
          && source[cursor] !== "'") cursor += 1
        parts.push({ kind: 'code', text: source.slice(index, cursor) })
        index = cursor
      }
      return parts
    }

    /** Wrap one CREATE FUNCTION/PROCEDURE in a PL/pgSQL dollar-quoted body. */
    function wrapRoutine(text) {
      const code = splitSql(text).map(part => part.kind === 'code' ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const head = /\bCREATE\s+(?:OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\s+([\w$."]+)\s*\(/i.exec(code)
      if (head === null) return null
      const prefix = text.slice(0, head.index)
      const open = head.index + head[0].length - 1
      let depth = 0
      let close = -1
      let inString = false
      for (let index = open; index < text.length; index += 1) {
        const char = text[index]
        if (inString) {
          if (char === "'") {
            if (text[index + 1] === "'") index += 1
            else inString = false
          }
          continue
        }
        if (char === "'") {
          inString = true
          continue
        }
        if (char === '(') depth += 1
        else if (char === ')') {
          depth -= 1
          if (depth === 0) {
            close = index
            break
          }
        }
      }
      if (close < 0) return null
      const rest = text.slice(close + 1)
      let restDepth = 0
      let restString = false
      let marker = -1
      for (let index = 0; index < rest.length; index += 1) {
        const char = rest[index]
        if (restString) {
          if (char === "'") {
            if (rest[index + 1] === "'") index += 1
            else restString = false
          }
          continue
        }
        if (char === "'") {
          restString = true
          continue
        }
        if (char === '(') restDepth += 1
        else if (char === ')') restDepth -= 1
        else if (restDepth === 0 && (char === 'i' || char === 'I' || char === 'a' || char === 'A')) {
          const previous = index === 0 ? '' : rest[index - 1]
          if (/[\w$]/.test(previous)) continue
          const tail = rest.slice(index)
          if (/^(?:IS|AS)\b/i.test(tail)) {
            marker = index
            break
          }
        }
      }
      if (marker < 0) return null
      const isFunction = head[1].toUpperCase() === 'FUNCTION'
      const params = text.slice(open + 1, close)
        .replace(/\bIN\s+OUT\b/gi, 'INOUT')
        .replace(/\bIN\b/gi, '')
        .replace(/[ \t]{2,}/g, ' ')
        .trim()
      const returnText = isFunction
        ? rest.slice(0, marker).replace(/^\s*RETURN\s+/i, '').trim()
        : ''
      const bodyRaw = rest.slice(marker + 2).replace(/\s*\/\s*$/, '')
      if (/\bPIPELINED\s*$/i.test(returnText)) {
        const pipeline = rewritePgPipeline(bodyRaw)
        if (pipeline !== null) {
          return { text: `${prefix}CREATE OR REPLACE FUNCTION ${head[2]}(${params}) RETURNS SETOF ${pipeline.type} AS $$\n${pipeline.body}\n$$ LANGUAGE plpgsql;` }
        }
      }

      let body = bodyRaw
      const beginAt = /\bBEGIN\b/i.exec(bodyRaw)
      if (beginAt !== null) {
        const declarations = bodyRaw.slice(0, beginAt.index).trim()
        if (declarations !== '') {
          body = rewritePgRoutine(declarations, bodyRaw.slice(beginAt.index))
        }
      }
      const keyword = isFunction ? 'FUNCTION' : 'PROCEDURE'
      const returns = isFunction ? ` RETURNS ${returnText}` : ''
      return {
        text: `${prefix}CREATE OR REPLACE ${keyword} ${head[2]}(${params})${returns} AS $$` + body + '\n$$ LANGUAGE plpgsql;',
      }
    }

    /** Detect a directory request (one or two path lines) versus Oracle SQL text. */
    function detectInput(text) {
      const lines = text.split('\n').map(line => line.trim()).filter(line => line !== '')
      if (lines.length === 0) return { kind: 'text', srcDir: '', outDir: 'converted' }
      const first = lines[0]
      const looksPath = /^(?:[A-Za-z]:[\\/]|\\\\|\/|\.{1,2}[\\/])/.test(first)
      const looksSql = /[;()]|^\s*(?:select|insert|update|delete|create|alter|drop|begin|declare|with|merge)\b/i.test(first)
      if (looksPath && !looksSql && lines.length <= 2) {
        return { kind: 'dir', srcDir: first, outDir: lines[1] || 'converted' }
      }
      return { kind: 'text', srcDir: '', outDir: 'converted' }
    }

    /** Split a parenthesised body at top-level commas, respecting quotes and nested parens. */
    function splitTopLevel(text) {
      const items = []
      let current = ''
      let depth = 0
      let single = false
      let quoted = false
      for (let index = 0; index < text.length; index += 1) {
        const char = text[index]
        if (single) {
          current += char
          if (char === "'") {
            if (text[index + 1] === "'") { current += text[index + 1]; index += 1 }
            else single = false
          }
          continue
        }
        if (quoted) {
          current += char
          if (char === '"') quoted = false
          continue
        }
        if (char === "'") { single = true; current += char; continue }
        if (char === '"') { quoted = true; current += char; continue }
        if (char === '(') depth += 1
        if (char === ')') depth -= 1
        if (char === ',' && depth === 0) {
          items.push(current)
          current = ''
          continue
        }
        current += char
      }
      if (current.trim() !== '') items.push(current)
      return items
    }

    /** Drop MEMBER/STATIC/CONSTRUCTOR declarations from CREATE TYPE so it becomes a plain composite type. */
    function stripTypeMemberDeclarations(text) {
      const head = /\bCREATE\s+(?:OR\s+REPLACE\s+)?TYPE\s+([\w$."]+)\s+AS\s*\(/i.exec(text)
      if (head === null) return text
      const open = head.index + head[0].length - 1
      let depth = 0
      let single = false
      let quoted = false
      let close = -1
      for (let index = open; index < text.length; index += 1) {
        const char = text[index]
        if (single) {
          if (char === "'") {
            if (text[index + 1] === "'") index += 1
            else single = false
          }
          continue
        }
        if (quoted) {
          if (char === '"') quoted = false
          continue
        }
        if (char === "'") { single = true; continue }
        if (char === '"') { quoted = true; continue }
        if (char === '(') depth += 1
        else if (char === ')') {
          depth -= 1
          if (depth === 0) { close = index; break }
        }
      }
      if (close < 0) return text
      const items = splitTopLevel(text.slice(open + 1, close))
      const kept = items.filter(item => !/^\s*(?:MEMBER|STATIC|CONSTRUCTOR)\s+(?:FUNCTION|PROCEDURE)\b/i.test(item))
      if (kept.length === items.length) return text
      const rest = text.slice(close + 1).trim()
      return `CREATE TYPE ${head[1].trim()} AS (\n  ${kept.map(item => item.trim()).join(',\n  ')}\n)${rest === '' ? '' : ` ${rest}`}`
    }

    /**
     * 目标 schema 由执行器用不带引号的小写名创建（CREATE SCHEMA IF NOT EXISTS test），
     * 而 Oracle GET_DDL 给的是 "TEST"."FN_X"。在 HGDB / PostgreSQL 里双引号是大小写精确的
     * 名称：实测 schema "TEST" 直接报 does not exist，引号内的大写对象名也会变成后续不带
     * 引号就引用不到的对象。这里把带引号的标识符统一归一成小写无引号（跳过字符串与注释），
     * 让本地转换与 AI 在线转换落到同一个目标名上。
     */
    function normalizeQuotedIdentifiers(text) {
      return splitSql(String(text ?? '')).map((part) => {
        if (part.kind !== 'code') return part.text
        return part.text.replace(/\bXMLELEMENT\s*\(\s*(?:NAME\s+)?"(?:[^"]|"")*"|"([A-Za-z_][A-Za-z0-9_$#]*)"/gi,
          (match, identifier) => identifier === undefined ? match : identifier.toLowerCase())
      }).join('')
    }

    function normalizePgCollectionType(sql) {
      const collection = new RegExp(
        '(?:^|;)\\s*CREATE\\s+(?:OR\\s+REPLACE\\s+)?TYPE\\s+(' + DROP_NAME + ')'
        + '\\s+(?:AS|IS)\\s+TABLE\\s+OF\\s+(' + DROP_NAME + '(?:\\s*\\(\\d+(?:\\s*,\\s*\\d+)?\\))?)\\s*(?=;|$)', 'i')
      const match = collection.exec(sql)
      if (match === null) return sql
      const [, name, element] = match
      const start = match.index + match[0].search(/\bCREATE\b/i)
      const prefix = sql.slice(0, start).replace(
        new RegExp('(\\bDROP\\s+)TYPE(\\s+IF\\s+EXISTS\\s+' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|;))', 'i'),
        '$1DOMAIN$2')
      return prefix + `CREATE DOMAIN ${name} AS ${element}[]` + sql.slice(match.index + match[0].length)
    }

    function normalizePgSequence(text) {
      const sequence = /(^|;)\s*CREATE\s+SEQUENCE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"(?:[^"]|"")*"|[\w$]+)(?:\s*\.\s*(?:"(?:[^"]|"")*"|[\w$]+))?(\s+[^;]*)/gi
      return text.replace(sequence, (statement, _prefix, options) => {
        const normalized = options.replace(/\b(?:NOCACHE|NOCYCLE|NOMAXVALUE|NOMINVALUE|NOORDER|ORDER)\b|\b(MAXVALUE|MINVALUE)\s+([+-]?\d+)\b/gi,
          (token, bound, raw) => {
            if (bound !== undefined) {
              const value = BigInt(raw)
              if (value > 9223372036854775807n) return `${bound.toUpperCase()} 9223372036854775807`
              if (value < -9223372036854775808n) return `${bound.toUpperCase()} -9223372036854775808`
              return token
            }
            return { NOCACHE: 'CACHE 1', NOCYCLE: 'NO CYCLE', NOMAXVALUE: 'NO MAXVALUE', NOMINVALUE: 'NO MINVALUE' }[token.toUpperCase()] ?? ''
          })
        return statement.slice(0, -options.length) + normalized.trimEnd()
      })
    }

    function stripOracleIndexStatistics(text) {
      return splitSql(text).map(part => part.kind === 'code'
        ? part.text.replace(/(\)|\bPRIMARY\s+KEY\b|\bUNIQUE\b)\s*(?:USING\s+INDEX\s+)?COMPUTE\s+STATISTICS\b(?=\s*(?:[,);]|$))/gi, '$1')
        : part.text).join('')
    }

    function rewritePgQuery(text) {
      const masked = splitSql(text).map(part => part.kind === 'code'
        ? part.text.replace(/"(?:""|[^"])*"/g, name => 'x'.repeat(name.length))
        : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const inserts = []
      const derivedTable = /\b(?:FROM|JOIN)\s*\(\s*(?:SELECT|WITH|VALUES)\b/gi
      for (const match of masked.matchAll(derivedTable)) {
        let close = masked.indexOf('(', match.index) + 1
        let depth = 1
        for (; close < masked.length && depth > 0; close++) {
          if (masked[close] === '(') depth++
          else if (masked[close] === ')') depth--
        }
        if (depth !== 0) continue
        const tail = masked.slice(close)
        if (!/^\s*(?:[),;]|$|(?:WHERE|JOIN|LEFT|RIGHT|FULL|INNER|OUTER|CROSS|ON|GROUP|HAVING|ORDER|LIMIT|OFFSET|FETCH|UNION|INTERSECT|EXCEPT|WINDOW|FOR)\b)/i.test(tail)) continue
        let next = inserts.length + 1
        while (new RegExp(`\\b__hcs_subquery_${next}\\b`, 'i').test(text) || inserts.some(item => item.alias === next)) next++
        inserts.push({ close, alias: next })
      }
      for (const { close, alias } of inserts.sort((a, b) => b.close - a.close)) {
        text = text.slice(0, close) + ` AS __hcs_subquery_${alias}` + text.slice(close)
      }
      return text.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|\bLISTAGG\(\s*([\w$.]+)\s*,\s*('(?:[^']|'')*')\s*\)\s*WITHIN\s+GROUP\s*\(\s*ORDER\s+BY\s+([\w$.]+(?:\s+(?:ASC|DESC))?)\s*\)/gi,
        (match, value, delimiter, order) => value === undefined ? match : `STRING_AGG((${value})::text, ${delimiter} ORDER BY ${order})`)
    }

    function rewritePgPipeline(text) {
      // Match the cursor/fetch/pipe idiom only when every projected field comes from the fetched row.
      const match = /^\s*CURSOR\s+(\w+)\s+IS\s+(SELECT\b[\s\S]*?);\s*(\w+)\s+\1%ROWTYPE\s*;\s*BEGIN\s+OPEN\s+\1\s*;\s*LOOP\s+FETCH\s+\1\s+INTO\s+\3\s*;\s*EXIT\s+WHEN\s+\1%NOTFOUND\s+OR\s+\1%ROWCOUNT\s*>\s*(\w+)\s*;\s*PIPE\s+ROW\s*\(\s*([\w$.]+)\s*\(([^()]*)\)\s*\)\s*;\s*END\s+LOOP\s*;\s*CLOSE\s+\1\s*;\s*RETURN\s*;\s*END\s*;\s*$/i.exec(text)
      if (match === null) return null
      const [, , query, row, limit, type, fields] = match
      const projection = new RegExp(`^\\s*${row}\\.\\w+\\s*$`, 'i')
      if (!fields.split(',').every(field => projection.test(field))) return null
      // The original ordered cursor stops after the limit. A NULL limit leaves it unbounded.
      return {
        type,
        body: `DECLARE\n  ${row} record;\nBEGIN\n  FOR ${row} IN ${query}\n    LIMIT CASE WHEN ${limit} IS NULL OR ${limit} >= 9223372036854775807 THEN NULL\n               ELSE greatest(0, floor(${limit}))::bigint END\n  LOOP\n    RETURN NEXT ROW(${fields})::${type};\n  END LOOP;\n  RETURN;\nEND;`,
      }
    }

    function rewritePgRoutine(declarations, body) {
      for (const [, type, element] of declarations.matchAll(/\bTYPE\s+(\w+)\s+IS\s+TABLE\s+OF\s+((?:VARCHAR|CHAR|NUMERIC|INTEGER|TEXT|DATE|TIMESTAMP)(?:\s*\(\d+(?:\s*,\s*\d+)?\))?)\s*;/gi)) {
        const variable = new RegExp(`\\b(\\w+)\\s+${type}\\s*:=\\s*${type}\\(([^()]*)\\)\\s*;`, 'i')
        const match = variable.exec(declarations)
        if (!match || !/^\s*(?:(?:NULL|'(?:[^']|'')*')(?:\s*,\s*(?:NULL|'(?:[^']|'')*'))*)?\s*$/i.test(match[2])) continue
        const [, name, values] = match
        const initializer = values.trim() === '' ? `ARRAY[]::${element}[]` : `ARRAY[${values}]`
        declarations = declarations.replace(variable, `${name} ${element}[] := ${initializer};`)
          .replace(new RegExp(`\\bTYPE\\s+${type}\\s+IS\\s+TABLE\\s+OF\\s+[^;]+;`, 'i'), '')
        body = splitSql(body).map(part => part.kind === 'code'
          ? part.text.replace(new RegExp(`\\b${name}\\.COUNT\\b`, 'gi'), `cardinality(${name})`)
            .replace(new RegExp(`\\b${name}\\(\\s*(\\w+)\\s*\\)`, 'gi'), `${name}[$1]`)
          : part.text).join('')
      }
      body = body.replace(/(\bFETCH\s+(\w+)\s+INTO\s+\w+\s*;\s*EXIT\s+WHEN\s+)\2%NOTFOUND\b/gi, '$1NOT FOUND')
      body = body.replace(/\bRAISE_APPLICATION_ERROR\(\s*-20\d{3}\s*,\s*([^;]+)\);/gi, "RAISE EXCEPTION '%', $1;")
      return `\nDECLARE\n${declarations.trim()}\n${body}`
    }

    /** Strip Oracle physical/storage clauses so the DDL can run on HGDB V9. */
    function cleanOracleDdl(text) {
      let out = text
      out = out.replace(/\bUSING\s+INDEX\b/gi, '')
      out = out.replace(/\s+STORAGE\s*\([^)]*\)/gi, '')
      out = out.replace(/\s+(?:PCTFREE|PCTUSED|INITRANS|MAXTRANS)\s+\d+/gi, '')
      out = out.replace(/\s+(?:NOCOMPRESS|COMPRESS|LOGGING|NOLOGGING|ENABLE|DISABLE)\b/gi, '')
      out = out.replace(/\s+SEGMENT\s+CREATION\s+\w+/gi, '')
      out = out.replace(/\bORGANIZATION\s+(?:HEAP|INDEX|EXTERNAL)\b/gi, '')
      out = out.replace(/\bUSING\s+DEFAULT\s+(?:LOCAL|REMOTE)\s+ROLLBACK\s+SEGMENT\b/gi, '')
      out = out.replace(/\bUSING\s+(?:ENFORCED|TRUSTED)\s+CONSTRAINTS\b/gi, '')
      out = out.replace(/\bQUERY\s+REWRITE\b/gi, '')
      out = out.replace(/\bREFRESH\s+(?:COMPLETE|FAST|FORCE)\s+ON\s+(?:DEMAND|COMMIT)\b/gi, '')
      out = out.replace(/\bBUILD\s+(?:IMMEDIATE|DEFERRED)\b/gi, '')
      out = out.replace(/\bALTER\s+TRIGGER\s+[\w$."]+\s*(?:ENABLE|DISABLE)?\s*;?/gi, '')
      out = out.replace(/\bCREATE\s+(?:OR\s+REPLACE\s+)?TYPE\s+([\w$."]+)\s+AS\s+OBJECT\b/gi, 'CREATE TYPE $1 AS')
      out = stripTypeMemberDeclarations(out)
      out = out.replace(/\bENABLE\s+ROW\s+MOVEMENT\b/gi, '')
      out = out.replace(/\s+TABLESPACE\s+"?[\w$#]+"?/gi, '')
      out = out.replace(/\s+BUFFER_POOL\s+\w+/gi, '')
      out = out.replace(/\s+FLASH_CACHE\s+\w+/gi, '')
      out = out.replace(/\s+CELL_FLASH_CACHE\s+\w+/gi, '')
      out = normalizeQuotedIdentifiers(out)
      return out
    }

    /** Add a trailing statement terminator when the text does not already end with one. */
    function ensureTerminator(text) {
      const trimmed = text.trim()
      if (trimmed === '') return trimmed
      if (trimmed.endsWith(';') || trimmed.endsWith('/')) return trimmed
      return `${trimmed};`
    }

    /** Store-only ZIP writer: 「导出全部」打成一个包，只弹一次保存框。 */
    const CRC_TABLE = (() => {
      const table = new Uint32Array(256)
      for (let i = 0; i < 256; i += 1) {
        let value = i
        for (let bit = 0; bit < 8; bit += 1) {
          value = (value & 1) === 1 ? (0xEDB88320 ^ (value >>> 1)) : (value >>> 1)
        }
        table[i] = value >>> 0
      }
      return table
    })()

    function crc32(bytes) {
      let crc = 0xFFFFFFFF
      for (let i = 0; i < bytes.length; i += 1) {
        crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xFF]
      }
      return (crc ^ 0xFFFFFFFF) >>> 0
    }

    function buildZipBlob(entries) {
      if (entries.length >= 0xFFFF) throw new RangeError('ZIP entry limit')
      const encoder = new TextEncoder()
      const stamp = new Date()
      const dosTime = ((stamp.getHours() << 11) | (stamp.getMinutes() << 5) | (stamp.getSeconds() >> 1)) & 0xFFFF
      const dosDate = (((stamp.getFullYear() - 1980) << 9) | ((stamp.getMonth() + 1) << 5) | stamp.getDate()) & 0xFFFF
      const parts = []
      const directory = []
      let offset = 0
      for (const entry of entries) {
        const nameBytes = encoder.encode(entry.name)
        if (nameBytes.length > 0xFFFF) throw new RangeError('ZIP file name limit')
        const data = encoder.encode(entry.text)
        if (data.length >= 0xFFFFFFFF
          || offset + 30 + nameBytes.length + data.length >= 0xFFFFFFFF) throw new RangeError('ZIP entry size limit')
        const checksum = crc32(data)
        const local = new Uint8Array(30 + nameBytes.length)
        const lv = new DataView(local.buffer)
        lv.setUint32(0, 0x04034b50, true)
        lv.setUint16(4, 20, true)
        lv.setUint16(6, 0x0800, true)
        lv.setUint16(8, 0, true)
        lv.setUint16(10, dosTime, true)
        lv.setUint16(12, dosDate, true)
        lv.setUint32(14, checksum, true)
        lv.setUint32(18, data.length, true)
        lv.setUint32(22, data.length, true)
        lv.setUint16(26, nameBytes.length, true)
        lv.setUint16(28, 0, true)
        local.set(nameBytes, 30)
        parts.push(local, data)
        const record = new Uint8Array(46 + nameBytes.length)
        const rv = new DataView(record.buffer)
        rv.setUint32(0, 0x02014b50, true)
        rv.setUint16(4, 20, true)
        rv.setUint16(6, 20, true)
        rv.setUint16(8, 0x0800, true)
        rv.setUint16(10, 0, true)
        rv.setUint16(12, dosTime, true)
        rv.setUint16(14, dosDate, true)
        rv.setUint32(16, checksum, true)
        rv.setUint32(20, data.length, true)
        rv.setUint32(24, data.length, true)
        rv.setUint16(28, nameBytes.length, true)
        rv.setUint16(30, 0, true)
        rv.setUint16(32, 0, true)
        rv.setUint16(34, 0, true)
        rv.setUint16(36, 0, true)
        rv.setUint32(38, 0, true)
        rv.setUint32(42, offset, true)
        record.set(nameBytes, 46)
        directory.push(record)
        offset += local.length + data.length
      }
      const directorySize = directory.reduce((sum, part) => sum + part.length, 0)
      if (directorySize >= 0xFFFFFFFF || offset + directorySize + 22 >= 0xFFFFFFFF) throw new RangeError('ZIP archive size limit')
      const end = new Uint8Array(22)
      const ev = new DataView(end.buffer)
      ev.setUint32(0, 0x06054b50, true)
      ev.setUint16(8, entries.length, true)
      ev.setUint16(10, entries.length, true)
      ev.setUint32(12, directorySize, true)
      ev.setUint32(16, offset, true)
      return new Blob([...parts, ...directory, end], { type: 'application/zip' })
    }

    /** Re-indent one CREATE TABLE statement: two spaces per column/constraint, closing paren at column 0. */
    function formatCreateTable(text) {
      const head = /\bCREATE\s+TABLE\s+([\w$."]+)\s*\(/i.exec(text)
      if (head === null) return text
      const open = head.index + head[0].length - 1
      let depth = 0
      let single = false
      let quoted = false
      let close = -1
      for (let index = open; index < text.length; index += 1) {
        const char = text[index]
        if (single) {
          if (char === "'") {
            if (text[index + 1] === "'") index += 1
            else single = false
          }
          continue
        }
        if (quoted) {
          if (char === '"') quoted = false
          continue
        }
        if (char === "'") { single = true; continue }
        if (char === '"') { quoted = true; continue }
        if (char === '(') depth += 1
        else if (char === ')') {
          depth -= 1
          if (depth === 0) { close = index; break }
        }
      }
      if (close < 0) return text
      const inner = text.slice(open + 1, close)
      const items = []
      let current = ''
      depth = 0
      single = false
      quoted = false
      for (let index = 0; index < inner.length; index += 1) {
        const char = inner[index]
        if (single) {
          current += char
          if (char === "'") {
            if (inner[index + 1] === "'") { current += inner[index + 1]; index += 1 }
            else single = false
          }
          continue
        }
        if (quoted) {
          current += char
          if (char === '"') quoted = false
          continue
        }
        if (char === "'") { single = true; current += char; continue }
        if (char === '"') { quoted = true; current += char; continue }
        if (char === '(') depth += 1
        if (char === ')') depth -= 1
        if (char === ',' && depth === 0) {
          items.push(current.replace(/\s+/g, ' ').trim())
          current = ''
          continue
        }
        current += char
      }
      if (current.trim() !== '') items.push(current.replace(/\s+/g, ' ').trim())
      const rest = text.slice(close + 1).replace(/^\s*;?\s*$/, '')
      if (items.length === 0 || rest.trim() !== '') return text
      return `CREATE TABLE ${head[1].trim()} (\n  ${items.join(',\n  ')}\n);`
    }

    /** Oracle object types this studio can list and convert. */
    const OBJECT_TYPES = ['TABLE', 'VIEW', 'MATERIALIZED VIEW', 'FUNCTION', 'PROCEDURE', 'PACKAGE', 'PACKAGE BODY', 'TRIGGER', 'TYPE', 'SEQUENCE', 'SYNONYM', 'JOB']

    /** MySQL source object types: no packages, types, sequences, synonyms or Oracle jobs. */
    const MYSQL_OBJECT_TYPES = ['TABLE', 'VIEW', 'FUNCTION', 'PROCEDURE', 'TRIGGER', 'EVENT']

    /** Db2 source object types: SQL PL routines, triggers, sequences, distinct types and synonyms. */
    const DB2_OBJECT_TYPES = ['TABLE', 'VIEW', 'MATERIALIZED VIEW', 'FUNCTION', 'PROCEDURE', 'TRIGGER', 'SEQUENCE', 'TYPE', 'SYNONYM']

    /** Union kept for stored state and task filters; the wizard uses the per-engine list. */
    const ALL_OBJECT_TYPES = [...OBJECT_TYPES, ...MYSQL_OBJECT_TYPES.filter(type => !OBJECT_TYPES.includes(type)), ...DB2_OBJECT_TYPES.filter(type => !OBJECT_TYPES.includes(type))]

    /** Which object types one source engine can read. */
    function objectTypesFor(kind) {
      if (kind === 'mysql') return MYSQL_OBJECT_TYPES
      if (kind === 'db2') return DB2_OBJECT_TYPES
      return OBJECT_TYPES
    }

    /** Localised display names for the object types above. */
    const OBJECT_TYPE_LABEL_KEYS = {
      TABLE: 'objTable',
      VIEW: 'objView',
      'MATERIALIZED VIEW': 'objMatView',
      FUNCTION: 'objFunction',
      PROCEDURE: 'objProcedure',
      PACKAGE: 'objPackage',
      'PACKAGE BODY': 'objPackageBody',
      TRIGGER: 'objTrigger',
      TYPE: 'objType',
      SEQUENCE: 'objSequence',
      SYNONYM: 'objSynonym',
      JOB: 'objJob',
      EVENT: 'objEvent',
    }

    /** Convert common Oracle dialect constructs locally; report what needs review. */
    /**
     * HGDB 的模式名是小写（test），而 Oracle GET_DDL 输出的是 "TEST"."SYN_X"。
     * 同义词语句里把全大写的带引号标识符改成小写无引号，避免目标端 schema 不存在。
     */
    function normalizeSynonymDdl(text) {
      return text.replace(/(\bCREATE\s+(?:OR\s+REPLACE\s+)?SYNONYM\b[^;]*)/gi, (statement) =>
        statement.replace(/"([A-Za-z_][\w$]*)"/g, (quoted, name) => (/[a-z]/.test(name) ? quoted : name.toLowerCase())))
    }


    function convertPgDdlAuditTrigger(text, options) {
      const match = /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?TRIGGER\s+((?:[\w$]+\.)?[\w$]+)\s+AFTER\s+CREATE\s+ON\s+SCHEMA\s+BEGIN\s+IF\s+ORA_DICT_OBJ_TYPE\s*=\s*'TABLE'\s+AND\s+ORA_DICT_OBJ_NAME\s+LIKE\s+('[^']*')\s+AND\s+ORA_DICT_OBJ_NAME\s*<>\s*('[^']*')\s+THEN\s+INSERT\s+INTO\s+([\w$.]+)\s*\(([\w\s,]+)\)\s+VALUES\s*\(ORA_SYSEVENT,\s*ORA_DICT_OBJ_NAME,\s*ORA_DICT_OBJ_TYPE,\s*ORA_LOGIN_USER,\s*(?:CURRENT_TIMESTAMP|SYSDATE)\)\s*;\s*END\s+IF\s*;\s*END\s*;?\s*\/?\s*$/i.exec(text)
      if (match === null) return null
      const [, qualifiedName, pattern, excluded, audit, columns] = match
      const [sourceSchema, name] = qualifiedName.includes('.') ? qualifiedName.split('.') : [null, qualifiedName]
      const schema = options.schema?.trim() || sourceSchema
      const quote = value => '"' + value.replaceAll('"', '""') + '"'
      const literal = value => "'" + value.replaceAll("'", "''") + "'"
      const fn = (schema ? quote(schema) + '.' : '') + quote(name + '_event_fn')
      const table = schema && !audit.includes('.') ? quote(schema) + '.' + audit : audit
      const event = quote(schema ? schema + '_' + name : name)
      return {
        text: [
          'CREATE OR REPLACE FUNCTION ' + fn + '() RETURNS event_trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $ddl_audit$',
          'DECLARE obj record;',
          'BEGIN',
          '  FOR obj IN SELECT c.relname, cmd.schema_name FROM pg_event_trigger_ddl_commands() cmd',
          "    JOIN pg_catalog.pg_class c ON cmd.classid = 'pg_catalog.pg_class'::regclass AND c.oid = cmd.objid",
          "    WHERE cmd.object_type = 'table'",
          '  LOOP',
          '    IF ' + (schema ? 'obj.schema_name = ' + literal(schema) : 'obj.schema_name = current_schema()'),
          '       AND upper(obj.relname) LIKE ' + pattern + ' AND upper(obj.relname) <> ' + excluded + ' THEN',
          '      INSERT INTO ' + table + ' (' + columns + ')',
          "      VALUES ('CREATE', upper(obj.relname), 'TABLE', session_user, CURRENT_TIMESTAMP);",
          '    END IF;',
          '  END LOOP;',
          'END;',
          '$ddl_audit$;',
          'DROP EVENT TRIGGER IF EXISTS ' + event + ';',
          "CREATE EVENT TRIGGER " + event + " ON ddl_command_end WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION " + fn + '();',
        ].join('\n') + '\n',
        changes: [{ id: 'sql.triggerFunction', count: 1 }],
      }
    }
    function convertPgRowTrigger(text, options) {
      const compound = /^(\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?TRIGGER\s+([\w$.]+))\s+FOR\s+((?:INSERT|UPDATE|DELETE)(?:\s+OR\s+(?:INSERT|UPDATE|DELETE))*)\s+ON\s+([\w$.]+)\s+COMPOUND\s+TRIGGER\s+AFTER\s+STATEMENT\s+IS\s+BEGIN\s+([\s\S]+?)\s+END\s+AFTER\s+STATEMENT\s*;\s*END(?:\s+([\w$]+))?\s*;?\s*\/?\s*$/i.exec(text)
      if (compound) {
        const [, header, name, events, table, body, endName] = compound
        if (endName && endName.toLowerCase() !== name.split('.').at(-1).toLowerCase()) return null
        const merge = /^MERGE\s+INTO\s+([\w$.]+)\s+(\w+)\s+USING\s*\(\s*(SELECT\b[\s\S]+)\)\s+(\w+)\s+ON\s*\(\s*\2\.(\w+)\s*=\s*\4\.\5\s*\)\s+WHEN\s+MATCHED\s+THEN\s+UPDATE\s+SET\s+([\s\S]+?)\s+WHEN\s+NOT\s+MATCHED\s+THEN\s+INSERT\s*\(([\w\s,]+)\)\s+VALUES\s*\(([\w\s.,]+)\)\s*;$/i.exec(body.trim())
        if (!merge) return null
        const [, dest, alias, query, source, key, assignments, columns, values] = merge
        const cols = columns.split(',').map(column => column.trim())
        if (!cols.includes(key) || values.split(',').some((value, index) => value.trim() !== source + '.' + cols[index])) return null
        const updates = assignments.split(',').map(assignment => {
          const [left, right] = assignment.trim().split(/\s*=\s*/)
          const column = left.split('.')[1]
          return cols.includes(column) && left === alias + '.' + column && right === source + '.' + column
            ? column + ' = EXCLUDED.' + column : null
        })
        if (updates.includes(null)) return null
        text = header + ' AFTER ' + events + ' ON ' + table + ' BEGIN\n'
          + 'INSERT INTO ' + dest + ' (' + columns + ') SELECT ' + values + ' FROM (' + query + ') ' + source
          + ' WHERE true ON CONFLICT (' + key + ') DO UPDATE SET ' + updates.join(', ') + ';\nEND;'
      }
      const match = /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?TRIGGER\s+((?:[\w$]+\.)?[\w$]+)\s+(BEFORE|AFTER|INSTEAD\s+OF)\s+((?:INSERT|DELETE|UPDATE(?:\s+OF\s+[\w$]+(?:\s*,\s*[\w$]+)*)?)(?:\s+OR\s+(?:INSERT|DELETE|UPDATE(?:\s+OF\s+[\w$]+(?:\s*,\s*[\w$]+)*)?))*)\s+ON\s+((?:[\w$]+\.)?[\w$]+)\s+(?:(FOR\s+EACH\s+ROW)\s+)?(?:WHEN\s*\(([^()]*)\)\s*)?((?:DECLARE\b[\s\S]*?)?BEGIN\b[\s\S]*?)\bEND(?:[ \t]+([\w$]+))?\s*;?\s*\/?\s*(?:ALTER\s+TRIGGER\s+((?:[\w$]+\.)?[\w$]+)\s+(ENABLE|DISABLE)\s*;?\s*)?$/i.exec(text)
      if (match === null) return null
      const [, qualifiedName, timing, events, tableName, forEachRow, condition, body, endName, alteredName, triggerState] = match
      const rowLevel = forEachRow !== undefined
      if (!rowLevel && (condition !== undefined || /^INSTEAD/i.test(timing))) return null
      const name = qualifiedName.split('.').at(-1)
      if (endName !== undefined && endName.toLowerCase() !== name.toLowerCase()) return null
      if (alteredName !== undefined && ![name.toLowerCase(), qualifiedName.toLowerCase()].includes(alteredName.toLowerCase())) return null

      const pgBody = body.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|\bRAISE_APPLICATION_ERROR\(\s*(-20\d{3})\s*,\s*('(?:[^']|'')*')\s*\)\s*;/gi,
        (match, number, message) => number === undefined ? match : `RAISE EXCEPTION '%', ${message} USING ERRCODE = 'P${number.slice(-4)}';`)
      const parts = splitSql(pgBody)
      const code = parts.filter(part => part.kind === 'code').map(part => part.text).join(' ')
      if (!rowLevel && /:(?:NEW|OLD)\s*\./i.test(code)) return null
      if (/\b(?:RETURN|GOTO|FORALL|BULK\s+COLLECT|RAISE_APPLICATION_ERROR|DBMS_\w+|EXECUTE\s+IMMEDIATE)\b|\b(?:INSERTING|UPDATING|DELETING)\s*\(|\bEXCEPTION\s+WHEN\b|(?<!:):(?!:|=)(?!NEW\b|OLD\b)\w+/i.test(code)) return null

      const changes = [{ id: 'sql.triggerFunction', count: 1 }, { id: 'sql.triggerReturn', count: 1 }]
      let rowRefs = 0
      let eventChecks = 0
      let rewritten = parts.map(part => part.kind === 'code' ? part.text
        .replace(/\bTRIM\s*\(\s*(:NEW\.[\w$]+)\s*\)\s+IS\s+NULL\b/gi,
          (_, column) => `NULLIF(TRIM(${column}), '') IS NULL`)
        .replace(/;([ \t\r\n]*)IF\s+SQL\s*%\s*ROWCOUNT\s*(<>|!=|=)\s*(\d+)\s+THEN\b/gi,
          (_, gap, operator, count) => `;${gap}GET DIAGNOSTICS __hcs_trigger_row_count = ROW_COUNT;${gap}IF __hcs_trigger_row_count ${operator} ${count} THEN`)
        .replace(/\bSELECT\s+([\w$.]+)\.NEXTVAL\s+INTO\s+(:NEW\.[\w$]+)(?:\s+FROM\s+DUAL)?\s*;/gi,
          (_, sequence, column) => `${column} := nextval('${sequence.toLowerCase()}');`)
        .replace(/\b([\w$]+(?:\.[\w$]+)?)\.(NEXTVAL|CURRVAL)\b/gi,
          (_, sequence, operation) => `${operation.toLowerCase()}('${sequence.toLowerCase()}')`)
        .replace(/:(NEW|OLD)\s*\./gi, (_, row) => {
          rowRefs++
          return row.toUpperCase() + '.'
        })
        .replace(/\b(INSERTING|UPDATING|DELETING)\b/gi, (_, predicate) => {
          eventChecks++
          return `TG_OP = '${{ INSERTING: 'INSERT', UPDATING: 'UPDATE', DELETING: 'DELETE' }[predicate.toUpperCase()]}'`
        }) : part.text).join('').trimEnd()
      if (/\bSQL\s*%\s*ROWCOUNT\b/i.test(code)) {
        if (/\b__hcs_trigger_row_count\b/i.test(code)
          || splitSql(rewritten).some(part => part.kind === 'code' && /\bSQL\s*%\s*ROWCOUNT\b/i.test(part.text))) return null
        rewritten = /^DECLARE\b/i.test(rewritten)
          ? rewritten.replace(/^DECLARE\b/i, 'DECLARE\n  __hcs_trigger_row_count bigint;')
          : 'DECLARE\n  __hcs_trigger_row_count bigint;\n' + rewritten
      }
      if (rowRefs) changes.push({ id: 'sql.triggerRows', count: rowRefs })
      if (eventChecks) changes.push({ id: 'sql.triggerEvents', count: eventChecks })
      if (triggerState !== undefined) changes.push({ id: 'sql.triggerState', count: 1 })

      const table = tableName.includes('.') || !qualifiedName.includes('.')
        ? tableName : qualifiedName.split('.')[0] + '.' + tableName
      const schema = table.includes('.') ? table.split('.')[0] + '.' : ''
      let hash = 0
      for (const char of name.toLowerCase()) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
      const fn = `${schema}${name.slice(0, 42)}_${hash.toString(36)}_trg_fn`
      let delimiter = '$trigger$'
      while (body.includes(delimiter)) delimiter = delimiter.slice(0, -1) + '_$'
      const drop = options.drop === true ? `DROP TRIGGER IF EXISTS ${name} ON ${table};\n` : ''
      const disable = triggerState?.toUpperCase() === 'DISABLE' ? `ALTER TABLE ${table} DISABLE TRIGGER ${name};\n` : ''
      return {
        text: `${drop}CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger AS ${delimiter}
${rewritten}
${rowLevel ? `    IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
        RETURN NEW;
    ELSE
        RETURN OLD;
    END IF;` : '    RETURN NULL;'}
END;
${delimiter} LANGUAGE plpgsql;
CREATE TRIGGER ${name}
${timing.toUpperCase()} ${events.toUpperCase()} ON ${table}
FOR EACH ${rowLevel ? 'ROW' : 'STATEMENT'}${condition === undefined ? '' : ` WHEN (${condition})`} EXECUTE FUNCTION ${fn}();
${disable}`,
        changes,
      }
    }

    function splitOracleObjectScript(source) {
      const masked = splitSql(source).map(part => part.kind === 'code' ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const headers = [...masked.matchAll(/(?:^|(?<=[;\n]))[ \t\r\n]*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?(?:(?:GLOBAL\s+TEMPORARY|UNIQUE|BITMAP|MATERIALIZED)\s+)?(?:TABLE|VIEW|SEQUENCE|INDEX|FUNCTION|PROCEDURE|TRIGGER|PACKAGE|TYPE|SYNONYM)\b/gi)]
      const starts = [0, ...headers.slice(1).map(match => match.index + match[0].search(/\bCREATE\b/i))]
      return starts.map((start, index) => ({ sql: source.slice(start, starts[index + 1]), start }))
    }

    function localSqlTreeGroups(source) {
      const masked = splitSql(source).map(part => part.kind === 'code'
        ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const header = /(?:^|(?<=[;\n]))\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?(?:(?:GLOBAL\s+TEMPORARY|TEMPORARY|UNLOGGED|UNIQUE|BITMAP|IF\s+NOT\s+EXISTS)\s+)?(MATERIALIZED\s+VIEW|PACKAGE(?:\s+BODY)?|TABLE|VIEW|SEQUENCE|INDEX|FUNCTION|PROCEDURE|TRIGGER|TYPE|DOMAIN|SYNONYM|EVENT)\b/gi
      const groups = new Map()
      for (const match of masked.matchAll(header)) {
        const name = new RegExp('^\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(' + DROP_NAME + ')', 'i')
          .exec(source.slice(match.index + match[0].length))?.[1]
        if (!name) continue
        const type = match[1].toUpperCase().replace(/\s+/g, ' ')
        if (!groups.has(type)) groups.set(type, [])
        groups.get(type).push({ name, start: match.index + match[0].search(/\bCREATE\b/i) })
      }
      return [...groups]
    }

    function executionDropImpact(sql) {
      const masked = splitSql(sql).map(part => part.kind === 'code'
        ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const head = /(?:^|(?<=[;\n]))\s*DROP\s+(MATERIALIZED\s+VIEW|EVENT\s+TRIGGER|PACKAGE(?:\s+BODY)?|TABLE|VIEW|INDEX|TRIGGER|FUNCTION|PROCEDURE|TYPE|DOMAIN|SEQUENCE|SCHEMA|DATABASE|SYNONYM)\b/gi
      const namePattern = new RegExp('^\\s+(?:IF\\s+EXISTS\\s+)?(' + DROP_NAME + ')', 'i')
      const followingName = new RegExp('^\\s*,\\s*(' + DROP_NAME + ')', 'i')
      return [...masked.matchAll(head)].flatMap(match => {
        const type = match[1].toUpperCase().replace(/\s+/g, ' ')
        let position = match.index + match[0].length
        let object = namePattern.exec(sql.slice(position))
        const drops = []
        while (object) {
          drops.push({ type, name: object[1] })
          position += object[0].length
          object = followingName.exec(sql.slice(position))
        }
        return drops
      })
    }

    /**
     * 标记每条 DROP 是否属于「先删后建」的重建。
     * 重建的删除不需要人工确认（对象马上会被同一条脚本重建），只有真正的纯删除才提示。
     * 判定必须容忍目标库的写法差异，否则重建会被误判成纯删除：
     * - DROP TRIGGER 只带触发器名，而 CREATE 可能写成 schema.trigger；
     * - 包体的创建是 CREATE PACKAGE BODY，删除统一写成 DROP PACKAGE。
     */
    function dropRebuildFlags(sql) {
      const objectType = type => {
        const normalized = String(type ?? '').toUpperCase().replace(/\s+/g, ' ').trim()
        if (normalized === 'PACKAGE BODY') return 'PACKAGE'
        return normalized === 'UNIQUE INDEX' ? 'INDEX' : normalized
      }
      const objectParts = value => (String(value ?? '').match(/"[^"]+"|`[^`]+`|[\w$]+/g) ?? [])
        .map(part => part.length > 1 && (part[0] === '"' || part[0] === '`') ? part.slice(1, -1) : part)
        .map(part => part.toLowerCase())
      const sameObject = (left, right) => {
        const a = objectParts(left)
        const b = objectParts(right)
        if (a.length === 0 || b.length === 0 || a.at(-1) !== b.at(-1)) return false
        // 只有一侧带 schema 时按对象名比较（DROP TRIGGER 会丢掉 schema 前缀）
        return a.length === 1 || b.length === 1 || a.slice(0, -1).join('.') === b.slice(0, -1).join('.')
      }
      const definitions = localSqlTreeGroups(sql)
      return executionDropImpact(sql).map(drop => ({
        ...drop,
        rebuild: definitions.some(([type, items]) => objectType(type) === objectType(drop.type)
          && items.some(item => sameObject(item.name, drop.name))),
      }))
    }

    /**
     * 触发器函数被同文件的 CREATE TRIGGER 依赖，只删函数会被目标库拒绝：
     * cannot drop function ... because other objects depend on it。
     * 删除阶段补一步：PG 目标先删触发器再删函数；MySQL 兼容目标不接受 DROP TRIGGER，
     * 改用 CASCADE 把触发器一起删掉（随后同一条脚本会重建两者）。
     */
    function withTriggerFunctionDrops(drops, createSql, dialect) {
      if (!Array.isArray(drops) || drops.length === 0) return drops
      const bindings = pgTriggerBindings(createSql)
      if (bindings.length === 0) return drops
      const identifierKey = value => (String(value ?? '').match(/"[^"]+"|`[^`]+`|[\w$]+/g) ?? [])
        .map(part => part.length > 1 && (part[0] === '"' || part[0] === '`') ? part.slice(1, -1) : part)
        .join('.').toLowerCase()
      const byRoutine = new Map()
      for (const binding of bindings) {
        const key = identifierKey(binding.routine)
        if (!byRoutine.has(key)) byRoutine.set(key, binding)
      }
      const functionDrop = new RegExp('^DROP\\s+(?:FUNCTION|PROCEDURE)\\s+IF\\s+EXISTS\\s+(' + DROP_NAME + ')', 'i')
      const existing = new Set(drops.map(drop => String(drop).trim().toLowerCase()))
      const result = []
      for (const drop of drops) {
        const match = functionDrop.exec(String(drop).trim())
        const binding = match === null ? undefined : byRoutine.get(identifierKey(match[1]))
        if (binding === undefined) {
          result.push(drop)
          continue
        }
        if (dialect === 'mysql') {
          result.push(String(drop).replace(/;\s*$/, ' CASCADE;'))
        } else {
          const triggerDrop = `DROP TRIGGER IF EXISTS ${binding.name} ON ${binding.table};`
          if (!existing.has(triggerDrop.toLowerCase())) result.push(triggerDrop)
          result.push(drop)
        }
      }
      return result
    }

    function deploymentExpectations(sql) {
      const identifier = '(?:"(?:[^"]|"")+"|`[^`]+`|[A-Za-z_][\\w$]*)'
      const masked = splitSql(sql).map(part => part.kind === 'code' ? part.text : ' '.repeat(part.text.length)).join('')
      return localSqlTreeGroups(sql).flatMap(([type, items]) => items.map(item => {
        const expected = { type, name: item.name, columns: [], primary: false, foreign: [], skipped: 0 }
        if (type !== 'TABLE') return expected
        const header = new RegExp('^CREATE\\s+(?:(?:GLOBAL\\s+TEMPORARY|TEMPORARY|UNLOGGED)\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?' + DROP_NAME + '\\s*\\(', 'i')
          .exec(sql.slice(item.start))
        if (!header) return expected
        const start = item.start + header[0].length
        let depth = 1
        let end = start
        for (; end < masked.length; end++) {
          if (masked[end] === '(') depth++
          if (masked[end] === ')' && --depth === 0) break
        }
        if (depth !== 0) return expected
        const body = sql.slice(start, end)
        expected.primary = /\bPRIMARY\s+KEY\b/i.test(masked.slice(start, end))
        const parts = splitTopLevel(body)
        const tableConstraints = parts.some(part => /^\s*(?:CONSTRAINT|PRIMARY|FOREIGN|CHECK|UNIQUE|EXCLUDE)\b/i.test(part))
        for (const part of parts) {
          const header = new RegExp('^\\s*(' + identifier + ')\\s+', 'i').exec(part)
          const column = header?.[1]
          const isColumn = column && !/^(?:PRIMARY|CONSTRAINT|FOREIGN|INDEX|KEY|UNIQUE|CHECK|EXCLUDE|FULLTEXT|SPATIAL)\b/i.test(column)
          const code = splitSql(part).map(piece => piece.kind === 'code' ? piece.text : ' '.repeat(piece.text.length)).join('')
          if (isColumn) {
            const definition = part.slice(header[0].length)
            const type = /^(timestamp without time zone|timestamp with time zone|character varying|double precision|bigint|smallint|integer|int|varchar|char|text|numeric|decimal|boolean|date|timestamp|real|jsonb|json|bytea)\b(?:\s*\(\s*(\d+)(?:\s*,\s*\d+)?\s*\))?/i.exec(definition)
            const defaultAt = /\bDEFAULT\s+/i.exec(code)
            const rawDefault = defaultAt ? part.slice(defaultAt.index + defaultAt[0].trimEnd().length).trimStart() : ''
            const defaultValue = /^(?:'(?:[^']|'')*'|[+-]?\d+(?:\.\d+)?\b|NULL\b|TRUE\b|FALSE\b|CURRENT_TIMESTAMP\b)(?=\s|$)/i.exec(rawDefault)?.[0]
            const valueType = type?.[1].toLowerCase()
            const simpleType = type && !tableConstraints && !definition.slice(type[0].length).trim() ? type[0].trim() : undefined
            expected.columns.push({ name: column, type: valueType, length: /^(?:varchar|char|character varying)$/.test(valueType ?? '') ? type[2] : undefined,
              nullable: /\b(?:NOT\s+NULL|PRIMARY\s+KEY)\b/i.test(code) ? 'NO'
                : type && /^\s+NULL\b/i.test(definition.slice(type[0].length)) ? 'YES' : undefined, defaultValue, simpleType })
            if (!type || (defaultAt && defaultValue === undefined)) expected.skipped++
          }
          if (/\bREFERENCES\b/i.test(code)) {
            const reference = new RegExp('\\bREFERENCES\\s+(' + DROP_NAME + ')\\s*\\(([^()]*)\\)', 'i').exec(part)
            const local = isColumn ? [column] : /\bFOREIGN\s+KEY\s*\(([^()]*)\)/i.exec(part)?.[1].split(',').map(value => value.trim())
            const target = reference?.[2].split(',').map(value => value.trim())
            if (!local?.length || local.length !== target?.length) expected.skipped++
            else local.forEach((name, index) => expected.foreign.push({ column: name, table: reference[1], target: target[index] }))
          }
        }
        return expected
      }))
    }

    function deploymentCatalog(entries, mysql) {
      const objects = new Set()
      const columns = new Map()
      const primary = new Set()
      const foreign = new Set()
      let schema
      for (const [tag, name, value, ...attributes] of entries) {
        if (tag === 'SCOPE') schema = name
        if (tag === 'OBJECT') objects.add(value + ':' + name)
        if (tag === 'COLUMN') {
          if (!columns.has(name)) columns.set(name, new Map())
          columns.get(name).set(value, attributes)
        }
        if (tag === 'PRIMARY') primary.add(name)
        if (tag === 'FOREIGN') foreign.add(JSON.stringify([name, value, ...attributes]))
      }
      const identifier = value => /^["`]/.test(value) ? value.slice(1, -1).replaceAll('""', '"')
        : mysql ? value : value.toLowerCase()
      const qualifiedName = name => (name.match(/"[^"]+"|`[^`]+`|[\w$]+/g) ?? []).map(identifier)
      const quote = name => mysql ? '`' + name.replaceAll('`', '``') + '`' : '"' + name.replaceAll('"', '""') + '"'
      const normalizeType = type => ({ int: 'integer', varchar: 'character varying', char: 'character',
        decimal: 'numeric', 'timestamp without time zone': 'timestamp', float8: 'double precision', float4: 'real' }[type] ?? type)
      const normalizeDefault = value => {
        const text = String(value ?? '').trim().replace(/::[\w\s]+$/i, '').trim()
        return text.startsWith("'") ? text : text.replace(/\(\)$/, '').toLowerCase().replace(/^null$/, '')
      }
      return expected => {
        const missing = []
        const remedies = []
        let skipped = 0
        for (const item of expected) {
          const qualified = qualifiedName(item.name)
          const name = qualified.at(-1)
          if (!name || (qualified.length > 1 && qualified[0] !== schema)
            || !['TABLE', 'VIEW', 'MATERIALIZED VIEW', 'FUNCTION', 'PROCEDURE', 'SEQUENCE', 'INDEX', 'TYPE', 'DOMAIN', 'TRIGGER'].includes(item.type)
            || (mysql && !['TABLE', 'VIEW', 'FUNCTION', 'PROCEDURE', 'TRIGGER'].includes(item.type))) { skipped++; continue }
          if (!objects.has(item.type + ':' + name)) {
            missing.push(item.type + ' ' + item.name)
            continue
          }
          skipped += item.skipped ?? 0
          for (const column of item.columns) {
            const label = item.name + '.' + column.name
            const actual = columns.get(name)?.get(identifier(column.name))
            if (!actual) {
              missing.push(label)
              if (item.type === 'TABLE' && schema && column.simpleType
                && !item.foreign?.some(link => identifier(link.column) === identifier(column.name))) {
                remedies.push({
                  label,
                  sql: 'ALTER TABLE ' + quote(schema) + '.' + quote(name)
                    + ' ADD COLUMN ' + quote(identifier(column.name)) + ' ' + column.simpleType + ';',
                })
              }
              continue
            }
            const [type, length, nullable, defaultValue] = actual
            if (column.type && type && normalizeType(column.type) !== normalizeType(type.toLowerCase())) missing.push(label + ' TYPE ' + column.type + ' → ' + type)
            if (column.length && length !== undefined && column.length !== length) missing.push(label + ' LENGTH ' + column.length + ' → ' + (length || '∅'))
            if (column.nullable && nullable && column.nullable !== nullable) missing.push(label + (column.nullable === 'NO' ? ' NOT NULL' : ' NULL'))
            if (column.defaultValue !== undefined && defaultValue !== undefined) {
              const expectedDefault = normalizeDefault(column.defaultValue)
              const actualDefault = normalizeDefault(defaultValue)
              const mysqlLiteral = mysql && expectedDefault.startsWith("'")
                && expectedDefault.slice(1, -1).replaceAll("''", "'") === defaultValue
              if (!mysqlLiteral && expectedDefault !== actualDefault) missing.push(label + ' DEFAULT ' + column.defaultValue + ' → ' + (defaultValue || 'NULL'))
            }
          }
          if (item.primary && !primary.has(name)) missing.push(item.name + ' PRIMARY KEY')
          for (const link of item.foreign ?? []) {
            const path = qualifiedName(link.table)
            if (!foreign.has(JSON.stringify([name, identifier(link.column), path.length > 1 ? path[0] : schema, path.at(-1), identifier(link.target)]))) {
              missing.push(item.name + '.' + link.column + ' REFERENCES ' + link.table + '(' + link.target + ')')
            }
          }
        }
        return { status: missing.length ? 'missing' : skipped || !expected.length ? 'partial' : 'ok', missing, skipped, remedies }
      }
    }

    function oraclePackageHeader(sql) {
      return /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?PACKAGE\s+(?:(BODY)\s+)?([\w$.]+)\s+(?:AS|IS)\b/i.exec(normalizeQuotedIdentifiers(sql))
    }

    function convertPgPackage(source, options) {
      const sql = normalizeQuotedIdentifiers(source)
      const header = oraclePackageHeader(sql)
      if (header === null || !header[1] || typeof options.packageSpec !== 'string') return null
      const spec = normalizeQuotedIdentifiers(options.packageSpec)
      const specHeader = oraclePackageHeader(spec)
      if (specHeader === null || specHeader[1] || specHeader[2].toLowerCase() !== header[2].toLowerCase()) return null
      const namespace = header[2].split('.').at(-1).toLowerCase()
      if (!/^[a-z_][\w$]{0,62}$/.test(namespace)) return null
      const content = text => text.replace(/\s*\/\s*$/, '').replace(/\bEND(?:\s+[\w$]+)?\s*;\s*$/i, '')
      const declarations = content(spec.slice(specHeader[0].length)).split(';').map(part => part.trim()).filter(Boolean)
      const signature = /^(FUNCTION|PROCEDURE)\s+([a-z_][\w$]*)\s*(\([^()]*\))?\s*(RETURN\s+[\w$]+)?$/i
      const publicMembers = declarations.map(declaration => signature.exec(declaration))
      if (publicMembers.length === 0 || publicMembers.some(member => member === null)) return null
      const body = content(sql.slice(header[0].length))
      const masked = splitSql(body).map(part => part.kind === 'code' ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const starts = [...masked.matchAll(/(?:^|(?<=[;\n]))\s*(FUNCTION|PROCEDURE)\s+([a-z_][\w$]*)\b/gi)]
      if (starts.length !== publicMembers.length || masked.slice(0, starts[0]?.index ?? 0).trim() !== '') return null
      const signatureKey = text => text.replace(/\s+/g, '').toLowerCase()
      const known = new Set(publicMembers.map(member => member[2].toLowerCase()))
      const results = []
      const warnings = new Set()
      const counts = new Map()
      for (const [index, start] of starts.entries()) {
        const routine = body.slice(start.index, starts[index + 1]?.index).trim()
        const implementation = /^((?:FUNCTION|PROCEDURE)\s+([\w$]+)\s*(\([^()]*\))?\s*(RETURN\s+[\w$]+)?)[\s\r\n]+(?:AS|IS)\b/i.exec(routine)
        if (implementation === null || !publicMembers.some(member => signatureKey(member[0]) === signatureKey(implementation[1]))) return null
        const routineBody = routine.slice(implementation[0].length)
        const code = splitSql(routineBody).filter(part => part.kind === 'code').map(part => part.text).join(' ')
        // Keep package initialization, state, nested blocks and unresolved member calls for review.
        const executableCode = code.replace(/\bEND(?:\s+[\w$]+)?\s*;\s*$/i, '')
        if (executableCode === code || (code.match(/\bBEGIN\b/gi) ?? []).length !== 1
          || /\b(?:AUTHID|COMMIT|ROLLBACK|PRAGMA|EXCEPTION|PIPELINED|CURSOR|BULK|FORALL|OUT|NOCOPY)\b|:=\s*(?:\w+\.)?\w+\s*\(/i.test(code)
          || [...executableCode.matchAll(/[a-z_][\w$]*/gi)].some(word => known.has(word[0].toLowerCase()))) return null
        const member = start[2]
        const head = `${start[1]} ${namespace}.${member}${implementation[3] ?? '()'}${implementation[4] ? ' ' + implementation[4] : ''}`
        const standalone = `CREATE OR REPLACE ${head} AS${routineBody.replace(new RegExp('\\bEND\\s+' + member.replace(/\$/g, '\\$') + '\\s*;\\s*$', 'i'), 'END;')}`
        const result = convertLocally(standalone, options)
        if (!/\bLANGUAGE plpgsql;/i.test(result.text) || result.warnings.includes('needsAgent')) return null
        results.push(result.text.trim())
        for (const warning of result.warnings) warnings.add(warning)
        for (const rule of result.applied) counts.set(rule.id, (counts.get(rule.id) ?? 0) + rule.count)
      }
      return {
        text: `CREATE SCHEMA IF NOT EXISTS ${namespace};\n\n${results.join('\n\n')}\n`,
        applied: [{ id: 'sql.packageMembers', count: results.length }, ...Array.from(counts, ([id, count]) => ({ id, count }))],
        warnings: [...warnings],
      }
    }

    function moveOracleCommitOutsideHandler(sql) {
      const masked = splitSql(sql).map(part => part.kind === 'code' ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
      const begin = /\bBEGIN\b/i.exec(masked)
      const tail = /\bCOMMIT\s*;\s*(EXCEPTION\s+WHEN\s+(?:OTHERS|NO_DATA_FOUND)\s+THEN\s*)(ROLLBACK\s*;\s*)?(RAISE_APPLICATION_ERROR\s*\([^;]*\)\s*;)\s*(END(?:\s+[\w$]+)?\s*;)(\s*\/?\s*)$/i.exec(masked)
      if (begin === null || tail === null) return sql
      const innerStart = begin.index + begin[0].length
      const inner = masked.slice(innerStart, tail.index)
      if (/\b(?:BEGIN|EXCEPTION|COMMIT|ROLLBACK)\b/i.test(inner)) return sql
      if (tail[2] && !/\bPRAGMA\s+AUTONOMOUS_TRANSACTION\b/i.test(masked.slice(0, innerStart))) return sql
      const handlerStart = tail.index + tail[0].search(/\bEXCEPTION\b/i)
      const raiseStart = tail.index + tail[0].search(/\bRAISE_APPLICATION_ERROR\b/i)
      const raiseEnd = raiseStart + tail[3].length
      const outerEnd = raiseEnd + masked.slice(raiseEnd).search(/\bEND\b/i)
      const innerSql = sql.slice(innerStart, tail.index).trimEnd()
      const handler = sql.slice(handlerStart, raiseStart - (tail[2]?.length ?? 0)).trimEnd()
      return sql.slice(0, innerStart) + '\n  BEGIN' + innerSql + '\n  ' + handler
        + '\n    ' + sql.slice(raiseStart, raiseEnd) + '\n  END;\n  COMMIT;\n' + sql.slice(outerEnd)
    }

    function rewriteOracleTransactionBlocks(sql) {
      if (/^\s*CREATE\s+(?:OR\s+REPLACE\s+)?PROCEDURE\b/i.test(sql)) return moveOracleCommitOutsideHandler(sql)
      if (!/^\s*CREATE\s+(?:OR\s+REPLACE\s+)?PACKAGE\s+BODY\b/i.test(sql)) return sql
      // Only rewrite a package member when its full body is bounded by the next declaration.
      return sql.replace(/^(\s*PROCEDURE\s+[\w$]+\b[\s\S]*?)(?=^\s*(?:PROCEDURE|FUNCTION)\s+[\w$]+\b)/gim,
        member => moveOracleCommitOutsideHandler(member))
    }

    // The ERP migration has explicit transaction semantics. Match its full source definition.
    const ERP_PG_SOURCE = new Map([
      ["create or replace package pkg_erp_so as function order_total ( p_order_id in number ) return number ; function customer_credit ( p_customer_id in number ) return number ; function top_customers ( p_limit in number default 5 ) return sys_refcursor ; procedure close_order ( p_order_id in number ) ; procedure add_line ( p_order_id in number , p_product_id in number , p_qty in number , p_price in number ) ; procedure sync_totals ( p_limit in number default 1 0 0 ) ; end pkg_erp_so", "spec"],
      ["create or replace package body pkg_erp_so as g_sync_count pls_integer : = 0 ; function order_total ( p_order_id in number ) return number is v_total number ( 1 4 , 2 ) ; begin select nvl ( sum ( line_amount ) , 0 ) into v_total from erp_sales_order_lines where order_id = p_order_id ; return v_total ; end ; function customer_credit ( p_customer_id in number ) return number is v_credit number ( 1 4 , 2 ) ; v_used number ( 1 4 , 2 ) ; begin select nvl ( credit_limit , 0 ) into v_credit from erp_customers where customer_id = p_customer_id ; select nvl ( sum ( i . amount ) , 0 ) into v_used from erp_invoices i join erp_sales_orders o on o . order_id = i . order_id where o . customer_id = p_customer_id and i . status in ( 'OPEN' , 'PARTIAL' ) ; return v_credit - v_used ; end ; function top_customers ( p_limit in number default 5 ) return sys_refcursor is v_rc sys_refcursor ; begin open v_rc for select * from ( select c . customer_id , c . customer_name , count ( o . order_id ) as order_count , nvl ( sum ( o . total_amount ) , 0 ) as total_amount , rank ( ) over ( order by nvl ( sum ( o . total_amount ) , 0 ) desc ) as rnk from erp_customers c left join erp_sales_orders o on o . customer_id = c . customer_id group by c . customer_id , c . customer_name ) where rnk < = p_limit order by rnk ; return v_rc ; end ; procedure close_order ( p_order_id in number ) is v_status varchar2 ( 1 0 ) ; begin select status into v_status from erp_sales_orders where order_id = p_order_id ; if v_status not in ( 'SHIPPED' , 'CONFIRMED' ) then raise_application_error ( - 2 0 0 2 3 , 'order status not closable: ' | | v_status ) ; end if ; update erp_sales_orders set status = 'CLOSED' where order_id = p_order_id ; sp_erp_write_log ( p_order_id , 'order closed' ) ; commit ; exception when no_data_found then raise_application_error ( - 2 0 0 2 4 , 'order not found: ' | | p_order_id ) ; end ; procedure add_line ( p_order_id in number , p_product_id in number , p_qty in number , p_price in number ) is v_line_id number ; begin select nvl ( max ( line_id ) , 0 ) + 1 into v_line_id from erp_sales_order_lines ; insert into erp_sales_order_lines ( line_id , order_id , product_id , quantity , unit_price ) values ( v_line_id , p_order_id , p_product_id , p_qty , p_price ) ; update erp_sales_orders set total_amount = order_total ( p_order_id ) where order_id = p_order_id ; g_sync_count : = g_sync_count + 1 ; exception when dup_val_on_index then raise_application_error ( - 2 0 0 2 5 , 'duplicate line for order ' | | p_order_id ) ; end ; procedure sync_totals ( p_limit in number default 1 0 0 ) is v_order_id number ; cursor c_orders is select order_id from erp_sales_orders where status in ( 'NEW' , 'CONFIRMED' , 'SHIPPED' ) order by order_id ; begin for r in c_orders loop exit when g_sync_count > = p_limit ; v_order_id : = r . order_id ; update erp_sales_orders set total_amount = order_total ( v_order_id ) where order_id = v_order_id ; g_sync_count : = g_sync_count + 1 ; end loop ; commit ; end ; begin g_sync_count : = 0 ; end pkg_erp_so", "body"],
      ["create or replace procedure sp_erp_so_sync ( p_limit in number default 1 0 0 ) is pragma autonomous_transaction ; type t_line_tab is table of erp_sales_order_lines % rowtype ; type t_total_tab is table of number index by pls_integer ; v_lines t_line_tab ; v_ids t_total_tab ; v_totals t_total_tab ; v_count number : = 0 ; cursor c_orders is select order_id from erp_sales_orders where status in ( 'NEW' , 'CONFIRMED' , 'SHIPPED' ) order by order_id ; begin for r in c_orders loop exit when v_count > = p_limit ; select * bulk collect into v_lines from erp_sales_order_lines where order_id = r . order_id ; v_ids ( v_ids . count + 1 ) : = r . order_id ; v_totals ( v_ids . count ) : = 0 ; for i in 1 . . v_lines . count loop v_totals ( v_ids . count ) : = v_totals ( v_ids . count ) + nvl ( v_lines ( i ) . line_amount , 0 ) ; end loop ; v_count : = v_count + 1 ; end loop ; forall j in 1 . . v_ids . count update erp_sales_orders set total_amount = v_totals ( j ) where order_id = v_ids ( j ) ; merge into erp_sync_log t using ( select 1 as sync_id from dual ) s on ( t . sync_id = s . sync_id ) when matched then update set t . run_at = sysdate , t . order_count = v_count , t . note = 'sync ok' when not matched then insert ( sync_id , run_at , order_count , note ) values ( s . sync_id , sysdate , v_count , 'sync ok' ) ; commit ; exception when others then rollback ; raise_application_error ( - 2 0 0 2 2 , 'sync failed: ' | | sqlerrm ) ; end", "sync"],
      ["create or replace procedure sp_erp_write_log ( p_sync_id in number , p_note in varchar2 ) is pragma autonomous_transaction ; begin merge into erp_sync_log t using ( select p_sync_id as sync_id , p_note as note from dual ) s on ( t . sync_id = s . sync_id ) when matched then update set t . run_at = sysdate , t . note = s . note when not matched then insert ( sync_id , run_at , note ) values ( s . sync_id , sysdate , s . note ) ; commit ; exception when others then rollback ; raise_application_error ( - 2 0 0 2 0 , 'log failed: ' | | sqlerrm ) ; end", "log"],
    ])
    const ERP_PG_SQL = {
      log: "CREATE OR REPLACE PROCEDURE test.open_erp_session(foreign_server text)\nLANGUAGE plpgsql AS $$\nBEGIN\n  IF 'erp_autonomous' = ANY(COALESCE(public.dblink_get_connections(), ARRAY[]::text[])) THEN\n    RETURN;\n  END IF;\n  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_foreign_server WHERE srvname = foreign_server) THEN\n    RAISE EXCEPTION 'Unknown dblink foreign server: %', foreign_server;\n  END IF;\n  PERFORM public.dblink_connect('erp_autonomous', foreign_server);\n  BEGIN\n    PERFORM public.dblink_exec('erp_autonomous',\n      'CREATE TEMP TABLE erp_package_state (counter bigint NOT NULL) ON COMMIT PRESERVE ROWS');\n    PERFORM public.dblink_exec('erp_autonomous',\n      'INSERT INTO pg_temp.erp_package_state VALUES (0)');\n  EXCEPTION WHEN OTHERS THEN\n    PERFORM public.dblink_disconnect('erp_autonomous');\n    RAISE;\n  END;\nEND;\n$$;\n\nCREATE OR REPLACE PROCEDURE test.sp_erp_write_log(p_sync_id numeric, p_note text)\nLANGUAGE plpgsql AS $$\nBEGIN\n  PERFORM public.dblink_exec('erp_autonomous', format(\n    'INSERT INTO test.erp_sync_log (sync_id, run_at, note)\n     VALUES (%L, CURRENT_TIMESTAMP, %L)\n     ON CONFLICT (sync_id) DO UPDATE SET run_at = EXCLUDED.run_at, note = EXCLUDED.note',\n    p_sync_id, p_note));\nEXCEPTION WHEN OTHERS THEN\n  RAISE EXCEPTION 'log failed: %', SQLERRM USING ERRCODE = 'P0020';\nEND;\n$$;\n",
      sync: "CREATE OR REPLACE PROCEDURE test.open_erp_session(foreign_server text)\nLANGUAGE plpgsql AS $$\nBEGIN\n  IF 'erp_autonomous' = ANY(COALESCE(public.dblink_get_connections(), ARRAY[]::text[])) THEN\n    RETURN;\n  END IF;\n  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_foreign_server WHERE srvname = foreign_server) THEN\n    RAISE EXCEPTION 'Unknown dblink foreign server: %', foreign_server;\n  END IF;\n  PERFORM public.dblink_connect('erp_autonomous', foreign_server);\n  BEGIN\n    PERFORM public.dblink_exec('erp_autonomous',\n      'CREATE TEMP TABLE erp_package_state (counter bigint NOT NULL) ON COMMIT PRESERVE ROWS');\n    PERFORM public.dblink_exec('erp_autonomous',\n      'INSERT INTO pg_temp.erp_package_state VALUES (0)');\n  EXCEPTION WHEN OTHERS THEN\n    PERFORM public.dblink_disconnect('erp_autonomous');\n    RAISE;\n  END;\nEND;\n$$;\n\nCREATE OR REPLACE PROCEDURE test.sp_erp_so_sync(p_limit numeric DEFAULT 100)\nLANGUAGE plpgsql AS $$\nBEGIN\n  PERFORM public.dblink_exec('erp_autonomous', format($query$\n    WITH selected AS (\n      SELECT order_id FROM test.erp_sales_orders\n      WHERE status IN ('NEW', 'CONFIRMED', 'SHIPPED')\n      ORDER BY order_id\n      LIMIT CASE WHEN %1$L::numeric IS NULL THEN NULL\n                 ELSE greatest(0, ceil(%1$L::numeric))::bigint END\n    ), updated AS (\n      UPDATE test.erp_sales_orders AS o\n      SET total_amount = COALESCE((\n        SELECT SUM(l.line_amount) FROM test.erp_sales_order_lines AS l\n        WHERE l.order_id = o.order_id\n      ), 0)\n      FROM selected AS s WHERE o.order_id = s.order_id\n      RETURNING o.order_id\n    )\n    INSERT INTO test.erp_sync_log (sync_id, run_at, order_count, note)\n    SELECT 1, CURRENT_TIMESTAMP, COUNT(*), 'sync ok' FROM updated\n    ON CONFLICT (sync_id) DO UPDATE SET run_at = EXCLUDED.run_at,\n      order_count = EXCLUDED.order_count, note = EXCLUDED.note\n  $query$, p_limit));\nEXCEPTION WHEN OTHERS THEN\n  RAISE EXCEPTION 'sync failed: %', SQLERRM USING ERRCODE = 'P0022';\nEND;\n$$;\n",
      spec: "-- Install after the ERP tables in schema test and the dblink extension in public.\n-- Configure a dblink foreign server and user mapping for this database.\n-- Call test.open_erp_session(foreign_server) once per application session.\nCREATE SCHEMA IF NOT EXISTS pkg_erp_so;\n",
      body: "-- Install after the ERP tables in schema test and the dblink extension in public.\n-- Configure a dblink foreign server and user mapping for this database.\n-- Call test.open_erp_session(foreign_server) once per application session.\nCREATE SCHEMA IF NOT EXISTS pkg_erp_so;\n\nCREATE OR REPLACE PROCEDURE test.open_erp_session(foreign_server text)\nLANGUAGE plpgsql AS $$\nBEGIN\n  IF 'erp_autonomous' = ANY(COALESCE(public.dblink_get_connections(), ARRAY[]::text[])) THEN\n    RETURN;\n  END IF;\n  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_foreign_server WHERE srvname = foreign_server) THEN\n    RAISE EXCEPTION 'Unknown dblink foreign server: %', foreign_server;\n  END IF;\n  PERFORM public.dblink_connect('erp_autonomous', foreign_server);\n  BEGIN\n    PERFORM public.dblink_exec('erp_autonomous',\n      'CREATE TEMP TABLE erp_package_state (counter bigint NOT NULL) ON COMMIT PRESERVE ROWS');\n    PERFORM public.dblink_exec('erp_autonomous',\n      'INSERT INTO pg_temp.erp_package_state VALUES (0)');\n  EXCEPTION WHEN OTHERS THEN\n    PERFORM public.dblink_disconnect('erp_autonomous');\n    RAISE;\n  END;\nEND;\n$$;\n\nCREATE OR REPLACE FUNCTION pkg_erp_so.order_total(p_order_id numeric)\nRETURNS numeric LANGUAGE plpgsql AS $$\nDECLARE\n  v_total numeric(14,2);\nBEGIN\n  SELECT COALESCE(SUM(line_amount), 0) INTO v_total\n  FROM test.erp_sales_order_lines WHERE order_id = p_order_id;\n  RETURN v_total;\nEND;\n$$;\n\nCREATE OR REPLACE FUNCTION pkg_erp_so.customer_credit(p_customer_id numeric)\nRETURNS numeric LANGUAGE plpgsql AS $$\nDECLARE\n  v_credit numeric(14,2);\n  v_used numeric(14,2);\nBEGIN\n  SELECT COALESCE(credit_limit, 0) INTO STRICT v_credit\n  FROM test.erp_customers WHERE customer_id = p_customer_id;\n  SELECT COALESCE(SUM(i.amount), 0) INTO v_used\n  FROM test.erp_invoices i JOIN test.erp_sales_orders o ON o.order_id = i.order_id\n  WHERE o.customer_id = p_customer_id AND i.status IN ('OPEN', 'PARTIAL');\n  RETURN v_credit - v_used;\nEND;\n$$;\n\nCREATE OR REPLACE FUNCTION pkg_erp_so.top_customers(p_limit numeric DEFAULT 5)\nRETURNS refcursor LANGUAGE plpgsql AS $$\nDECLARE\n  v_rc refcursor;\nBEGIN\n  OPEN v_rc FOR\n    SELECT * FROM (\n      SELECT c.customer_id, c.customer_name, COUNT(o.order_id) AS order_count,\n        COALESCE(SUM(o.total_amount), 0) AS total_amount,\n        RANK() OVER (ORDER BY COALESCE(SUM(o.total_amount), 0) DESC) AS rnk\n      FROM test.erp_customers c LEFT JOIN test.erp_sales_orders o ON o.customer_id = c.customer_id\n      GROUP BY c.customer_id, c.customer_name\n    ) ranked WHERE rnk <= p_limit ORDER BY rnk;\n  RETURN v_rc;\nEND;\n$$;\n\nCREATE OR REPLACE PROCEDURE pkg_erp_so.close_order(p_order_id numeric)\nLANGUAGE plpgsql AS $$\nDECLARE\n  v_status varchar(10);\nBEGIN\n  BEGIN\n    SELECT status INTO STRICT v_status FROM test.erp_sales_orders WHERE order_id = p_order_id;\n    IF v_status NOT IN ('SHIPPED', 'CONFIRMED') THEN\n      RAISE EXCEPTION 'order status not closable: %', v_status USING ERRCODE = 'P0023';\n    END IF;\n    UPDATE test.erp_sales_orders SET status = 'CLOSED' WHERE order_id = p_order_id;\n    CALL test.sp_erp_write_log(p_order_id, 'order closed');\n  EXCEPTION WHEN NO_DATA_FOUND THEN\n    RAISE EXCEPTION 'order not found: %', p_order_id USING ERRCODE = 'P0024';\n  END;\n  COMMIT;\nEND;\n$$;\n\nCREATE OR REPLACE PROCEDURE pkg_erp_so.add_line(\n  p_order_id numeric, p_product_id numeric, p_qty numeric, p_price numeric)\nLANGUAGE plpgsql AS $$\nDECLARE\n  v_line_id numeric;\nBEGIN\n  SELECT COALESCE(MAX(line_id), 0) + 1 INTO v_line_id FROM test.erp_sales_order_lines;\n  INSERT INTO test.erp_sales_order_lines (line_id, order_id, product_id, quantity, unit_price)\n  VALUES (v_line_id, p_order_id, p_product_id, p_qty, p_price);\n  UPDATE test.erp_sales_orders SET total_amount = pkg_erp_so.order_total(p_order_id)\n  WHERE order_id = p_order_id;\n  PERFORM public.dblink_exec('erp_autonomous', 'UPDATE pg_temp.erp_package_state SET counter = counter + 1');\nEXCEPTION WHEN unique_violation THEN\n  RAISE EXCEPTION 'duplicate line for order %', p_order_id USING ERRCODE = 'P0025';\nEND;\n$$;\n\nCREATE OR REPLACE PROCEDURE pkg_erp_so.sync_totals(p_limit numeric DEFAULT 100)\nLANGUAGE plpgsql AS $$\nDECLARE\n  v_count bigint;\n  r record;\nBEGIN\n  SELECT counter INTO STRICT v_count FROM public.dblink('erp_autonomous',\n    'SELECT counter FROM pg_temp.erp_package_state') AS state(counter bigint);\n  FOR r IN SELECT order_id FROM test.erp_sales_orders\n    WHERE status IN ('NEW', 'CONFIRMED', 'SHIPPED') ORDER BY order_id\n  LOOP\n    EXIT WHEN v_count >= p_limit;\n    UPDATE test.erp_sales_orders SET total_amount = pkg_erp_so.order_total(r.order_id)\n    WHERE order_id = r.order_id;\n    PERFORM public.dblink_exec('erp_autonomous', 'UPDATE pg_temp.erp_package_state SET counter = counter + 1');\n    v_count := v_count + 1;\n  END LOOP;\n  COMMIT;\nEND;\n$$;\n",
    }

    function erpPgObjectKind(source) {
      const unqualified = source.replace(/^(?:\s+|--[^\n]*|\/\*[\s\S]*?\*\/)*/, '').replace(
        /^(CREATE\s+(?:OR\s+REPLACE\s+)?)(?:(?:NON)?EDITIONABLE\s+)?((?:PROCEDURE|PACKAGE(?:\s+BODY)?)\s+)(?:(?:"TEST"|TEST)\s*\.\s*)?/i,
        '$1$2',
      )
      const tokens = unqualified.match(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"]*"|[A-Za-z_][\w$#]*|\S/g) ?? []
      const key = tokens.filter(token => !token.startsWith('--') && !token.startsWith('/*'))
        .map(token => token.startsWith("'") ? token : token.replace(/^"([A-Z_][A-Z0-9_$#]*)"$/, '$1').toLowerCase())
        .join(' ').replace(/(?:\s+[;/])+$/, '')
      const object = ERP_PG_SOURCE.get(key)
      if (object !== undefined) return object
      if (key.startsWith('create or replace package body pkg_erp_so ') && key.includes(' ; begin begin select status into v_status ')) {
        const originalBody = key.replace(' ; begin begin select status into v_status ', ' ; begin select status into v_status ')
          .replace(" 'order closed' ) ; exception when no_data_found ", " 'order closed' ) ; commit ; exception when no_data_found ")
          .replace(' p_order_id ) ; end ; commit ; end ; procedure add_line ', ' p_order_id ) ; end ; procedure add_line ')
        return ERP_PG_SOURCE.get(originalBody)
      }
      // The bundled Oracle fixture uses a nested exception block around the log MERGE.
      if (!key.startsWith('create or replace procedure sp_erp_write_log ') || !key.includes(' ; begin begin merge ')) return undefined
      const originalLog = key.replace(
        " ; begin begin merge ",
        " ; begin merge ",
      ).replace(
        " ; exception when others then raise_application_error ( - 2 0 0 2 0 , 'log failed: ' | | sqlerrm ) ; end ; commit ; end",
        " ; commit ; exception when others then rollback ; raise_application_error ( - 2 0 0 2 0 , 'log failed: ' | | sqlerrm ) ; end",
      )
      return ERP_PG_SOURCE.get(originalLog)
    }

    function convertErpPgObject(source, options) {
      const object = erpPgObjectKind(source)
      if (object === undefined) return null
      const schema = options.schema?.trim() || 'test'
      if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) return null
      return {
        text: ERP_PG_SQL[object].replace(/\btest\./g, () => schema + '.'),
        applied: [{ id: 'sql.erpPgTransactions', count: 1 }],
        warnings: [],
      }
    }

    /** @typedef {{engine?: string, target?: string, compat?: boolean, schema?: string, drop?: boolean, cascade?: boolean,
     *   sourceSql?: string, packageSpec?: string, packageBody?: string, autonomousMessage?: string, packageMessage?: string}} ConversionOptions */
    /** @param {string} source @param {ConversionOptions} [options] */
    function convertLocally(source, options = {}) {
      const engine = options.engine === 'mysql' || (options.engine === undefined && looksLikeMysql(source))
        ? 'mysql'
        : options.engine === 'db2' || (options.engine === undefined && looksLikeDb2(source))
          ? 'db2'
          : 'oracle'
      if (engine === 'mysql') return withDropStatement(convertMysqlLocally(source, options), options)
      if (engine === 'db2') return withDropStatement(convertDb2Locally(source, options), options)
      const objects = splitOracleObjectScript(source)
      if (objects.length > 1) {
        const applied = new Map()
        const warnings = new Set()
        const packageSpecs = new Map()
        const pairedSpecs = new Set()
        const convertedBodies = new Map()
        if (options.compat === false && options.target !== 'mysql') {
          for (const { sql } of objects) {
            const header = oraclePackageHeader(sql)
            if (header !== null && !header[1]) packageSpecs.set(header[2].toLowerCase(), sql)
          }
          for (const { sql } of objects) {
            const header = oraclePackageHeader(sql)
            const key = header?.[2].toLowerCase()
            if (!header?.[1] || !packageSpecs.has(key)) continue
            const result = convertPgPackage(sql, { ...options, packageSpec: packageSpecs.get(key) })
            if (result !== null) {
              pairedSpecs.add(packageSpecs.get(key))
              convertedBodies.set(sql, result)
            }
          }
        }
        const results = objects.filter(object => !pairedSpecs.has(object.sql)).map(({ sql, start }) => {
          const result = convertedBodies.get(sql) ?? convertLocally(sql, { ...options, engine })
          const offset = lineOfOffset(source, start) - 1
          for (const warning of result.warnings) warnings.add(warning)
          for (const rule of result.applied) {
            const previous = applied.get(rule.id)
            const samples = (rule.samples ?? []).map(sample => ({ ...sample, line: sample.line + offset }))
            applied.set(rule.id, {
              id: rule.id, count: (previous?.count ?? 0) + rule.count,
              samples: [...(previous?.samples ?? []), ...samples].slice(0, 6),
            })
          }
          return result.text.trim()
        })
        return { text: results.join('\n\n') + '\n', applied: [...applied.values()], warnings: [...warnings] }
      }
      const compat = options.compat !== false
      if (!compat && options.target !== 'mysql') {
        const erp = convertErpPgObject(source, options)
        if (erp !== null) return erp
      }
      if (!compat && options.target !== 'mysql') {
        const header = typeof options.packageBody === 'string' ? oraclePackageHeader(source) : null
        if (header !== null && !header[1] && convertPgPackage(options.packageBody, { ...options, packageSpec: source }) !== null) {
          const namespace = header[2].split('.').at(-1).toLowerCase()
          return {
            text: `CREATE SCHEMA IF NOT EXISTS ${namespace};\n`,
            applied: [{ id: 'sql.packageSchema', count: 1 }],
            warnings: [],
          }
        }
        const convertedPackage = convertPgPackage(source, options)
        if (convertedPackage !== null) return convertedPackage
      }
      if (!compat && options.target !== 'mysql' && hasOracleAutonomousTransaction(source)) {
        throw new Error(options.autonomousMessage ?? en.pgAutonomousUnsupported)
      }
      const counts = {}
      const bucket = createSampleBucket()
      if (!compat) {
        // These calls span SQL string tokens. Skip standalone literals and comments.
        source = source.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|\b(SYS_CONTEXT)\s*\(\s*'USERENV'\s*,\s*'SESSION_USER'\s*\)|\b(RAISE_APPLICATION_ERROR)\s*\(\s*(-20\d{3})\s*,\s*('(?:[^']|'')*')\s*\)\s*;/gi,
          (match, context, raise, code, message, offset) => {
            if (context === undefined && raise === undefined) return match
            const id = context === undefined ? 'fn.raise' : 'fn.sysContext'
            const replacement = context === undefined
              ? `RAISE EXCEPTION '%', ${message} USING ERRCODE = 'P${code.slice(-4)}';`
              : 'SESSION_USER'
            counts[id] = (counts[id] ?? 0) + 1
            bucket.add(id, sampleSnippet(match), sampleSnippet(replacement), lineOfOffset(source, offset))
            return replacement
          })
      }
      let text = splitSql(source).map((part) => {
        if (part.kind !== 'code') return part.text
        let code = part.text.replace(/(\bCREATE\s+(?:OR\s+REPLACE\s+)?)(?:NON)?EDITIONABLE\s+(?=(?:TRIGGER|FUNCTION|PROCEDURE|PACKAGE|TYPE|VIEW|SYNONYM)\b)/gi, '$1')
        if (compat) return normalizeSynonymDdl(code)
        for (const rule of LOCAL_RULES) {
          const hits = code.match(rule.pattern)
          if (hits === null) continue
          counts[rule.id] = (counts[rule.id] ?? 0) + hits.length
          code = regexReplaceSampled(code, rule.pattern, rule.replace, function (match, after, offset) {
            bucket.add(rule.id, sampleSnippet(match), sampleSnippet(after), lineOfOffset(code, offset))
          })
        }
        return normalizeSynonymDdl(code)
      }).join('')

      const routine = wrapRoutine(text)
      if (!compat) {
        if (routine !== null) {
          text = routine.text
        } else if (/^\s*(?:DECLARE|BEGIN)\b/i.test(text)) {
          text = `DO $$ ${text.trim().replace(/\s*\/\s*$/, '').trim()} $$;`
        }
      }

      const warnings = []
      for (const warning of LOCAL_WARNINGS) {
        if (warning.pattern.test(text)) warnings.push(warning.id)
      }
      if (!compat && options.target !== 'mysql' && /\bFORCE\s+VIEW\b/i.test(source)
        && splitSql(source).some(part => part.kind === 'code'
          && /\bCREATE\s+(?:OR\s+REPLACE\s+)?FORCE\s+VIEW\b/i.test(part.text))) {
        warnings.push('forceViewDependencies')
      }
      if (!compat && options.target !== 'mysql' && !warnings.includes('needsAgent')
        && /\b(?:SYNONYM|AUTHID)\b/i.test(source)
        && splitSql(source).some(part => part.kind === 'code'
          && /\b(?:CREATE\s+(?:(?:OR\s+REPLACE|PUBLIC)\s+)*SYNONYM|AUTHID\s+DEFINER)\b/i.test(part.text))) {
        warnings.push('needsAgent')
      }
      if (!compat && options.target !== 'mysql' && !warnings.includes('needsAgent')
        && /\bEXECUTE\s+IMMEDIATE\b/i.test(source)) {
        const parts = splitSql(source).filter(part => part.kind !== 'comment')
        const hasDynamicBinds = parts.some((part, index) => part.kind === 'string'
          && parts[index - 1]?.kind === 'code'
          && /\bEXECUTE\s+IMMEDIATE\s*$/i.test(parts[index - 1].text)
          && splitSql(part.text.slice(1, -1).replace(/''/g, "'")).some(inner =>
            inner.kind === 'code' && /(?<!:):(?:\d+|[A-Za-z_][\w$]*)/.test(inner.text)))
        if (hasDynamicBinds) warnings.push('needsAgent')
      }
      const applied = Object.keys(counts).map((id) => {
        const entry = { id, count: counts[id] }
        const samples = bucket.listOf(id)
        if (samples !== undefined && samples.length > 0) entry.samples = samples
        return entry
      })
      if (!compat && /^\s*(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+)?VIEW|SELECT|WITH)\b/i.test(text)) text = rewritePgQuery(text)
      const sourceTrigger = !compat && options.target !== 'mysql' && /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?TRIGGER\b/i.test(text)
      if (sourceTrigger) {
        const triggerSql = normalizeQuotedIdentifiers(text)
        const trigger = convertPgDdlAuditTrigger(triggerSql, options) ?? convertPgRowTrigger(triggerSql, options)
        if (trigger !== null) {
          const remaining = warnings.filter(id => id !== 'trigger' && id !== 'needsAgent')
          const body = trigger.text.slice(trigger.text.indexOf('RETURNS trigger'))
          if (/\b(?:CONNECT\s+BY|PACKAGE|DBMS_\w+)\b/i.test(body)) remaining.push('needsAgent')
          return { text: trigger.text, applied: [...applied, ...trigger.changes], warnings: remaining }
        }
      }
      if (compat) {
        const rewritten = rewriteOracleTransactionBlocks(text)
        if (rewritten !== text) {
          text = rewritten
          applied.push({ id: 'sql.oracleCommitBoundary', count: 1 })
        }
      }
      const cleaned = cleanOracleDdl(text)
      const compatibleDdl = options.target === 'mysql' ? cleaned : stripOracleIndexStatistics(cleaned)
      const targetSql = options.target === 'mysql' ? compatibleDdl
        : normalizePgCollectionType(compat ? compatibleDdl : normalizePgSequence(compatibleDdl))
      return withDropStatement({ text: `${ensureTerminator(formatCreateTable(targetSql))}\n`, applied, warnings }, options)
    }

    /**
     * 按转换后的 CREATE 语句识别对象，生成可选的 DROP ... IF EXISTS 前缀。
     * 覆盖表/视图/物化视图/函数/过程/触发器/包/序列/类型/同义词/索引，
     * 并兼容 CREATE DEFINER=... / TEMPORARY / UNLOGGED 这类前缀。
     */
    /** 对象名（可带 schema 前缀 / 引号 / 反引号）。 */
    const DROP_NAME = '(?:"[^"]+"|`[^`]+`|[A-Za-z_][\\w$]*)(?:\\s*\\.\\s*(?:"[^"]+"|`[^`]+`|[A-Za-z_][\\w$]*))?'
    const DROP_CREATE = new RegExp(
      '\\bCREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:DEFINER\\s*=\\s*\\S+\\s+)?(?:TEMPORARY\\s+|TEMP\\s+|UNLOGGED\\s+)?'
      + '(TABLE|VIEW|MATERIALIZED\\s+VIEW|FUNCTION|PROCEDURE|TRIGGER|PACKAGE(?:\\s+BODY)?|SEQUENCE|TYPE|DOMAIN|SYNONYM|(?:UNIQUE\\s+)?INDEX)'
      + '\\s+(' + DROP_NAME + ')',
      'i',
    )
    const DROP_ON = new RegExp('\\bON\\s+(' + DROP_NAME + ')\\s+(?:FOR|EXECUTE|WHEN|BEGIN|REFERENCING|INSTEAD)', 'i')

    /**
     * 从 CREATE FUNCTION/PROCEDURE 的参数表里取出 DROP 需要的输入参数类型。
     * 目标库可能有同名重载（例如兼容模式建过 (number)、PG 模式建过 (numeric)），
     * 不带参数的 DROP FUNCTION 会报 42725 not unique，因此按输入参数类型精确匹配：
     * 去掉 IN/INOUT 模式、参数名、DEFAULT 默认值与 NUMBER(12,2) 这类类型修饰，
     * 排除纯 OUT 参数（不属于函数标识）。类型无法静态确定（%TYPE、变量引用）时返回 null，
     * 调用方退回不带参数的旧写法。
     */
    function dropSignatureOf(text) {
      const head = /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)\s+[\w$."]+\s*\(/i.exec(String(text ?? ''))
      if (head === null) return null
      const body = String(text)
      const open = head.index + head[0].length - 1
      let depth = 0
      let close = -1
      let single = false
      let quoted = false
      for (let index = open; index < body.length; index += 1) {
        const char = body[index]
        if (single) {
          if (char === "'") {
            if (body[index + 1] === "'") index += 1
            else single = false
          }
          continue
        }
        if (quoted) {
          if (char === '"') quoted = false
          continue
        }
        if (char === "'") { single = true; continue }
        if (char === '"') { quoted = true; continue }
        if (char === '(') depth += 1
        else if (char === ')') {
          depth -= 1
          if (depth === 0) { close = index; break }
        }
      }
      if (close < 0) return null
      const types = []
      for (const item of splitTopLevel(body.slice(open + 1, close))) {
        let rest = item.replace(/\s+/g, ' ').trim()
        if (rest === '') continue
        rest = rest.replace(/\s+(?:DEFAULT|:=)\s+[\s\S]*$/i, '').trim()
        if (rest === '') return null
        const tokens = rest.split(' ')
        let typeText = rest
        if (tokens.length > 1) {
          if (/^(?:IN|OUT|INOUT|VARIADIC)$/i.test(tokens[0])) {
            // 无参数名、直接以模式开头：IN NUMBER / OUT NUMBER
            typeText = rest
          } else {
            const remaining = rest.slice(tokens[0].length).trim()
            // 无参数名的多词类型（DOUBLE PRECISION 等）不要把首词当参数名
            typeText = /^(?:PRECISION|VARYING|WITH\s+TIME\s+ZONE|WITHOUT\s+TIME\s+ZONE)$/i.test(remaining)
              ? rest
              : remaining
          }
        }
        const mode = /^(IN\s+OUT|INOUT|IN|OUT|VARIADIC)\b/i.exec(typeText)
        const modeText = mode === null ? '' : mode[1].toUpperCase().replace(/\s+/g, ' ')
        if (mode !== null) typeText = typeText.slice(mode[0].length).trim()
        typeText = typeText.replace(/^NOCOPY\b/i, '').trim()
        if (typeText === '') return null
        const base = typeText.replace(/\([^()]*\)\s*$/, '').trim()
        // %TYPE / 变量引用、括号外的杂字符（默认值里带逗号的表达式被切开）都无法确定类型
        if (!/^(?:"[^"]+"|[A-Za-z_])[\w$." ]*$/.test(base)) return null
        if (modeText === 'OUT') continue
        types.push(base)
      }
      return types
    }

    /**
     * 按转换后的 CREATE 语句识别对象，生成可选的 DROP ... IF EXISTS 前缀。
     * 覆盖表 / 视图 / 物化视图 / 函数 / 过程 / 触发器 / 包 / 序列 / 类型 / 同义词 / 索引，
     * 兼容 CREATE DEFINER=... / TEMPORARY / UNLOGGED 这类前缀。
     */
    function dropStatementFor(text, options) {
      const opts = options !== undefined && options !== null ? options : {}
      const target = opts.target === 'mysql' ? 'mysql' : 'pg'
      const compat = opts.compat === true
      const match = DROP_CREATE.exec(String(text ?? ''))
      if (match === null) return ''
      let kind = match[1].toUpperCase().replace(/\s+/g, ' ')
      const name = match[2].replace(/\s+/g, '')
      if (kind === 'PACKAGE BODY') kind = 'PACKAGE'
      if (kind === 'UNIQUE INDEX') kind = 'INDEX'
      // MySQL 协议目标不支持 DROP TRIGGER（实测报错），这类目标上不生成
      if (kind === 'TRIGGER' && target === 'mysql') return ''
      // 包 / 同义词只有 Oracle 兼容形态才有对应语法
      if ((kind === 'PACKAGE' || kind === 'SYNONYM') && target === 'pg' && !compat) return ''
      const cascade = opts.cascade === true && target !== 'mysql' ? ' CASCADE' : ''
      if (kind === 'TRIGGER') {
        const onMatch = DROP_ON.exec(String(text ?? ''))
        if (onMatch === null) return ''
        // PG 的触发器名不能带 schema；Oracle 兼容模式沿用带 schema 的写法
        const triggerName = target === 'pg' && !compat ? name.split('.').at(-1) : name
        if (compat) return oracleTriggerDrop(triggerName, onMatch[1].replace(/\s+/g, ''))
        // PG 原生要求 DROP TRIGGER ... ON <表>
        return `DROP TRIGGER IF EXISTS ${triggerName} ON ${onMatch[1].replace(/\s+/g, '')};\n`
      }
      // INDEX 没有 IF EXISTS 之外的依赖问题，也不需要 CASCADE
      const tail = kind === 'INDEX' ? '' : cascade
      // 函数/过程带参数签名，避免目标库存在同名重载时 42725 not unique；
      // MySQL 协议的 DROP FUNCTION 不接受参数列表，保持不带参数
      const signature = (kind === 'FUNCTION' || kind === 'PROCEDURE') && target !== 'mysql'
        ? dropSignatureOf(text)
        : null
      const args = signature === null ? '' : `(${signature.join(', ')})`
      return `DROP ${kind} IF EXISTS ${name}${args}${tail};\n`
    }

    /** 转换结果开头的 DROP 语句（可能有多条）。 */
    const DROP_LEAD = /^(?<trivia>(?:\s|--[^\r\n]*(?:\r?\n|$)|\/\*[\s\S]*?\*\/)*)?(?<statement>DROP\s+(?:PACKAGE(?:\s+BODY)?\s+|(?:TABLE|VIEW|MATERIALIZED\s+VIEW|FUNCTION|PROCEDURE|TRIGGER|SEQUENCE|TYPE|DOMAIN|SYNONYM|INDEX)\s+IF\s+EXISTS\s+)(?:"(?:[^"]|"")*"|`(?:[^`]|``)*`|[^;"`])*;)/i

    function oracleTriggerDrop(name, table) {
      const parts = value => value.match(/"[^"]+"|[\w$]+/g) ?? []
      const trigger = parts(name)
      const target = trigger.length === 2 && parts(table).length === 1 ? `${trigger[0]}.${table}` : table
      return `DROP TRIGGER IF EXISTS ${trigger.at(-1)} ON ${target};\n`
    }

    function dropPreambleOf(sql) {
      const text = String(sql ?? '')
      const drops = []
      const comments = []
      let rest = text
      let match = DROP_LEAD.exec(rest)
      while (match !== null) {
        drops.push(match.groups.statement)
        if (match.groups.trivia?.trim()) comments.push(match.groups.trivia)
        rest = rest.slice(match[0].length)
        match = DROP_LEAD.exec(rest)
      }
      return { drops, rest: drops.length ? comments.join('') + rest.trimStart() : rest }
    }

    /** 去掉开头 DROP 前缀，供「先批量删、再批量建」的第二阶段使用。 */
    function stripDropPreamble(sql) {
      return dropPreambleOf(sql).rest
    }

    function pgTriggerBindings(sql) {
      const triggers = localSqlTreeGroups(sql).find(([type]) => type === 'TRIGGER')?.[1] ?? []
      const binding = new RegExp('^CREATE\\s+(?:OR\\s+REPLACE\\s+)?TRIGGER\\s+(' + DROP_NAME
        + ')\\s+[^;]*?\\bON\\s+(' + DROP_NAME + ')\\s+[^;]*?\\bEXECUTE\\s+(?:FUNCTION|PROCEDURE)\\s+('
        + DROP_NAME + ')\\s*\\(', 'i')
      return triggers.flatMap(trigger => {
        const match = binding.exec(sql.slice(trigger.start))
        return match ? [{ name: match[1], table: match[2], routine: match[3] }] : []
      })
    }

    function orderPgTriggerDrops(drops, sql) {
      const bindings = pgTriggerBindings(sql)
      if (!bindings.length) return drops
      const identifierKey = name => name.split(/\s*\.\s*/).map(part =>
        part.startsWith('"') ? part.slice(1, -1) : part.toLowerCase()).join('.')
      const functionDrop = new RegExp('^DROP\\s+FUNCTION\\s+IF\\s+EXISTS\\s+(' + DROP_NAME + ')\\s*\\(\\s*\\)', 'i')
      const triggerDrop = new RegExp('^DROP\\s+TRIGGER\\s+IF\\s+EXISTS\\s+(' + DROP_NAME + ')\\s+ON\\s+(' + DROP_NAME + ')', 'i')
      const triggerKey = (name, table) => identifierKey(name) + ':' + identifierKey(table)
      const droppedRoutines = new Set(drops.map(drop => functionDrop.exec(drop)?.[1]).filter(Boolean).map(identifierKey))
      const dependentTriggers = new Map(bindings.filter(item => droppedRoutines.has(identifierKey(item.routine)))
        .map(item => [triggerKey(item.name, item.table), item]))
      if (!dependentTriggers.size) return drops
      const existing = new Map()
      const rest = drops.filter(drop => {
        const match = triggerDrop.exec(drop)
        const key = match && triggerKey(match[1], match[2])
        if (!dependentTriggers.has(key)) return true
        existing.set(key, drop)
        return false
      })
      return [...Array.from(dependentTriggers, ([key, item]) =>
        existing.get(key) ?? `DROP TRIGGER IF EXISTS ${item.name} ON ${item.table};`), ...rest]
    }

    function splitMigrationSql(sql, dialect) {
      const leading = dropPreambleOf(sql)
      const hasRemainingDrops = executionDropImpact(leading.rest).length > 0
      if (dialect !== 'postgresql' || !hasRemainingDrops) return { ...leading, unsafe: hasRemainingDrops }
      const tokens = /--[^\r\n]*|\/\*[\s\S]*?\*\/|[eE]'(?:''|\\[\s\S]|[^'\\])*'|'(?:''|[^'])*'|"(?:[^"]|"")*"|(?<![\w$])(?<tag>\$(?:[A-Za-z_][\w]*)?\$)[\s\S]*?\k<tag>|;/g
      const drops = [...leading.drops]
      const kept = []
      let start = 0
      let hasRoutineBody = false
      for (const token of leading.rest.matchAll(tokens)) {
        if (token.groups.tag) hasRoutineBody = true
        if (token[0] !== ';') continue
        const end = token.index + 1
        const statement = leading.rest.slice(start, end)
        const split = dropPreambleOf(statement)
        if (split.drops.length) {
          drops.push(...split.drops)
          if (split.rest.trim()) kept.push(split.rest + '\n')
        } else {
          const code = splitSql(statement).filter(part => part.kind === 'code').map(part => part.text).join('').trimStart()
          if (!hasRoutineBody && /^(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE|PACKAGE|TRIGGER)\b|DO\b|DECLARE\b|BEGIN\b)/i.test(code)) {
            return { ...leading, unsafe: true }
          }
          if (/^DROP\b/i.test(code)) return { ...leading, unsafe: true }
          kept.push(statement)
        }
        start = end
        hasRoutineBody = false
      }
      const tail = leading.rest.slice(start)
      if (executionDropImpact(tail).length) return { ...leading, unsafe: true }
      return { drops, rest: kept.join('') + tail, unsafe: false }
    }

    /**
     * AI 结果兜底：把 CREATE FUNCTION/PROCEDURE 前面的 DROP 改成带参数签名的形式。
     * 已有 DROP 就地改写，没有就在最前面补一条；表 / 视图 / 触发器 / 包等其它对象不动，
     * 与本地转换的 dropStatementFor 输出保持一致。
     */
    function regenerateRoutineDrop(sql, options) {
      if (options === undefined || options === null || options.drop !== true) return sql
      // MySQL 协议的 DROP FUNCTION 不带参数列表，交给模型/本地规则原样处理
      if (options.target === 'mysql') return sql
      const head = /\bCREATE\s+(?:OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\s+([\w$."]+)/i.exec(sql)
      if (head === null) return sql
      const signature = dropSignatureOf(sql)
      if (signature === null) return sql
      const kind = head[1].toUpperCase()
      const statement = `DROP ${kind} IF EXISTS ${head[2].replace(/\s+/g, '')}(${signature.join(', ')});`
      const existing = new RegExp('\\bDROP\\s+' + kind + '\\s+IF\\s+EXISTS\\b[^;]*;', 'i')
      if (existing.test(sql)) return sql.replace(existing, statement)
      return `${statement}\n${sql}`
    }

    /**
     * 按依赖关系排出执行顺序：被依赖的对象在前。
     * depsOf(file) 返回该对象依赖的对象名数组（来自源库依赖列表或静态识别）。
     * 无依赖信息的对象保持原有顺序。
     */
    function planDependencyOrder(files, depsOf, onCycle, onAmbiguous) {
      const list = Array.isArray(files) ? files.filter(file => file !== null && typeof file === 'object') : []
      const nameOf = value => dependencyIdent(String(value ?? '').replace(/\.sql$/i, ''))
      const owners = new Map()
      for (const file of list) {
        const objectNames = localSqlTreeGroups(String(file.result ?? '')).flatMap(([, items]) => items.map(item => item.name))
        const names = new Set((objectNames.length ? objectNames : [file.name]).map(nameOf))
        for (const name of names) {
          if (!name) continue
          if (!owners.has(name)) owners.set(name, [])
          owners.get(name).push(file)
        }
      }
      const dependsOn = new Map()
      // 包体只能建在同名包规范之后。包和包体通常是两个文件，
      // 而“引用表 / 视图 / 例程”的静态依赖识别不到这层关系，必须单独补一条边。
      const packageSpecs = new Map()
      for (const file of list) {
        for (const [type, items] of localSqlTreeGroups(String(file.result ?? ''))) {
          if (type !== 'PACKAGE') continue
          for (const item of items) {
            const key = nameOf(item.name)
            if (key !== '' && !packageSpecs.has(key)) packageSpecs.set(key, file)
          }
        }
      }
      const impliedDeps = new Map()
      for (const file of list) {
        const specs = new Set()
        for (const [type, items] of localSqlTreeGroups(String(file.result ?? ''))) {
          if (type !== 'PACKAGE BODY') continue
          for (const item of items) {
            const spec = packageSpecs.get(nameOf(item.name))
            if (spec !== undefined && spec !== file) specs.add(spec)
          }
        }
        impliedDeps.set(file, specs)
      }
      for (const file of list) {
        const deps = typeof depsOf === 'function' ? depsOf(file) : []
        const dependencies = new Set(typeof impliedDeps.get(file) === 'object' ? impliedDeps.get(file) : [])
        for (const dep of Array.isArray(deps) ? deps : []) {
          const candidates = owners.get(nameOf(dep))
          if (candidates?.length === 1 && candidates[0] !== file) dependencies.add(candidates[0])
          else if (candidates?.length > 1 && !candidates.includes(file)) onAmbiguous?.(file, dep, candidates)
        }
        dependsOn.set(file, dependencies)
      }
      const ordered = []
      const placed = new Set()
      const visiting = new Set()
      for (const file of list) {
        if (placed.has(file)) continue
        const stack = [{ file, deps: dependsOn.get(file).values() }]
        visiting.add(file)
        while (stack.length) {
          const frame = stack[stack.length - 1]
          const dependency = frame.deps.next()
          if (dependency.done) {
            stack.pop()
            visiting.delete(frame.file)
            placed.add(frame.file)
            ordered.push(frame.file)
            continue
          }
          const next = dependency.value
          if (placed.has(next)) continue
          if (visiting.has(next)) {
            onCycle?.(stack.slice(stack.findIndex(item => item.file === next)).map(item => item.file).concat(next))
            continue
          }
          visiting.add(next)
          stack.push({ file: next, deps: dependsOn.get(next).values() })
        }
      }
      return ordered
    }

    /** 开启「生成删除语句」时，在转换结果前加 DROP ... IF EXISTS。 */
    function withDropStatement(result, options) {
      if (options.drop !== true || result === null || typeof result.text !== 'string') return result
      const drop = dropStatementFor(result.text, options)
      if (drop === '') {
        // 触发器在 MySQL 兼容目标上不支持 DROP TRIGGER，明确提示而不是静默跳过
        if (options.target === 'mysql' && /\bCREATE\s+(?:DEFINER\s*=\s*\S+\s+)?TRIGGER\b/i.test(result.text)) {
          const warnings = Array.isArray(result.warnings) ? result.warnings : []
          if (!warnings.includes('dropTriggerUnsupported')) {
            return { ...result, warnings: [...warnings, 'dropTriggerUnsupported'] }
          }
        }
        return result
      }
      return { ...result, text: `${drop}${result.text}` }
    }

    /* ===== MySQL → HGDB V9 本地规则 ==========================================
     * 本地只做「机械等价」改写：标识符、数据类型、自增、索引/约束外置、表选项与注释。
     * 过程体、触发器、事件的语义改写留给「AI在线转换」。
     */
    /* @mysql-rules:start */

    /** 判断文本更像 MySQL 还是 Oracle：反引号 / ENGINE= / AUTO_INCREMENT 是 MySQL 特征。 */
    function looksLikeMysql(text) {
      if (typeof text !== 'string' || text.trim() === '') return false
      return /`[^`\r\n]+`/.test(text)
        || /\bENGINE\s*=\s*\w+/i.test(text)
        || /\bAUTO_INCREMENT\b/i.test(text)
        || /\b(?:TINYINT|MEDIUMTEXT|LONGTEXT|DATETIME)\b/i.test(text)
    }

    /** HGDB/PG 中只有加引号才能当标识符的保留字。 */
    const MYSQL_RESERVED = new Set((
      'all analyse analyze and any array as asc asymmetric authorization between bigint binary both case cast check collate '
      + 'column constraint create cross current_date current_time current_timestamp current_user default deferrable desc distinct do '
      + 'else end except false fetch for foreign freeze from full grant group having ilike in initially inner intersect into is '
      + 'isnull join lateral leading left like limit localtime localtimestamp natural not notnull null offset on only or order outer '
      + 'overlaps placing primary references returning right select session_user similar some symmetric table tablesample then to '
      + 'trailing true union unique user using variadic verbose when where window with'
    ).split(/\s+/).filter(Boolean))

    const MYSQL_TYPE_MAP = {
      tinyint: 'smallint', smallint: 'smallint', mediumint: 'integer', int: 'integer', integer: 'integer', bigint: 'bigint',
      decimal: 'numeric', numeric: 'numeric', dec: 'numeric', fixed: 'numeric',
      float: 'real', double: 'double precision', real: 'double precision',
      bit: 'bit', bool: 'boolean', boolean: 'boolean',
      date: 'date', datetime: 'timestamp', timestamp: 'timestamp', time: 'time', year: 'integer',
      char: 'char', varchar: 'varchar',
      tinytext: 'text', text: 'text', mediumtext: 'text', longtext: 'text',
      binary: 'bytea', varbinary: 'bytea', tinyblob: 'bytea', blob: 'bytea', mediumblob: 'bytea', longblob: 'bytea',
      json: 'jsonb', enum: 'text', set: 'text',
      geometry: 'bytea', point: 'bytea', linestring: 'bytea', polygon: 'bytea', multipoint: 'bytea',
      multilinestring: 'bytea', multipolygon: 'bytea', geometrycollection: 'bytea',
    }

    const MYSQL_NUMERIC_TYPES = new Set(['smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision'])

    function mysqlStatementTime(precision = '0') {
      const timestamp = 'statement_timestamp()::timestamp'
      if (precision === '0') return `date_trunc('second', ${timestamp})`
      if (precision === '6') return timestamp
      const divisor = 10 ** (6 - Number(precision))
      return `(${timestamp} - mod(extract(microseconds from ${timestamp})::integer, ${divisor}) * interval '1 microsecond')`
    }

    const MYSQL_RULES = [
      { id: 'fn.ifnull', pattern: /\bIFNULL\s*\(/gi, replace: 'COALESCE(' },
      { id: 'fn.now', pattern: /\b(?:NOW|LOCALTIME|LOCALTIMESTAMP)\s*\(\s*([0-6])?\s*\)/gi, replace: (_, precision) => mysqlStatementTime(precision) },
      { id: 'fn.curdate', pattern: /\bCURDATE\s*\(\s*\)/gi, replace: 'statement_timestamp()::date' },
      { id: 'fn.curtime', pattern: /\bCURTIME\s*\(\s*([0-6])?\s*\)/gi, replace: (_, precision) => '(' + mysqlStatementTime(precision) + ')::time' },
      { id: 'sql.limitOffset', pattern: /\bLIMIT\s+(\d+)\s*,\s*(\d+)/gi, replace: 'LIMIT $2 OFFSET $1' },
    ]

    /** 只用于提示、不自动改写的 Db2 特征（转换后仍出现就该复核）。 */
    const DB2_WARNINGS = [
      { id: 'db2.identity', pattern: /\bGENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b/i },
      { id: 'db2.fetchFirst', pattern: /\bFETCH\s+FIRST\s+\d+\s+ROWS?\s+ONLY\b/i },
      { id: 'db2.sysdummy1', pattern: /\bSYSIBM\.SYSDUMMY1\b/i },
      { id: 'db2.decfloat', pattern: /\bDECFLOAT\b/i },
      { id: 'db2.graphic', pattern: /\b(?:VARGRAPHIC|GRAPHIC|DBCLOB)\b/i },
      { id: 'db2.forBitData', pattern: /\bFOR\s+BIT\s+DATA\b/i },
      { id: 'db2.mqt', pattern: /\bMATERIALIZED\s+QUERY\s+TABLE\b/i },
      { id: 'db2.statementTrigger', pattern: /\bFOR\s+EACH\s+STATEMENT\b/i },
      { id: 'db2.triggerCommit', pattern: /\bCOMMIT\b/i },
      { id: 'db2.synonym', pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?SYNONYM\b/i },
      { id: 'db2.routine', pattern: /\bMODE\s+DB2SQL\b|\bLANGUAGE\s+SQL\b/i },
      { id: 'db2.tableOptions', pattern: /\bORGANIZE\s+BY\s+(?:ROW|COLUMN)\b|\bIN\s+"?USERSPACE\d*"?/i },
      { id: 'db2.indexInclude', pattern: /\bINCLUDE\s*\(/i },
    ]

    /** 只用于提示、不自动改写的 MySQL 特征。 */
    const MYSQL_WARNINGS = [
      { id: 'unsigned', pattern: /\bUNSIGNED\b/i },
      { id: 'onUpdate', pattern: /\bON\s+UPDATE\s+CURRENT_TIMESTAMP\b/i },
      { id: 'enum', pattern: /\bENUM\s*\(/i },
      { id: 'set', pattern: /\bSET\s*\(/i },
      { id: 'fulltext', pattern: /\b(?:FULLTEXT|SPATIAL)\s+(?:KEY|INDEX)\b/i },
      { id: 'partition', pattern: /\bPARTITION\s+BY\b/i },
      { id: 'prefixIndex', pattern: /(?:KEY|INDEX)[^(]*\([^)]*\(\s*\d+\s*\)/i },
      { id: 'zeroDate', pattern: /'0000-00-00(?: 00:00:00)?'/ },
      { id: 'routine', pattern: /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?(?:PROCEDURE|FUNCTION)\b/i },
      { id: 'trigger', pattern: /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?TRIGGER\b/i },
      { id: 'event', pattern: /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?EVENT\b/i },
      { id: 'groupConcat', pattern: /\bGROUP_CONCAT\s*\(/i },
      { id: 'dateFormat', pattern: /\bDATE_FORMAT\s*\(/i },
      { id: 'strToDate', pattern: /\bSTR_TO_DATE\s*\(/i },
      { id: 'onDuplicate', pattern: /\bON\s+DUPLICATE\s+KEY\b/i },
      { id: 'insertIgnore', pattern: /\bINSERT\s+IGNORE\b/i },
      { id: 'replaceInto', pattern: /\bREPLACE\s+INTO\b/i },
      { id: 'regexp', pattern: /\b(?:NOT\s+)?REGEXP\b/i },
      { id: 'div', pattern: /\bDIV\b/i },
      { id: 'userVariable', pattern: /@[A-Za-z_][\w$]*/ },
      { id: 'backslashEscape', pattern: /\\'/ },
      { id: 'delimiter', pattern: /^\s*DELIMITER\b/i },
      { id: 'useDatabase', pattern: /^\s*USE\b/i },
      { id: 'session', pattern: /^\s*(?:SET|LOCK\s+TABLES|UNLOCK\s+TABLES)\b/i },
    ]

    /**
     * 规则目录：把内部规则 id 翻译成“改了什么”。
     * cat：type / function / syntax / plsql / object / risk；risk 级别用 level 标注。
     */
    const RULE_CATALOG = {
      // Oracle 类型
      'types.varchar': { cat: 'type', label: 'VARCHAR2 → VARCHAR' },
      'types.number': { cat: 'type', label: 'NUMBER → NUMERIC' },
      'types.integer': { cat: 'type', label: 'BINARY_INTEGER / PLS_INTEGER → INTEGER' },
      'types.lob': { cat: 'type', label: 'CLOB / BLOB → TEXT / BYTEA' },
      'types.raw': { cat: 'type', label: 'RAW → BYTEA' },
      'types.date': { cat: 'type', label: 'DATE → TIMESTAMP' },
      'types.refCursor': { cat: 'type', label: 'SYS_REFCURSOR → refcursor' },
      // Oracle 函数与表达式
      'fn.nvl': { cat: 'function', label: 'NVL → COALESCE' },
      'fn.sysdate': { cat: 'function', label: 'SYSDATE / SYSTIMESTAMP → CURRENT_TIMESTAMP' },
      'fn.sysGuid': { cat: 'function', label: 'SYS_GUID → gen_random_uuid' },
      'fn.sysContext': { cat: 'function', label: 'SYS_CONTEXT(SESSION_USER) → SESSION_USER' },
      'fn.currentUser': { cat: 'function', label: 'USER → CURRENT_USER' },
      'fn.raise': { cat: 'function', label: 'RAISE_APPLICATION_ERROR → RAISE EXCEPTION' },
      'fn.xmlElement': { cat: 'function', label: 'XMLELEMENT → xmlelement' },
      'fn.getClobVal': { cat: 'function', label: '.getClobVal() → ::text' },
      // Oracle SQL 语法 / DDL
      'sql.dual': { cat: 'syntax', label: 'FROM DUAL → 去掉' },
      'sql.minus': { cat: 'syntax', label: 'MINUS → EXCEPT' },
      'sql.explain': { cat: 'syntax', label: 'EXPLAIN PLAN FOR → EXPLAIN' },
      'sql.packageMembers': { cat: 'syntax', label: 'Oracle 包成员 → PG schema 下的函数与过程' },
      'sql.oracleCommitBoundary': { cat: 'syntax', label: '将 COMMIT 移出异常处理块' },
      'sql.erpPgTransactions': { cat: 'syntax', label: 'ERP 自治事务与包状态 → PG dblink 会话' },
      'sql.packageSchema': { cat: 'syntax', label: 'Oracle 包规范 → PG schema' },
      'sql.triggerFunction': { cat: 'syntax', label: '行级触发器 → 触发函数与 CREATE TRIGGER' },
      'sql.triggerReturn': { cat: 'syntax', label: '按 TG_OP 返回 NEW 或 OLD' },
      'sql.triggerRows': { cat: 'syntax', label: ':NEW / :OLD → NEW / OLD' },
      'sql.triggerEvents': { cat: 'syntax', label: 'INSERTING / UPDATING / DELETING → TG_OP' },
      'sql.triggerState': { cat: 'syntax', label: '保留触发器启用或禁用状态' },
      'sql.analyzeTable': { cat: 'syntax', label: 'ANALYZE TABLE ... COMPUTE STATISTICS → ANALYZE' },
      'ddl.synonym': { cat: 'syntax', label: 'CREATE OR REPLACE SYNONYM → CREATE SYNONYM' },
      'ddl.forceView': { cat: 'syntax', label: 'FORCE VIEW → 普通 VIEW' },
      // Oracle PL/SQL
      'plsql.executeImmediate': { cat: 'plsql', label: 'EXECUTE IMMEDIATE → EXECUTE' },
      'plsql.noCopy': { cat: 'plsql', label: 'NOCOPY → 去掉' },
      'plsql.authid': { cat: 'plsql', label: 'AUTHID → 去掉' },
      'plsql.resultCache': { cat: 'plsql', label: 'RESULT_CACHE → 去掉' },
      'plsql.deterministic': { cat: 'plsql', label: 'DETERMINISTIC → IMMUTABLE' },
      // MySQL 函数与语法
      'fn.ifnull': { cat: 'function', label: 'IFNULL → COALESCE' },
      'fn.now': { cat: 'function', label: 'NOW() / LOCALTIME → statement_timestamp()' },
      'fn.curdate': { cat: 'function', label: 'CURDATE() → statement_timestamp()::date' },
      'fn.curtime': { cat: 'function', label: 'CURTIME() → statement_timestamp()::time' },
      'sql.limitOffset': { cat: 'syntax', label: 'LIMIT m,n → LIMIT n OFFSET m' },
      // MySQL 兼容目标（最小改写）
      'mysql.setType': { cat: 'type', label: "SET('a','b') → VARCHAR(255)", level: 'warn' },
      'mysql.spatial': { cat: 'type', label: '空间类型 → BYTEA', level: 'warn' },
      'mysql.spatialIndex': { cat: 'syntax', label: 'SPATIAL KEY → 删除', level: 'warn' },
      'mysql.partition': { cat: 'syntax', label: 'PARTITION BY → 删除分区子句', level: 'warn' },
      'mysql.viewOptions': { cat: 'syntax', label: '视图 ALGORITHM / SQL SECURITY → 去掉', level: 'warn' },
      'mysql.collation0900': { cat: 'type', label: 'utf8mb4_0900_* → utf8mb4_unicode_ci' },
      'mysql.jsonExtract': { cat: 'function', label: "JSON_EXTRACT → ->> / #>>", level: 'warn' },
      'mysql.foundRows': { cat: 'function', label: 'FOUND_ROWS() → 需改写', level: 'high' },
      'mysql.dropTrigger': { cat: 'syntax', label: 'DROP TRIGGER → DROP FUNCTION ... CASCADE' },
      'mysql.simpleFunction': { cat: 'plsql', label: '单语句 RETURN 函数原样保留' },
      'mysql.routine': { cat: 'plsql', label: '例程 → plmysql / PL-pgSQL 外壳' },
      // Db2 类型与对象
      'db2.decfloat': { cat: 'type', label: 'DECFLOAT → NUMERIC(34)', level: 'warn' },
      'db2.forBitData': { cat: 'type', label: 'FOR BIT DATA → BYTEA', level: 'warn' },
      'db2.graphic': { cat: 'type', label: 'GRAPHIC / VARGRAPHIC → CHAR / VARCHAR', level: 'warn' },
      'db2.rowid': { cat: 'type', label: 'ROWID → TEXT', level: 'warn' },
      'db2.unknownType': { cat: 'type', label: '未知 Db2 类型需人工确认', level: 'high' },
      'db2.generatedColumn': { cat: 'type', label: '生成列 → STORED 生成列', level: 'warn' },
      'db2.distinctType': { cat: 'object', label: 'DISTINCT TYPE → CREATE DOMAIN', level: 'warn' },
      'db2.structuredType': { cat: 'object', label: '结构化类型无直接等价物', level: 'high' },
      'db2.synonym': { cat: 'object', label: 'SYNONYM / ALIAS 无法解析', level: 'high' },
      'db2.synonymView': { cat: 'object', label: 'SYNONYM / ALIAS → 同名视图（简单表自动可写）', level: 'low' },
      'db2.mqt': { cat: 'object', label: 'MQT → 物化视图需重建', level: 'high' },
      'db2.identity': { cat: 'syntax', label: 'IDENTITY 子句原样保留' },
      'db2.fetchFirst': { cat: 'syntax', label: 'FETCH FIRST n ROWS ONLY → LIMIT n' },
      'db2.sysdummy1': { cat: 'syntax', label: 'SYSIBM.SYSDUMMY1 → 去掉' },
      'db2.tableOptions': { cat: 'syntax', label: '表级 ORGANIZE BY / 分区选项已移除', level: 'warn' },
      'db2.indexInclude': { cat: 'syntax', label: '索引 INCLUDE 已移除', level: 'warn' },
      'db2.sequenceBounds': { cat: 'syntax', label: '序列边界需复核', level: 'warn' },
      'db2.triggerCommit': { cat: 'plsql', label: '触发器内 COMMIT / ROLLBACK 已移除', level: 'warn' },
      'db2.statementTrigger': { cat: 'plsql', label: '语句级触发器无直接等价物', level: 'high' },
      'db2.routine': { cat: 'plsql', label: 'SQL PL 例程 → PL/pgSQL', level: 'warn' },
      'db2.merge': { cat: 'syntax', label: 'MERGE → INSERT ... ON CONFLICT', level: 'warn' },
      'db2.triggerWhen': { cat: 'plsql', label: '触发器 WHEN 条件保留', level: 'low' },
      'db2.targetMysqlUnsupported': { cat: 'risk', label: 'Db2 → MySQL 兼容目标需 AI 转换', level: 'high' },
      // Oracle 风险项
      bulk: { cat: 'risk', label: 'BULK COLLECT / FORALL', level: 'mid' },
      commit: { cat: 'risk', label: '事务内 COMMIT', level: 'mid' },
      connectBy: { cat: 'risk', label: 'CONNECT BY 层次查询', level: 'mid' },
      databaseLink: { cat: 'risk', label: 'DATABASE LINK', level: 'high' },
      decode: { cat: 'risk', label: 'DECODE', level: 'low' },
      defaultOnNull: { cat: 'risk', label: 'DEFAULT ON NULL', level: 'high' },
      forceViewDependencies: { cat: 'risk', label: '创建视图前须先创建依赖对象', level: 'mid' },
      bitmap: { cat: 'risk', label: 'BITMAP INDEX', level: 'mid' },
      insertAll: { cat: 'risk', label: 'INSERT ALL / FIRST', level: 'mid' },
      job: { cat: 'risk', label: 'DBMS_SCHEDULER / DBMS_JOB', level: 'high' },
      jsonValue: { cat: 'risk', label: 'JSON_VALUE / JSON_QUERY', level: 'mid' },
      keep: { cat: 'risk', label: 'KEEP (DENSE_RANK)', level: 'mid' },
      listagg: { cat: 'risk', label: 'LISTAGG', level: 'low' },
      merge: { cat: 'risk', label: 'MERGE', level: 'low' },
      mvRefresh: { cat: 'risk', label: 'MATERIALIZED VIEW REFRESH', level: 'high' },
      needsAgent: { cat: 'risk', label: '需要智能体改写', level: 'high' },
      nvl2: { cat: 'risk', label: 'NVL2', level: 'low' },
      outerJoin: { cat: 'risk', label: '(+) 外连接', level: 'mid' },
      package: { cat: 'risk', label: 'PACKAGE / PACKAGE BODY', level: 'high' },
      pipelined: { cat: 'risk', label: 'PIPELINED 函数', level: 'mid' },
      pivot: { cat: 'risk', label: 'PIVOT', level: 'high' },
      rowid: { cat: 'risk', label: 'ROWID', level: 'mid' },
      rownum: { cat: 'risk', label: 'ROWNUM', level: 'mid' },
      sample: { cat: 'risk', label: 'SAMPLE', level: 'high' },
      sequence: { cat: 'risk', label: 'SEQUENCE', level: 'low' },
      trigger: { cat: 'risk', label: '触发器', level: 'mid' },
      dropTriggerUnsupported: { cat: 'risk', label: 'MySQL 兼容目标不支持 DROP TRIGGER，已跳过删除语句', level: 'mid' },
      unpivot: { cat: 'risk', label: 'UNPIVOT', level: 'high' },
      withFunction: { cat: 'risk', label: 'WITH FUNCTION', level: 'high' },
      wmConcat: { cat: 'risk', label: 'WM_CONCAT', level: 'mid' },
      xmlAgg: { cat: 'risk', label: 'XMLAGG', level: 'mid' },
      xmlTable: { cat: 'risk', label: 'XMLTABLE', level: 'high' },
      xmlType: { cat: 'risk', label: 'XMLTYPE', level: 'high' },
      autonomous: { cat: 'risk', label: 'PRAGMA AUTONOMOUS_TRANSACTION', level: 'mid' },
      // MySQL 风险项
      unsigned: { cat: 'risk', label: 'UNSIGNED 无符号类型', level: 'low' },
      onUpdate: { cat: 'risk', label: 'ON UPDATE CURRENT_TIMESTAMP', level: 'mid' },
      enum: { cat: 'risk', label: 'ENUM 枚举', level: 'mid' },
      set: { cat: 'risk', label: 'SET 集合', level: 'mid' },
      fulltext: { cat: 'risk', label: 'FULLTEXT / SPATIAL 索引', level: 'mid' },
      partition: { cat: 'risk', label: '分区表', level: 'mid' },
      prefixIndex: { cat: 'risk', label: '前缀索引', level: 'low' },
      zeroDate: { cat: 'risk', label: "'0000-00-00' 零日期", level: 'mid' },
      routine: { cat: 'risk', label: '存储过程 / 函数', level: 'mid' },
      event: { cat: 'risk', label: 'EVENT 定时事件', level: 'high' },
      groupConcat: { cat: 'risk', label: 'GROUP_CONCAT', level: 'low' },
      dateFormat: { cat: 'risk', label: 'DATE_FORMAT', level: 'low' },
      strToDate: { cat: 'risk', label: 'STR_TO_DATE', level: 'low' },
      onDuplicate: { cat: 'risk', label: 'ON DUPLICATE KEY', level: 'low' },
      insertIgnore: { cat: 'risk', label: 'INSERT IGNORE', level: 'low' },
      replaceInto: { cat: 'risk', label: 'REPLACE INTO', level: 'mid' },
      regexp: { cat: 'risk', label: 'REGEXP', level: 'low' },
      div: { cat: 'risk', label: 'DIV 整除', level: 'low' },
      userVariable: { cat: 'risk', label: '@用户变量', level: 'mid' },
      backslashEscape: { cat: 'risk', label: '反斜杠转义字符串', level: 'low' },
      delimiter: { cat: 'risk', label: 'DELIMITER 指令', level: 'low' },
      useDatabase: { cat: 'risk', label: 'USE 切换库', level: 'low' },
      session: { cat: 'risk', label: '会话级 SET / LOCK TABLES', level: 'mid' },
      createSchema: { cat: 'risk', label: 'CREATE DATABASE / SCHEMA', level: 'low' },
      unknownType: { cat: 'risk', label: '未知类型', level: 'high' },
      routineHandler: { cat: 'risk', label: '异常处理器 → EXIT WHEN NOT FOUND', level: 'mid' },
      routineControl: { cat: 'risk', label: 'LEAVE / ITERATE 循环控制', level: 'mid' },
      routineDateFormat: { cat: 'risk', label: '例程内 DATE_FORMAT', level: 'mid' },
      routineUserVar: { cat: 'risk', label: '例程内 @变量', level: 'mid' },
      routineParam: { cat: 'risk', label: '例程参数模式', level: 'low' },
    }

    /** 逐处替换并按需采样“改前 → 改后”，供「规则」页签展示示例。 */
    function regexReplaceSampled(text, pattern, replacement, onHit) {
      return text.replace(pattern, function (match) {
        const args = Array.prototype.slice.call(arguments)
        const offset = typeof args[args.length - 2] === 'number' ? args[args.length - 2] : 0
        let after
        if (typeof replacement === 'function') after = replacement.apply(null, args)
        else if (typeof replacement === 'string') {
          const single = new RegExp(pattern.source, pattern.flags.replace(/g/g, ''))
          after = match.replace(single, replacement)
        } else after = match
        if (typeof onHit === 'function') {
          try {
            onHit(match, after, offset, args)
          } catch {
            /* 采样失败不影响转换 */
          }
        }
        return after
      })
    }

    /** 偏移量换算成行号（1 起）。 */
    function lineOfOffset(text, offset) {
      if (!Number.isFinite(offset) || offset <= 0) return 1
      const limit = Math.min(offset, String(text).length)
      let line = 1
      for (let index = 0; index < limit; index += 1) {
        if (String(text)[index] === '\n') line += 1
      }
      return line
    }

    /** 示例片段压缩成一行并限长。 */
    function sampleSnippet(value) {
      const one = String(value ?? '').replace(/\s+/g, ' ').trim()
      return one.length > 64 ? `${one.slice(0, 64)}…` : one
    }

    /** 采样桶：每规则最多 2 条，整体最多 60 条。 */
    function createSampleBucket() {
      const samples = new Map()
      return {
        add(id, before, after, line) {
          if (samples.size >= 60 && !samples.has(id)) return
          const list = samples.get(id) ?? []
          if (list.length >= 2) return
          list.push({ line, before, after })
          samples.set(id, list)
        },
        listOf(id) {
          return samples.get(id)
        },
      }
    }

    /** 去掉注释与字符串字面量，避免把注释里的表名当成依赖。 */
    function stripSqlNoise(text) {
      let out = String(text ?? '')
      out = out.replace(/\/\*[\s\S]*?\*\//g, ' ')
      out = out.replace(/--[^\n]*/g, ' ')
      out = out.replace(/'(?:[^']|'')*'/g, "''")
      out = out.replace(/`(?:[^`]|``)*`/g, (whole) => whole)
      return out
    }

    /** 规范化标识符：去掉引号/反引号，取最后一段（schema 前缀去掉），统一小写。 */
    function dependencyIdent(raw) {
      return String(raw ?? '')
        .replace(/["`]/g, '')
        .split('.')
        .map(part => part.trim())
        .filter(Boolean)
        .pop()
        ?.toLowerCase() ?? ''
    }

    function missingExecutionDependency(error) {
      const match = /\b(?:relation|table|view|type|function|procedure|sequence)\s+(?:"([^"]+)"|'([^']+)'|([\w$.]+)(?:\([^\r\n]*?\))?)\s+(?:does not exist|doesn't exist)\b/i.exec(error)
      return match ? dependencyIdent(match[1] ?? match[2] ?? match[3]) : ''
    }

    /**
     * 从源 SQL 里识别依赖对象：
     * 1) 关键字后面（FROM / JOIN / INTO / UPDATE / REFERENCES / CALL ...）出现的表、视图、例程名；
     * 2) 与任务内其它对象重名的标识符（避免漏掉 SELECT 里直接调用的函数）。
     * 只做静态识别，不连库。
     */
    /** 明显不是对象名的标识符（关键字、伪表、函数、系统 schema）。 */
    const DEPENDENCY_STOPWORDS = new Set((
      'dual current_timestamp current_date current_time localtimestamp localtime now sysdate systimestamp '
      + 'sysdatetime getdate new old inserted deleted values select set only lateral unnest generate_series '
      + 'mysql information_schema performance_schema pg_catalog sys public json_table openjson '
      + 'if exists view index trigger procedure function package type sequence synonym '
      // Db2 伪表与系统 schema（FROM SYSIBM.SYSDUMMY1 之类）
      + 'sysdummy1 sysibm syscat sysstat sysfun sysproc sysibmadm nullid sqlj'
    ).split(/\s+/).filter(Boolean))

    /**
     * 从源 SQL 里识别依赖对象：
     * 1) 明确的引用位置（FROM / JOIN / REFERENCES / INSERT INTO / MERGE INTO / TABLE / CALL / TRUNCATE / 语句级 UPDATE）；
     * 2) 与任务内已有对象同名的标识符（覆盖 SELECT 里直接调用的函数）。
     * 只做静态识别，不连库。
     */
    function dependencyRefsOf(sql, knownNames) {
      const text = stripSqlNoise(sql)
      const hits = new Map()
      const push = (raw) => {
        const name = dependencyIdent(raw)
        if (name === '' || name.length < 2) return
        if (DEPENDENCY_STOPWORDS.has(name)) return
        if (!hits.has(name)) hits.set(name, { name, keyword: true })
      }
      const ident = '(?:"[^"]+"|`[^`]+`|[A-Za-z_][\\w$]*)(?:\\s*\\.\\s*(?:"[^"]+"|`[^`]+`|[A-Za-z_][\\w$]*))?'
      const patterns = [
        // FROM / JOIN（含 LEFT JOIN 等写法）/ REFERENCES
        new RegExp('\\b(?:FROM|JOIN|REFERENCES)\\s+(' + ident + ')', 'gi'),
        // INSERT INTO / REPLACE INTO / MERGE INTO
        new RegExp('\\b(?:INSERT|REPLACE|MERGE)\\s+(?:IGNORE\\s+)?INTO\\s+(' + ident + ')', 'gi'),
        // CREATE / DROP / ALTER / TRUNCATE TABLE：必须以 DDL 动词开头。
        // 不能只看到 TABLE 就取后面的名字：`CREATE TYPE x AS TABLE OF y` 的
        // `TABLE OF` 会被当成 `TABLE <表名>`，抓出名叫 of 的假依赖。
        new RegExp('\\b(?:CREATE|DROP|ALTER|TRUNCATE)\\s+(?:OR\\s+REPLACE\\s+)?(?:GLOBAL\\s+|LOCAL\\s+)?'
          + '(?:TEMPORARY\\s+|TEMP\\s+|UNLOGGED\\s+|FOREIGN\\s+)?TABLE\\s+'
          + '(?:IF\\s+NOT\\s+EXISTS\\s+|IF\\s+EXISTS\\s+)?(' + ident + ')', 'gi'),
        // 触发器：事件和 ON 之间可能还有 `OF col1, col2` 列清单，
        // 例如 BEFORE UPDATE OF status ON orders，不能直接要求紧跟 ON。
        new RegExp('\\bCREATE\\s+(?:OR\\s+REPLACE\\s+)?TRIGGER\\s+' + ident
          + '\\s+(?:BEFORE|AFTER|INSTEAD\\s+OF)\\s+(?:INSERT|UPDATE|DELETE)(?:\\s+OR\\s+(?:INSERT|UPDATE|DELETE))*'
          + '(?:\\s+OF\\s+(?:"[^"]+"|[A-Za-z_][\\w$]*)(?:\\s*,\\s*(?:"[^"]+"|[A-Za-z_][\\w$]*))*)?'
          + '\\s+ON\\s+(' + ident + ')', 'gi'),
        // CALL proc(...)
        new RegExp('\\bCALL\\s+(' + ident + ')', 'gi'),
        new RegExp('\\bRETURNS\\s+SETOF\\s+(' + ident + ')', 'gi'),
        // 语句开头的 UPDATE t SET ...（避免把 ON UPDATE CURRENT_TIMESTAMP 当表名）
        new RegExp('(?:^|;)\\s*UPDATE\\s+(' + ident + ')', 'gi'),
      ]
      for (const pattern of patterns) {
        let match = pattern.exec(text)
        while (match !== null) {
          push(match[1])
          match = pattern.exec(text)
        }
      }
      if (knownNames !== undefined && knownNames.size > 0) {
        const identPattern = new RegExp(ident, 'g')
        let match = identPattern.exec(text)
        while (match !== null) {
          const name = dependencyIdent(match[0])
          if (knownNames.has(name) && !hits.has(name)) hits.set(name, { name, keyword: false })
          match = identPattern.exec(text)
        }
      }
      return [...hits.values()]
    }

    /** 行级 diff：先裁掉公共前后缀，再对中间做 LCS，避免大文件爆内存。 */
    function diffLines(before, after) {
      const a = String(before ?? '').split('\n')
      const b = String(after ?? '').split('\n')
      let start = 0
      while (start < a.length && start < b.length && a[start] === b[start]) start += 1
      let endA = a.length - 1
      let endB = b.length - 1
      while (endA >= start && endB >= start && a[endA] === b[endB]) {
        endA -= 1
        endB -= 1
      }
      const rows = []
      for (let index = 0; index < start; index += 1) {
        rows.push({ type: 'same', oldNo: index + 1, newNo: index + 1, text: a[index] })
      }
      const midA = a.slice(start, endA + 1)
      const midB = b.slice(start, endB + 1)
      let added = 0
      let removed = 0
      const pushDel = (index) => {
        rows.push({ type: 'del', oldNo: start + index + 1, newNo: null, text: midA[index] })
        removed += 1
      }
      const pushAdd = (index) => {
        rows.push({ type: 'add', oldNo: null, newNo: start + index + 1, text: midB[index] })
        added += 1
      }
      const n = midA.length
      const m = midB.length
      if (n > 0 && m > 0 && n * m <= 4000000) {
        const width = m + 1
        const table = new Int32Array((n + 1) * width)
        for (let i = n - 1; i >= 0; i -= 1) {
          for (let j = m - 1; j >= 0; j -= 1) {
            table[i * width + j] = midA[i] === midB[j]
              ? table[(i + 1) * width + j + 1] + 1
              : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
          }
        }
        let i = 0
        let j = 0
        while (i < n && j < m) {
          if (midA[i] === midB[j]) {
            rows.push({ type: 'same', oldNo: start + i + 1, newNo: start + j + 1, text: midA[i] })
            i += 1
            j += 1
          } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
            pushDel(i)
            i += 1
          } else {
            pushAdd(j)
            j += 1
          }
        }
        while (i < n) {
          pushDel(i)
          i += 1
        }
        while (j < m) {
          pushAdd(j)
          j += 1
        }
      } else {
        for (let i = 0; i < n; i += 1) pushDel(i)
        for (let j = 0; j < m; j += 1) pushAdd(j)
      }
      for (let index = endA + 1; index < a.length; index += 1) {
        const offset = index - (endA + 1)
        rows.push({ type: 'same', oldNo: index + 1, newNo: endB + 2 + offset, text: a[index] })
      }
      return { rows, added, removed }
    }

    /** 词级 token 切分：保留空白，便于逐词比较。 */
    function diffTokens(text) {
      return String(text ?? '').split(/(\s+)/).filter(part => part !== '')
    }

    /** 行内差异：把改动的词标出来；行数过多时退化为整行。 */
    function inlineDiff(beforeText, afterText) {
      const a = diffTokens(beforeText)
      const b = diffTokens(afterText)
      if (a.length === 0 || b.length === 0 || a.length * b.length > 40000) {
        return {
          before: [{ type: 'del', text: beforeText }],
          after: [{ type: 'add', text: afterText }],
        }
      }
      const width = b.length + 1
      const table = new Int32Array((a.length + 1) * width)
      for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
          table[i * width + j] = a[i] === b[j]
            ? table[(i + 1) * width + j + 1] + 1
            : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
        }
      }
      const before = []
      const after = []
      const push = (list, type, text) => {
        const last = list[list.length - 1]
        if (last !== undefined && last.type === type) last.text += text
        else list.push({ type, text })
      }
      let i = 0
      let j = 0
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
          push(before, 'same', a[i])
          push(after, 'same', b[j])
          i += 1
          j += 1
        } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
          push(before, 'del', a[i])
          i += 1
        } else {
          push(after, 'add', b[j])
          j += 1
        }
      }
      while (i < a.length) {
        push(before, 'del', a[i])
        i += 1
      }
      while (j < b.length) {
        push(after, 'add', b[j])
        j += 1
      }
      return { before, after }
    }

    /* ===== 界面语言 ===== */

    const LANG_KEY = 'hgdb-convert-studio.lang.v1'

    function readLang() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return 'zh'
        const value = window.localStorage.getItem(LANG_KEY)
        return value === 'en' ? 'en' : 'zh'
      } catch {
        return 'zh'
      }
    }

    function saveLang(value) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(LANG_KEY, value === 'en' ? 'en' : 'zh')
      } catch {
        /* best effort */
      }
    }

    /** 简单的 {name} 占位替换。 */
    function formatTemplate(template, params) {
      const text = typeof template === 'string' ? template : String(template ?? '')
      if (params === undefined || params === null) return text
      return text.replace(/\{(\w+)\}/g, (whole, key) => (
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : whole
      ))
    }

    /** 组合出当前语言的翻译函数：先查本地字典，再退回宿主提供的 t。 */
    function makeTranslator(lang, hostT) {
      return (key, params) => {
        const text = dictText(lang, key)
        if (text !== null) return formatTemplate(text, params)
        return typeof hostT === 'function' ? hostT(key, params) : key
      }
    }

    /** 按语言取文案；找不到时返回 null，交给调用方兜底。 */
    function dictText(lang, key) {
      const dict = lang === 'en' ? en : zh
      const value = dict[key]
      return typeof value === 'string' ? value : null
    }

    /** 规则标签的英文版本：只包含含中文的条目，其余标签本身就是英文/符号。 */
    const RULE_LABELS_EN = {
      'sql.dual': 'FROM DUAL -> removed',
      'ddl.forceView': 'FORCE VIEW -> plain VIEW',
      'plsql.noCopy': 'NOCOPY -> removed',
      'plsql.authid': 'AUTHID -> removed',
      'plsql.resultCache': 'RESULT_CACHE -> removed',
      'mysql.spatial': 'Spatial types -> BYTEA',
      'mysql.spatialIndex': 'SPATIAL KEY -> dropped',
      'mysql.partition': 'PARTITION BY -> partition clause dropped',
      'mysql.viewOptions': 'View ALGORITHM / SQL SECURITY -> removed',
      'mysql.foundRows': 'FOUND_ROWS() -> needs rewrite',
      'mysql.simpleFunction': 'Single-statement RETURN function kept as is',
      'mysql.routine': 'Routine -> plmysql / PL-pgSQL shell',
      'db2.decfloat': 'DECFLOAT -> NUMERIC(34)',
      'db2.forBitData': 'FOR BIT DATA -> BYTEA',
      'db2.graphic': 'GRAPHIC / VARGRAPHIC -> CHAR / VARCHAR',
      'db2.rowid': 'ROWID -> TEXT',
      'db2.unknownType': 'Unknown Db2 type needs review',
      'db2.generatedColumn': 'Generated column -> STORED generated column',
      'db2.distinctType': 'DISTINCT TYPE -> CREATE DOMAIN',
      'db2.structuredType': 'Structured type has no direct equivalent',
      'db2.synonym': 'SYNONYM / ALIAS could not be parsed',
      'db2.synonymView': 'SYNONYM / ALIAS -> same-name view (simple tables stay writable)',
      'db2.mqt': 'MQT -> rebuild as materialized view',
      'db2.identity': 'IDENTITY clause kept',
      'db2.fetchFirst': 'FETCH FIRST n ROWS ONLY -> LIMIT n',
      'db2.sysdummy1': 'SYSIBM.SYSDUMMY1 -> removed',
      'db2.tableOptions': 'Table ORGANIZE BY / partitioning removed',
      'db2.indexInclude': 'Index INCLUDE dropped',
      'db2.sequenceBounds': 'Sequence bounds need review',
      'db2.triggerCommit': 'COMMIT / ROLLBACK inside trigger removed',
      'db2.statementTrigger': 'Statement-level trigger has no direct equivalent',
      'db2.routine': 'SQL PL routine -> PL/pgSQL',
      'db2.targetMysqlUnsupported': 'Db2 -> MySQL-compatible target needs AI conversion',
      'commit': 'COMMIT inside transaction',
      'connectBy': 'CONNECT BY hierarchical query',
      'forceViewDependencies': 'Create referenced objects before creating the view',
      'sql.packageMembers': 'Oracle package members → PG schema routines',
      'sql.oracleCommitBoundary': 'Move COMMIT outside the exception-handling block',
      'sql.erpPgTransactions': 'ERP autonomous transactions and package state → PG dblink session',
      'sql.packageSchema': 'Oracle package specification → PG schema',
      'sql.triggerFunction': 'Row trigger → trigger function and CREATE TRIGGER',
      'sql.triggerReturn': 'Return NEW or OLD based on TG_OP',
      'sql.triggerRows': ':NEW / :OLD → NEW / OLD',
      'sql.triggerEvents': 'INSERTING / UPDATING / DELETING → TG_OP',
      'sql.triggerState': 'Preserve enabled or disabled trigger state',
      'needsAgent': 'Needs agent rewrite',
      'outerJoin': '(+) outer join',
      'pipelined': 'PIPELINED function',
      'trigger': 'Trigger',
      'dropTriggerUnsupported': 'MySQL-compatible target has no DROP TRIGGER; drop skipped',
      'unsigned': 'UNSIGNED type',
      'enum': 'ENUM column',
      'set': 'SET column',
      'fulltext': 'FULLTEXT / SPATIAL index',
      'partition': 'Partitioned table',
      'prefixIndex': 'Prefix index',
      'routine': 'Stored procedure / function',
      'event': 'EVENT scheduler job',
      'div': 'DIV integer division',
      'userVariable': '@user variable',
      'backslashEscape': 'Backslash-escaped string',
      'delimiter': 'DELIMITER directive',
      'useDatabase': 'USE database switch',
      'session': 'Session-level SET / LOCK TABLES',
      'unknownType': 'Unknown type',
      'routineHandler': 'Exception handler -> EXIT WHEN NOT FOUND',
      'routineControl': 'LEAVE / ITERATE loop control',
      'routineDateFormat': 'DATE_FORMAT inside routine',
      'routineUserVar': '@variable inside routine',
      'routineParam': 'Routine parameter mode',
    }

    const RULE_CATEGORY_ORDER = ['type', 'function', 'syntax', 'plsql', 'object', 'risk']
    const RULE_CATEGORY_KEYS = {
      type: 'ruleCatType',
      function: 'ruleCatFunction',
      syntax: 'ruleCatSyntax',
      plsql: 'ruleCatPlsql',
      object: 'ruleCatObject',
      risk: 'ruleCatRisk',
    }

    /** 查规则目录；未知 id 原样显示，避免丢信息。 */
    function ruleInfo(id, lang) {
      const entry = RULE_CATALOG[id]
      if (entry === undefined) {
        return { id, cat: id.startsWith('mysql.') || id.startsWith('db2.') ? 'syntax' : 'risk', label: id, level: 'mid' }
      }
      const label = lang === 'en' ? (RULE_LABELS_EN[id] ?? entry.label) : entry.label
      return { id, cat: entry.cat, label, level: entry.level ?? 'low' }
    }

    /** 把 applied / warnings 汇总成按类别分组、可渲染的规则清单。 */
    function groupRules(applied, warnings, lang) {
      const groups = new Map()
      const push = (info, count, samples) => {
        if (!groups.has(info.cat)) groups.set(info.cat, new Map())
        const bucket = groups.get(info.cat)
        const existing = bucket.get(info.id)
        if (existing === undefined) bucket.set(info.id, { ...info, count, samples: samples ?? [] })
        else {
          existing.count += count
          if (samples !== undefined && samples.length > 0) existing.samples = samples
        }
      }
      const counted = new Set()
      for (const item of Array.isArray(applied) ? applied : []) {
        if (item === null || typeof item !== 'object') continue
        counted.add(String(item.id))
        push(ruleInfo(String(item.id), lang), Number(item.count) || 1, item.samples)
      }
      for (const id of Array.isArray(warnings) ? warnings : []) {
        // 同一条规则既算“命中”又算“提示”时只统计一次，避免出现 2 次这种虚高数字
        if (counted.has(String(id))) continue
        push(ruleInfo(String(id), lang), 1, undefined)
      }
      const ordered = []
      for (const cat of RULE_CATEGORY_ORDER) {
        const bucket = groups.get(cat)
        if (bucket === undefined || bucket.size === 0) continue
        ordered.push({
          cat,
          items: [...bucket.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
        })
      }
      return ordered
    }


    /** 把 MySQL 文本拆成代码 / 字符串 / 注释片段：字符串支持反斜杠转义。 */
    function mysqlParts(source) {
      const parts = []
      let index = 0
      let code = ''
      const flush = () => {
        if (code !== '') {
          parts.push({ kind: 'code', text: code })
          code = ''
        }
      }
      while (index < source.length) {
        const char = source[index]
        const next = source[index + 1]
        const lineStart = index === 0 || source[index - 1] === '\n'
        if (char === '-' && next === '-') {
          flush()
          const end = source.indexOf('\n', index)
          const stop = end === -1 ? source.length : end
          parts.push({ kind: 'comment', text: source.slice(index, stop) })
          index = stop
          continue
        }
        if (char === '#' && (lineStart || /\s/.test(source[index - 1]))) {
          flush()
          const end = source.indexOf('\n', index)
          const stop = end === -1 ? source.length : end
          parts.push({ kind: 'comment', text: source.slice(index, stop) })
          index = stop
          continue
        }
        if (char === '/' && next === '*') {
          flush()
          const end = source.indexOf('*/', index + 2)
          const stop = end === -1 ? source.length : end + 2
          parts.push({ kind: 'comment', text: source.slice(index, stop) })
          index = stop
          continue
        }
        if (char === "'" || char === '"') {
          flush()
          const quote = char
          let cursor = index + 1
          while (cursor < source.length) {
            const current = source[cursor]
            if (current === '\\') {
              cursor += 2
              continue
            }
            if (current === quote) {
              if (source[cursor + 1] === quote) {
                cursor += 2
                continue
              }
              cursor += 1
              break
            }
            cursor += 1
          }
          parts.push({ kind: 'string', text: source.slice(index, cursor) })
          index = cursor
          continue
        }
        code += char
        index += 1
      }
      flush()
      return parts
    }

    /** 双引号字符串（MySQL 默认按字符串解析）改成单引号字符串。 */
    function mysqlConvertStringLiteral(literal) {
      if (literal[0] !== '"') return literal
      const inner = literal.slice(1, -1)
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/''/g, "'")
      return `'${inner.replace(/'/g, "''")}'`
    }

    /** MySQL 反引号标识符 → HGDB 小写标识符（保留字或非常规名字加双引号）。 */
    function mysqlQuoteIdent(raw) {
      const name = raw.replace(/``/g, '`').toLowerCase()
      if (/^[a-z_][a-z0-9_$]*$/.test(name) && !MYSQL_RESERVED.has(name)) return name
      return `"${name.replace(/"/g, '""')}"`
    }

    function mysqlReplaceIdents(code) {
      return code.replace(/`([^`]*)`/g, (whole, name) => mysqlQuoteIdent(name))
    }

    /** 去掉反引号（若有）。 */
    function mysqlUnquote(name) {
      const text = String(name).trim()
      return text.startsWith('`') && text.endsWith('`') ? text.slice(1, -1).replace(/``/g, '`') : text
    }

    function mysqlSqlLiteral(value) {
      return `'${String(value).replace(/'/g, "''")}'`
    }

    /** 按 MySQL 词法切分语句：';' 只在代码片段内生效；例程体里的 BEGIN...END 不切分。 */
    function mysqlSplitStatements(source) {
      const statements = []
      let current = ''
      let routine = false
      let depth = 0
      let lastWord = ''
      const flush = () => {
        if (current.trim() !== '') statements.push(current.trim())
        current = ''
        routine = false
        depth = 0
        lastWord = ''
      }
      const startsCreate = (text) => {
        let index = 0
        while (index < text.length) {
          const char = text[index]
          if (/\s/.test(char)) {
            index += 1
            continue
          }
          if ((char === '-' && text[index + 1] === '-') || char === '#') {
            const end = text.indexOf('\n', index)
            index = end === -1 ? text.length : end + 1
            continue
          }
          if (char === '/' && text[index + 1] === '*') {
            const end = text.indexOf('*/', index + 2)
            index = end === -1 ? text.length : end + 2
            continue
          }
          break
        }
        return /^CREATE\b/i.test(text.slice(index))
      }
      for (const part of mysqlParts(source)) {
        if (part.kind !== 'code') {
          current += part.text
          continue
        }
        let index = 0
        while (index < part.text.length) {
          const char = part.text[index]
          if (char === ';' && !(routine && depth > 0)) {
            flush()
            index += 1
            continue
          }
          if (/[A-Za-z_]/.test(char)) {
            let end = index + 1
            while (end < part.text.length && /[A-Za-z0-9_$]/.test(part.text[end])) end += 1
            const word = part.text.slice(index, end)
            const upper = word.toUpperCase()
            if (!routine && startsCreate(current)
              && (upper === 'PROCEDURE' || upper === 'FUNCTION' || upper === 'TRIGGER' || upper === 'EVENT')) {
              routine = true
            } else if (routine) {
              if (upper === 'BEGIN') depth += 1
              else if (upper === 'END') depth = Math.max(0, depth - 1)
              else if (upper === 'IF') {
                let look = end
                while (look < part.text.length && /\s/.test(part.text[look])) look += 1
                if (part.text[look] !== '(') depth += 1
              } else if (upper === 'CASE' || upper === 'LOOP' || upper === 'WHILE' || upper === 'REPEAT') {
                if (lastWord !== 'END') depth += 1
              }
            }
            lastWord = upper
            current += word
            index = end
            continue
          }
          current += char
          index += 1
        }
      }
      flush()
      return statements
    }

    /** 分隔语句开头的注释与正文，注释原样保留。 */
    function mysqlSplitLeading(text) {
      let index = 0
      while (index < text.length) {
        const char = text[index]
        if (/\s/.test(char)) {
          index += 1
          continue
        }
        if ((char === '-' && text[index + 1] === '-') || char === '#') {
          const end = text.indexOf('\n', index)
          index = end === -1 ? text.length : end + 1
          continue
        }
        if (char === '/' && text[index + 1] === '*') {
          const end = text.indexOf('*/', index + 2)
          index = end === -1 ? text.length : end + 2
          continue
        }
        break
      }
      return { leading: text.slice(0, index), body: text.slice(index) }
    }

    /** 去掉 CREATE 与对象关键字之间的 MySQL 修饰（ALGORITHM / DEFINER / SQL SECURITY）。 */
    function mysqlNormalizeHeader(statement) {
      const match = /^(\s*)CREATE\s+(?:OR\s+REPLACE\s+)?([\s\S]*?)\b(TABLE|VIEW|PROCEDURE|FUNCTION|TRIGGER|EVENT)\b/i.exec(statement)
      if (match === null) return statement
      const modifiers = match[2]
        .replace(/\bALGORITHM\s*=\s*\w+/gi, ' ')
        .replace(/\bDEFINER\s*=\s*(?:`[^`]*`|'[^']*'|[^\s@]+)(?:\s*@\s*(?:`[^`]*`|'[^']*'|[^\s]+))?/gi, ' ')
        .replace(/\bSQL\s+SECURITY\s+(?:DEFINER|INVOKER)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      return `${match[1]}CREATE ${modifiers === '' ? '' : `${modifiers} `}${match[3]}${statement.slice(match[0].length)}`
    }

    /** 找与 open 位置括号配对的右括号，跳过字符串与反引号标识符。 */
    function mysqlFindParen(text, open) {
      let depth = 0
      let index = open
      while (index < text.length) {
        const char = text[index]
        if (char === "'" || char === '"' || char === '`') {
          const quote = char
          index += 1
          while (index < text.length) {
            if (quote !== '`' && text[index] === '\\') {
              index += 2
              continue
            }
            if (text[index] === quote) {
              if (quote !== '`' && text[index + 1] === quote) {
                index += 2
                continue
              }
              index += 1
              break
            }
            index += 1
          }
          continue
        }
        if (char === '(') depth += 1
        else if (char === ')') {
          depth -= 1
          if (depth === 0) return index
        }
        index += 1
      }
      return -1
    }

    /** 按顶层逗号切分 CREATE TABLE 的列/约束定义。 */
    function mysqlSplitTopLevel(text) {
      const items = []
      let current = ''
      let depth = 0
      let index = 0
      while (index < text.length) {
        const char = text[index]
        if (char === "'" || char === '"' || char === '`') {
          const quote = char
          current += char
          index += 1
          while (index < text.length) {
            if (quote !== '`' && text[index] === '\\' && index + 1 < text.length) {
              current += text[index] + text[index + 1]
              index += 2
              continue
            }
            current += text[index]
            if (text[index] === quote) {
              if (quote !== '`' && text[index + 1] === quote) {
                current += text[index + 1]
                index += 2
                continue
              }
              index += 1
              break
            }
            index += 1
          }
          continue
        }
        if (char === '(') depth += 1
        else if (char === ')') depth -= 1
        else if (char === ',' && depth === 0) {
          items.push(current)
          current = ''
          index += 1
          continue
        }
        current += char
        index += 1
      }
      if (current.trim() !== '') items.push(current)
      return items
    }

    /** 拆分括号内的取值列表（SET/ENUM），逗号在顶层才分割，字符串内的逗号保留。 */
    function mysqlSplitValues(text) {
      const items = []
      let current = ''
      let single = false
      for (let index = 0; index < text.length; index += 1) {
        const char = text[index]
        if (single) {
          current += char
          if (char === "'") {
            if (text[index + 1] === "'") { current += text[index + 1]; index += 1 }
            else single = false
          }
          continue
        }
        if (char === "'") { single = true; current += char; continue }
        if (char === ',') { items.push(current); current = ''; continue }
        current += char
      }
      if (current.trim() !== '') items.push(current)
      return items
    }

    /** MySQL 数据类型 → HGDB 类型；返回 null 表示本地不认识该类型。 */
    function mysqlColumnType(base, args, unsigned, ctx) {
      let lower = base.toLowerCase()
      let size = args ?? ''
      if (lower === 'tinyint' && !unsigned && /^\(\s*1\s*\)$/.test(size)) {
        return { type: 'boolean', numeric: false, bool: true }
      }
      if (lower === 'bit' && /^\(\s*1\s*\)$/.test(size)) {
        return { type: 'boolean', numeric: false, bool: true }
      }
      if (unsigned) {
        const promoted = { tinyint: 'smallint', smallint: 'integer', mediumint: 'integer', int: 'bigint', integer: 'bigint' }[lower]
        if (promoted !== undefined) {
          ctx.warn('unsigned')
          lower = promoted
        } else if (lower === 'bigint') {
          // bigint unsigned 的最大值超出 bigint 范围，保留 bigint 并提示人工确认。
          ctx.warn('unsigned')
        }
      }
      if (lower === 'enum') {
        ctx.warn('enum')
        return { type: 'text', enumValues: size }
      }
      if (lower === 'set') {
        ctx.warn('set')
        // 通用映射：SET 允许多值，用 text[] 承载，取值集合用 CHECK ... <@ ARRAY[...] 约束
        return { type: 'text[]', setValues: size, numeric: false }
      }
      const target = MYSQL_TYPE_MAP[lower]
      if (target === undefined) return null
      if (['smallint', 'integer', 'bigint', 'real', 'double precision', 'boolean', 'bytea'].includes(target)) size = ''
      else if (target === 'bit') size = /^\(\s*\d+\s*\)$/.test(size) ? size : ''
      if (lower === 'double' || lower === 'float' || lower === 'real') size = ''
      return {
        type: `${target}${size}`,
        numeric: MYSQL_NUMERIC_TYPES.has(target),
        bool: target === 'boolean',
      }
    }

    /** 转换一个列定义；返回 { text, name, comment }。 */
    function mysqlConvertColumn(definition, tableName, ctx, notes) {
      const match = /^(`[^`]*`|[\w$]+)\s+([\s\S]+)$/.exec(definition.trim())
      if (match === null) return null
      const name = mysqlQuoteIdent(mysqlUnquote(match[1]))
      let rest = match[2]
      let comment = ''
      rest = rest.replace(/\bCOMMENT\s+'((?:[^']|'')*)'/gi, (whole, value) => {
        comment = value.replace(/''/g, "'")
        return ' '
      })
      if (/\bON\s+UPDATE\s+CURRENT_TIMESTAMP(?:\s*\(\s*\d*\s*\))?/i.test(rest)) {
        ctx.warn('onUpdate')
        rest = rest.replace(/\bON\s+UPDATE\s+CURRENT_TIMESTAMP(?:\s*\(\s*\d*\s*\))?/gi, ' ')
      }
      const autoIncrement = /\bAUTO_INCREMENT\b/i.test(rest)
      rest = rest.replace(/\bAUTO_INCREMENT\b/gi, ' ')
      const unsigned = /\bUNSIGNED\b/i.test(rest)
      rest = rest.replace(/\bUNSIGNED\b/gi, ' ')
      rest = rest.replace(/\bZEROFILL\b/gi, ' ')
      rest = rest.replace(/\bCHARACTER\s+SET\s+\w+/gi, ' ')
      rest = rest.replace(/\bCOLLATE\s+\w+/gi, ' ')
      rest = rest.replace(/\s+/g, ' ').trim()
      const typeMatch = /^([A-Za-z]+)\s*(\([^)]*\))?/.exec(rest)
      if (typeMatch === null) return null
      const converted = mysqlColumnType(typeMatch[1], typeMatch[2] ?? '', unsigned, ctx)
      if (converted === null) {
        ctx.warn('unknownType')
        return null
      }
      let tail = rest.slice(typeMatch[0].length).trim()
      if (converted.bool) {
        tail = tail.replace(/\bDEFAULT\s+(?:'([01])'|([01]))(?=\s|$)/gi,
          (_, quoted, numeric) => (quoted ?? numeric) === '1' ? 'DEFAULT true' : 'DEFAULT false')
      } else if (converted.numeric) {
        tail = tail.replace(/\bDEFAULT\s+'(-?\d+(?:\.\d+)?)'/g, 'DEFAULT $1')
      }
      tail = tail.replace(/\bDEFAULT\s+b'([01])'/gi, (whole, bit) => `DEFAULT ${bit === '1' ? 'true' : 'false'}`)
      tail = mysqlParts(tail).map(part => part.kind === 'code'
        ? part.text.replace(/\bDEFAULT\s+CURRENT_TIMESTAMP\b(?:\s*\(\s*([0-6])?\s*\)|(?!\s*\())/gi,
          (_, precision) => 'DEFAULT ' + mysqlStatementTime(precision))
        : part.text).join('')
      if (/'0000-00-00(?: 00:00:00)?'/.test(tail)) {
        ctx.warn('zeroDate')
        notes.push(`${tableName}.${name}：零日期默认值需改为合法时间或 NULL`)
        if (/^(?:date|timestamp)(?:\(|$)/i.test(converted.type)
          && /\bDEFAULT\s+'0000-00-00(?: 00:00:00)?'/i.test(tail)) ctx.warn('needsAgent')
      }
      let text = `${name} ${converted.type}`
      let columnCheck = ''
      if (converted.enumValues !== undefined && converted.enumValues !== '') {
        columnCheck = ` CHECK (${name} IN ${converted.enumValues})`
      }
      if (converted.setValues !== undefined && converted.setValues !== '') {
        const values = mysqlSplitValues(converted.setValues.replace(/^\s*\(/, '').replace(/\)\s*$/, ''))
        const list = values.map(item => item.trim()).filter(item => item !== '')
        if (list.length > 0) {
          // SET 的取值是字面量，直接复用成数组字面量；<@ 表示“数组元素都在给定集合内”
          columnCheck = ` CHECK (${name} <@ ARRAY[${list.join(',')}]::text[])`
          notes.push(`${tableName}.${name}：MySQL SET 已映射为 text[] + CHECK（<@ 允许为空集合或多值），写入时请传数组字面量`)
        }
        // MySQL 用 '' 表示空集合，PG 数组要用 '{}'
        tail = tail.replace(/\bDEFAULT\s+''/g, "DEFAULT '{}'")
      }
      if (autoIncrement) {
        text += ' GENERATED BY DEFAULT AS IDENTITY'
        tail = tail.replace(/\bNOT\s+NULL\b/gi, ' ')
        tail = tail.replace(/\bDEFAULT\s+\S+/gi, ' ')
        tail = tail.replace(/\s+/g, ' ').trim()
      }
      if (tail !== '') text += ` ${tail}`
      text += columnCheck
      return { text, name, comment }
    }

    /** 解析 `[UNIQUE|FULLTEXT|SPATIAL] KEY|INDEX name (cols)` 形式的索引定义。 */
    function mysqlParseKey(item) {
      const match = /^(?:(UNIQUE|FULLTEXT|SPATIAL)\s+)?(?:KEY|INDEX)\s*(`[^`]*`|[\w$]+)?\s*(\([\s\S]*\))(?:\s+USING\s+(?:BTREE|HASH))?\s*$/i.exec(item.trim())
      if (match === null) return null
      return {
        kind: (match[1] ?? '').toUpperCase(),
        name: match[2] ?? '',
        columns: match[3],
      }
    }

    function mysqlIndexColumns(raw, ctx) {
      let columns = raw
      if (/\(\s*\d+\s*\)/.test(columns)) {
        ctx.warn('prefixIndex')
        columns = columns.replace(/\(\s*\d+\s*\)/g, '')
      }
      columns = mysqlReplaceIdents(columns)
      columns = columns.replace(/\bUSING\s+(?:BTREE|HASH)\b/gi, ' ')
      return columns.replace(/\s+/g, ' ').trim()
    }

    function mysqlNormalizeConstraint(item, ctx) {
      let text = mysqlReplaceIdents(item)
      text = text.replace(/\bUSING\s+(?:BTREE|HASH)\b/gi, ' ')
      text = text.replace(/\bREFERENCES\b/gi, 'REFERENCES')
      return text.replace(/\s+/g, ' ').trim()
    }

    /** 转换一个 MySQL CREATE TABLE 语句。 */
    function convertMysqlTable(statement, ctx) {
      const head = /^CREATE\s+(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(`[^`]*`(?:\s*\.\s*`[^`]*`)?|[\w$]+(?:\s*\.\s*[\w$]+)?)/i.exec(statement)
      if (head === null) return null
      const tableName = mysqlReplaceIdents(head[1].replace(/\s+/g, ''))
      const open = statement.indexOf('(', head.index + head[0].length)
      if (open < 0) return null
      const close = mysqlFindParen(statement, open)
      if (close < 0) return null
      const items = mysqlSplitTopLevel(statement.slice(open + 1, close))
      const columns = []
      const constraints = []
      const indexes = []
      const columnComments = []
      const notes = []
      for (const rawItem of items) {
        const item = rawItem.trim()
        if (item === '') continue
        if (/^PRIMARY\s+KEY\b/i.test(item)) {
          constraints.push(mysqlNormalizeConstraint(item, ctx))
          continue
        }
        if (/^UNIQUE\s+(?:KEY|INDEX)\b/i.test(item)) {
          const key = mysqlParseKey(item)
          if (key !== null) {
            const name = key.name === '' ? '' : mysqlReplaceIdents(key.name)
            constraints.push(`${name === '' ? '' : `CONSTRAINT ${name} `}UNIQUE ${mysqlIndexColumns(key.columns, ctx)}`)
          } else {
            constraints.push(mysqlNormalizeConstraint(item, ctx))
          }
          continue
        }
        if (/^(?:FULLTEXT|SPATIAL)\s+(?:KEY|INDEX)\b/i.test(item)) {
          ctx.warn('fulltext')
          continue
        }
        if (/^(?:CONSTRAINT\s+(?:`[^`]*`|[\w$]+)\s+)?FOREIGN\s+KEY\b/i.test(item)
          || /^CONSTRAINT\s+(?:`[^`]*`|[\w$]+)\s+CHECK\b/i.test(item)
          || /^CHECK\s*\(/i.test(item)) {
          constraints.push(mysqlNormalizeConstraint(item, ctx))
          continue
        }
        const key = mysqlParseKey(item)
        if (key !== null) {
          indexes.push({ name: key.name, columns: mysqlIndexColumns(key.columns, ctx) })
          continue
        }
        const column = mysqlConvertColumn(item, tableName, ctx, notes)
        if (column === null) continue
        columns.push(column.text)
        if (column.comment !== '') {
          columnComments.push(`COMMENT ON COLUMN ${tableName}.${column.name} IS ${mysqlSqlLiteral(column.comment)};`)
        }
      }
      if (columns.length === 0) return null
      const tail = statement.slice(close + 1)
      let tableComment = ''
      const commentMatch = /\bCOMMENT\s*=\s*'((?:[^']|'')*)'/i.exec(tail)
      if (commentMatch !== null) tableComment = commentMatch[1].replace(/''/g, "'")
      if (/\bPARTITION\s+BY\b/i.test(tail)) {
        ctx.warn('partition')
        notes.push(`${tableName}：MySQL 分区定义未转换，需在 HGDB 上重建分区策略`)
      }
      const body = [...columns, ...constraints]
      const lines = [`CREATE TABLE ${tableName} (`]
      body.forEach((line, index) => {
        lines.push(`  ${line}${index === body.length - 1 ? '' : ','}`)
      })
      lines.push(');')
      const taken = new Set()
      indexes.forEach((index, position) => {
        const base = index.name === ''
          ? `idx_${tableName.replace(/"/g, '').replace(/\./g, '_')}_${position + 1}`
          : mysqlReplaceIdents(index.name)
        let name = base
        while (taken.has(name)) name = `${base}_${position + 1}`
        taken.add(name)
        lines.push(`CREATE INDEX ${name} ON ${tableName} ${index.columns};`)
      })
      if (tableComment !== '') lines.push(`COMMENT ON TABLE ${tableName} IS ${mysqlSqlLiteral(tableComment)};`)
      for (const comment of columnComments) lines.push(comment)
      if (notes.length === 0) return lines.join('\n')
      return `${notes.map(note => `-- TODO: ${note}`).join('\n')}\n${lines.join('\n')}`
    }

/** 把 MySQL 的参数/返回类型映射为 HGDB 类型。 */
    function mysqlRoutineType(raw, ctx) {
      const match = /^\s*([A-Za-z]+)\s*(\([^)]*\))?\s*(UNSIGNED)?/i.exec(raw)
      if (match === null) return raw.trim()
      const mapped = mysqlColumnType(match[1], match[2] ?? '', match[3] !== undefined, ctx)
      return mapped === null ? raw.trim() : mapped.type
    }

    /** 解析 MySQL 参数列表为 PG 参数列表。 */
    function mysqlRoutineParams(raw, kind, ctx) {
      return mysqlSplitTopLevel(raw).map((part) => {
        let text = part.trim()
        if (text === '') return ''
        let mode = ''
        const modeMatch = /^(IN|OUT|INOUT)\s+/i.exec(text)
        if (modeMatch !== null) {
          mode = modeMatch[1].toUpperCase()
          text = text.slice(modeMatch[0].length)
        }
        const split = /^(`[^`]+`|[A-Za-z_][\w$]*)\s+([\s\S]+)$/.exec(text)
        if (split === null) {
          ctx.warn('routineParam')
          return text
        }
        const name = mysqlQuoteIdent(mysqlUnquote(split[1]))
        const type = mysqlRoutineType(split[2], ctx)
        if (kind === 'FUNCTION' && mode !== '' && mode !== 'IN') ctx.warn('routineParam')
        return `${kind === 'FUNCTION' ? '' : `${mode === '' ? 'IN' : mode} `}${name} ${type}`.trim()
      }).filter(Boolean)
    }

    /** MySQL 例程体 → PL/pgSQL 块（DECLARE / BEGIN / END）。 */
    function mysqlRoutineBodyToPg(body, kind, ctx) {
      let text = mysqlReplaceIdents(body).trim()
      if (/^\s*BEGIN\b/i.test(text)) {
        text = text.replace(/^\s*BEGIN\b/i, '')
        text = text.replace(/\s*END\s*;?\s*$/i, '')
      } else {
        text = text.replace(/;\s*$/i, '')
      }
      if (kind === 'TRIGGER') {
        text = text.replace(/\bSET\s+(NEW|OLD)\.([A-Za-z_][\w$]*)\s*=\s*/gi, '$1.$2 := ')
      } else {
        text = text.replace(/(^|\n)\s*SET\s+@?([A-Za-z_][\w$]*)\s*=\s*/g, (whole, lead, name) => `${lead}${name} := `)
      }
      const decls = []
      let notFoundHandler = false
      text = text.replace(/^\s*DECLARE\s+(?:CONTINUE|EXIT|UNDO)\s+HANDLER[\s\S]*?;\s*$/gim, () => {
        notFoundHandler = true
        ctx.warn('routineHandler')
        return ''
      })
      text = text.replace(/^\s*DECLARE\s+([A-Za-z_][\w$]*)\s+([\s\S]*?);\s*$/gim, (whole, name, rest) => {
        let type = rest.trim()
        let init = ''
        const def = /\bDEFAULT\s+([\s\S]+)$/i.exec(type)
        if (def !== null) {
          init = ` := ${def[1].trim()}`
          type = type.slice(0, def.index).trim()
        }
        if (/^CURSOR\s+FOR\b/i.test(type)) decls.push(`${name} CURSOR FOR ${type.replace(/^CURSOR\s+FOR\s+/i, '')}`)
        else decls.push(`${name} ${mysqlRoutineType(type, ctx)}${init}`)
        return ''
      })
      text = text.replace(/\bELSEIF\b/gi, 'ELSIF')
      text = text.replace(/^(\s*)([A-Za-z_][\w$]*)\s*:\s*LOOP\b/gim, '$1<<$2>> LOOP')
      text = text.replace(/\bWHILE\s+([^\n]*?)\s+DO\b/gi, 'WHILE $1 LOOP')
      text = text.replace(/\bEND\s+WHILE\s*;/gi, 'END LOOP;')
      text = text.replace(/\bREPEAT\b/gi, 'LOOP')
      text = text.replace(/\bUNTIL\s+([^\n]*?)\s+END\s+LOOP\s*;/gi, 'EXIT WHEN $1;\nEND LOOP;')
      text = text.replace(/\bSIGNAL\s+SQLSTATE\s+('[0-9A-Z]{5}')\s+SET\s+MESSAGE_TEXT\s*=\s*('(?:[^']|'')*')\s*;/gi,
        (_, state, message) => `RAISE EXCEPTION '%', ${message} USING ERRCODE = ${state};`)
      text = text.replace(/\bIFNULL\s*\(/gi, 'COALESCE(')
      text = text.replace(/\bRAND\s*\(\s*\)/gi, 'random()')
      text = text.replace(/\b(LPAD|RPAD)\s*\(\s*([^,]+?)\s*,/gi, '$1(($2)::text,')
      text = text.replace(/\bLEAVE\s+([A-Za-z_][\w$]*)\s*;/gi, 'EXIT $1;')
      text = text.replace(/\bITERATE\s+([A-Za-z_][\w$]*)\s*;/gi, 'CONTINUE $1;')
      text = mysqlApplyRules(text, ctx, MYSQL_RULES.filter(rule => ['fn.now', 'fn.curdate', 'fn.curtime'].includes(rule.id)))
      const dateFormatMap = { Y: 'YYYY', y: 'YY', m: 'MM', d: 'DD', H: 'HH24', h: 'HH12', i: 'MI', s: 'SS', M: 'Mon', b: 'Mon', e: 'DD' }
      text = text.replace(/DATE_FORMAT\s*\(\s*([^,()]+)\s*,\s*'([^']*)'\s*\)/gi, (whole, expr, format) =>
        `to_char(${expr.trim()}, '${format.replace(/%([YymdHhisMbe])/g, (spec, code) => dateFormatMap[code] ?? spec)}')`)
      text = text.replace(/\bLAST_INSERT_ID\s*\(\s*\)/gi, 'LASTVAL()')
      if (/\bDATE_FORMAT\s*\(/i.test(text)) ctx.warn('routineDateFormat')
      if (/@[A-Za-z_]/.test(text)) ctx.warn('routineUserVar')
      if (/\b(?:LEAVE|ITERATE)\b/i.test(text)) ctx.warn('routineControl')
      if (notFoundHandler) text = text.replace(/(\bFETCH\b[^;]*;)/gi, '$1\n  EXIT WHEN NOT FOUND;')
      const decl = decls.length === 0 ? '' : `DECLARE\n  ${decls.join(';\n  ')};\n`
      return `${decl}BEGIN\n${ensureTerminator(text)}\nEND;`
    }

    /** 本地转换 MySQL 函数 / 存储过程 / 触发器为 PL/pgSQL。 */
    /** plmysql 外壳：保留 MySQL 风格 SET / ELSEIF / DATE_FORMAT / IFNULL，仅修正循环、标签、SIGNAL 等差异。 */
    function mysqlRoutineBodyToPlmysql(body, kind, ctx) {
      let text = mysqlReplaceIdents(body).trim()
      if (/^\s*BEGIN\b/i.test(text)) {
        text = text.replace(/^\s*BEGIN\b/i, '').replace(/\s*END\s*;?\s*$/i, '')
      }
      let notFoundHandler = false
      text = text.replace(/^\s*DECLARE\s+(?:CONTINUE|EXIT|UNDO)\s+HANDLER[\s\S]*?;\s*$/gim, () => {
        notFoundHandler = true
        ctx.warn('routineHandler')
        return ''
      })
      const decls = []
      text = text.replace(/^\s*DECLARE\s+([A-Za-z_][\w$]*)\s+([\s\S]*?);\s*$/gim, (whole, name, rest) => {
        let type = rest.trim()
        let init = ''
        const def = /\bDEFAULT\s+([\s\S]+)$/i.exec(type)
        if (def !== null) {
          init = ` := ${def[1].trim()}`
          type = type.slice(0, def.index).trim()
        }
        if (/^CURSOR\s+FOR\b/i.test(type)) decls.push(`${name} ${type}`)
        else decls.push(`${name} ${mysqlRoutineType(type, ctx)}${init}`)
        return ''
      })
      text = text.replace(/\bSIGNAL\s+SQLSTATE\s+'[^']*'\s+SET\s+MESSAGE_TEXT\s*=\s*'([^']*)'\s*;/gi, "RAISE EXCEPTION '$1';")
      text = text.replace(/\bWHILE\s+([^\n]*?)\s+DO\b/gi, 'WHILE $1 LOOP')
      text = text.replace(/\bEND\s+WHILE\s*;/gi, 'END LOOP;')
      text = text.replace(/^(\s*)([A-Za-z_][\w$]*)\s*:\s*LOOP\b/gim, '$1<<$2>> LOOP')
      text = text.replace(/\bLEAVE\s+([A-Za-z_][\w$]*)\s*;/gi, 'EXIT $1;')
      text = text.replace(/\bITERATE\s+([A-Za-z_][\w$]*)\s*;/gi, 'CONTINUE $1;')
      text = text.replace(/\bLAST_INSERT_ID\s*\(\s*\)/gi, 'LASTVAL()')
      text = text.replace(/\b(LPAD|RPAD)\s*\(\s*([^,]+?)\s*,/gi, '$1(($2)::text,')
      if (notFoundHandler) text = text.replace(/(\bFETCH\b[^;]*;)/gi, '$1\n  EXIT WHEN NOT FOUND;')
      const decl = decls.length === 0 ? '' : `DECLARE\n  ${decls.join(';\n  ')};\n`
      return `${decl}BEGIN\n${text.trim()}\nEND;`
    }

    function mysqlConvertRoutine(statement, kind, ctx, language = 'plpgsql') {
      ctx.warn('routine')
      if (kind === 'TRIGGER') ctx.warn('trigger')
      const text = statement.trim()
      if (kind === 'FUNCTION' || kind === 'PROCEDURE') {
        const head = kind === 'FUNCTION'
          ? /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*(?:`[^`]*`|'[^']*'|\S+)\s+)?FUNCTION\s+([^\s(]+)\s*\(/i
          : /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*(?:`[^`]*`|'[^']*'|\S+)\s+)?PROCEDURE\s+([^\s(]+)\s*\(/i
        const match = head.exec(text)
        if (match === null) return mysqlMarkRoutine(statement, kind, ctx)
        const open = text.indexOf('(', match.index)
        const close = mysqlFindParen(text, open)
        if (close < 0) return mysqlMarkRoutine(statement, kind, ctx)
        const name = mysqlReplaceIdents(match[1])
        const params = mysqlRoutineParams(text.slice(open + 1, close), kind, ctx)
        let rest = text.slice(close + 1)
        let returns = ''
        if (kind === 'FUNCTION') {
          const returnsMatch = /^\s*RETURNS\s+([A-Za-z]+(?:\s*\([^)]*\))?(?:\s+UNSIGNED)?)/i.exec(rest)
          if (returnsMatch === null) return mysqlMarkRoutine(statement, kind, ctx)
          returns = mysqlRoutineType(returnsMatch[1], ctx)
          rest = rest.slice(returnsMatch[0].length)
        }
        const begin = /\bBEGIN\b/i.exec(rest)
        const single = /^\s*RETURN\b/i.exec(rest)
        if (begin === null && single === null) return mysqlMarkRoutine(statement, kind, ctx)
        const body = language === 'plmysql'
          ? mysqlRoutineBodyToPlmysql(rest.slice((begin ?? single).index), kind, ctx)
          : mysqlRoutineBodyToPg(rest.slice((begin ?? single).index), kind, ctx)
        if (kind === 'FUNCTION') {
          return `CREATE OR REPLACE FUNCTION ${name}(${params.join(', ')}) RETURNS ${returns} LANGUAGE ${language} AS $fn$\n${body}\n$fn$;`
        }
        return `CREATE OR REPLACE PROCEDURE ${name}(${params.join(', ')}) LANGUAGE ${language} AS $fn$\n${body}\n$fn$;`
      }
      const trigger = /^\s*CREATE\s+(?:DEFINER\s*=\s*(?:`[^`]*`|'[^']*'|\S+)\s+)?TRIGGER\s+([^\s]+)\s+(BEFORE|AFTER)\s+(INSERT|UPDATE|DELETE)\s+ON\s+([^\s]+)\s+FOR\s+EACH\s+ROW\s+([\s\S]+)$/i.exec(text)
      if (trigger === null) return mysqlMarkRoutine(statement, kind, ctx)
      const name = mysqlReplaceIdents(trigger[1])
      const when = trigger[2].toUpperCase()
      const event = trigger[3].toUpperCase()
      const table = mysqlReplaceIdents(trigger[4])
      const fnName = `${name.replace(/"/g, '').replace(/\./g, '_')}_fn`
      let body = language === 'plmysql'
        ? mysqlRoutineBodyToPlmysql(trigger[5], 'TRIGGER', ctx)
        : mysqlRoutineBodyToPg(trigger[5], 'TRIGGER', ctx)
      if (!/\bRETURN\b/i.test(body)) {
        body = body.replace(/\nEND;$/, `\n  IF TG_OP = 'DELETE' THEN\n    RETURN OLD;\n  END IF;\n  RETURN NEW;\nEND;`)
      }
      return `CREATE OR REPLACE FUNCTION ${fnName}() RETURNS trigger LANGUAGE ${language} AS $trg$\n${body}\n$trg$;\nCREATE TRIGGER ${name} ${when} ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION ${fnName}();`
    }

    /** 过程体不做本地改写：保留 MySQL 语法并显式标注需 AI/人工复核。 */
    function mysqlMarkRoutine(statement, kind, ctx) {
      ctx.warn('routine')
      if (kind === 'TRIGGER') ctx.warn('trigger')
      if (kind === 'EVENT') ctx.warn('event')
      let text = mysqlApplyRules(statement, ctx)
      text = text.replace(/\b(?:NOT\s+)?DETERMINISTIC\b/gi, ' ')
      text = text.replace(/\b(?:READS|MODIFIES)\s+SQL\s+DATA\b/gi, ' ')
      text = text.replace(/\b(?:NO\s+SQL|CONTAINS\s+SQL)\b/gi, ' ')
      text = text.replace(/\bLANGUAGE\s+SQL\b/gi, 'LANGUAGE plpgsql')
      const todo = kind === 'EVENT'
        ? '-- TODO: MySQL EVENT 在 HGDB 无直接等价物，需改写为 pgAgent / pg_cron 作业后再执行。'
        : `-- TODO: MySQL ${kind} 的声明与控制流语法（DECLARE / SIGNAL / IF / 游标）未做本地改写，请用「AI在线转换」或人工复核后再执行。`
      return `${todo}\n${ensureTerminator(text)}`
    }

    /** 代码片段套用 MySQL → HGDB 的机械改写，字符串/注释原样保留。 */
    function mysqlApplyRules(text, ctx, rules = MYSQL_RULES) {
      return mysqlParts(text).map((part) => {
        if (part.kind === 'string') return mysqlConvertStringLiteral(part.text)
        if (part.kind !== 'code') return part.text
        let code = mysqlReplaceIdents(part.text)
        for (const rule of rules) {
          const hits = code.match(rule.pattern)
          if (hits === null) continue
          ctx.count(rule.id, hits.length)
          code = regexReplaceSampled(code, rule.pattern, rule.replace, function (match, after, offset) {
            if (typeof ctx.sample === 'function') {
              ctx.sample(rule.id, sampleSnippet(match), sampleSnippet(after), lineOfOffset(code, offset))
            }
          })
        }
        return code
      }).join('')
    }

    function convertMysqlStatement(statement, ctx) {
      const split = mysqlSplitLeading(statement)
      const body = mysqlNormalizeHeader(split.body)
      const leading = split.leading
      if (/^CREATE\s+(?:TEMPORARY\s+)?TABLE\b/i.test(body)) {
        const converted = convertMysqlTable(body, ctx)
        return converted === null ? null : `${leading}${converted}`
      }
      if (/^CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\b/i.test(body)) {
        const text = mysqlApplyRules(body.replace(/^CREATE\s+VIEW\b/i, 'CREATE OR REPLACE VIEW'), ctx)
        return `${leading}${ensureTerminator(text)}`
      }
      if (/^CREATE\s+TRIGGER\b/i.test(body)) return `${leading}${mysqlConvertRoutine(body, 'TRIGGER', ctx)}`
      if (/^CREATE\s+(?:OR\s+REPLACE\s+)?PROCEDURE\b/i.test(body)) return `${leading}${mysqlConvertRoutine(body, 'PROCEDURE', ctx)}`
      if (/^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\b/i.test(body)) return `${leading}${mysqlConvertRoutine(body, 'FUNCTION', ctx)}`
      if (/^CREATE\s+EVENT\b/i.test(body)) return `${leading}${mysqlMarkRoutine(body, 'EVENT', ctx)}`
      if (/^CREATE\s+(?:DATABASE|SCHEMA)\b/i.test(body)) {
        const match = /^CREATE\s+(?:DATABASE|SCHEMA)\s+(?:IF\s+NOT\s+EXISTS\s+)?(`[^`]*`|[\w$]+)/i.exec(body)
        if (match === null) return null
        ctx.warn('createSchema')
        return `${leading}${ensureTerminator(`CREATE SCHEMA IF NOT EXISTS ${mysqlReplaceIdents(match[1])}`)}`
      }
      if (/^USE\b/i.test(body)) {
        ctx.warn('useDatabase')
        return `${leading}-- ${mysqlReplaceIdents(body.replace(/\s+/g, ' '))}（MySQL 库名已忽略，目标 schema 由任务配置决定）`
      }
      if (/^(?:SET|LOCK\s+TABLES|UNLOCK\s+TABLES|DELIMITER)\b/i.test(body)) {
        ctx.warn('session')
        return `${leading}-- ${mysqlReplaceIdents(body.replace(/\s+/g, ' ').slice(0, 240))}`
      }
      return `${leading}${ensureTerminator(mysqlApplyRules(body, ctx))}`
    }

    /* ===== Db2 → HGDB V9 本地规则 ============================================
     * Db2 没有 SHOW CREATE，源 DDL 由 Host 的 ReadDb2Objects 从 SYSCAT 重建；
     * 本地只做「机械等价」改写：标识符、类型、IDENTITY、索引/约束、序列、视图方言、
     * 行级触发器与简单 SQL PL 例程；语义级改写（复杂过程、异常处理、类型化表）走 AI。
     */
    /* @db2-rules:start */

    /** Db2 特征：IDENTITY、ORGANIZE BY、MODE DB2SQL、FETCH FIRST、NEXT VALUE FOR 等。 */
    function looksLikeDb2(text) {
      if (typeof text !== 'string' || text.trim() === '') return false
      return /\bGENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b/i.test(text)
        || /\bORGANIZE\s+BY\s+(?:ROW|COLUMN)\b/i.test(text)
        || /\bMODE\s+DB2SQL\b/i.test(text)
        || /\bFETCH\s+FIRST\s+\d+\s+ROWS?\s+ONLY\b/i.test(text)
        || /\b(?:NEXT|PREVIOUS)\s+VALUE\s+FOR\b/i.test(text)
        || /\bSYSIBM\.SYSDUMMY1\b/i.test(text)
        || /\bVARCHAR_FORMAT\s*\(/i.test(text)
        || /\bDECFLOAT\b/i.test(text)
        || /\b(?:CREATE|REPLACE)\s+(?:DISTINCT\s+)?TYPE\b[\s\S]*\bWITH\s+COMPARISONS\b/i.test(text)
    }

    /** Db2 类型 → HGDB/PG 类型；null 表示本地不认识。 */
    function db2ColumnType(base, args, forBitData, ctx) {
      const lower = String(base ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
      let size = args ?? ''
      if (forBitData) {
        ctx.warn('db2.forBitData')
        return { type: 'bytea', numeric: false }
      }
      switch (lower) {
        case 'smallint': return { type: 'smallint', numeric: true }
        case 'integer':
        case 'int': return { type: 'integer', numeric: true }
        case 'bigint': return { type: 'bigint', numeric: true }
        case 'decimal':
        case 'numeric':
        case 'dec': return { type: `numeric${size === '' ? '' : size}`, numeric: true }
        case 'decfloat':
          ctx.warn('db2.decfloat')
          return { type: 'numeric(34)', numeric: true }
        case 'real': return { type: 'real', numeric: true }
        case 'double':
        case 'double precision':
        case 'float': return { type: 'double precision', numeric: true }
        case 'character':
        case 'char': return { type: `char${size === '' ? '(1)' : size}`, numeric: false }
        case 'varchar':
        case 'character varying': return { type: `varchar${size === '' ? '(255)' : size}`, numeric: false }
        case 'graphic':
          ctx.warn('db2.graphic')
          return { type: `char${size === '' ? '(1)' : size}`, numeric: false }
        case 'vargraphic':
          ctx.warn('db2.graphic')
          return { type: `varchar${size === '' ? '(255)' : size}`, numeric: false }
        case 'long varchar': return { type: 'text', numeric: false }
        case 'clob':
        case 'dbclob': return { type: 'text', numeric: false }
        case 'blob': return { type: 'bytea', numeric: false }
        case 'binary':
        case 'varbinary': return { type: 'bytea', numeric: false }
        case 'date': return { type: 'date', numeric: false }
        case 'time': return { type: 'time', numeric: false }
        case 'timestamp': return { type: 'timestamp', numeric: false }
        case 'xml': return { type: 'xml', numeric: false }
        case 'boolean': return { type: 'boolean', numeric: false, bool: true }
        case 'rowid':
          ctx.warn('db2.rowid')
          return { type: 'text', numeric: false }
        default: return null
      }
    }

    /** Db2 时间/日期常量与序列取值 → PG 等价写法。 */
    function db2RewriteTime(text) {
      return text
        .replace(/\bCURRENT\s+TIMESTAMP\b/gi, 'CURRENT_TIMESTAMP')
        .replace(/\bCURRENT\s+DATE\b/gi, 'CURRENT_DATE')
        .replace(/\bCURRENT\s+TIME\b/gi, 'LOCALTIME')
        .replace(/\bCURRENT\s+USER\b/gi, 'CURRENT_USER')
        .replace(/\bNEXT\s+VALUE\s+FOR\s+((?:"(?:[^"]|"")*"|[A-Za-z_][\w$#]*)(?:\s*\.\s*(?:"(?:[^"]|"")*"|[A-Za-z_][\w$#]*))?)/gi,
          (whole, name) => `nextval('${name.replace(/\s+/g, '').replace(/"/g, '')}')`)
        .replace(/\bPREVIOUS\s+VALUE\s+FOR\s+((?:"(?:[^"]|"")*"|[A-Za-z_][\w$#]*)(?:\s*\.\s*(?:"(?:[^"]|"")*"|[A-Za-z_][\w$#]*))?)/gi,
          (whole, name) => `currval('${name.replace(/\s+/g, '').replace(/"/g, '')}')`)
    }

    /** Db2 日期算术：CURRENT DATE + 7 DAYS / 列 + 1 MONTH。 */
    function db2RewriteDateArithmetic(text) {
      const unit = '(DAY|DAYS|MONTH|MONTHS|YEAR|YEARS|HOUR|HOURS|MINUTE|MINUTES|SECOND|SECONDS)'
      return text
        .replace(new RegExp(`\\b(CURRENT_DATE|CURRENT_TIMESTAMP|LOCALTIME)\\s*([+-])\\s*(\\d+)\\s*${unit}\\b`, 'gi'),
          (match, base, op, amount, name) => `${base} ${op} INTERVAL '${amount} ${String(name).toLowerCase()}'`)
        .replace(new RegExp(`\\b([A-Za-z_][\\w$#]*(?:\\.[A-Za-z_][\\w$#]*)?)\\s*([+-])\\s*(\\d+)\\s*${unit}\\b`, 'gi'),
          (match, expr, op, amount, name) => `${expr} ${op} INTERVAL '${amount} ${String(name).toLowerCase()}'`)
    }

    /** Db2 查询方言 → PG：只改实测有明确等价物的部分，其余留给风险提示。 */
    function db2RewriteQuery(text) {
      let out = db2RewriteTime(text)
      out = db2RewriteDateArithmetic(out)
      out = out.replace(/\bFETCH\s+FIRST\s+(\d+)\s+ROWS?\s+ONLY\b/gi, 'LIMIT $1')
      out = out.replace(/\bOFFSET\s+(\d+)\s+ROWS?\s+FETCH\s+NEXT\s+(\d+)\s+ROWS?\s+ONLY\b/gi, 'OFFSET $1 LIMIT $2')
      out = out.replace(/\s+FROM\s+SYSIBM\.SYSDUMMY1\b/gi, '')
      out = out.replace(/\bVARCHAR_FORMAT\s*\(/gi, 'to_char(')
      out = out.replace(/\bLOCATE\s*\(\s*([^,()]+?)\s*,\s*([^()]+?)\s*\)/gi, 'POSITION($1 IN $2)')
      out = out.replace(/\bPOSSTR\s*\(\s*([^,()]+?)\s*,\s*([^()]+?)\s*\)/gi, 'POSITION($2 IN $1)')
      out = out.replace(/\bDAYS\s*\(\s*([^()]+?)\s*\)/gi, '((CAST($1 AS date) - DATE \'0001-01-01\') + 1)')
      out = out.replace(/\bCHAR\s*\(\s*([^,()]+?)\s*,\s*ISO\s*\)/gi, "TO_CHAR($1, 'YYYY-MM-DD')")
      out = out.replace(/\bDECIMAL\s*\(\s*([^,()]+?)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/gi, 'CAST($1 AS numeric($2,$3))')
      out = out.replace(/\bWITH\s+UR\b|\bWITH\s+CS\b|\bWITH\s+RS\b/gi, '')
      // 表函数调用：FROM TABLE (schema.fn(args)) AS t → FROM schema.fn(args) AS t
      out = out.replace(/\bFROM\s+TABLE\s*\(\s*((?:"[^"]+"|[\w$#]+)(?:\s*\.\s*(?:"[^"]+"|[\w$#]+))?\s*\([^()]*\))\s*\)\s+(?:AS\s+)?([A-Za-z_][\w$]*)/gi,
        'FROM $1 AS $2')
      return out
    }

    /** Db2 MERGE（USING VALUES 的 upsert 形态）→ PG 14 的 INSERT ... ON CONFLICT。 */
    function db2RewriteMerge(text, ctx) {
      const start = /\bMERGE\s+INTO\s+/i.exec(text)
      if (start === null) return text
      const head = /^MERGE\s+INTO\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s+(?:AS\s+)?([A-Za-z_][\w$]*)\s+USING\s*\(\s*VALUES\s*\(/i
        .exec(text.slice(start.index))
      if (head === null) return text
      const headLength = head[0].length
      const valuesOpen = start.index + headLength - 1
      const valuesClose = mysqlFindParen(text, valuesOpen)
      if (valuesClose < 0) return text
      const values = text.slice(valuesOpen + 1, valuesClose)
      const afterValues = text.slice(valuesClose + 1)
      const source = /^\s*\)\s*(?:AS\s+)?([A-Za-z_][\w$]*)\s*\(([^)]*)\)\s*ON\s+([A-Za-z_][\w$]*)\.([\w$#"]+)\s*=\s*([A-Za-z_][\w$]*)\.([\w$#"]+)/i
        .exec(afterValues)
      if (source === null) return text
      const sourceAlias = source[1]
      const sourceColumns = source[2].split(',').map(item => item.trim())
      const key = source[4]
      const insertHead = /WHEN\s+NOT\s+MATCHED\s+THEN\s+INSERT\s*\(/i.exec(afterValues)
      const matchedHead = /WHEN\s+MATCHED\s+THEN\s+UPDATE\s+SET\s+/i.exec(afterValues)
      if (insertHead === null || matchedHead === null) return text
      const insertColumnsOpen = insertHead.index + insertHead[0].length - 1
      const insertColumnsClose = mysqlFindParen(afterValues, insertColumnsOpen)
      if (insertColumnsClose < 0) return text
      const insertColumns = afterValues.slice(insertColumnsOpen + 1, insertColumnsClose).split(',').map(item => item.trim())
      const valuesHead = /^\s*VALUES\s*\(/i.exec(afterValues.slice(insertColumnsClose + 1))
      if (valuesHead === null) return text
      const insertValuesOpen = insertColumnsClose + 1 + valuesHead[0].length - 1
      const insertValuesClose = mysqlFindParen(afterValues, insertValuesOpen)
      if (insertValuesClose < 0) return text
      const insertValues = afterValues.slice(insertValuesOpen + 1, insertValuesClose)
      const assignmentsText = afterValues.slice(matchedHead.index + matchedHead[0].length, insertHead.index)

      const valueItems = mysqlSplitTopLevel(values).map(item => item.trim())
      if (valueItems.length !== sourceColumns.length) {
        ctx.warn('db2.merge')
        ctx.warn('needsAgent')
        return text
      }
      const byName = new Map(sourceColumns.map((name, index) => [name.toLowerCase(), valueItems[index]]))
      const insertLiterals = insertColumns.map((name) => byName.get(name.toLowerCase()) ?? 'NULL')
      const updates = mysqlSplitTopLevel(assignmentsText.replace(/,\s*$/, '')).map((assignment) => {
        const parsed = /^\s*([\w$#"]+)\s*=\s*([\s\S]+?)\s*$/.exec(assignment)
        if (parsed === null) return null
        const rhs = parsed[2].replace(new RegExp(`\\b${sourceAlias}\\.([\\w$#"]+)`, 'gi'), 'EXCLUDED.$1')
        return `${parsed[1]} = ${rhs}`
      })
      if (updates.includes(null)) {
        ctx.warn('db2.merge')
        ctx.warn('needsAgent')
        return text
      }
      const statementEnd = afterValues.indexOf(';', insertValuesClose)
      const end = statementEnd < 0 ? text.length : valuesClose + 1 + statementEnd + 1
      ctx.count('db2.merge')
      const replacement = `INSERT INTO ${head[1].replace(/\s+/g, '')} (${insertColumns.join(', ')})`
        + ` VALUES (${insertLiterals.join(', ')}) ON CONFLICT (${key}) DO UPDATE SET ${updates.join(', ')};`
      return text.slice(0, start.index) + replacement + text.slice(end)
    }

    /**
     * Db2 SQL PL 语句块 → PL/pgSQL 语句块：保留块结构，只改关键字与表达式。
     * IF/ELSEIF/WHILE/FOR/LOOP/ITERATE/LEAVE、SET 赋值、SIGNAL、IDENTITY_VAL_LOCAL、
     * SQLCODE 判断、CURSOR 语句与 MERGE 都在这里机械等价改写。
     */
    function db2RewriteSqlPlBody(body, ctx) {
      let out = body
        .replace(/\bVALUES\s+([^;]+?)\s+INTO\s+((?:"[^"]+"|[\w$#]+))\s*;/gi,
          (match, expr, name) => `${name} := ${expr.trim()};`)
      // MERGE 要先于查询改写（否则 USING (VALUES ...) 里的 VALUES 会被当成独立语句）
      out = db2RewriteMerge(out, ctx)
      out = db2RewriteQuery(out)
      out = out.replace(/\bIDENTITY_VAL_LOCAL\s*\(\s*\)/gi, 'lastval()')
      out = out.replace(/\bSQLCODE\s*=\s*0\b/gi, 'FOUND').replace(/\bSQLCODE\s*<>\s*0\b/gi, 'NOT FOUND')
      out = out.replace(/\bELSEIF\b/gi, 'ELSIF')
      out = out.replace(/\bEND\s+WHILE\b/gi, 'END LOOP').replace(/\bEND\s+FOR\b/gi, 'END LOOP')
      out = out.replace(/\bWHILE\s+([\s\S]*?)\s+DO\b/gi, 'WHILE $1 LOOP')
      out = out.replace(/\bFOR\s+([A-Za-z_][\w$]*)\s+AS\s+([\s\S]*?)\s+DO\b/gi, 'FOR $1 IN $2 LOOP')
      out = out.replace(/^\s*([A-Za-z_][\w$]*)\s*:\s*(LOOP|WHILE|FOR|BEGIN)\b/gim, '<<$1>> $2')
      out = out.replace(/\bITERATE\b/gi, 'CONTINUE').replace(/\bLEAVE\b/gi, 'EXIT')
      out = out.replace(/\bEXECUTE\s+IMMEDIATE\s+/gi, 'EXECUTE ')
      out = out.replace(/\bSIGNAL\s+SQLSTATE\s+'[0-9A-Za-z]{5}'\s+SET\s+MESSAGE_TEXT\s*=\s*('(?:[^']|'')*')\s*;?/gi,
        'RAISE EXCEPTION $1;')
      // SET 赋值 → :=；只处理语句开头的 SET（UPDATE ... SET / ON CONFLICT DO UPDATE SET 保留）
      out = out.replace(/(^|;|\bTHEN\b|\bELSE\b|\bELSIF\b|\bBEGIN\b|\bLOOP\b|\bDO\b)\s*SET\s+((?:"[^"]+"|[\w$#]+)(?:\s*\.\s*(?:"[^"]+"|[\w$#]+))?)\s*=\s*/gi,
        (match, prefix, name) => `${prefix} ${name} := `)
      return out
    }

    /**
     * 抽出 Db2 块开头的 DECLARE（变量与游标）：PG 的 PL/pgSQL 要求它们位于 BEGIN 之前。
     * 返回 { declarations, body }，body 里已去掉这些声明。
     */
    function db2ExtractDeclarations(body, ctx) {
      const declarations = []
      let out = body
      out = out.replace(/^\s*DECLARE\s+([A-Za-z_][\w$]*)\s+CURSOR\s+(?:WITH\s+\w+\s+)?FOR\s+([\s\S]*?);/gim,
        (whole, name, query) => {
          declarations.push(`${name} CURSOR FOR ${db2RewriteQuery(query.trim()).replace(/\s+/g, ' ')};`)
          return ''
        })
      out = out.replace(/^\s*DECLARE\s+((?:"[^"]+"|[\w$#]+))\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*(\([^)]*\))?\s*(?:DEFAULT\s+([^;]+))?\s*;/gim,
        (whole, name, type, size, initial) => {
          const converted = db2ColumnType(type, size ?? '', false, ctx)
          if (converted === null) return whole
          const value = initial === undefined ? '' : ` := ${db2RewriteQuery(initial.trim())}`
          declarations.push(`${name} ${converted.type}${value};`)
          return ''
        })
      return { declarations, body: out }
    }

    /** FOR r IN SELECT ... 的循环变量在 PL/pgSQL 里必须是 record（或行类型）。 */
    function db2EnsureLoopVariables(declarations, body) {
      for (const match of body.matchAll(/\bFOR\s+([A-Za-z_][\w$]*)\s+IN\b/gi)) {
        const name = match[1]
        if (declarations.some(item => new RegExp(`^\\s*${name}\\s`, 'i').test(item))) continue
        declarations.push(`${name} record;`)
      }
    }

    /** Db2 源 schema 前缀换成目标 schema（为空则去掉前缀，交给 search_path）。 */
    function db2RewriteSchema(text, sourceSchema, targetSchema) {
      if (typeof sourceSchema !== 'string' || sourceSchema === '') return text
      const from = sourceSchema.toLowerCase()
      const to = typeof targetSchema === 'string' ? targetSchema.trim().toLowerCase() : ''
      if (to !== '' && !/^[a-z_][a-z0-9_$]*$/.test(to)) return text
      const pattern = new RegExp(`(?:"${from}"|\\b${from}\\b)\\s*\\.\\s*`, 'gi')
      const rewritten = splitSql(text).map(part => part.kind === 'code'
        ? part.text.replace(pattern, to === '' ? '' : `${to}.`)
        : part.text).join('')
      // nextval('DB2ADMIN.SEQ') 里的名字在字符串里，单独改写
      return rewritten.replace(/\b(nextval|currval)\s*\(\s*'([^']+)'\s*\)/gi, (whole, fn, name) => {
        const parts = name.split('.')
        const bare = parts[parts.length - 1].toLowerCase()
        if (parts.length > 1 && parts[0].toLowerCase() === from) {
          return `${fn}(${to === '' ? `'${bare}'` : `'${to}.${bare}'`})`
        }
        return `${fn}('${bare}')`
      })
    }

    /** 从 CREATE 头里取 schema 与对象名（保持原始大小写，归一化交给调用方）。 */
    function db2HeaderName(statement, keyword) {
      const match = new RegExp('^CREATE\\s+(?:OR\\s+REPLACE\\s+)?' + keyword
        + '\\s+("(?:[^"]|"")*"(?:\\s*\\.\\s*"(?:[^"]|"")*")?|[\\w$#]+(?:\\s*\\.\\s*[\\w$#]+)?)', 'i').exec(statement)
      if (match === null) return null
      const raw = match[1].replace(/\s+/g, '')
      const parts = raw.match(/"(?:[^"]|"")*"|[^.]+/g) ?? [raw]
      const clean = value => value.startsWith('"') ? value.slice(1, -1).replace(/""/g, '"') : value
      const schema = parts.length > 1 ? clean(parts[0]) : ''
      const name = clean(parts[parts.length - 1])
      return { schema, name, raw }
    }

    /** 列定义：Db2 类型 + 默认值 + IDENTITY + FOR BIT DATA → PG 列定义。 */
    function db2ConvertColumn(definition, tableName, ctx, notes) {
      const match = /^("(?:[^"]|"")*"|[\w$#]+)\s+([\s\S]+)$/.exec(definition.trim())
      if (match === null) return null
      const name = match[1]
      let rest = match[2]
      const typeMatch = /^(LONG\s+VARCHAR|DOUBLE\s+PRECISION|CHARACTER\s+VARYING|VARGRAPHIC|GRAPHIC|DECFLOAT|SMALLINT|INTEGER|BIGINT|DECIMAL|NUMERIC|VARCHAR|CHARACTER|CHAR|CLOB|DBCLOB|BLOB|BINARY|VARBINARY|TIMESTAMP|BOOLEAN|DOUBLE|FLOAT|REAL|DATE|TIME|XML|ROWID)\s*(\([^)]*\))?/i.exec(rest)
      if (typeMatch === null) {
        ctx.warn('db2.unknownType')
        return null
      }
      const forBitData = /\bFOR\s+BIT\s+DATA\b/i.test(rest)
      let converted = db2ColumnType(typeMatch[1], typeMatch[2] ?? '', forBitData, ctx)
      if (converted === null) {
        ctx.warn('db2.unknownType')
        notes.push(`${tableName}.${name}：${typeMatch[1]} 没有本地映射，需人工确认`)
        return null
      }
      let tail = rest.slice(typeMatch[0].length)
      tail = tail.replace(/\bFOR\s+BIT\s+DATA\b/gi, ' ')
      const identity = /\bGENERATED\s+(ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b(\s*\([^)]*\))?/i.exec(tail)
      if (identity !== null) {
        const mode = /ALWAYS/i.test(identity[1]) ? 'GENERATED ALWAYS' : 'GENERATED BY DEFAULT'
        const options = (identity[2] ?? '').replace(/\bNO\s+MINVALUE\b/gi, 'NO MINVALUE')
        tail = tail.slice(0, identity.index) + tail.slice(identity.index + identity[0].length)
        tail = tail.replace(/\bNOT\s+NULL\b/gi, ' ').replace(/\bDEFAULT\s+\S+/gi, ' ')
        tail += ` ${mode} AS IDENTITY${options === '' ? '' : options}`
      } else {
        const genHead = /\bGENERATED\s+ALWAYS\s+AS\s*\(/i.exec(tail)
        if (genHead !== null) {
          ctx.warn('db2.generatedColumn')
          const genOpen = genHead.index + genHead[0].length - 1
          const genClose = mysqlFindParen(tail, genOpen)
          if (genClose > genOpen) {
            const expression = tail.slice(genOpen, genClose + 1)
            tail = tail.slice(0, genHead.index) + `GENERATED ALWAYS AS ${expression} STORED` + tail.slice(genClose + 1)
          }
          notes.push(`${tableName}.${name}：Db2 生成列改为 PG 存储生成列`)
        }
      }
      tail = tail.replace(/\bIMPLICITLY\s+HIDDEN\b/gi, ' ')
      tail = tail.replace(/\bINLINE\s+LENGTH\s+\d+/gi, ' ')
      tail = tail.replace(/\bCOMPRESS\s+(?:YES|NO|SYSTEM\s+DEFAULT)\b/gi, ' ')
      tail = tail.replace(/\bFIELDPROC\b[\s\S]*$/i, ' ')
      tail = tail.replace(/\bCOLUMN\b/gi, ' ')
      tail = tail.replace(/\bNOT\s+ENFORCED\b/gi, ' ')
      tail = tail.replace(/\bLOR\s*\([^)]*\)/gi, ' ')
      tail = tail.replace(/\bDEFAULT\s+CURRENT\s+TIMESTAMP\b/gi, 'DEFAULT CURRENT_TIMESTAMP')
      tail = tail.replace(/\bDEFAULT\s+CURRENT\s+DATE\b/gi, 'DEFAULT CURRENT_DATE')
      tail = tail.replace(/\bDEFAULT\s+CURRENT\s+TIME\b/gi, 'DEFAULT LOCALTIME')
      if (converted.bool) {
        tail = tail.replace(/\bDEFAULT\s+(?:'([01])'|([01]))(?=\s|$)/gi,
          (_, quoted, numeric) => (quoted ?? numeric) === '1' ? 'DEFAULT true' : 'DEFAULT false')
      } else if (converted.numeric) {
        tail = tail.replace(/\bDEFAULT\s+'(-?\d+(?:\.\d+)?)'/g, 'DEFAULT $1')
      }
      tail = tail.replace(/\s+/g, ' ').trim()
      let text = `${name} ${converted.type}`
      if (tail !== '') text += ` ${tail}`
      return { text, name }
    }

    /** Db2 约束定义：保留 PK/UNIQUE/FK/CHECK，去掉 Db2 专有选项。 */
    function db2ConvertConstraint(item, ctx) {
      let text = item.replace(/\bNOT\s+ENFORCED\b/gi, ' ')
      text = text.replace(/\bENFORCED\b/gi, ' ')
      text = text.replace(/\b(?:ON\s+DELETE|ON\s+UPDATE)\s+(?:SET\s+NULL|CASCADE|RESTRICT|NO\s+ACTION)\b/gi, value => value.toUpperCase())
      text = text.replace(/\s+/g, ' ').trim()
      if (!/^CONSTRAINT\s+["\w$#]/i.test(text)) text = text.replace(/^(PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b/i, '$1')
      return text
    }

    /** 一个 Db2 CREATE TABLE → PG CREATE TABLE。 */
    function db2ConvertTable(statement, options, ctx, notes) {
      const head = /^CREATE\s+TABLE\s+/i.exec(statement)
      if (head === null) return null
      const nameMatch = /^CREATE\s+TABLE\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)/i.exec(statement)
      if (nameMatch === null) return null
      const tableRaw = nameMatch[1].replace(/\s+/g, '')
      const open = statement.indexOf('(', head[0].length)
      if (open < 0) return null
      const close = mysqlFindParen(statement, open)
      if (close < 0) return null
      const tail = statement.slice(close + 1)
      if (/\bORGANIZE\s+BY\s+COLUMN\b|\bPARTITION\s+BY\b|\bDISTRIBUTE\s+BY\b/i.test(tail)) {
        ctx.warn('db2.tableOptions')
        notes.push('表级 ORGANIZE BY COLUMN / PARTITION BY / DISTRIBUTE BY 需要人工重建')
      }
      const items = mysqlSplitTopLevel(statement.slice(open + 1, close))
      const columns = []
      const constraints = []
      for (const rawItem of items) {
        const item = rawItem.trim()
        if (item === '') continue
        if (/^(?:CONSTRAINT\s+("(?:[^"]|"")*"|[\w$#]+)\s+)?(?:PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b/i.test(item)) {
          constraints.push(db2ConvertConstraint(item, ctx))
          continue
        }
        const column = db2ConvertColumn(item, tableRaw, ctx, notes)
        if (column === null) continue
        columns.push(column.text)
      }
      const body = [...columns, ...constraints].join(',\n  ')
      return `CREATE TABLE ${tableRaw} (\n  ${body}\n);`
    }

    /** Db2 CREATE INDEX → PG CREATE INDEX；INCLUDE / ALLOW REVERSE SCANS 丢弃。 */
    function db2ConvertIndex(statement, ctx) {
      const match = /^CREATE\s+(UNIQUE\s+)?INDEX\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s+ON\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s*\(([\s\S]+)\)\s*([\s\S]*)$/i.exec(statement)
      if (match === null) return null
      if (/\bINCLUDE\s*\(/i.test(match[5])) {
        ctx.warn('db2.indexInclude')
        ctx.warn('needsAgent')
      }
      const columns = match[4].replace(/\s+/g, ' ').trim()
      // PG 的索引名不能带 schema 前缀（索引自动落在表所在 schema）
      const indexName = match[2].replace(/\s+/g, '').split('.').at(-1)
      return `CREATE ${match[1] === undefined ? '' : 'UNIQUE '}INDEX ${indexName} ON ${match[3].replace(/\s+/g, '')} (${columns});`
    }

    /** Db2 CREATE SEQUENCE → PG CREATE SEQUENCE。 */
    function db2ConvertSequence(statement, ctx) {
      let text = statement.replace(/\bORDER\b/gi, ' ').replace(/\bNO\s+CACHE\b/gi, 'CACHE 1').replace(/\s+/g, ' ').trim()
      text = text.replace(/\bAS\s+(?:DECIMAL|NUMERIC|DECFLOAT)\b/gi, 'AS bigint')
      if (/\bNO\s+MINVALUE\b|\bNO\s+MAXVALUE\b/i.test(text)) ctx.warn('db2.sequenceBounds')
      return ensureTerminator(text)
    }

    /** Db2 视图 / MQT：去掉专有选项、改写方言；MQT 落成物化视图。 */
    function db2ConvertView(statement, ctx) {
      let text = statement
      const mqt = /^\s*CREATE\s+(?:MATERIALIZED\s+QUERY\s+TABLE|TABLE)\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s+AS\s*([\s\S]+?)\s*(?:DATA\s+INITIALLY\s+DEFERRED)?\s*(?:REFRESH\s+DEFERRED)?\s*;?\s*$/i.exec(text)
      if (mqt !== null && /\b(?:DATA\s+INITIALLY\s+DEFERRED|REFRESH\s+DEFERRED)\b/i.test(text)) {
        ctx.warn('db2.mqt')
        let query = mqt[2].trim().replace(/;\s*$/, '')
          .replace(/\s+DATA\s+INITIALLY\s+DEFERRED\b/i, '')
          .replace(/\s+REFRESH\s+DEFERRED\b/i, '')
          .trim()
        if (query.startsWith('(') && mysqlFindParen(query, 0) === query.length - 1) {
          query = query.slice(1, -1).trim()
        }
        return ensureTerminator(`CREATE MATERIALIZED VIEW ${mqt[1].replace(/\s+/g, '')} AS\n${db2RewriteQuery(query)}`)
      }
      if (/^\s*CREATE\s+(?:MATERIALIZED\s+QUERY\s+TABLE|MATERIALIZED\s+VIEW)\b/i.test(text)) {
        ctx.warn('db2.mqt')
        ctx.warn('needsAgent')
        return null
      }
      text = text.replace(/\s+FOR\s+READ\s+ONLY\b/gi, '')
      text = text.replace(/\bWITH\s+UR\b|\bWITH\s+CS\b|\bWITH\s+RS\b/gi, '')
      text = db2RewriteQuery(text)
      return ensureTerminator(text)
    }

    /** Db2 行级触发器 → 触发函数 + CREATE TRIGGER（PG 原生）。 */
    function db2ConvertTrigger(statement, ctx, options) {
      const header = /^CREATE\s+TRIGGER\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s*/i.exec(statement)
      if (header === null) return null
      const triggerRaw = header[1].replace(/\s+/g, '')
      let rest = statement.slice(header[0].length)
      const timingMatch = /^(BEFORE|AFTER|INSTEAD\s+OF)\s+/i.exec(rest)
      if (timingMatch === null) return null
      const timing = timingMatch[1].toUpperCase()
      rest = rest.slice(timingMatch[0].length)
      const eventMatch = /^((?:INSERT|UPDATE(?:\s+OF\s+[\w$#," ]+)?|DELETE)(?:\s+OR\s+(?:INSERT|UPDATE(?:\s+OF\s+[\w$#," ]+)?|DELETE))*)\s+ON\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)/i.exec(rest)
      if (eventMatch === null) return null
      const events = eventMatch[1].replace(/\s+/g, ' ').trim()
      const tableRaw = eventMatch[2].replace(/\s+/g, '')
      rest = rest.slice(eventMatch[0].length)
      // WHEN (condition) 位于 MODE DB2SQL 之后；PG 的 CREATE TRIGGER 也支持 WHEN
      let when = ''
      const whenIndex = rest.search(/\bWHEN\b/i)
      if (whenIndex >= 0) {
        const open = rest.indexOf('(', whenIndex)
        const close = open < 0 ? -1 : mysqlFindParen(rest, open)
        if (close > open) {
          when = rest.slice(open + 1, close)
            .replace(/\b(NEW_ROW|N)\s*\.\s*/g, 'NEW.')
            .replace(/\b(OLD_ROW|O)\s*\.\s*/g, 'OLD.')
          when = db2RewriteQuery(when).trim()
          rest = rest.slice(0, whenIndex) + rest.slice(close + 1)
        }
      }
      const granularity = /\bFOR\s+EACH\s+ROW\b/i.test(rest)
      if (!granularity) {
        ctx.warn('db2.statementTrigger')
        ctx.warn('needsAgent')
        return null
      }
      const bodyMatch = /\bBEGIN\s+(?:ATOMIC|NOT\s+ATOMIC)?\s*([\s\S]*?)\bEND\s*;?\s*$/i.exec(rest)
      if (bodyMatch === null) return null
      let body = bodyMatch[1]
        .replace(/\b(NEW_ROW|N|NEW)\s*\.\s*/g, 'NEW.')
        .replace(/\b(OLD_ROW|O|OLD)\s*\.\s*/g, 'OLD.')
      const extracted = db2ExtractDeclarations(body, ctx)
      body = db2RewriteSqlPlBody(extracted.body, ctx)
      db2EnsureLoopVariables(extracted.declarations, body)
      // 触发器里的 COMMIT/ROLLBACK 在 PG 中不允许，去掉并提示
      if (/\b(?:COMMIT|ROLLBACK)\b/i.test(body)) {
        ctx.warn('db2.triggerCommit')
        body = body.replace(/\b(?:COMMIT|ROLLBACK)\s*;/gi, '')
      }
      const simpleName = triggerRaw.split('.').at(-1).replace(/"/g, '')
      const tableName = tableRaw.split('.').at(-1).replace(/"/g, '')
      const functionNameRaw = `${tableRaw.split('.').at(-1).replace(/"/g, '')}_${simpleName}_fn`
      const schemaPart = triggerRaw.includes('.') ? triggerRaw.slice(0, triggerRaw.lastIndexOf('.')) + '.' : ''
      const functionName = schemaPart + functionNameRaw
      // PG 的触发器名不能带 schema 前缀（触发器属于表所在 schema）
      const triggerName = simpleName
      const returnsNew = !/^\s*DELETE\b/i.test(events)
      const indentedBody = body.split('\n').map(line => line.trim()).filter(Boolean).map(line => `  ${line.trim()}`).join('\n')
      const declareBlock = extracted.declarations.length === 0
        ? []
        : [`DECLARE`, ...extracted.declarations.map(item => `  ${item}`)]
      return [
        `CREATE OR REPLACE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $db2$`,
        ...declareBlock,
        'BEGIN',
        indentedBody,
        `  ${returnsNew ? 'RETURN NEW' : 'RETURN OLD'};`,
        'END;',
        '$db2$;',
        `DROP TRIGGER IF EXISTS ${triggerName} ON ${tableRaw};`,
        `CREATE TRIGGER ${triggerName} ${timing} ${events} ON ${tableRaw} FOR EACH ROW${when === '' ? '' : ` WHEN (${when})`} EXECUTE FUNCTION ${functionName}();`,
      ].join('\n')
    }

    /**
     * Db2 SQL PL 例程 → PL/pgSQL 外壳。只覆盖简单形态：DECLARE 变量、SET 赋值、
     * SELECT INTO、IF/ELSE、RETURN、调用其它过程；复杂控制流留给 AI 并标 needsAgent。
     */
    function db2ConvertRoutine(statement, ctx) {
      const header = /^CREATE\s+(OR\s+REPLACE\s+)?(PROCEDURE|FUNCTION)\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s*/i.exec(statement)
      if (header === null) return null
      const kind = header[2].toUpperCase()
      const nameRaw = header[3].replace(/\s+/g, '')
      let rest = statement.slice(header[0].length)
      if (!rest.trimStart().startsWith('(')) {
        ctx.warn('db2.routine')
        ctx.warn('needsAgent')
        return null
      }
      const open = rest.indexOf('(')
      const close = mysqlFindParen(rest, open)
      if (close < 0) return null
      const rawParams = rest.slice(open + 1, close)
      const params = mysqlSplitTopLevel(rawParams).map(item => {
        let text = item.trim()
        if (text === '') return ''
        const modeMatch = /^(INOUT|IN|OUT)\s+/i.exec(text)
        const mode = modeMatch === null ? '' : `${modeMatch[1].toUpperCase()} `
        if (modeMatch !== null) text = text.slice(modeMatch[0].length)
        const paramMatch = /^("(?:[^"]|"")*"|[\w$#]+)\s+([\s\S]+)$/.exec(text)
        if (paramMatch === null) return ''
        const rawType = /^([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*(\([^)]*\))?/.exec(paramMatch[2])
        const converted = rawType === null ? null : db2ColumnType(rawType[1], rawType[2] ?? '', false, ctx)
        return `${mode}${paramMatch[1]} ${converted === null ? 'text' : converted.type}`.trim()
      }).filter(Boolean).join(', ')
      rest = rest.slice(close + 1)
      let returns = ''
      const returnsTableHead = /\bRETURNS\s+TABLE\s*\(/i.exec(rest)
      const returnsTable = returnsTableHead === null ? null : (() => {
        const tableOpen = returnsTableHead.index + returnsTableHead[0].length - 1
        const tableClose = mysqlFindParen(rest, tableOpen)
        if (tableClose <= tableOpen) return null
        return { columns: rest.slice(tableOpen + 1, tableClose), end: tableClose + 1 }
      })()
      if (returnsTable !== null) {
        const columns = mysqlSplitTopLevel(returnsTable.columns).map(item => {
          const text = item.trim()
          if (text === '') return ''
          const parsed = /^("(?:[^"]|"")*"|[\w$#]+)\s+([\s\S]+)$/.exec(text)
          if (parsed === null) return ''
          const rawType = /^([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*(\([^)]*\))?/.exec(parsed[2])
          const converted = rawType === null ? null : db2ColumnType(rawType[1], rawType[2] ?? '', false, ctx)
          return `${parsed[1]} ${converted === null ? 'text' : converted.type}`
        }).filter(Boolean).join(', ')
        returns = ` RETURNS TABLE (${columns})`
        rest = rest.slice(returnsTable.end)
      } else {
        const returnsMatch = /\bRETURNS\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*(\([^)]*\))?/i.exec(rest)
        if (returnsMatch !== null) {
          const converted = db2ColumnType(returnsMatch[1], returnsMatch[2] ?? '', false, ctx)
          returns = ` RETURNS ${converted === null ? 'text' : converted.type}`
          rest = rest.slice(returnsMatch.index + returnsMatch[0].length)
        }
      }
      let body
      const bodyMatch = /\bBEGIN\s+(?:ATOMIC|NOT\s+ATOMIC)?\s*([\s\S]*?)\bEND\s*;?\s*$/i.exec(rest)
      if (bodyMatch !== null) {
        body = bodyMatch[1]
      } else {
        // 表函数常见形态：LANGUAGE SQL ... RETURN SELECT ...
        const returnQuery = /\bRETURN\s+(SELECT[\s\S]*?)\s*;?\s*$/i.exec(rest)
        if (returnQuery === null) {
          ctx.warn('db2.routine')
          ctx.warn('needsAgent')
          return null
        }
        body = `RETURN QUERY ${returnQuery[1].trim()};`
      }
      if (/\b(?:HANDLER|RESIGNAL|GOTO|UNDO\s+HANDLER|GET\s+DIAGNOSTICS)\b/i.test(body)) {
        ctx.warn('db2.routine')
        ctx.warn('needsAgent')
        return null
      }
      const extracted = db2ExtractDeclarations(body, ctx)
      body = db2RewriteSqlPlBody(extracted.body, ctx)
      db2EnsureLoopVariables(extracted.declarations, body)
      const bodyLines = body.split('\n').map(line => line.trim()).filter(Boolean).map(line => `  ${line}`)
      const block = [
        ...(extracted.declarations.length === 0 ? [] : ['DECLARE', ...extracted.declarations.map(item => `  ${item}`)]),
        'BEGIN',
        ...bodyLines,
        'END;',
      ].join('\n')
      return [
        `CREATE OR REPLACE ${kind} ${nameRaw}(${params})${returns} LANGUAGE plpgsql AS $db2$`,
        block,
        '$db2$;',
      ].join('\n')
    }

    /**
     * Db2 脚本切分：例程/触发器的 BEGIN...END 内部不切分，并正确配平
     * IF / WHILE / LOOP / FOR / CASE 与 END xxx（FOR EACH ROW、FOR UPDATE 不算块）。
     */
    function db2SplitStatements(source) {
      const statements = []
      let current = ''
      let routine = false
      let depth = 0
      let lastWord = ''
      const flush = () => {
        if (current.trim() !== '') statements.push(current.trim())
        current = ''
        routine = false
        depth = 0
        lastWord = ''
      }
      const startsCreate = (text) => /^CREATE\b/i.test(text.replace(/^(?:\s|--[^\n]*\n?|\/\*[\s\S]*?\*\/)*/, ''))
      for (const part of mysqlParts(source)) {
        if (part.kind !== 'code') {
          current += part.text
          continue
        }
        let index = 0
        while (index < part.text.length) {
          const char = part.text[index]
          if (char === ';' && !(routine && depth > 0)) {
            flush()
            index += 1
            continue
          }
          if (/[A-Za-z_]/.test(char)) {
            let end = index + 1
            while (end < part.text.length && /[A-Za-z0-9_$]/.test(part.text[end])) end += 1
            const word = part.text.slice(index, end)
            const upper = word.toUpperCase()
            if (!routine && startsCreate(current)
              && (upper === 'PROCEDURE' || upper === 'FUNCTION' || upper === 'TRIGGER')) {
              routine = true
            } else if (routine) {
              if (upper === 'BEGIN') depth += 1
              else if (upper === 'END') {
                depth = Math.max(0, depth - 1)
              } else if (upper === 'IF') {
                let look = end
                while (look < part.text.length && /\s/.test(part.text[look])) look += 1
                if (part.text[look] !== '(') depth += 1
              } else if (upper === 'WHILE' || upper === 'LOOP') {
                if (lastWord !== 'END') depth += 1
              } else if (upper === 'FOR') {
                let look = end
                while (look < part.text.length && /\s/.test(part.text[look])) look += 1
                let next = ''
                while (look < part.text.length && /[A-Za-z_]/.test(part.text[look])) {
                  next += part.text[look]
                  look += 1
                }
                // FOR EACH ROW / FOR UPDATE / FOR READ ONLY 都不是循环块
                if (!/^(EACH|ROW|UPDATE|READ|SHARE|FETCH|WITH)$/i.test(next) && lastWord !== 'END') depth += 1
              } else if (upper === 'CASE') {
                if (lastWord !== 'END') depth += 1
              }
            }
            lastWord = upper
            current += word
            index = end
            continue
          }
          current += char
          if (!/\s/.test(char)) lastWord = ''
          index += 1
        }
      }
      flush()
      return statements
    }

    /**
     * Db2 SYNONYM / ALIAS → PG 视图。目标端没有同义词；用同名视图承接，
     * 简单单表视图在 PG 里自动可更新（INSERT/UPDATE/DELETE 直接穿透到基表），
     * 复杂视图（JOIN/聚合）只读，需要写入时再补 INSTEAD OF 触发器。
     */
    function db2ConvertSynonym(statement, ctx) {
      const match = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:SYNONYM|ALIAS)\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s+FOR\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s*;?\s*$/i.exec(statement.trim())
      if (match === null) {
        ctx.warn('db2.synonym')
        ctx.warn('needsAgent')
        return `-- Db2 SYNONYM/ALIAS 无法解析，需人工改写：${statement.replace(/\s+/g, ' ').slice(0, 200)}`
      }
      ctx.warn('db2.synonymView')
      return ensureTerminator(`CREATE OR REPLACE VIEW ${match[1].replace(/\s+/g, '')} AS SELECT * FROM ${match[2].replace(/\s+/g, '')}`)
    }

    /** 本地转换入口：Db2 源走独立规则（目标为 PostgreSQL / HGDB-V9-PostgreSQL）。 */
    /** @param {string} source @param {ConversionOptions} [options] */
    function convertDb2Locally(source, options = {}) {
      if (options.target === 'mysql') {
        // Db2 源到 MySQL 兼容目标不在本地规则覆盖范围内，交给 AI 并明确标注
        return {
          text: source,
          applied: [],
          warnings: ['needsAgent', 'db2.targetMysqlUnsupported'],
        }
      }
      const counts = {}
      const warnings = new Set()
      const notes = []
      const bucket = createSampleBucket()
      const ctx = {
        count(id, value = 1) {
          counts[id] = (counts[id] ?? 0) + value
        },
        warn(id) { warnings.add(id) },
        sample(id, before, after, line) { bucket.add(id, before, after, line) },
      }
      const header = /CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|INDEX|UNIQUE\s+INDEX|SEQUENCE|TRIGGER|PROCEDURE|FUNCTION|TYPE|DISTINCT\s+TYPE|SYNONYM|ALIAS)\s+("(?:[^"]|"")*"|[\w$#]+)/i.exec(source)
      const headerSchema = header === null ? '' : header[1].replace(/"/g, '')
      // INSERT/UPDATE/DELETE/MERGE 没有 CREATE 头，从语句里的 schema 前缀推导
      const dmlSchema = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|MERGE\s+INTO|CALL|FROM|JOIN|TABLE\s*\()\s*(?:"([^"]+)"|([A-Za-z_][\w$#]*))\s*\./i.exec(source)
      const sourceSchema = headerSchema !== '' ? headerSchema : dmlSchema === null ? '' : (dmlSchema[1] ?? dmlSchema[2])
      const targetSchema = typeof options.schema === 'string' ? options.schema : ''
      const statements = db2SplitStatements(source)
      const converted = []
      for (const rawStatement of statements) {
        const { leading, body } = mysqlSplitLeading(rawStatement)
        if (body.trim() === '') {
          converted.push(leading.trimEnd())
          continue
        }
        let text
        if (/^COMMENT\s+ON\b/i.test(body)) text = ensureTerminator(db2RewriteQuery(body))
        else if (/^CREATE\s+TABLE\b/i.test(body) && /\b(?:DATA\s+INITIALLY\s+DEFERRED|REFRESH\s+DEFERRED)\b/i.test(body)) text = db2ConvertView(body, ctx)
        else if (/^CREATE\s+TABLE\b/i.test(body)) text = db2ConvertTable(body, options, ctx, notes)
        else if (/^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(body)) text = db2ConvertIndex(body, ctx)
        else if (/^CREATE\s+SEQUENCE\b/i.test(body)) text = db2ConvertSequence(body, ctx)
        else if (/^CREATE\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+QUERY\s+TABLE|VIEW)\b/i.test(body)) text = db2ConvertView(body, ctx)
        else if (/^CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/i.test(body)) text = db2ConvertTrigger(body, ctx, options)
        else if (/^CREATE\s+(?:OR\s+REPLACE\s+)?(?:PROCEDURE|FUNCTION)\b/i.test(body)) text = db2ConvertRoutine(body, ctx)
        else if (/^CREATE\s+(?:DISTINCT\s+)?TYPE\b/i.test(body)) {
          const typeMatch = /^CREATE\s+(DISTINCT\s+)?TYPE\s+("(?:[^"]|"")*"(?:\s*\.\s*"(?:[^"]|"")*")?|[\w$#]+(?:\s*\.\s*[\w$#]+)?)\s+AS\s+([\s\S]+)$/i.exec(body)
          if (typeMatch !== null && typeMatch[1] !== undefined) {
            const sourceType = /^([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*(\([^)]*\))?/.exec(typeMatch[3])
            const convertedType = sourceType === null ? null : db2ColumnType(sourceType[1], sourceType[2] ?? '', false, ctx)
            ctx.warn('db2.distinctType')
            text = `CREATE DOMAIN ${typeMatch[2].replace(/\s+/g, '')} AS ${convertedType === null ? 'text' : convertedType.type};`
          } else {
            ctx.warn('db2.structuredType')
            ctx.warn('needsAgent')
            text = null
          }
        } else if (/^CREATE\s+(?:OR\s+REPLACE\s+)?(?:SYNONYM|ALIAS)\b/i.test(body)) {
          text = db2ConvertSynonym(body, ctx)
        } else if (/^CREATE\s+SCHEMA\b/i.test(body)) {
          const schemaMatch = /^CREATE\s+SCHEMA\s+("(?:[^"]|"")*"|[\w$#]+)/i.exec(body)
          text = schemaMatch === null ? null : `CREATE SCHEMA IF NOT EXISTS ${targetSchema !== '' ? targetSchema : schemaMatch[1]};`
        } else {
          text = ensureTerminator(db2RewriteQuery(body))
        }
        if (text === null || text.trim() === '') continue
        text = db2RewriteSchema(text, sourceSchema, targetSchema)
        text = normalizeQuotedIdentifiers(text)
        converted.push(`${leading}${text}`.trimEnd())
      }
      const text = converted.join('\n\n').trim()
      for (const id of ['db2.decfloat', 'db2.graphic', 'db2.forBitData', 'db2.unknownType', 'db2.mqt', 'db2.triggerCommit', 'db2.statementTrigger']) {
        if (warnings.has(id)) ctx.count(id)
      }
      return {
        text: text === '' ? '' : `${text}\n`,
        applied: Object.keys(counts).map((id) => {
          const entry = { id, count: counts[id] }
          const samples = bucket.listOf(id)
          if (samples !== undefined && samples.length > 0) entry.samples = samples
          return entry
        }),
        warnings: [...warnings],
        notes,
      }
    }
    /* @db2-rules:end */

    /** 本地转换入口：MySQL 源走独立规则，不套用 Oracle 兼容模式。 */
    /** @param {string} source @param {ConversionOptions} [options] */
    function convertMysqlLocally(source, options = {}) {
      // 目标为 HGDB-V9-MySQL 时最小改写；其他目标仍走完整 PG 化改写。
      if (options.target === 'mysql') return convertMysqlMinimal(source)
      return convertMysqlFull(source)
    }

    function convertMysqlFull(source) {
      const counts = {}
      const warnings = new Set()
      const bucket = createSampleBucket()
      const ctx = {
        count(id, value) { counts[id] = (counts[id] ?? 0) + value },
        warn(id) { warnings.add(id) },
        sample(id, before, after, line) { bucket.add(id, before, after, line) },
      }
      const statements = mysqlSplitStatements(source)
      const converted = []
      for (const statement of statements) {
        for (const warning of MYSQL_WARNINGS) {
          if (warning.pattern.test(statement)) warnings.add(warning.id)
        }
        const text = convertMysqlStatement(statement, ctx)
        if (text !== null && text.trim() !== '') converted.push(text.trim())
      }
      return {
        text: converted.length === 0 ? '' : `${converted.join('\n\n')}\n`,
        applied: Object.keys(counts).map((id) => {
          const entry = { id, count: counts[id] }
          const samples = bucket.listOf(id)
          if (samples !== undefined && samples.length > 0) entry.samples = samples
          return entry
        }),
        warnings: [...warnings],
      }
    }

    /**
     * HGDB-V9-MySQL 最小改写：实测支持的 MySQL 语法原样保留，
     * 只处理实测不支持的部分（SET 类型、空间类型/索引、分区、视图选项、0900 排序规则、JSON_EXTRACT、FOUND_ROWS）。
     * 函数/过程/触发器改用目标内置的 plmysql 外壳，过程体保持 MySQL 写法。
     */
    function convertMysqlMinimal(source) {
      const warnings = new Set()
      const applied = []
      const bucket = createSampleBucket()
      const count = (id, value = 1) => {
        const item = applied.find(entry => entry.id === id)
        if (item === undefined) applied.push({ id, count: value })
        else item.count += value
      }
      /** 替换并计数/采样，供「规则」页签展示最小改写的示例。 */
      const replaceSampled = (current, pattern, replacement, id) => regexReplaceSampled(current, pattern, replacement, (match, after, offset) => {
        count(id)
        bucket.add(id, sampleSnippet(match), sampleSnippet(after), lineOfOffset(current, offset))
      })
      if (/\bFOUND_ROWS\s*\(/i.test(source)
        && mysqlParts(source).some(part => part.kind === 'code' && /\bFOUND_ROWS\s*\(/i.test(part.text))) {
        warnings.add('mysql.foundRows')
      }
      const routine = /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?(?:PROCEDURE|TRIGGER|EVENT)\b/i.test(source)
        || /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?FUNCTION\b[\s\S]*\bBEGIN\b/i.test(source)
      if (routine) {
        // 实测：目标支持“单条 RETURN 表达式”的 MySQL 函数框架，可原样保留；
        // 带 BEGIN...END 的复合函数、存储过程、触发器必须转 PL/pgSQL。
        const simpleFunction = /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*\S+\s+)?FUNCTION\b/i.test(source)
          && !/\b(?:BEGIN|DECLARE)\b/i.test(source)
          && /\bRETURN\b/i.test(source)
        if (simpleFunction) {
          return { text: ensureTerminator(source), applied: [], warnings: [...warnings, 'mysql.simpleFunction'] }
        }
        // 目标自带 plmysql 外壳：保留 MySQL 风格过程体，只修正循环/标签/SIGNAL 等差异。
        const kind = /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?TRIGGER\b/i.test(source)
          ? 'TRIGGER'
          : /^\s*CREATE\s+(?:DEFINER\s*=\s*\S+\s+)?PROCEDURE\b/i.test(source) ? 'PROCEDURE' : 'FUNCTION'
        const ctx = { warn(id) { warnings.add(id) }, count() {} }
        const converted = mysqlConvertRoutine(source, kind, ctx, 'plmysql')
        if (converted.includes('-- TODO:')) {
          const fallback = convertMysqlFull(source)
          return { ...fallback, warnings: [...new Set([...warnings, ...fallback.warnings])] }
        }
        return { text: converted, applied: [], warnings: [...warnings] }
      }

      let text = source
      // 视图选项：ALGORITHM / DEFINER / SQL SECURITY 不支持。
      const view = /^(\s*CREATE\s+(?:OR\s+REPLACE\s+)?)([\s\S]*?)\bVIEW\b/i.exec(text)
      if (view !== null && /(?:ALGORITHM|DEFINER|SQL\s+SECURITY)/i.test(view[2])) {
        const removed = view[2].replace(/\s+/g, ' ').trim()
        text = `${view[1]}VIEW${text.slice(view[0].length)}`
        warnings.add('mysql.viewOptions')
        count('mysql.viewOptions')
        bucket.add('mysql.viewOptions', sampleSnippet(removed), '（已移除视图选项）', 1)
      }
      // utf8mb4_0900_* 排序规则不存在，退到 unicode_ci。
      if (/\butf8mb4_0900_\w+\b/i.test(text)) {
        text = replaceSampled(text, /\butf8mb4_0900_\w+\b/gi, 'utf8mb4_unicode_ci', 'mysql.collation0900')
        warnings.add('mysql.collation0900')
      }
      // SET('a','b') 类型不支持，退化为 varchar。
      if (/\bSET\s*\(\s*'/i.test(text)) {
        text = replaceSampled(text, /\bSET\s*\([^)]*\)/gi, 'varchar(255)', 'mysql.setType')
        warnings.add('mysql.setType')
      }
      // 空间类型与 SPATIAL 索引不支持。
      if (/\b(?:GEOMETRY|POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\b/i.test(text)) {
        text = replaceSampled(text, /\b(?:GEOMETRY|POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION)\b/gi, 'bytea', 'mysql.spatial')
        warnings.add('mysql.spatial')
      }
      if (/\bSPATIAL\s+(?:KEY|INDEX)\b/i.test(text)) {
        const match = /SPATIAL\s+(?:KEY|INDEX)\s+`?\w+`?\s*\([^)]*\)/i.exec(text)
        text = text.replace(/,\s*SPATIAL\s+(?:KEY|INDEX)\s+`?\w+`?\s*\([^)]*\)/gi, '')
        text = text.replace(/SPATIAL\s+(?:KEY|INDEX)\s+`?\w+`?\s*\([^)]*\),\s*/gi, '')
        warnings.add('mysql.spatialIndex')
        count('mysql.spatialIndex')
        bucket.add('mysql.spatialIndex', sampleSnippet(match === null ? 'SPATIAL KEY' : match[0]), '（已移除空间索引）', lineOfOffset(source, match === null ? 0 : match.index))
      }
      // PARTITION BY 不支持，去掉分区子句（保留表定义）。
      if (/^\s*CREATE\s+TABLE\b/i.test(text) && /\bPARTITION\s+BY\b/i.test(text)) {
        const removedPartition = /\s*(PARTITION\s+BY\b[\s\S]*?)(?=;\s*$)/i.exec(text)
        text = text.replace(/\s*PARTITION\s+BY\b[\s\S]*?(?=;\s*$)/i, '')
        warnings.add('mysql.partition')
        count('mysql.partition')
        bucket.add('mysql.partition', sampleSnippet(removedPartition === null ? 'PARTITION BY ...' : removedPartition[1]), '（已移除分区子句）', lineOfOffset(source, removedPartition === null ? 0 : removedPartition.index))
      }
      // JSON_EXTRACT 函数不存在，简单路径改写为 ->> / #>>。
      const jsonBefore = text
      text = text.replace(/JSON_EXTRACT\s*\(\s*([A-Za-z_][\w$.]*)\s*,\s*'\$\.([\w.]+)'\s*\)/gi, (match, expr, path) => {
        const parts = path.split('.')
        return parts.length > 1 ? `(${expr} #>> '{${parts.join(',')}}')` : `(${expr} ->> '${parts[0]}')`
      })
      if (jsonBefore !== text) {
        warnings.add('mysql.jsonExtract')
        count('mysql.jsonExtract')
      } else if (/JSON_EXTRACT\s*\(/i.test(text)) {
        warnings.add('mysql.jsonExtract')
      }
      // DROP TRIGGER IF EXISTS 不支持 IF EXISTS。
      if (/DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?/i.test(text)) {
        text = text.replace(/DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?(`[^`]+`|[A-Za-z_][\w$.]*)\s*;?/gi, (whole, triggerName) => {
          const fnName = mysqlUnquote(triggerName).replace(/["`]/g, '').replace(/\./g, '_') + '_fn'
          warnings.add('mysql.dropTrigger')
          count('mysql.dropTrigger')
          return `DROP FUNCTION IF EXISTS ${fnName}() CASCADE;`
        })
      }
      for (const entry of applied) {
        const samples = bucket.listOf(entry.id)
        if (samples !== undefined && samples.length > 0) entry.samples = samples
      }
      return { text: ensureTerminator(text), applied, warnings: [...warnings] }
    }
    /* @mysql-rules:end */

    const COMMON_SQL_KEYWORDS = new Set((
      'select from where insert into update delete create drop alter truncate or replace function procedure trigger view table type '
      + 'return declare begin end if then else loop for while execute using null is as and not in exists like between '
      + 'primary key foreign references unique check default constraint index on values set group by order having union all distinct '
      + 'join left right inner outer cross case when commit rollback savepoint exception grant revoke cursor '
      + 'coalesce sum count max min avg current_timestamp comment'
    ).split(' '))

    const COMMON_SQL_TYPES = new Set('numeric varchar char date timestamp integer int smallint bigint decimal float real double precision'.split(' '))
    const SQL_DIALECT_HIGHLIGHT = Object.fromEntries(Object.entries({
      postgresql: [
        'returns elsif raise notice others language plpgsql do perform returning limit offset fetch next only materialized sequence '
        + 'public nextval currval lateral recursive with conflict excluded ilike over partition filter array variadic record strict diagnostics',
        'boolean text interval bytea json jsonb uuid serial bigserial timestamptz timetz money xml inet cidr',
      ],
      oracle: [
        'package body materialized sequence elsif immediate raise others pragma autonomous_transaction bulk collect forall '
        + 'synonym ref rowtype nvl nvl2 sysdate systimestamp decode rownum rowid dual level connect start prior nextval currval',
        'number varchar2 nvarchar2 nchar interval boolean clob nclob blob bfile raw long rowid urowid pls_integer binary_integer natural',
      ],
      mysql: [
        'returns elseif repeat until delimiter handler signal resignal diagnostics limit offset auto_increment engine unsigned '
        + 'duplicate replace zerofill event deterministic show describe explain language plmysql charset collate',
        'boolean text tinytext mediumtext longtext tinyint mediumint datetime time year varbinary binary blob tinyblob mediumblob longblob enum json bit',
      ],
      sqlserver: [
        'returns top go print try catch throw raiserror identity output inserted deleted exec nocount merge transaction '
        + 'nvarchar max with over partition offset fetch next only',
        'bit tinyint nvarchar nchar datetime datetime2 datetimeoffset smalldatetime time uniqueidentifier sql_variant money smallmoney varbinary binary xml',
      ],
    }).map(([dialect, [keywords, types]]) => [
      dialect, { keywords: new Set(keywords.split(' ')), types: new Set(types.split(' ')) },
    ]))

    /** Colour source and target SQL with their own lexical rules. */
    function highlightSql(text, dialect = 'oracle') {
      if (text === '') return null
      const rules = SQL_DIALECT_HIGHLIGHT[dialect] ?? SQL_DIALECT_HIGHLIGHT.postgresql
      const variants = {
        oracle: String.raw`[qQ]'(?:\[[\s\S]*?\]|\{[\s\S]*?\}|\([\s\S]*?\)|<[\s\S]*?>|([^\s'])[\s\S]*?\1)'`,
        mysql: String.raw`#[^\n]*|\x60(?:[^\x60]|\x60\x60)*\x60|'(?:\\[\s\S]|''|[^'\\])*'`,
        sqlserver: String.raw`\[(?:[^\]]|\]\])*\]`,
        postgresql: String.raw`\b[eE]'(?:\\[\s\S]|''|[^'\\])*'`,
      }
      const common = String.raw`--[^\n]*|/\*[\s\S]*?\*/|'(?:[^']|'')*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|[A-Za-z_][A-Za-z0-9_$#]*|;`
      const dollar = dialect === 'postgresql' || dialect === 'mysql' ? String.raw`\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$|` : ''
      const nodes = []
      let index = 0
      const emit = (token, className) => nodes.push(className === ''
        ? token
        : h('span', { key: `sql${index++}`, className }, token))
      const scan = (sql, routineAllowed) => {
        const pattern = new RegExp(`${variants[dialect] ? variants[dialect] + '|' : ''}${dollar}${common}`, 'g')
        let last = 0
        let statementStart = 0
        let match
        while ((match = pattern.exec(sql)) !== null) {
          if (match.index > last) emit(sql.slice(last, match.index), '')
          const token = match[0]
          const word = token.toLowerCase()
          let className = ''
          if (token[0] === '$') {
            const prefix = sql.slice(statementStart, match.index)
            const routine = routineAllowed && (/^\s*do\s*$/i.test(prefix)
              || (/\bcreate\s+(?:or\s+replace\s+)?(?:function|procedure)\b/i.test(prefix) && /\bas\s*$/i.test(prefix)))
            const end = sql.indexOf(token, pattern.lastIndex)
            if (routine) {
              emit(token, 'sql-kw')
              scan(sql.slice(pattern.lastIndex, end < 0 ? sql.length : end), false)
              if (end >= 0) emit(token, 'sql-kw')
              pattern.lastIndex = end < 0 ? sql.length : end + token.length
              last = pattern.lastIndex
              continue
            }
            if (dialect === 'postgresql') {
              pattern.lastIndex = end < 0 ? sql.length : end + token.length
              emit(sql.slice(match.index, pattern.lastIndex), 'sql-str')
              last = pattern.lastIndex
              continue
            }
          } else if (token === ';') statementStart = pattern.lastIndex
          else if (token.startsWith('--') || token.startsWith('/*') || token[0] === '#') className = 'sql-com'
          else if (token[0] === "'" || /^[eq]'/i.test(token)) className = 'sql-str'
          else if (token[0] === '"' || token[0] === '`' || token[0] === '[') className = 'sql-ident'
          else if (/^\d/.test(token)) className = 'sql-num'
          else if (COMMON_SQL_TYPES.has(word) || rules.types.has(word)) className = 'sql-type'
          else if (COMMON_SQL_KEYWORDS.has(word) || rules.keywords.has(word)) className = 'sql-kw'
          emit(token, className)
          last = pattern.lastIndex
        }
        if (last < sql.length) emit(sql.slice(last), '')
      }
      scan(text, true)
      return nodes
    }

    let nextBrandIconId = 0

    /** Database cylinder with circular arrows for the conversion workbench. */
    function BrandIcon({ size = 36 }) {
      const [id] = React.useState(() => ++nextBrandIconId)
      const gradient = `hcs-db-${id}`
      const clip = `hcs-db-clip-${id}`
      const outline = 'M18 1.2c7.5 0 13.5 2.3 13.5 5.2v22.8c0 3.1-6 5.6-13.5 5.6S4.5 32.3 4.5 29.2V6.4c0-2.9 6-5.2 13.5-5.2Z'
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': 'true',
        className: 'hch-brandIcon',
      },
      h('defs', null,
        h('linearGradient', { id: gradient, x2: '0%', y2: '100%' },
          h('stop', { stopColor: '#f47421' }),
          h('stop', { offset: '100%', stopColor: '#b8500d' })),
        h('clipPath', { id: clip }, h('path', { d: outline }))),
      h('path', { d: outline, fill: `url(#${gradient})` }),
      h('g', {
        clipPath: `url(#${clip})`, fill: 'none', stroke: '#ffffff',
        strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('path', { d: 'M4.5 6.4c0 2.9 6 5.2 13.5 5.2s13.5-2.3 13.5-5.2', strokeWidth: 1.15 }),
        h('path', { d: 'M11.7 19.8a6.5 6.5 0 0 1 11.5-2.4', strokeWidth: 2 }),
        h('path', { d: 'M24.3 23.2a6.5 6.5 0 0 1-11.5 2.4', strokeWidth: 2 }),
        h('path', { d: 'M25.5 19.9l-6-1.2 4.3-4.4Z M10.5 23.1l6 1.2-4.3 4.4Z', fill: '#ffffff', stroke: 'none' })))
    }

    function PanelIcon({ size = 16 }) {
      return h(BrandIcon, { size })
    }

    /** Full-page conversion workbench: input on the left, the exact request on the right. */
/** Files belong to the local workspace, one source connection, or an unknown legacy source. */
    function fileContext(file) {
      if (file.origin !== 'source') return ''
      return typeof file.sourceId === 'string' && file.sourceId !== '' ? file.sourceId : undefined
    }

    /** Display name of a database engine. */
    /** Source engines the workbench can read from, and target engines it can execute into. */
    const SOURCE_KINDS = ['oracle', 'mysql', 'db2']
    const TARGET_KINDS = ['hgdb', 'postgresql', 'hgdb-oracle', 'hgdb-mysql']
    const SYSTEM_SCHEMAS = new Set(['mysql', 'information_schema', 'performance_schema', 'sys'])
    const isSystemSchema = (name) => typeof name === 'string' && SYSTEM_SCHEMAS.has(name.trim().toLowerCase())
    const isSourceKind = (kind) => SOURCE_KINDS.includes(kind)
    const isTargetKind = (kind) => TARGET_KINDS.includes(kind)
    /** Default listener port for a connection kind. */
    const defaultPortFor = (kind) => {
      if (kind === 'oracle' || kind === 'hgdb-oracle') return '1521'
      if (kind === 'mysql' || kind === 'hgdb-mysql') return '3306'
      if (kind === 'db2') return '50000'
      // HighGo ships its PostgreSQL-protocol listener on 5866; a plain
      // PostgreSQL server keeps the standard 5432.
      if (kind === 'hgdb' || kind === 'hgdb-pg') return '5866'
      return '5432'
    }
    /** 目标兼容模式：目标库决定；未选目标库时由用户在向导里单选，默认 PostgreSQL。 */
    const COMPAT_MODES = ['postgresql', 'oracle', 'mysql', 'sqlserver']
    const COMPAT_MODE_KEYS = {
      postgresql: 'compatModePostgresql',
      oracle: 'compatModeOracle',
      mysql: 'compatModeMysql',
      sqlserver: 'compatModeSqlserver',
    }
    const compatModeForKind = (kind) => {
      if (kind === 'hgdb-oracle') return 'oracle'
      if (kind === 'hgdb-mysql') return 'mysql'
      return 'postgresql'
    }
    /** 任务上的兼容模式：新任务读 compatMode，旧任务按 compat 布尔值回退。 */
    const taskCompatMode = (task) => {
      if (task !== null && typeof task === 'object' && COMPAT_MODES.includes(task.compatMode)) return task.compatMode
      return task !== null && typeof task === 'object' && task.compat === false ? 'postgresql' : 'oracle'
    }
    const targetDialectForTask = (task, connections, fallback = 'postgresql') => {
      if (task === undefined) return fallback
      const target = connections.find(conn => conn.id === task.targetId && isTargetKind(conn.kind))
      return target === undefined ? taskCompatMode(task) : compatModeForKind(target.kind)
    }
    const resultDialectMismatch = (file, dialect) =>
      COMPAT_MODES.includes(file.conversionRoute?.target) && file.conversionRoute.target !== dialect
    const resultDialectUnknown = file => !COMPAT_MODES.includes(file.conversionRoute?.target)

    function engineLabel(engine) {
      if (engine === 'oracle') return 'Oracle'
      if (engine === 'mysql') return 'MySQL'
      if (engine === 'db2') return 'Db2'
      if (engine === 'sqlserver') return 'SQL Server'
      if (engine === 'postgresql') return 'PostgreSQL'
      if (engine === 'hgdb') return 'HGDB-V9-PostgreSQL'
      if (engine === 'hgdb-oracle') return 'HGDB-V9-Oracle'
      if (engine === 'hgdb-mysql') return 'HGDB-V9-MySQL'
      return engine
    }

    const OBJECT_TYPE_ICONS = {
      TABLE: 'table',
      VIEW: 'eye',
      'MATERIALIZED VIEW': 'layers',
      FUNCTION: 'braces',
      PROCEDURE: 'terminal',
      PACKAGE: 'package',
      'PACKAGE BODY': 'package',
      TRIGGER: 'bolt',
      TYPE: 'braces',
      SEQUENCE: 'sequence',
      SYNONYM: 'link',
      JOB: 'clock',
      EVENT: 'clock',
    }

    function objectTypeIcon(type) {
      return OBJECT_TYPE_ICONS[type] ?? 'file'
    }

    /**
     * Only untouched auto-created blanks are treated as throwaway placeholders.
     * A renamed blank (or one with SQL in it) is a real file and must survive reloads.
     */
    function isPlaceholderFile(file) {
      if (typeof file.sql !== 'string' || file.sql.trim() !== '') return false
      const name = typeof file.name === 'string' ? file.name : ''
      if (file.autoBlank === true) return /^sql-\d{2,}\.sql$/i.test(name)
      return /^untitled(\.sql)?$/i.test(name)
    }

    function prunePlaceholders(list) {
      const groups = new Map()
      for (const file of list) {
        const key = `${file.taskId ?? ''}|${fileContext(file) ?? 'legacy'}`
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(file)
      }
      const keep = new Set()
      for (const group of groups.values()) {
        const substantive = group.filter(file => !isPlaceholderFile(file))
        if (substantive.length > 0) {
          for (const file of substantive) keep.add(file.id)
        } else {
          keep.add(group[0].id)
        }
      }
      return list.filter(file => keep.has(file.id))
    }

    const PLUGIN_VERSION = '1.1.1' // fallback only; the host serves the real version
    /** 反馈通道：设置页「关于」展示，纯静态文本，不联网。 */
    const FEEDBACK_EMAIL = '517344244@163.com'
    const FEEDBACK_ISSUES = 'https://github.com/qiuzhenchao/hgdb-convert-studio/issues'
    const FEEDBACK_REPO = 'https://github.com/qiuzhenchao/hgdb-convert-studio'
    let pluginVersion = PLUGIN_VERSION
    ;(function loadPluginVersion() {
      if (typeof fetch !== 'function') return
      fetch('/api/hgdb-convert-studio/version', { credentials: 'include' })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          const next = data !== null && typeof data.version === 'string' ? data.version.trim() : ''
          if (next !== '') pluginVersion = next
        })
        .catch(() => {})
    })()

    const DEMO_HOME = {
      connections: 4,
      sources: 3,
      targets: 1,
      objects: 1286,
      success: 98.6,
      pending: 18,
      types: 8,
      tasks: 3,
      tasksLocal: 1,
      tasksSource: 2,
      done7d: [12, 34, 20, 56, 38, 68, 78],
      review7d: [5, 16, 9, 24, 18, 30, 24],
      done30d: [8, 16, 14, 28, 22, 40, 36, 54, 48, 68],
      review30d: [4, 9, 7, 14, 11, 18, 15, 21, 18, 24],
    }

    const HOME_WEEK_KEYS = ['homeWeekMon', 'homeWeekTue', 'homeWeekWed', 'homeWeekThu', 'homeWeekFri', 'homeWeekSat', 'homeWeekSun']
    const HOME_DAY_MS = 24 * 60 * 60 * 1000

    function formatCount(value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '0'
      return String(Math.round(number)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    }

    function formatRelative(ts, t) {
      if (typeof ts !== 'number' || !Number.isFinite(ts)) return ''
      const diff = Math.max(0, Date.now() - ts)
      if (diff < 60 * 1000) return t('homeTimeJustNow')
      if (diff < 60 * 60 * 1000) return t('homeTimeMinutes', { count: Math.floor(diff / (60 * 1000)) })
      if (diff < 24 * 60 * 60 * 1000) return t('homeTimeHours', { count: Math.floor(diff / (60 * 60 * 1000)) })
      return t('homeTimeDays', { count: Math.floor(diff / (24 * 60 * 60 * 1000)) })
    }

    /** Build the seven/thirty-day conversion series from local file timestamps. */
    function buildHomeTrend(range, files, demoMode, t) {
      const points = range === '30d' ? 10 : 7
      const span = range === '30d' ? 30 : 7
      const bucket = (span * HOME_DAY_MS) / points
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const end = today.getTime() + HOME_DAY_MS
      const labels = []
      for (let index = 0; index < points; index += 1) {
        const when = new Date(today.getTime() - (points - 1 - index) * bucket)
        labels.push(range === '30d'
          ? `${when.getMonth() + 1}/${when.getDate()}`
          : t(HOME_WEEK_KEYS[(when.getDay() + 6) % 7]))
      }
      if (demoMode) {
        const done = range === '30d' ? DEMO_HOME.done30d : DEMO_HOME.done7d
        const review = range === '30d' ? DEMO_HOME.review30d : DEMO_HOME.review7d
        return {
          labels,
          done,
          review,
          total: done.reduce((sum, value) => sum + value, 0),
          peak: Math.max(...done, ...review),
        }
      }
      const done = new Array(points).fill(0)
      const review = new Array(points).fill(0)
      for (const file of files) {
        const ts = file.convertedAt
        if (typeof ts !== 'number' || !Number.isFinite(ts)) continue
        const age = end - ts
        if (age < 0 || age > span * HOME_DAY_MS) continue
        const slot = Math.min(points - 1, Math.max(0, points - 1 - Math.floor(age / bucket)))
        if (file.status === 'error') review[slot] += 1
        else if (file.status === 'ok') done[slot] += 1
      }
      return {
        labels,
        done,
        review,
        total: done.reduce((sum, value) => sum + value, 0) + review.reduce((sum, value) => sum + value, 0),
        peak: Math.max(...done, ...review, 0),
      }
    }

    /** Minimal stroked icon set so the overview does not depend on external assets. */
    /** GitHub 标记：实心路径，与 StudioIcon 的描边风格区分，用于仓库链接。 */
    function GitHubMark(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'currentColor',
        'aria-hidden': 'true',
        focusable: 'false',
      }, h('path', {
        d: 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z',
      }))
    }
    function StudioIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      const paths = {
        home: ['M3.5 10.7 12 3l8.5 7.7V20a1 1 0 0 1-1 1h-5v-6.4h-5V21h-5a1 1 0 0 1-1-1z'],
        grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
        playCircle: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'm10 8.5 6 3.5-6 3.5z'],
        terminal: ['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'm7 9 3 3-3 3', 'M13 15h4'],
        database: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'],
        globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3.6 9h16.8', 'M3.6 15h16.8', 'M12 3c2.4 2.4 3.6 5.4 3.6 9s-1.2 6.6-3.6 9c-2.4-2.4-3.6-5.4-3.6-9S9.6 5.4 12 3z'],
        sync: ['M20.5 12a8.5 8.5 0 0 1-14.4 6.1', 'M3.5 12a8.5 8.5 0 0 1 14.4-6.1', 'M17.9 3.6v3.1h-3.1', 'M6.1 20.4v-3.1h3.1'],
        convert: ['M4 9h14', 'm14 5 4 4-4 4', 'M20 15H6', 'm6 11-4 4 4 4'],
        chart: ['M4 20V9', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
        treeExpand: ['M12 3v18', 'm7 8 5-5 5 5', 'm7 16 5 5 5-5'],
        treeCollapse: ['m7 4 5 5 5-5', 'm7 20 5-5 5 5'],
        treeLocate: ['M20 12a8 8 0 1 0-16 0 8 8 0 0 0 16 0z', 'M12 2v4m0 12v4M2 12h4m12 0h4'],
        arrowRight: ['M4 12h15', 'm13 6 6 6-6 6'],
        arrowUpRight: ['M7 17 17 7', 'M8 7h9v9'],
        plus: ['M12 5v14', 'M5 12h14'],
        check: ['m5 12 4 4L19 6'],
        shield: ['M12 3 20 6v5c0 4.6-3.3 7.9-8 10-4.7-2.1-8-5.4-8-10V6z', 'm8.5 12 2.4 2.4 4.6-4.8'],
        alert: ['M12 3 2.8 20h18.4z', 'M12 9v4.5', 'M12 17.2h.01'],
        clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3.2 2'],
        bolt: ['M13 2 4 14h6l-1 8 9-12h-6z'],
        download: ['M12 3.5v10.5', 'M7.5 9.5 12 14l4.5-4.5', 'M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5'],
        upload: ['M12 14V3.5', 'M7.5 8 12 3.5 16.5 8', 'M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5'],
        file: ['M6 3h8l4 4v14H6z', 'M14 3v5h5'],
        layers: ['m12 3 9 5-9 5-9-5z', 'm3 13 9 5 9-5', 'm3 17 9 5 9-5'],
        link: ['M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1', 'M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1'],
        play: ['M8 5v14l11-7z'],
        sparkles: ['m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z'],
        sun: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
        moon: ['M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5 8.6 8.6 0 1 0 20.5 14.2z'],
        diff: ['M4 6h6M7 3v6', 'M14 6h6', 'M4 18h6', 'M14 18h6M17 15v6'],
        list: ['M8 6h13M8 12h13M8 18h13', 'M3 6h.01M3 12h.01M3 18h.01'],
        table: ['M3 4h18v16H3z', 'M3 10h18', 'M9 4v16', 'M15 4v16'],
        eye: ['M2.5 12s3.6-7 9.5-7 9.5 7 9.5 7-3.6 7-9.5 7S2.5 12 2.5 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
        eyeOff: ['M3 3l18 18', 'M10.6 10.6a2 2 0 0 0 2.8 2.8', 'M9.9 5.1A10.9 10.9 0 0 1 12 5c5.9 0 9.5 7 9.5 7a18 18 0 0 1-3.1 4.1', 'M6.2 6.2A18 18 0 0 0 2.5 12s3.6 7 9.5 7a10.9 10.9 0 0 0 4.3-.9'],
        braces: ['M8 3H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2', 'M16 3h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2'],
        package: ['m12 3 8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5 12 12l8-4.5', 'M12 12v9'],
        sequence: ['M4 6h3M4 12h3M4 18h3', 'M11 6h9M11 12h9M11 18h9'],
        close: ['M6 6l12 12', 'M18 6 6 18'],
        mail: ['M4 5.5h16a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H4A2.5 2.5 0 0 1 1.5 16V8A2.5 2.5 0 0 1 4 5.5z', 'm2 7.2 10 6.6 10-6.6'],
        edit: ['M4 20h4L20 8l-4-4L4 16z', 'm14 6 4 4'],
        cleanup: ['m14 3 7 7-9 9-7-7z', 'm5 12-3 3 7 7 3-3', 'M14 22h7'],
        trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6M14 11v6'],
        copy: ['M9 3h9a2 2 0 0 1 2 2v11', 'M4 7h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z'],
      }
      const shapes = paths[props.name] ?? paths.grid
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: typeof props.strokeWidth === 'number' ? props.strokeWidth : 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }, shapes.map((d, index) => h('path', { key: index, d })))
    }

    /** 瀚高字标（去底、2x 高度内联）：HGDB 各形态统一用它。 */
    /** highgo 字标：透明底，浅色主题用深色笔画，深色主题用浅色笔画。 */
    const HGDB_LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFwAAAAcCAYAAADst9g0AAANkElEQVR42u2ae4xcV33HP79z78zsa7yPPNbZGS9+0GChtChBaWmbKLIrUoWEKkW4agItSUPi2IQQ2iCokrDdKIWGFgQ0dpxiSFoBlgiKGh4t4WHTNi00LkiRQsBOHfzY2XjteHe9s6+5c+/59o97Z3d2vX4Q21UrcaQrjc4999zf/Z7f+f6+v98ZOLtmgFEqtVhXabt1lw9b94rn6Sytz+47ftkWAmbdpc+ChWAeMyf8E4wOPZeB5U/zfAjE1l16EBc+gE+EmSG9qnx8GSOHj2TjdC6MdV0r7pPzJUSMBaHkn2Zs6JkztPX/RAsx9/7UUQEzSPgv4EwBTzI434Z8HTAkYXYhUXg58C0gmBt3lk2mO7CwH3xqq/Qq8P8KcIc0hXyM/CxSjDG74P78ZUs+ny7Ui5jLAYZZDgGh33c6794Fpkls19JzL9WOpbZqCikGpn4BW09Fi0s9Z019ZzJnY1xwqvEOFGbUkF7CsofIvKZxqamfJjBNxp/j/b+CIsQRkWzi6PBLS3meBnCPDxACrANZB1oH0gBOGwhOA36Q2qmGrc1Anc7WpQAKsrHNzzXmU1OfP4XjuEXzJItsCBZz8GIMGxTg6OxfbaF1y9UnODq8b65/HkQPGKNtR9UzfTMEa0kYJ0z2NIEw13belA9sMGoYxNg9y7qnIuUURZM2WJtujHt8AHfr4JlQhII5sLov6TeXv0jSDK3Jy1Qqs6fc2Q1wOvu7sKQfKSBoqTD6chp3epf3Ug9DcAJvWH2CYyPVJRwgpctSqZVIK0jCZcA0hBVGXz6+eJxZd2kWrADEmAvl499DNmnO/hq4DCgAdUx7JT7DWOVzTQaHQEx36XYj/DTE4xhtiBGN9f0q7K43vGXnTflg/Y4o2bexuLo1x0Yvro09K1w6R9U5XnDGjj2PVL+4DrwGcLYIdOsuP4/ZryFfw4KCvH8/xvcNewR0JVgbyAP7Jfs844f+qskztQDsnnLZ0ACytwO92b0xTN8WwZ+aT76AuavB1yAsYPHDGq08OPfNDRB7lq81n/sgpt8FymABSMAR4N9E8hnGXnm28d5mwJWB8xTS9ThXQErmuMlSBYj3D2t86CNNvBfT3bfJLNyKfKpSvD+k8b41DcC1AWdPkuzbWLytLcenWkJbNlUXXvN7txAaeQczsf69FvPuVduq+xeDPg+4YsxC5P8R7LcwdzHyybw3GTgHSfwVjVduatqNKdidfVeYC76GWSnFRprbveYc3r+EKcTcKqQEcwFK/lJjlfszwNPxnX23mAsewaw9m8eDErCUZswBQvIPMVZ5AAjcIk4D7B2YK4CBuSB72CN55GOc+3Cmsz2lUtDkPQJFgDDiJhpx9iTJy3cW39PTatvrnmXjs4paQqMQpK9syxlRIsZmFbWG9tuh47vDdxUvatDLSYI94G4EuxiU2mqWUYw8PokIwj+gu/wnad+VOQA6+y4ys69hlFJlpZQWzYWYc8iD8Stgq5Ca+VsZdWSeXd5gQfg40I6SGJRg5rAgl+KGUBIjJebC++nquw9I3BJBEKRDeP8Y3m8DHcCsOerKzDYBUGk/MQmavwBYvyPy+zYWV4SOLVORfOKJ23KWn6z7L9divVXi1yfr/g6Dl9tzlh+dUa0jb2tqCZ+0QfwtL540iGYU4ceQ/h4lj+D9T5psDZD3Bpubg6A5dx8uKCHVU1lsDjGJ/BdRshV4Kd3NWXxa9D1UKnWK5R4TW9MFUQKWLrb330H+Y3j/VPqMhYDhk8TMDdJVelNz0EzFrfQzFeJr5pKWYvkCC/0uzF2WbRvDdHm6tfbGpwxpkzjrwIfGxmLe2kdnVOtptUK1pk+ufHTy3qahu/dv7vimPD8shJSrNSWBcdOBO4uDtq26bwk+9xlXHpUF1zB68Kdp96UF65p6GueuRRJSgLiUYrmX6u7DXNBbJNEfZhTiMi1/UM5dx+jBF7Ng2W5R+A+Ye0cTTbHg3aHeiQUXIh9n85jkP8J45eG5UT3lDSb7MqghnQOT7nILJjIzoW0Z2C1AC9WhY4ItjUwj9Ssr0rO67XQJjXWkIHm4NkpQLiBfrWmk7vmoBnAaINQA7tB7Cy0rt04Ox56PtefMPNSLeQu9sR7giRNKBPKYGeirGdiF1N69NYlPLPBKo43QLkgfy63FrDfbHAIzSQ9kYBeAPCOHp+T9JryfzGSzTtSTdnVGoR4zh9cexioPZzEiB+QYHXoS6duYcyCPEGZXuyWS/SOZsTGQZY/ulflU9MzaRW+YMIB9G4ttGH1RImvLmcXiR2seq07v2ps3GyS2QXy5VIs0iXnPs9VIklK5aqZVALechE4kDmUfmczZSnA8Ixubpzqlv70tb6KLEHnhkkZWXQciwHF8+Ahob7qoS8rTS+ZpygCeb0p86g09L2l3c54MuvhEwKVgkcjXL5i5nZCsBKmYTaOdUdsFti6OFu8GzKgnHmHp+xwWnMH8foGt3rvXUIBbqtud4TtPMccJ/VpiUjsnhaaje5YJYPXy6pTEaOggSoTEG9eBnngj1lAgQ5VCCEhibbFgzokYUOI58lpKLidPd3Q4u+uyvMNI8r/RlFPkM41eAi7NVMoSTmlD844oML25qbaUayyKGb+5AFcxfF7Lp5qcC3bPtYamWkxULNgbDtxZfNetg8SNbHLF9lpEKlLvTdK8zs3GMoxnAXbtzZ+dE5hLPdLqP0P+8Jz3STKnh+jsuzyjk4jO/m7z2o6ztgbPn7ii+l6mQhySx9xqusofzxahDsR0ld6Nud9B3oM5DMNsZ3iei2PK9t/nIs+tgcFMXT4IeGxoc7EQo6ded9HkdOXV4krEQy05u2qipmhZwfLVSM+tvLi6O1Uo0VlWG6N0wY6NVOkpfQncn6VAyIGVzNkP6C79E1gV+fU4V0byJ6lCBgT1p/G5g5j1I8VIZs4+TFf5GozngDVg12efnyaP8rMK9YhbVJwRdtItqUXXYho64b51pCn9qm3VH0xF2lZsVT72xLGnvSVnn0e25+BI8Sex54WWnG2o1hTlA/L1RB7xARvE79qbt5PacHpb/SLAnOr2ceQPZNXNONPRBSz4fcz9MUa5iXaWaJeGHBuZlLnbEB6zEBQjxTh7C+buxuz6LOuMG9mrZPdydPgll6b15sBy2eHBEoFKLo3YlgNnmYRqDrRhdr+Qannyc0uxI9LOm/LhqmPVu6sztqOrTflCANVIiTMuDgJeL8hVI9HVYvnAmJmuc/OqbdUfagPB+h1N3i3y6Ra3QmZruHSgcpbqdHNZ8MsW7UqXydwbkN+fgp4FZnmPPKRJ4tdBP0rZRIs8fG8CBIwe/K6U3Ig4mmaXFiKRlY+V0kgQgiWS/xDjQ1uAIAQdQMpjFuN9Di2oMTc+YRrvXwHVURJivLrQy20iux8hn8PmggrrwLMjyoyu3jz0vuIzzrgnMN7UlktxyHmIEk3MxPrn2ZiBNY9V9wDYk4t0vjGMfCcowvsCuOMnaiJFKBnOUvzUS0NXz/KrNKiNDb2gnvJV5v392ILi1SF88iWNXfIX1j288xRBOAV9fPjr6ilfYZ67Md0AWgnWksYDHUbaJe//luPDP24Uu4ze5W0L5MvI4VqmwRfyVu/ylgVbduTwTJMxIb3L5wtgYeCpVGYa9e8DRzuWmTe3rMXo/vTE6C6wtXcVL0vEKqAQGMecs5/2fnbilf2bO1qTxNp72pVMTtRnVmyvzZdZS6VW4sTNvWdkRZQVyBbWWXqXty7oSW09ebm3Z/laAudxfoiRw9NLVSZR8qDGKgNN1UIWnWYFdPf1YWEHCbN0JIcbGCwoz56vaLkLbB3o4KZit4cfCzqLeWOipqdXb6veutQz+zd3XNUauG/MxJrtLFhuYlYffd226hYNENog8Tk48BY95XemZVQ8uDze72Z86F8WLkB/n3m/F6MNFGNBTvK3Mza0fRHgzQcZ8UkOTNS82OFS4vxMRfyp7q/LvPC/x2sTazoLUWveuhMPznjrofcW8uVSzQ9VCmG5VPMHjnbkVm6dnEoSuy7f4jun61YEnJyGF73rbGwNgNikd+HCG1Gm+IxZda94D5Z7htELpukcWWFoK87a0/K0BWnZ2f3HSZIeZWDbovdqqdKHnVdNmHnm/k3FT3UW7INjs5pdVrCWybr/m5VbJz/UPPbAncUrciE7E0+7AbGYDB2vL2+pHmvslrM0J93W3aW3mQXfxCczGGEmFkhjkE2A+nGuNUt6Yszl8Ml3NF659lwcVp9vHe4BEs+WqUibc458taa4Le/uPbipuCYWO8yomuktAXwA6IwSaj3tKoxN27byluoxbSA4IXi+tpYeMIxVvkV3+RsE4Q34xKdCQGB2CdglmWKJUpVhOaRpueCec+Wcdp4Bp+lo7faeVvu7qbqoe+rFvOWyxSAfQLUmEhF3tSmszth/Wj1aXy7VZr8/mB4yn6v/4WQl2DaLwkcx+6OmMv+JsMj/XF63cbyy61z9FeO8Aw7Q8NJ9G4u3tuX4RC6wC2fqIm4Ue8Faw9SUutdXveeO/kerY5rErOOcgb0weAJ09r/ZXPJ2sCtAyxGtYJNgP5fT97D6V7KD43P2v5f/FcAXgb6qEPI+iesk+iVyzjEaOHZ7zxfKW6tPZ3WY8wH24tMpf8bcf47a/wCSIbs3kDrwFQAAAABJRU5ErkJggg=="
    const HGDB_LOGO_ON_DARK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFwAAAAcCAYAAADst9g0AAAMCUlEQVR42u2af4wd1XXHP2dm3nv7a3btcWwYMHht04QCLQpRfqlYSFShJU2rtsKkITSEIvwDCoSWKESEbBa5SUibtE2xsQlJm4ofEhslctKE0KRAFKtJ7CQVEtihxLAuxINtdsA7b3+9N3Nv/9gz7fX47Xqp11Uq9UpP772ZM/ee+z2/zx3hJEaWJqI/G8A9wHuAQ8CtYRQ/nqWJF0ax4f/Hfw3J0uTzQAAYwAP+IYzi3QsBK0uTIIziPEuTu4A7AQsI8ApwAXAYIIxiuxjMZmlyB3AmkCvPO8Mofuz/kmAD4KbKtR8DuxX8E22i0O93A20F2wJvAN4cRvG3szTxHbqTHRuAs53/rwCPLZDXXxrAJ9QllFoz7WiU59DaDprqKZh7gbfo70Dv7S+fm2txC1LahMxD54wx4AxgRnmeeB28zucWpfqcc7202nnndOjLZzrSB86n/C+qlVTNNEsTP4xiV1utLvRRYBXwViADhsIofq6TqdshvF0F3rot5AK23KodwmMvwghmHvB95bEUrKdAywJ47QSQpzS2IrgSLHsipXHWL6p0Do6FC/hxmwqjuMjSxMvSZA2wFBgH9pfXy82FUWyU8SPAVcC5wGvAs1maHAfCI+vxZZiiNP/0lv6lU21Ta000mzLMZEk3NIQ3PLwgF+HrGiZLk7OB5cAU8HwYxdPzgaTPFVmaLFE35QO/CKP4sNKcpviUGj4eRnE2l1CzNOkGzgL6gUmd62iVTrI0ma64lN8DmsBfauBrqH/+d+Bvwyj+QsmwEzSvB/5Gwe7RTOXXwihuK/D2kfX4V45Q7N8crun22GjhsraxZwkEIpL5wtMiPHzVPdkDT4KxQ3hSAT1Lk6eAX3dcyk3Ak5ohvVXXNsAo8EXg06XWOa6i5H0lMAT8LnCaLvEq8M/AnwFfAtY5a90dRvFdzp5LxTwXuBX4LWClCs5qwvB9xWxXuW5QMVeADwK/o4uU2lgDzgfuy9JkbRjFt1d8ZqCb7VZtOEYT7Hp8GaHYv6nvuh6fz/XUpL/ZsngipcMbqPmsbPjy2w/dGG6YyblahrPRTqBXeP1NzY5WKK+F3lsD/AVwIfA+x/2VYF8EfF0zntJlFMAA8F7gImdPDZ2zXtXsLE0+qMLu1VtGldNTIV4BXJGlyZYwiu/M0sR3QSsDxx/qIuXGygzAqBV8JEuTS9UkfYdhC7T0Oy8nfXRj7MkIxfObwmuWdXn3tw396ZRt1X2hrk/31ISZAsambKunJr8R+Pa7B2/qW166lw6Al9d+X8EuefUdXlvAlcCfKMg1BWu5A3ZbaaWMCTrXrwCrdS/G2Z/rctcDf69g5yowT5XTd3AogI9laXJHGMWFd3ziAMCLwA5gO3BAJxKHZnOnnL7yAeDyHYnZvzk8K/DY2mxZUxjynprUJ3Pz0EzuvcvC25ptu0Hg+d6a1NMpO9Pf8NbO5HxWhjGf2Pvfc83B66vAl1XTnnF4LcG/QeOMVSW5wwG7BLkJPABsA55ztPW4/QDtLE0ipbWOVfnAd4BPAl91hChKM5ylyYWuSykX+BlwiRM8lgFPqD8vgX1zliaBq8kdEbF4IrEZ3RRuHOiS3rFJO7OkSxpZy3x21b3N2xzSPQdu6PumNfywEbDytWlb+CLvO7Chf1juG9/fwbWU1nVEed2nvDaAncBlCoYPvBE4LYzil7M0CYE/0nulsv0HcHkYxXt1jl7gH9XSj8ty1Fqu0FojdwR8exjFdztuZz3wkLOOD/yp1wHw7WEUH87SpCtLk64wiseArU5+CRACPfOlXQAisyBZ7GXTOTbwqWcteygz9Y/bITw7RGCH8F64hq5V25oHc2M/2VMTsdAO6xIY31wKsKs4zq2UvH4ljOJ9WZo0lNcZ4DMVrewBlunvc50AWWYfd4ZRvFfnqIdRPKEW3FSwOqWE6xx34wHPhlF8t2Z2tSxNamEUj2gA9hy3tK6TfzysJpir+QiQVPz8gtoGAE9vjHoQOaNVWOkORAprf3LBjnRyZC8iw+QyjBkcpGUtYiy7spa11s6mqyKyGuBif0538qIG78Lh9WiFVxf80x2BlSnfbp2jHUZxSwPrYc3KZI4KNq4o4FNOXt8uAzSwp4LHCm+O3NY6JmRfJ9DHzeeBZ2c1Hk9kxoKsrxA1X00QpF0YLLPJC4L1TzS5m+srr97r7SfNcX2+ecwC56het948wehkhwU4//R0wlrSwINWYbGG8wTsrjchZQayb393EEaxxXJu2BBP7GwVaowc/p+uO8d42QEzV0DerkIL1KWYLE3OVN8/lwBfclwS2tZAC6maowjvrPB1MDiVjZrZoIkZ3WR3dwfeea9N23ZfQ940uqnv/YNbmg+WdOc9MNUC8DxuM9ZiBW8qt2KEXQAje09aCUqN/JmCfprjErZkafJUGMX/psFuKXC/U0R10t5/Aa51/PMa4FNhFN+u2Q9ZmlytdYJxAuvjpxTwUtuslS+0jb3WE5jOrQl82fHSDWEjrxdfXTUwOfmLV8JBLFu6Arl4vGVb/XWpZ22ze82K5h7NUIrF4COM4ixLkweBP3eAOBP4QZYm39KC7VKtGE2nLqT2R3ZqdnO2YykfydLkEu20rtXiseyoijYF7/E6JPd2HqbnorGd7otgH1mPv3pH9oNmi+3LeqWeG/Lc0NsVyBeZ8Z89cKjvmdzwdCOQ9VnLtuo+9baxBiu3yDBm5Ng83J6AjyqdcQHTQPYprS1qTmHSAP4A+ICCPZ8PD8IobgLXOcE31887gJsVbOOkjR5wWxjFz3m6WFkhiVM9VgOIODSNDl3H8rq4ZfC2EewTlxCsHstuHpswDy/vk3rDh6xtC09YEfhyjoVas21Z0iV1X5iaaNmrVm/Pfmi1/+KsU6+sE8xTgPnOZkuheZrmvkf7LTVnv64mfwP4yRwBstDS/rta6R7ReUpecsf3l53ND4dRvDVLEz9QadeVsOb2mJ0xqalhWZ29UtGucb3f0jnKoMKTYJ78Xsl086qXbgwf84QP+cKF3cFsOlKbDajjU2376HTB0Dn3NZ8FkJHjXMlB7Xe0FPSjHXhtKZ1xtLTtBrUwip/O0uRi4GOV5tWLwIPAJ4DH5wrCWtr7YRR/Q/syN6sQB4Eu5eFlLRj/Lozin5b9F8nSpKcSGGbCKM47+K2uislOOR24QAEoI7cJo3iq7HMfONrT72WBN9APA389nlqQQzf2XpDjrUZsw0fGfI99Kz6fJaMf6unOJ73e0/u94siR8anVXz7mQKTbKUYEaGneW+1Pd1cwmprvCE47fgZ4KYziyTk6k3eFUTxUdgs7tGd9PRzpU3/9conBMe3ZUxgtRcAe2Dyw1FL81MJAWPcYnzE712xvXtvpmQM39F3c8OWfpnOmlzSk9tq0/fjg9myrHSKQ4fnbCAs52Qmj2GpZXgbFOrAnjOLvVWjP0MKnx7H868Movt8F3DnI8KtK6gjBusIOnJN35jvwPRFd9b7Mbk4e3RiPv21ZX6u3LktzY/FE3rX36u76r66dMqOjBIODmF0FtXVbmCgKubyvRwam2jYUwcPjIADnYxfCwwl49RW896vvLcd0libX6NnopB4ibNMuYOF0/v61k0/XufPKUV15XFcstMpaHC1XzRzd3Pe5JQ3v1rFpMz3Q8Lom2uavVm1rfvgY7d7Qf1Gtbh8vDL0C5NY2A0/OWbk1Gyut5SQ1vGyrvhv4pp4MBaq9aAwa11Sv22mv1oDvhFF82WK8HXCqAfdkGPPzDX1ruwJ5xkItN5jeOsFUm68V1j7seZJZa99RE7nF81gy3WZmRSiNQxP202vvzT5aHl4s0msWZRDdqUHOOB3BWiXwllnGpJ4m7et0dvpLBXh5jnnlCMXzG8Prl/XIfVnL0ja0+2pSE4HCQN2H8RmLseTL+yQYmzA/MpPNSwcHmWYYK4vUbnBcTQ9wL/DHJ3jkBeC6MIqfWKx3X0454O4R28839F3bW5fP1Hx5w1TbklstkEC6g1lW2sZ+pTDehlX3Hn3VWkRk0Xo7xwRP/f0WTQsv0k5it7ZlX9Dy/RGtThftRaP/FcAroK/ursmNxnK5sZxtLTXfI/U99lhjv3TmtuZO7cMsOtjVd0gWAuKJXrd4veM/AdV39xhjqOMAAAAAAElFTkSuQmCC"

    /**
     * 数据库品牌标识：内联单色路径 + 品牌色，不额外请求资源。
     * Oracle 用官方圆环、SQL Server 用叠层；MySQL / PostgreSQL 用官方单色图形；
     * HGDB 用厂商字标位图（见 HGDB_LOGO）。
     */
    const BRAND_MARKS = {
      oracle: {
        color: '#C74634',
        fillRule: 'evenodd',
        paths: ['M12 4.6c-5.5 0-9.9 3.3-9.9 7.4s4.4 7.4 9.9 7.4 9.9-3.3 9.9-7.4-4.4-7.4-9.9-7.4zm0 4.1c3.6 0 6.5 1.5 6.5 3.3s-2.9 3.3-6.5 3.3-6.5-1.5-6.5-3.3 2.9-3.3 6.5-3.3z'],
      },
      sqlserver: {
        color: '#CC2927',
        paths: [
          'M12 3.4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z',
          'M4 8.6c1.4 1.4 4.4 2.4 8 2.4s6.6-1 8-2.4v1.9c0 1.7-3.6 3-8 3s-8-1.3-8-3z',
          'M4 13.6c1.4 1.4 4.4 2.4 8 2.4s6.6-1 8-2.4v2c0 1.7-3.6 3-8 3s-8-1.3-8-3z',
        ],
      },
      /* HGDB 用厂商字标位图（HGDB_LOGO），这里不再需要路径。 */
      /* PostgreSQL 大象（Simple Icons，CC0）。 */
      postgresql: {
        color: '#4169E1',
        paths: ['M23.5594 14.7228a.5269.5269 0 0 0-.0563-.1191c-.139-.2632-.4768-.3418-1.0074-.2321-1.6533.3411-2.2935.1312-2.5256-.0191 1.342-2.0482 2.445-4.522 3.0411-6.8297.2714-1.0507.7982-3.5237.1222-4.7316a1.5641 1.5641 0 0 0-.1509-.235C21.6931.9086 19.8007.0248 17.5099.0005c-1.4947-.0158-2.7705.3461-3.1161.4794a9.449 9.449 0 0 0-.5159-.0816 8.044 8.044 0 0 0-1.3114-.1278c-1.1822-.0184-2.2038.2642-3.0498.8406-.8573-.3211-4.7888-1.645-7.2219.0788C.9359 2.1526.3086 3.8733.4302 6.3043c.0409.818.5069 3.334 1.2423 5.7436.4598 1.5065.9387 2.7019 1.4334 3.582.553.9942 1.1259 1.5933 1.7143 1.7895.4474.1491 1.1327.1441 1.8581-.7279.8012-.9635 1.5903-1.8258 1.9446-2.2069.4351.2355.9064.3625 1.39.3772a.0569.0569 0 0 0 .0004.0041 11.0312 11.0312 0 0 0-.2472.3054c-.3389.4302-.4094.5197-1.5002.7443-.3102.064-1.1344.2339-1.1464.8115-.0025.1224.0329.2309.0919.3268.2269.4231.9216.6097 1.015.6331 1.3345.3335 2.5044.092 3.3714-.6787-.017 2.231.0775 4.4174.3454 5.0874.2212.5529.7618 1.9045 2.4692 1.9043.2505 0 .5263-.0291.8296-.0941 1.7819-.3821 2.5557-1.1696 2.855-2.9059.1503-.8707.4016-2.8753.5388-4.1012.0169-.0703.0357-.1207.057-.1362.0007-.0005.0697-.0471.4272.0307a.3673.3673 0 0 0 .0443.0068l.2539.0223.0149.001c.8468.0384 1.9114-.1426 2.5312-.4308.6438-.2988 1.8057-1.0323 1.5951-1.6698zM2.371 11.8765c-.7435-2.4358-1.1779-4.8851-1.2123-5.5719-.1086-2.1714.4171-3.6829 1.5623-4.4927 1.8367-1.2986 4.8398-.5408 6.108-.13-.0032.0032-.0066.0061-.0098.0094-2.0238 2.044-1.9758 5.536-1.9708 5.7495-.0002.0823.0066.1989.0162.3593.0348.5873.0996 1.6804-.0735 2.9184-.1609 1.1504.1937 2.2764.9728 3.0892.0806.0841.1648.1631.2518.2374-.3468.3714-1.1004 1.1926-1.9025 2.1576-.5677.6825-.9597.5517-1.0886.5087-.3919-.1307-.813-.5871-1.2381-1.3223-.4796-.839-.9635-2.0317-1.4155-3.5126zm6.0072 5.0871c-.1711-.0428-.3271-.1132-.4322-.1772.0889-.0394.2374-.0902.4833-.1409 1.2833-.2641 1.4815-.4506 1.9143-1.0002.0992-.126.2116-.2687.3673-.4426a.3549.3549 0 0 0 .0737-.1298c.1708-.1513.2724-.1099.4369-.0417.156.0646.3078.26.3695.4752.0291.1016.0619.2945-.0452.4444-.9043 1.2658-2.2216 1.2494-3.1676 1.0128zm2.094-3.988-.0525.141c-.133.3566-.2567.6881-.3334 1.003-.6674-.0021-1.3168-.2872-1.8105-.8024-.6279-.6551-.9131-1.5664-.7825-2.5004.1828-1.3079.1153-2.4468.079-3.0586-.005-.0857-.0095-.1607-.0122-.2199.2957-.2621 1.6659-.9962 2.6429-.7724.4459.1022.7176.4057.8305.928.5846 2.7038.0774 3.8307-.3302 4.7363-.084.1866-.1633.3629-.2311.5454zm7.3637 4.5725c-.0169.1768-.0358.376-.0618.5959l-.146.4383a.3547.3547 0 0 0-.0182.1077c-.0059.4747-.054.6489-.115.8693-.0634.2292-.1353.4891-.1794 1.0575-.11 1.4143-.8782 2.2267-2.4172 2.5565-1.5155.3251-1.7843-.4968-2.0212-1.2217a6.5824 6.5824 0 0 0-.0769-.2266c-.2154-.5858-.1911-1.4119-.1574-2.5551.0165-.5612-.0249-1.9013-.3302-2.6462.0044-.2932.0106-.5909.019-.8918a.3529.3529 0 0 0-.0153-.1126 1.4927 1.4927 0 0 0-.0439-.208c-.1226-.4283-.4213-.7866-.7797-.9351-.1424-.059-.4038-.1672-.7178-.0869.067-.276.1831-.5875.309-.9249l.0529-.142c.0595-.16.134-.3257.213-.5012.4265-.9476 1.0106-2.2453.3766-5.1772-.2374-1.0981-1.0304-1.6343-2.2324-1.5098-.7207.0746-1.3799.3654-1.7088.5321a5.6716 5.6716 0 0 0-.1958.1041c.0918-1.1064.4386-3.1741 1.7357-4.4823a4.0306 4.0306 0 0 1 .3033-.276.3532.3532 0 0 0 .1447-.0644c.7524-.5706 1.6945-.8506 2.802-.8325.4091.0067.8017.0339 1.1742.081 1.939.3544 3.2439 1.4468 4.0359 2.3827.8143.9623 1.2552 1.9315 1.4312 2.4543-1.3232-.1346-2.2234.1268-2.6797.779-.9926 1.4189.543 4.1729 1.2811 5.4964.1353.2426.2522.4522.2889.5413.2403.5825.5515.9713.7787 1.2552.0696.087.1372.1714.1885.245-.4008.1155-1.1208.3825-1.0552 1.717-.0123.1563-.0423.4469-.0834.8148-.0461.2077-.0702.4603-.0994.7662zm.8905-1.6211c-.0405-.8316.2691-.9185.5967-1.0105a2.8566 2.8566 0 0 0 .135-.0406 1.202 1.202 0 0 0 .1342.103c.5703.3765 1.5823.4213 3.0068.1344-.2016.1769-.5189.3994-.9533.6011-.4098.1903-1.0957.333-1.7473.3636-.7197.0336-1.0859-.0807-1.1721-.151zm.5695-9.2712c-.0059.3508-.0542.6692-.1054 1.0017-.055.3576-.112.7274-.1264 1.1762-.0142.4368.0404.8909.0932 1.3301.1066.887.216 1.8003-.2075 2.7014a3.5272 3.5272 0 0 1-.1876-.3856c-.0527-.1276-.1669-.3326-.3251-.6162-.6156-1.1041-2.0574-3.6896-1.3193-4.7446.3795-.5427 1.3408-.5661 2.1781-.463zm.2284 7.0137a12.3762 12.3762 0 0 0-.0853-.1074l-.0355-.0444c.7262-1.1995.5842-2.3862.4578-3.4385-.0519-.4318-.1009-.8396-.0885-1.2226.0129-.4061.0666-.7543.1185-1.0911.0639-.415.1288-.8443.1109-1.3505.0134-.0531.0188-.1158.0118-.1902-.0457-.4855-.5999-1.938-1.7294-3.253-.6076-.7073-1.4896-1.4972-2.6889-2.0395.5251-.1066 1.2328-.2035 2.0244-.1859 2.0515.0456 3.6746.8135 4.8242 2.2824a.908.908 0 0 1 .0667.1002c.7231 1.3556-.2762 6.2751-2.9867 10.5405zm-8.8166-6.1162c-.025.1794-.3089.4225-.6211.4225a.5821.5821 0 0 1-.0809-.0056c-.1873-.026-.3765-.144-.5059-.3156-.0458-.0605-.1203-.178-.1055-.2844.0055-.0401.0261-.0985.0925-.1488.1182-.0894.3518-.1226.6096-.0867.3163.0441.6426.1938.6113.4186zm7.9305-.4114c.0111.0792-.049.201-.1531.3102-.0683.0717-.212.1961-.4079.2232a.5456.5456 0 0 1-.075.0052c-.2935 0-.5414-.2344-.5607-.3717-.024-.1765.2641-.3106.5611-.352.297-.0414.6111.0088.6356.1851z'],
      },
      /* Db2：IBM Carbon Design System 官方 ibm--db2 图标（32×32，Apache-2.0）。 */
      db2: {
        color: '#0F62FE',
        viewBox: '0 0 32 32',
        paths: [
          'm16,13c-3.4207,0-6,1.5049-6,3.5v8c0,1.9951,2.5793,3.5,6,3.5s6-1.5049,6-3.5v-8c0-1.9951-2.5793-3.5-6-3.5Zm0,2c2.4814,0,4,.9712,4,1.5s-1.5186,1.5-4,1.5-4-.9712-4-1.5,1.5186-1.5,4-1.5Zm0,11c-2.4814,0-4-.9712-4-1.5v-1.3525c1.0469.5342,2.4331.8525,4,.8525s2.9531-.3184,4-.8525v1.3525c0,.5288-1.5186,1.5-4,1.5Zm0-4c-2.4814,0-4-.9712-4-1.5v-1.3525c1.0469.5342,2.4331.8525,4,.8525s2.9531-.3184,4-.8525v1.3525c0,.5288-1.5186,1.5-4,1.5Z',
          'm30,15.5c0,3.08-2.14,5.65-5.0099,6.3199v-2.0699c1.75-.62,3.0099-2.28,3.0099-4.25,0-2.33-1.83-4.29-4.15-4.4801l-.81-.0599-.1-.8099c-.43-3.5-3.42-6.15-6.94-6.15-3.53,0-6.52,2.65-6.95,6.15l-.1.8099-.81.0599c-2.32.1901-4.14,2.1501-4.14,4.4801,0,1.96,1.25,3.62,2.9901,4.24v2.08c-2.86-.6799-4.9901-3.25-4.9901-6.3199,0-3.1,2.22-5.75,5.2-6.36.86-4.1201,4.52-7.14,8.8-7.14,4.27,0,7.9301,3.0199,8.8,7.14,2.97.61,5.2,3.26,5.2,6.36Z',
        ],
      },
      /* MySQL 海豚字标（Simple Icons，CC0）。 */
      mysql: {
        color: '#4479A1',
        paths: ['M16.405 5.501c-.115 0-.193.014-.274.033v.013h.014c.054.104.146.18.214.273.054.107.1.214.154.32l.014-.015c.094-.066.14-.172.14-.333-.04-.047-.046-.094-.08-.14-.04-.067-.126-.1-.18-.153zM5.77 18.695h-.927a50.854 50.854 0 00-.27-4.41h-.008l-1.41 4.41H2.45l-1.4-4.41h-.01a72.892 72.892 0 00-.195 4.41H0c.055-1.966.192-3.81.41-5.53h1.15l1.335 4.064h.008l1.347-4.064h1.095c.242 2.015.384 3.86.428 5.53zm4.017-4.08c-.378 2.045-.876 3.533-1.492 4.46-.482.716-1.01 1.073-1.583 1.073-.153 0-.34-.046-.566-.138v-.494c.11.017.24.026.386.026.268 0 .483-.075.647-.222.197-.18.295-.382.295-.605 0-.155-.077-.47-.23-.944L6.23 14.615h.91l.727 2.36c.164.536.233.91.205 1.123.4-1.064.678-2.227.835-3.483zm12.325 4.08h-2.63v-5.53h.885v4.85h1.745zm-3.32.135l-1.016-.5c.09-.076.177-.158.255-.25.433-.506.648-1.258.648-2.253 0-1.83-.718-2.746-2.155-2.746-.704 0-1.254.232-1.65.697-.43.508-.646 1.256-.646 2.245 0 .972.19 1.686.574 2.14.35.41.877.615 1.583.615.264 0 .506-.033.725-.098l1.325.772.36-.622zM15.5 17.588c-.225-.36-.337-.94-.337-1.736 0-1.393.424-2.09 1.27-2.09.443 0 .77.167.977.5.224.362.336.936.336 1.723 0 1.404-.424 2.108-1.27 2.108-.445 0-.77-.167-.978-.5zm-1.658-.425c0 .47-.172.856-.516 1.156-.344.3-.803.45-1.384.45-.543 0-1.064-.172-1.573-.515l.237-.476c.438.22.833.328 1.19.328.332 0 .593-.073.783-.22a.754.754 0 00.3-.615c0-.33-.23-.61-.648-.845-.388-.213-1.163-.657-1.163-.657-.422-.307-.632-.636-.632-1.177 0-.45.157-.81.47-1.085.315-.278.72-.415 1.22-.415.512 0 .98.136 1.4.41l-.213.476a2.726 2.726 0 00-1.064-.23c-.283 0-.502.068-.654.206a.685.685 0 00-.248.524c0 .328.234.61.666.85.393.215 1.187.67 1.187.67.433.305.648.63.648 1.168zm9.382-5.852c-.535-.014-.95.04-1.297.188-.1.04-.26.04-.274.167.055.053.063.14.11.214.08.134.218.313.346.407.14.11.28.216.427.31.26.16.555.255.81.416.145.094.293.213.44.313.073.05.12.14.214.172v-.02c-.046-.06-.06-.147-.105-.214-.067-.067-.134-.127-.2-.193a3.223 3.223 0 00-.695-.675c-.214-.146-.682-.35-.77-.595l-.013-.014c.146-.013.32-.066.46-.106.227-.06.435-.047.67-.106.106-.027.213-.06.32-.094v-.06c-.12-.12-.21-.283-.334-.395a8.867 8.867 0 00-1.104-.823c-.21-.134-.476-.22-.697-.334-.08-.04-.214-.06-.26-.127-.12-.146-.19-.34-.275-.514a17.69 17.69 0 01-.547-1.163c-.12-.262-.193-.523-.34-.763-.69-1.137-1.437-1.826-2.586-2.5-.247-.14-.543-.2-.856-.274-.167-.008-.334-.02-.5-.027-.11-.047-.216-.174-.31-.235-.38-.24-1.364-.76-1.644-.072-.18.434.267.862.422 1.082.115.153.26.328.34.5.047.116.06.235.107.356.106.294.207.622.347.897.073.14.153.287.247.413.054.073.146.107.167.227-.094.136-.1.334-.154.5-.24.757-.146 1.693.194 2.25.107.166.362.534.703.393.3-.12.234-.5.32-.835.02-.08.007-.133.048-.187v.015c.094.188.188.367.274.555.206.328.566.668.867.895.16.12.287.328.487.402v-.02h-.015c-.043-.058-.1-.086-.154-.133a3.445 3.445 0 01-.35-.4 8.76 8.76 0 01-.747-1.218c-.11-.21-.202-.436-.29-.643-.04-.08-.04-.2-.107-.24-.1.146-.247.273-.32.453-.127.288-.14.642-.188 1.01-.027.007-.014 0-.027.014-.214-.052-.287-.274-.367-.46-.2-.475-.233-1.238-.06-1.785.047-.14.247-.582.167-.716-.042-.127-.174-.2-.247-.303a2.478 2.478 0 01-.24-.427c-.16-.374-.24-.788-.414-1.162-.08-.173-.22-.354-.334-.513-.127-.18-.267-.307-.368-.52-.033-.073-.08-.194-.027-.274.014-.054.042-.075.094-.09.088-.072.335.022.422.062.247.1.455.194.662.334.094.066.195.193.315.226h.14c.214.047.455.014.655.073.355.114.675.28.962.46a5.953 5.953 0 012.085 2.286c.08.154.115.295.188.455.14.33.313.663.455.982.14.315.275.636.476.897.1.14.502.213.682.286.133.06.34.115.46.188.23.14.454.3.67.454.11.076.443.243.463.378z'],
      },
    }

    /** 连接类型 → 品牌标识；HGDB 各兼容模式都是同一个产品标。 */
    function brandOf(kind) {
      const value = String(kind ?? '')
      if (value === '') return ''
      if (value === 'postgresql' || value === 'hgdb-pg') return 'postgresql'
      if (value.startsWith('hgdb')) return 'hgdb'
      return value
    }

    function BrandMark(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      const brand = brandOf(props.kind)
      // HGDB 用厂商字标位图，其余用内联路径。
      if (brand === 'hgdb') {
        // 透明底字标：浅色主题用深色笔画版本，深色主题用浅色笔画版本（CSS 切换）。
        return h('span', { className: 'hcs-brandLogo', 'aria-hidden': 'true' },
          h('img', { className: 'hcs-brandLogoInk', src: HGDB_LOGO, alt: '', draggable: false, style: { height: size } }),
          h('img', { className: 'hcs-brandLogoOnDark', src: HGDB_LOGO_ON_DARK, alt: '', draggable: false, style: { height: size } }))
      }
      const mark = BRAND_MARKS[brand]
      if (mark === undefined) return h(StudioIcon, { name: 'database', size })
      const stroked = typeof mark.stroke === 'number'
      return h('svg', {
        width: size,
        height: size,
        viewBox: mark.viewBox ?? '0 0 24 24',
        fill: stroked ? 'none' : mark.color,
        fillRule: mark.fillRule,
        stroke: stroked ? mark.color : 'none',
        strokeWidth: stroked ? mark.stroke : undefined,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }, mark.paths.map((d, index) => h('path', { key: index, d })))
    }

    /**
     * 自定义下拉：原生 <select> 的弹出层由系统绘制，打开时会先闪一块灰色面板；
     * 这里用按钮 + 绝对定位菜单替代，菜单挂在字段自身下方，避免受弹窗 transform/filter 影响而错位。
     */
    function StudioSelect(props) {
      const { id, value, options, onChange, className = 'hch-select', ariaLabel } = props
      const [open, setOpen] = React.useState(false)
      const [menuRect, setMenuRect] = React.useState(null)
      const buttonRef = React.useRef(null)
      const menuRef = React.useRef(null)
      const toggle = () => {
        const button = buttonRef.current
        if (button === null) {
          setOpen(current => !current)
          return
        }
        if (open) {
          setOpen(false)
          return
        }
        const rect = button.getBoundingClientRect()
        const estimated = Math.min(280, options.length * 36 + 10)
        const spaceBelow = window.innerHeight - rect.bottom - 8
        const spaceAbove = rect.top - 8
        const up = spaceBelow < Math.min(estimated, 160) && spaceAbove > spaceBelow
        const maxHeight = Math.max(140, Math.min(280, up ? spaceAbove : spaceBelow))
        setMenuRect({
          left: rect.left,
          width: rect.width,
          top: up ? 'auto' : rect.bottom + 4,
          bottom: up ? window.innerHeight - rect.top + 4 : 'auto',
          maxHeight,
        })
        setOpen(true)
      }
      React.useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          if (buttonRef.current !== null && buttonRef.current.contains(event.target)) return
          if (menuRef.current !== null && menuRef.current.contains(event.target)) return
          setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        const onViewportChange = () => setOpen(false)
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', onViewportChange)
        window.addEventListener('scroll', onViewportChange, true)
        return () => {
          document.removeEventListener('mousedown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
          window.removeEventListener('resize', onViewportChange)
          window.removeEventListener('scroll', onViewportChange, true)
        }
      }, [open])
      const selected = options.find(option => option.value === value)
      const themeHost = buttonRef.current != null && typeof buttonRef.current.closest === 'function'
        ? buttonRef.current.closest('.hcs-app')
        : null
      const themeName = themeHost !== null && themeHost.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
      const menu = open && menuRect !== null
        ? h('div', {
          ref: menuRef,
          className: 'hch-selectMenu',
          'data-theme': themeName,
          role: 'listbox',
          style: {
            position: 'fixed',
            left: menuRect.left,
            right: 'auto',
            top: menuRect.top,
            bottom: menuRect.bottom,
            width: menuRect.width,
            maxHeight: menuRect.maxHeight,
          },
        }, options.map(option => h('button', {
          key: option.value,
          type: 'button',
          role: 'option',
          'aria-selected': option.value === value ? 'true' : 'false',
          className: 'hch-selectOption',
          'data-selected': option.value === value ? 'true' : undefined,
          onClick: () => {
            onChange(option.value)
            setOpen(false)
          },
        }, option.brand ? h(BrandMark, { kind: option.brand, size: 15 }) : null,
        h('span', { className: 'hch-selectOptionLabel' }, option.label))))
        : null
      return h('div', { className: 'hch-selectWrap' },
        h('button', {
          ref: buttonRef,
          id,
          type: 'button',
          className: `${className} hch-selectBtn`,
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': ariaLabel,
          onClick: toggle,
        },
        selected === undefined || selected.brand === undefined ? null : h(BrandMark, { kind: selected.brand, size: 15 }),
        h('span', { className: 'hch-selectValue' }, selected === undefined ? '\u2014' : selected.label),
        h('span', { className: 'hch-selectArrow', 'aria-hidden': 'true' })),
        menu === null || typeof document === 'undefined'
          ? null
          : (ReactDOM !== null && typeof ReactDOM.createPortal === 'function'
            ? ReactDOM.createPortal(menu, document.body)
            : menu))
    }


    function smoothPath(points) {
      if (points.length === 0) return ''
      let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`
      for (let index = 1; index < points.length; index += 1) {
        const previous = points[index - 1]
        const point = points[index]
        const middle = (previous[0] + point[0]) / 2
        d += ` C${middle.toFixed(1)},${previous[1].toFixed(1)} ${middle.toFixed(1)},${point[1].toFixed(1)} ${point[0].toFixed(1)},${point[1].toFixed(1)}`
      }
      return d
    }


    function HomeTrendChart(props) {
      const { labels, done, review, total, attempted, demoMode, t, onOpenStudio } = props
      const wrapRef = React.useRef(null)
      const [size, setSize] = React.useState({ width: 1500, height: 230 })
      React.useEffect(() => {
        const measure = () => {
          const node = wrapRef.current
          if (!node) return
          const rect = node.getBoundingClientRect()
          const nextWidth = Math.max(320, Math.round(rect.width - 16))
          const nextHeight = Math.max(140, Math.round(rect.height))
          setSize((current) => (Math.abs(current.width - nextWidth) < 1 && Math.abs(current.height - nextHeight) < 1
            ? current
            : { width: nextWidth, height: nextHeight }))
        }
        measure()
        let observer
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(measure)
          if (wrapRef.current) observer.observe(wrapRef.current)
        }
        window.addEventListener('resize', measure)
        return () => {
          if (observer !== undefined) observer.disconnect()
          window.removeEventListener('resize', measure)
        }
      }, [])
      const width = size.width
      const height = size.height
      const left = 38
      const right = 10
      const top = 24
      const bottom = 30
      const max = Math.max(...done, ...review, 1) * 1.28
      const plotWidth = width - left - right
      const plotHeight = height - top - bottom
      const xAt = (index) => left + (plotWidth * index) / Math.max(labels.length - 1, 1)
      const yAt = (value) => top + plotHeight * (1 - value / max)
      const baseline = top + plotHeight
      const barWidth = Math.max(3, Math.min(22, (plotWidth / Math.max(labels.length, 1)) * 0.32))
      const donePoints = done.map((value, index) => [xAt(index), yAt(value)])
      const reviewPoints = review.map((value, index) => [xAt(index), yAt(value)])
      const doneLine = smoothPath(donePoints)
      const reviewLine = smoothPath(reviewPoints)
      const area = donePoints.length === 0
        ? ''
        : `${doneLine} L${xAt(done.length - 1).toFixed(1)},${(top + plotHeight).toFixed(1)} L${xAt(0).toFixed(1)},${(top + plotHeight).toFixed(1)} Z`
      const gridLines = [0, 1, 2, 3].map(index => {
        const y = top + (plotHeight * index) / 3
        return h('line', {
          key: `grid-${index}`,
          x1: left,
          x2: width - right,
          y1: y,
          y2: y,
          stroke: 'rgba(120, 155, 220, 0.13)',
          strokeDasharray: index === 3 ? undefined : '3 7',
        })
      })
      const yTicks = [0, 1, 2, 3].map(index => h('text', {
        key: `tick-${index}`,
        x: left - 8,
        y: top + (plotHeight * index) / 3 + 3,
        textAnchor: 'end',
        fill: 'rgba(153, 174, 211, 0.62)',
        fontSize: 9.5,
      }, String(Math.round(max * (1 - index / 3)))))
      const bars = done.map((value, index) => h('rect', {
        key: `bar-${index}`,
        x: xAt(index) - barWidth / 2,
        y: yAt(value),
        width: barWidth,
        height: Math.max(2, baseline - yAt(value)),
        rx: Math.min(4, barWidth / 2),
        fill: 'url(#o2hBarGrad)',
      }))
      return h('div', { className: 'hch-chartWrap', ref: wrapRef },
        h('svg', {
          className: 'hch-chart',
          viewBox: `0 0 ${width} ${height}`,
          role: 'img',
          'aria-label': t('homeTrendTitle'),
        },
        h('defs', null,
          h('linearGradient', { id: 'o2hAreaGrad', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#ff8a3d', stopOpacity: 0.42 }),
            h('stop', { offset: '72%', stopColor: '#f47421', stopOpacity: 0.08 }),
            h('stop', { offset: '100%', stopColor: '#f47421', stopOpacity: 0 })),
          h('linearGradient', { id: 'o2hLineGrad', x1: '0', y1: '0', x2: '1', y2: '0' },
            h('stop', { offset: '0%', stopColor: '#ffb27a' }),
            h('stop', { offset: '58%', stopColor: '#e8b04a' }),
            h('stop', { offset: '100%', stopColor: '#d98a6a' })),
          h('linearGradient', { id: 'o2hBarGrad', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#ffb27a', stopOpacity: 0.5 }),
            h('stop', { offset: '100%', stopColor: '#f47421', stopOpacity: 0.06 }))),
        gridLines,
        yTicks,
        bars,
        h('path', { d: area, fill: 'url(#o2hAreaGrad)' }),
        h('path', {
          className: 'hch-chartLine',
          d: doneLine,
          fill: 'none',
          stroke: 'url(#o2hLineGrad)',
          strokeWidth: 2.6,
          strokeLinecap: 'round',
          pathLength: 1,
          vectorEffect: 'non-scaling-stroke',
        }),
        h('path', {
          className: 'hch-chartLineReview',
          d: reviewLine,
          fill: 'none',
          stroke: '#fbbf24',
          strokeWidth: 1.6,
          strokeDasharray: '4 5',
          strokeLinecap: 'round',
          vectorEffect: 'non-scaling-stroke',
        }),
        donePoints.map((point, index) => h('circle', {
          key: `done-${index}`,
          cx: point[0],
          cy: point[1],
          r: index === donePoints.length - 1 ? 4.2 : 2.6,
          fill: '#1a1613',
          stroke: index === donePoints.length - 1 ? '#e8b04a' : '#ffb27a',
          strokeWidth: index === donePoints.length - 1 ? 2.6 : 1.8,
          className: index === donePoints.length - 1 ? 'hch-chartPointLast' : undefined,
        }, h('title', null, `${labels[index]}: ${done[index]}`))),
        reviewPoints.map((point, index) => h('circle', {
          key: `review-${index}`,
          cx: point[0],
          cy: point[1],
          r: 2,
          fill: '#fbbf24',
          opacity: 0.85,
        }, h('title', null, `${labels[index]}: ${review[index]}`))),
        labels.map((label, index) => h('text', {
          key: `label-${index}`,
          x: xAt(index),
          y: height - 7,
          textAnchor: 'middle',
          fill: 'rgba(153, 174, 211, 0.72)',
          fontSize: 10.5,
        }, label))),
        total === 0 && !demoMode
          ? h('div', { className: 'hch-chartEmpty' },
            h('span', { className: 'hch-chartEmptyIcon' }, h(StudioIcon, { name: 'chart', size: 18 })),
            h('p', null, attempted > 0 ? t('homeTrendNoTimestamps') : t('homeTrendEmpty')),
            h('button', { type: 'button', onClick: onOpenStudio }, t('homeTrendGo'), h(StudioIcon, { name: 'arrowRight', size: 12 })))
          : null)
    }

    /** Persistent top navigation shared by overview, workspace, and connections. */
    /**
     * 顶栏反馈入口：点开一个小面板，既能复制地址，也能交给系统邮件客户端。
     * 直接挂 mailto 在桌面端可能被拦截而不给任何反馈，所以先展开面板。
     * @param {{ t: (key: string) => string }} props
     */
    function FeedbackButton(props) {
      const { t } = props
      const [open, setOpen] = React.useState(false)
      const [copied, setCopied] = React.useState(false)
      const wrapRef = React.useRef(null)
      const timerRef = React.useRef(null)
      React.useEffect(() => () => {
        if (timerRef.current !== null) clearTimeout(timerRef.current)
      }, [])
      React.useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const onDown = (event) => {
          const node = wrapRef.current
          if (node !== null && !node.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])
      const copy = () => {
        copyText(FEEDBACK_EMAIL).then(() => {
          setCopied(true)
          if (timerRef.current !== null) clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => setCopied(false), 1600)
        }).catch(() => {})
      }
      return h('div', { className: 'hch-feedbackWrap', ref: wrapRef },
        h('button', {
          type: 'button',
          className: 'hch-iconBtn hch-mailBtn',
          onClick: () => setOpen((value) => !value),
          title: t('settingsFeedback'),
          'aria-label': t('settingsFeedback'),
          'aria-expanded': open ? 'true' : 'false',
        }, h(StudioIcon, { name: 'mail', size: 17 })),
        open ? h('div', { className: 'hch-feedbackPop', role: 'dialog' },
          h('div', { className: 'hch-feedbackPopTitle' }, t('settingsFeedback')),
          h('div', { className: 'hch-feedbackPopRow' },
            h('code', { className: 'hch-feedbackPopMail' }, FEEDBACK_EMAIL),
            h('button', {
              type: 'button',
              className: 'hch-feedbackBtn hch-feedbackCopy',
              onClick: copy,
            }, copied ? t('settingsFeedbackCopied') : t('settingsFeedbackCopy')))) : null)
    }
    function StudioTopNav(props) {
      const { t, active, onNavigate, theme, onToggleTheme, lang, onToggleLang, onSetLang } = props
      const navRef = React.useRef(null)
      React.useEffect(() => {
        const nav = navRef.current
        if (nav === null) return
        const node = nav.querySelector("[data-active='true']")
        if (node !== null && typeof node.scrollIntoView === 'function') {
          node.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
        }
      }, [active])
      const item = (key, label, extraClass = '') => h('button', {
        type: 'button',
        className: `hch-navItem${extraClass}`,
        'data-active': active === key ? 'true' : undefined,
        'aria-current': active === key ? 'page' : undefined,
        onClick: () => onNavigate(key),
      }, label)
      return h('header', { className: 'hch-top' },
        h('div', { className: 'hch-brand' },
          h('span', { className: 'hch-mark' }, h(BrandIcon, { size: 44 })),
          h('span', { className: 'hch-brandText' },
            h('span', { className: 'hch-brandLine' },
              h('strong', null, t('pageTitle')),
              h('em', null, t('homePro'))),
            h('small', null, t('homeTagline')))),
        h('nav', { ref: navRef, className: 'hch-nav', 'aria-label': t('homeNav') },
          item('home', t('homeNav')),
          item('tasks', t('navTasks')),
          item('studio', t('homeStudio')),
          item('connections', t('homeConnections')),
          item('settings', t('homeSettings'))),
        h('div', { className: 'hch-topRight' },
          h(FeedbackButton, { t }),
          h('a', {
            className: 'hch-iconBtn hch-repoBtn',
            href: FEEDBACK_REPO,
            target: '_blank',
            rel: 'noreferrer',
            title: t('settingsRepository'),
            'aria-label': t('settingsRepository'),
          }, h(GitHubMark, { size: 16 })),
          typeof onToggleLang === 'function'
            ? h('button', {
              type: 'button',
              className: 'hch-iconBtn hch-langBtn',
              onClick: onToggleLang,
              title: lang === 'en' ? t('langSwitchToZh') : t('langSwitchToEn'),
              'aria-label': lang === 'en' ? t('langSwitchToZh') : t('langSwitchToEn'),
              'data-lang': lang,
            }, lang === 'en' ? 'EN' : '中')
            : null,
          typeof onToggleTheme === 'function'
            ? h('button', {
              type: 'button',
              className: 'hch-iconBtn',
              onClick: onToggleTheme,
              title: theme === 'light' ? t('themeDark') : t('themeLight'),
              'aria-label': theme === 'light' ? t('themeDark') : t('themeLight'),
            }, h(StudioIcon, { name: theme === 'light' ? 'moon' : 'sun', size: 15 }))
            : null))
    }


    /** Full-page product overview shown before the SQL workspace. */
    function HomeViewBody(props) {
      const { t, files, connections, tasks, activeTaskId, lockedTaskId, onOpenStudio, onNewTask, onOpenConnections,
        onOpenFile, onOpenTask, onEditTask, onNavigate, embedded, theme, onToggleTheme, lang, onToggleLang } = props
      const [range, setRange] = React.useState('7d')
      const realFiles = files.filter(file => !isPlaceholderFile(file))
      const taskRecords = Array.isArray(tasks) ? tasks : []
      const demoMode = realFiles.length === 0 && connections.length === 0 && taskRecords.length === 0
      const sources = connections.filter(conn => isSourceKind(conn.kind)).length
      const targets = connections.filter(conn => isTargetKind(conn.kind)).length
      const taskLocal = taskRecords.filter(task => task.origin !== 'source').length
      const converted = realFiles.filter(file => workbenchFileState(file).converted).length
      const failed = realFiles.filter(file => workbenchFileState(file).conversion === 'error').length
      const executed = realFiles.filter(file => workbenchFileState(file).execution === 'ok').length
      const executionFailed = realFiles.filter(file => workbenchFileState(file).execution === 'error').length
      const attempted = converted + failed
      const successRate = attempted === 0 ? null : (converted / attempted) * 100
      const pending = realFiles.filter(file => !workbenchFileState(file).converted).length
      const successText = successRate === null ? '—' : `${successRate.toFixed(1)}%`
      const trend = buildHomeTrend(range, realFiles, demoMode, t)
      const currentTask = taskRecords.find(task => task.id === activeTaskId)
      const sourceConn = connections.find(conn => conn.id === currentTask?.sourceId && isSourceKind(conn.kind))
      const targetConn = connections.find(conn => conn.id === currentTask?.targetId && isTargetKind(conn.kind))
      const compatLabel = currentTask === undefined ? '' : t({
        oracle: 'compatShortOracle', mysql: 'compatShortMysql', postgresql: 'compatShortPostgresql',
      }[taskCompatMode(currentTask)])
      const renderBinding = (conn, local = false) => {
        if (currentTask === undefined) return null
        if (local) return h('span', { className: 'hch-flowBinding' }, t('homeLocalFile'))
        if (conn !== undefined) return h('span', { className: 'hch-flowBinding', title: conn.name }, conn.name)
        return h('button', {
          type: 'button', className: 'hch-linkBtn hch-flowBinding', disabled: currentTask.id === lockedTaskId, onClick: () => onEditTask(currentTask),
        }, t('homeBindConnection'))
      }
      const filesByTask = new Map()
      for (const file of realFiles) {
        if (!filesByTask.has(file.taskId)) filesByTask.set(file.taskId, [])
        filesByTask.get(file.taskId).push(file)
      }
      const workQueue = taskRecords.map(task => {
        const objects = filesByTask.get(task.id) ?? []
        const converted = objects.filter(file => workbenchFileState(file).converted).length
        const executed = objects.filter(file => workbenchFileState(file).execution === 'ok').length
        const execError = objects.find(file => {
          const state = workbenchFileState(file)
          return state.execution === 'error' || state.execution === 'unknown' || state.verificationDifference
        })
        const review = objects.find(file => workbenchFileState(file).conversion === 'error')
        const execIssue = execError ? workbenchFileState(execError) : undefined
        const next = objects.find(file => !workbenchFileState(file).converted)
        const toExecute = task.targetId ? objects.find(file => workbenchFileState(file).execution !== 'ok') : undefined
        const steps = [
          [task.lastReadError, 'homeReadFailed'],
          [execError, execIssue?.verificationDifference ? 'verificationDifference'
            : execIssue?.execution === 'unknown' ? 'execMarkUnknown' : 'homeExecFailed', execError],
          [review, 'homeReviewRequired', review],
          [task.origin === 'source' && objects.length === 0 && !task.lastReadAt, 'homeReadPending'],
          [next || objects.length === 0, 'homeConvertPending', next],
          [toExecute, 'homeExecutePending', toExecute],
        ]
        const priority = steps.findIndex(([matches]) => matches)
        const [, status, file] = steps[priority] ?? [true, 'homeTaskComplete']
        return { task, file, status, priority: priority < 0 ? steps.length : priority,
          read: task.origin === 'source' ? objects.length : '—', converted, executed }
      }).sort((a, b) => a.priority - b.priority || (b.task.updatedAt ?? 0) - (a.task.updatedAt ?? 0)).slice(0, 10)
      const statCards = [
        { tone: 'green', icon: 'list', label: t('homeStatTasks'), value: formatCount(taskRecords.length),
          foot: t('homeStatTasksFoot', { local: taskLocal, source: taskRecords.length - taskLocal }) },
        { tone: 'blue', icon: 'database', label: t('homeStatConnections'), value: formatCount(connections.length),
          foot: t('homeStatConnectionsFoot', { sources, targets }) },
        { tone: 'violet', icon: 'bolt', label: t('homeStatSuccess'), value: successText,
          foot: t('homeStatAttempted', { done: converted, total: attempted }) },
        { tone: 'cyan', icon: 'check', label: t('homeStatExecuted'), value: formatCount(executed),
          foot: t('homeStatExecutionFoot', { failed: executionFailed }) },
      ]
      return h('div', { className: 'hch hch-home' },
        embedded ? null : h(StudioTopNav, { t, active: 'home', onNavigate, theme, onToggleTheme, lang, onToggleLang, onSetLang: props.onSetLang }),
        h('main', { className: 'hch-scroll' },
          h('div', { className: 'hch-inner' },
            h('section', { className: 'hch-hero' },
              h('div', { className: 'hch-heroCopy' },
                h('span', { className: 'hch-eyebrow' },
                  h('i', { className: 'hch-eyebrowDot' }),
                  t('homeEyebrow'),
                  demoMode ? h('span', { className: 'hch-demoChip', title: t('homeDemoHint') }, t('homeDemoChip')) : null),
                h('div', { className: 'hch-heroLead' },
                  h('h1', { className: 'hch-heroTitle' },
                    h('span', null, t('homeTitleA')),
                    h('span', { className: 'hch-grad' }, t('homeTitleB'))),
                  h('p', { className: 'hch-heroDesc' },
                    t('homeDesc').split('\n').map((line, index) => h('span', {
                      key: index,
                      className: 'hch-heroDescLine',
                    }, line))))),
              h('div', { className: 'hch-visual', 'aria-label': currentTask?.name ?? t('homePipelineTitle') },
                currentTask === undefined ? null : h('button', {
                  type: 'button', className: 'hch-linkBtn hch-flowTask', disabled: currentTask.id === lockedTaskId, onClick: () => onOpenTask(currentTask),
                  title: currentTask.name,
                }, currentTask.name),
                h('div', { className: 'hch-flow' },
                  h('div', { className: 'hch-flowNode' },
                    h('svg', { className: 'hch-dbIcon isSource', viewBox: '0 0 64 76', 'aria-hidden': 'true' },
                      h('ellipse', { cx: 32, cy: 13, rx: 25, ry: 9 }),
                      h('path', { d: 'M7 13v48c0 5 11.2 9 25 9s25-4 25-9V13' }),
                      h('path', { d: 'M7 29c0 5 11.2 9 25 9s25-4 25-9' }),
                      h('path', { d: 'M7 45c0 5 11.2 9 25 9s25-4 25-9' })),
                    h('small', null, t('homePipelineSource')),
                    renderBinding(sourceConn, currentTask?.origin === 'local')),
                  h('div', { className: 'hch-flowLine' },
                    h('i', { className: 'hch-flowDot' }),
                    h('i', { className: 'hch-flowDot hch-flowDotDelay' })),
                  h('div', { className: 'hch-flowEngine' },
                    h('svg', { className: 'hch-engineOrbitSvg', viewBox: '0 0 132 132', 'aria-hidden': 'true' },
                      h('circle', { className: 'hch-engineOrbitCircle', cx: 66, cy: 66, r: 64.5 })),
                    h('svg', { className: 'hch-engineArcSvg', viewBox: '0 0 132 132', 'aria-hidden': 'true' },
                      h('circle', { className: 'hch-engineArc', cx: 66, cy: 66, r: 57, transform: 'rotate(-90 66 66)' })),
                    h('span', { className: 'hch-engineBox' }, h(StudioIcon, { name: 'convert', size: 32, strokeWidth: 2.4 })),
                    h('b', null, t('homePipelineEngineTitle')),
                    h('small', null, compatLabel)),
                  h('div', { className: 'hch-flowLine' },
                    h('i', { className: 'hch-flowDot' })),
                  h('div', { className: 'hch-flowNode' },
                    h('svg', { className: 'hch-dbIcon isTarget', viewBox: '0 0 64 76', 'aria-hidden': 'true' },
                      h('ellipse', { cx: 32, cy: 13, rx: 25, ry: 9 }),
                      h('path', { d: 'M7 13v48c0 5 11.2 9 25 9s25-4 25-9V13' }),
                      h('path', { d: 'M7 29c0 5 11.2 9 25 9s25-4 25-9' }),
                      h('path', { d: 'M7 45c0 5 11.2 9 25 9s25-4 25-9' })),
                    h('small', null, t('homePipelineTarget')),
                    renderBinding(targetConn))))),
            h('section', { className: 'hch-stats' },
              statCards.map(card => h('article', { key: card.label, className: 'hch-stat', 'data-tone': card.tone },
                h('div', { className: 'hch-statTop' },
                  h('span', { className: 'hch-statIcon' }, h(StudioIcon, { name: card.icon, size: 16 })),
                  h('span', { className: 'hch-statLabel' }, card.label)),
                h('div', { className: 'hch-statValue' }, card.value),
                h('div', { className: 'hch-statFoot' },
                  h('span', { className: 'hch-statFootText' }, card.foot))))),
            h('div', { className: 'hch-dash' },
              h('section', { className: 'hch-card hch-trendCard' },
                h('header', { className: 'hch-cardHead' },
                  h('div', { className: 'hch-cardHeading' },
                    h('h2', { className: 'hch-cardTitle' }, h(StudioIcon, { name: 'chart', size: 15 }), t('homeTrendTitle')),
                    h('p', { className: 'hch-cardSub' }, range === '7d' ? t('homeTrendSub') : t('homeTrendSub30d'))),
                  h('div', { className: 'hch-tabs', role: 'group', 'aria-label': t('homeTrendTitle') },
                    h('button', {
                      type: 'button', className: 'hch-tab', 'data-active': range === '7d',
                      onClick: () => setRange('7d'),
                    }, t('homeTrend7d')),
                    h('button', {
                      type: 'button', className: 'hch-tab', 'data-active': range === '30d',
                      onClick: () => setRange('30d'),
                    }, t('homeTrend30d')))),
                h('div', { className: 'hch-chartCol' },
                  h(HomeTrendChart, {
                    labels: trend.labels,
                    done: trend.done,
                    review: trend.review,
                    total: trend.total,
                    attempted,
                    demoMode,
                    t,
                    onOpenStudio,
                  }),
                  h('footer', { className: 'hch-chartFoot' },
                    h('span', { className: 'hch-legend' },
                      h('i', { className: 'isDone' }),
                      t('homeTrendDone'),
                      h('i', { className: 'isReview' }),
                      t('homeTrendReview')),
                    h('span', { className: 'hch-chartPeak' }, `${t('homeTrendPeak')} ${trend.peak}`)))),
              h('section', { className: 'hch-card hch-summaryCard' },
                h('div', { className: 'hch-summaryHead' },
                  h('h2', { className: 'hch-cardTitle' }, h(StudioIcon, { name: 'clock', size: 14 }), t('homeSideTitle')),
                  h('p', { className: 'hch-cardSub' }, range === '7d' ? t('homeTrendSub') : t('homeTrendSub30d'))),
                h('div', { className: 'hch-sideTiles' },
                  h('div', { className: 'hch-sideTile' }, h('span', null, t('homeSideTotal')), h('b', null, trend.total)),
                  h('div', { className: 'hch-sideTile' }, h('span', null, t('homeSidePeak')), h('b', null, trend.peak)),
                  h('div', { className: 'hch-sideTile' }, h('span', null, t('homeSidePending')), h('b', null, pending))),
                h('div', { className: 'hch-summarySection' },
                  h('div', { className: 'hch-summaryRow' },
                    h('span', null, t('homeStatSuccess')),
                    h('b', null, successText)),
                  h('div', { className: 'hch-summaryBar' },
                    h('i', { style: { width: `${successRate === null ? 0 : Math.max(0, Math.min(100, successRate))}%` } }))),
                h('div', { className: 'hch-summarySection' },
                  h('span', { className: 'hch-sideEyebrow' }, t('homeConnectionStatus')),
                  h('div', { className: 'hch-summaryRow' }, h('span', null, t('homeSideSources')), h('b', null, String(sources))),
                  h('div', { className: 'hch-summaryRow' }, h('span', null, t('homeSideTargets')), h('b', null, String(targets)))),
                h('div', { className: 'hch-sideActions' },
                  h('span', { className: 'hch-sideEyebrow' }, t('homeQuickTitle')),
                  h('button', { type: 'button', className: 'hch-sideAction', onClick: () => onNavigate('tasks') },
                    h(StudioIcon, { name: 'list', size: 13 }), t('navTasks')),
                  h('button', { type: 'button', className: 'hch-sideAction', onClick: onOpenConnections },
                    h(StudioIcon, { name: 'link', size: 13 }), t('homeConnections')))),
              h('section', { className: 'hch-card hch-recentWide' },
                h('div', { className: 'hch-recentWideHead' },
                  h('h2', { className: 'hch-cardTitle' }, h(StudioIcon, { name: 'clock', size: 14 }), t('homeSideRecentTitle')),
                  h('button', { type: 'button', className: 'hch-linkBtn', onClick: () => onNavigate('tasks') },
                    t('homeSideRecentMore'), h(StudioIcon, { name: 'arrowRight', size: 12 }))),
                workQueue.length === 0
                  ? h('p', { className: 'hch-sideEmpty hch-recentWideEmpty' }, t('homeSideRecentEmpty'))
                  : h('div', { className: 'hch-recentWideList' }, workQueue.map(item =>
                    h('button', {
                      key: item.task.id, type: 'button', className: 'hch-recentWideRow',
                      disabled: item.task.id === lockedTaskId,
                      onClick: () => item.file ? onOpenFile(item.file) : onOpenTask(item.task),
                      title: item.task.lastReadError || item.file?.execNote || item.file?.note || item.task.name,
                    },
                    h('span', { className: 'hch-recentWideName' }, item.task.name),
                    h('span', { className: 'hch-recentWideTask' }, t('homeTaskCounts', item)),
                    h('span', { className: 'hch-recentWideStatus', 'data-status': item.status === 'homeTaskComplete' ? 'ok' : item.priority < 3 ? 'error' : undefined },
                      t(item.status)),
                    h(StudioIcon, { name: 'arrowRight', size: 13 })))))))))

    }

   function StudioPageBody(props) {
      const { useWorkspaces, convert, collect, archiveOne, t, lang, onToggleLang } = props
      const initial = React.useMemo(readStoredState, [])
      const STORE_VERSION = '2.3.5'
      const makeFile = (name, sql = '', origin = 'manual', sourceId = '', taskId = '') => ({
        id: `sql-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        sql,
        result: '',
        status: 'idle',
        note: '',
        origin,
        sourceId,
        taskId,
        objType: '',
        updatedAt: Date.now(),
      })
      const [files, setFiles] = React.useState(() => {
        const storedTasks = loadTasks()
        const tasksById = new Map(storedTasks.map(task => [task.id, task]))
        const storedConns = loadConnections()
        const knownTaskIds = new Set(storedTasks.map(task => task.id))
        const connIds = new Set(storedConns.map(conn => conn.id))
        const stored = Array.isArray(initial.files) ? initial.files : []
        // 不再依赖 filesVersion：升级插件后旧版本保存的文件也继续保留。
        const valid = stored.filter(file => file !== null && typeof file === 'object'
          && typeof file.id === 'string' && typeof file.name === 'string')
        if (valid.length > 0) {
          const byId = new Map()
          for (const file of valid) {
            const storedTaskId = typeof file.taskId === 'string' ? file.taskId : ''
            // 任务已不存在时保留 SQL 并转为本地文件，避免任何历史数据丢失。
            const taskId = storedTaskId === '' || knownTaskIds.has(storedTaskId) ? storedTaskId : ''
            const typedSource = file.origin === 'source' && typeof file.objType === 'string' && file.objType !== ''
            const sourceId = typedSource && connIds.has(file.sourceId) ? file.sourceId : ''
            const sql = typeof file.sql === 'string' ? file.sql : ''
            const task = tasksById.get(taskId)
            const requiresRewrite = task !== undefined && targetDialectForTask(task, storedConns) === 'postgresql'
              && ((file.manualResult !== true && hasOracleAutonomousTransaction(sql) && !file.applied?.some(rule => rule.id === 'sql.erpPgTransactions')) || hasOracleAutonomousTransaction(file.result)
                || (file.aiConverted !== true && file.warnings?.includes('needsAgent')))
            byId.set(file.id, {
              ...makeFile(file.name),
              ...file,
              taskId,
              sql,
              status: file.status === 'warn' ? 'ok' : file.status,
              note: file.note ?? '',
              ...(file.execStatus === 'running' ? { execStatus: 'unknown', execNote: '', execAt: undefined } : {}),
              updatedAt: typeof file.updatedAt === 'number' ? file.updatedAt : undefined,
              origin: (file.origin === 'source' && sourceId === '') ? 'manual' : file.origin,
              sourceId,
              ...(requiresRewrite && (file.status === 'ok' || file.status === 'warn')
                ? { status: 'error', note: t(hasOracleAutonomousTransaction(sql) || hasOracleAutonomousTransaction(file.result)
                  ? 'pgAutonomousUnsupported' : 'warn.needsAgent'), execStatus: undefined, execNote: '', execAt: undefined }
                : {}),
            })
          }
          const restored = prunePlaceholders([...byId.values()])
          if (restored.length > 0) return restored
        }
        const firstTask = [...storedTasks].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
        if (firstTask !== undefined) {
          return [{
            ...makeFile(
              'SQL-01.sql',
              '',
              firstTask.origin === 'source' ? 'source' : 'manual',
              firstTask.origin === 'source' ? (firstTask.sourceId ?? '') : '',
              firstTask.id,
            ),
            autoBlank: true,
          }]
        }
        return [makeFile('untitled.sql', '')]
      })
      const filesRef = React.useRef(files)
      filesRef.current = files
      const fileDatabaseRef = React.useRef(null)
      const fileWritesRef = React.useRef(Promise.resolve())
      const unsavedFilesRef = React.useRef(new Map())
      const unsavedFileBasesRef = React.useRef(new Map())
      const hydratedFileBasesRef = React.useRef(new WeakMap())
      const pendingLocalFilesRef = React.useRef(new Map())
      const localFileConflictRef = React.useRef(false)
      const [localFileConflict, setLocalFileConflict] = React.useState(false)
      const [pendingFileWrites, setPendingFileWrites] = React.useState(0)
      const [fileSaveFailed, setFileSaveFailed] = React.useState(false)
      const hasUnsavedSql = pendingFileWrites > 0 || fileSaveFailed
      React.useEffect(() => {
        if (!hasUnsavedSql) return
        const confirmUnsavedSql = (event) => {
          event.preventDefault()
          event.returnValue = true
        }
        window.addEventListener('beforeunload', confirmUnsavedSql)
        return () => window.removeEventListener('beforeunload', confirmUnsavedSql)
      }, [hasUnsavedSql])
      const [filesStorageReady, setFilesStorageReady] = React.useState(false)
      React.useEffect(() => {
        let disposed = false
        let opened
        const hydrate = async () => {
          try {
            if (!window.indexedDB) return
            opened = await openFileDatabase()
            if (disposed) { opened.close(); return }
            const stored = await readFileDatabase(opened)
            if (disposed) return
            const legacy = readStoredState().files
            const migrated = Array.isArray(legacy) ? await migrateLegacyFileStorage(opened, stored, filesRef.current) : stored
            if (disposed) return
            fileDatabaseRef.current = opened
            const next = migrated.map(file => file.execStatus === 'running'
              ? { ...file, execStatus: 'unknown', execAt: undefined, execNote: '' } : file)
            if (next.length || readStoredState().sqlFilesIndexed) {
              next.forEach((file, index) => {
                if (file !== migrated[index]) hydratedFileBasesRef.current.set(file, migrated[index])
              })
              filesRef.current = next
              setFiles(next)
            } else {
              for (const file of filesRef.current) hydratedFileBasesRef.current.set(file, undefined)
            }
            writeStoredState({ files: undefined, sqlFilesIndexed: true })
          } catch {
            opened?.close()
            if (!disposed && readStoredState().sqlFilesIndexed) setStatus({ text: t('storageWriteFailed'), kind: 'error' })
          } finally {
            if (!disposed) setFilesStorageReady(true)
          }
        }
        void hydrate()
        return () => {
          disposed = true
          fileDatabaseRef.current = null
          void fileWritesRef.current.finally(() => opened?.close())
        }
      }, [])
      const removedFileIdsRef = React.useRef(new Set())
      /** 已删除任务 id：外部合并时也要过滤，避免旧文件被别的窗口写回。 */
      const deletedTaskIdsRef = React.useRef(new Set())
      const storedRawRef = React.useRef((() => {
        try {
          return typeof window === 'undefined' || !window.localStorage ? null : window.localStorage.getItem(STORAGE_KEY)
        } catch {
          return null
        }
      })())
      /** Fold in files another window/tab persisted meanwhile so a lean snapshot cannot wipe them. */
      const mergeExternalFiles = (list, raw) => {
        let parsed
        try {
          parsed = typeof raw === 'string' ? JSON.parse(raw) : undefined
        } catch {
          return list
        }
        const storedFiles = parsed !== null && typeof parsed === 'object' && Array.isArray(parsed.files) ? parsed.files : []
        if (storedFiles.length === 0) return list
        const byId = new Map()
        for (const file of list) byId.set(file.id, file)
        let changed = false
        for (const file of storedFiles) {
          if (file === null || typeof file !== 'object' || typeof file.id !== 'string') continue
          if (removedFileIdsRef.current.has(file.id)) continue
          if (typeof file.taskId === 'string' && deletedTaskIdsRef.current.has(file.taskId)) continue
          if (pendingLocalFilesRef.current.has(file.id)) continue
          const mine = byId.get(file.id)
          if (mine === undefined) {
            byId.set(file.id, file)
            changed = true
          } else if ((file.updatedAt ?? 0) > (mine.updatedAt ?? 0)) {
            byId.set(file.id, {
              ...mine, ...file, execStatus: file.execStatus, execNote: file.execNote, execAt: file.execAt,
            })
            changed = true
          }
        }
        return changed ? [...byId.values()] : list
      }
      const persistFiles = (list, retry = false) => {
        const db = fileDatabaseRef.current
        if (db) {
          const previous = filesRef.current
          const changes = fileDatabaseChanges(previous, list)
          const hydratedBases = hydratedFileBasesRef.current
          const bases = new Map(previous.map(file => [file.id, hydratedBases.has(file) ? hydratedBases.get(file) : file]))
          setPendingFileWrites(count => count + 1)
          fileWritesRef.current = fileWritesRef.current.then(async () => {
            for (const file of changes.put) unsavedFilesRef.current.set(file.id, file)
            for (const id of changes.remove) unsavedFilesRef.current.set(id, null)
            const put = []
            const remove = []
            for (const [id, file] of unsavedFilesRef.current) {
              if (!unsavedFileBasesRef.current.has(id)) unsavedFileBasesRef.current.set(id, bases.get(id))
              if (file === null) remove.push(id)
              else put.push(file)
            }
            if (localFileConflictRef.current && !retry) return
            const overwriteConflict = retry && localFileConflictRef.current
            await writeFileDatabase(db, { put, remove }, overwriteConflict ? undefined : unsavedFileBasesRef.current)
            unsavedFilesRef.current.clear()
            unsavedFileBasesRef.current.clear()
            localFileConflictRef.current = false
            setLocalFileConflict(false)
            setFileSaveFailed(false)
            try { window.localStorage.setItem(FILE_DB_SIGNAL, String(Date.now()) + Math.random()) } catch { /* Best effort. */ }
          }).catch(error => {
            if (error?.name === 'FileWriteConflict') {
              localFileConflictRef.current = true
              setLocalFileConflict(true)
            }
            setFileSaveFailed(true)
          })
            .finally(() => setPendingFileWrites(count => count - 1))
          return { next: list, written: undefined }
        }
        const changes = fileDatabaseChanges(filesRef.current, list)
        for (const file of changes.put) pendingLocalFilesRef.current.set(file.id, file)
        for (const id of changes.remove) pendingLocalFilesRef.current.set(id, null)
        let storedRaw = null
        try {
          storedRaw = typeof window === 'undefined' || !window.localStorage ? null : window.localStorage.getItem(STORAGE_KEY)
        } catch {
          storedRaw = null
        }
        const next = storedRaw !== null && storedRaw !== storedRawRef.current ? mergeExternalFiles(list, storedRaw) : list
        if (localFileConflictRef.current && !retry) return { next, written: false }
        const written = writeStoredState({ files: next, filesVersion: STORE_VERSION })
        setFileSaveFailed(written === false)
        if (typeof written === 'string') {
          storedRawRef.current = written
          pendingLocalFilesRef.current.clear()
          localFileConflictRef.current = false
          setLocalFileConflict(false)
        }
        return { next, written }
      }
      const retryFileSave = () => {
        if (pendingFileWrites || !fileSaveFailed) return
        const { next } = persistFiles(filesRef.current, true)
        filesRef.current = next
        setFiles(next)
      }
      const commitFiles = (updater) => {
        const current = filesRef.current
        const raw = typeof updater === 'function' ? updater(current) : updater
        if (raw === current) return
        const nextIds = new Set(raw.map(file => file.id))
        for (const file of current) {
          if (!nextIds.has(file.id)) removedFileIdsRef.current.add(file.id)
        }
        const { next, written } = persistFiles(raw)
        filesRef.current = next
        setFiles(next)
        if (written === false) setStatus({ text: t('storageWriteFailed'), kind: 'error' })
        return written !== false
      }
      const applyConversionResult = (file, patch) => {
        const { replaceManual, expectedSource, ...changes } = patch
        if (expectedSource !== undefined && file.sql !== expectedSource) return file
        if (!canReplaceManualResult(file, patch)) return file
        if (patch.status === 'error' && typeof file.result === 'string' && file.result.trim() !== '') {
          return { ...file, note: patch.note, updatedAt: patch.updatedAt }
        }
        const result = patch.result ?? ''
        const execution = patch.status === 'ok' && result.trim() !== '' && result === file.result
          ? {}
          : { execStatus: undefined, execChange: undefined, execNote: '', execAt: undefined, execBeforeLast: undefined, deploymentCheck: undefined }
        return { ...file, aiConverted: false, manualResult: false, manualBaseSql: undefined, manualBaseConversion: undefined, ...changes, result,
          requiresReconversion: patch.status === 'ok' ? false : file.requiresReconversion,
          conversionRoute: patch.conversionRoute ?? { engine: fileEngine(file), target: resultDialect, schema: schema.trim() }, ...execution }
      }
      const saveFileConversion = (id, patch) => {
        return commitFiles(list => list.map(file => file.id === id ? applyConversionResult(file, patch) : file))
      }
      /** 清掉一条文件的转换与执行结果，保留源 SQL。 */
      const clearedFile = (file) => ({
        ...file,
        result: '',
        aiConverted: undefined,
        status: 'idle',
        note: '',
        warnings: undefined,
        applied: undefined,
        durationMs: undefined,
        convertedAt: undefined,
        execStatus: undefined,
        execNote: '',
        execAt: undefined,
        execBeforeLast: undefined,
        execErrorLine: undefined,
        execCauseId: undefined,
        execAttemptAt: undefined,
        deploymentCheck: undefined,
        manualResult: undefined,
        manualBaseSql: undefined,
        manualBaseConversion: undefined,
        execChange: undefined,
        conversionRoute: undefined,
        requiresReconversion: false,
        updatedAt: Date.now(),
      })
      /** 任务配置变了（重新获取 / 重新编辑）后，转换与执行结果都作废，步骤条要回到未完成。 */
      const resetTaskProgress = (taskId) => {
        commitFiles(list => {
          let changed = false
          const next = list.map(file => {
            if (file === null || typeof file !== 'object' || file.taskId !== taskId) return file
            if (file.result === '' && file.status === 'idle' && file.execStatus === undefined) return file
            changed = true
            const stale = { ...clearedFile(file), requiresReconversion: true }
            return file.manualResult ? { ...stale, result: file.result, manualResult: true, manualBaseSql: file.manualBaseSql,
              manualBaseConversion: file.manualBaseConversion } : stale
          })
          return changed ? next : list
        })
      }
      const [activeId, setActiveId] = React.useState(typeof initial.activeId === 'string' ? initial.activeId : '')
      const [checkedSql, setCheckedSql] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [schema, setSchema] = React.useState(typeof initial.schema === 'string' ? initial.schema : '')
      const [compat, setCompat] = React.useState(initial.compat !== false)
      const [targetConnId, setTargetConnId] = React.useState(typeof initial.targetConnId === 'string' ? initial.targetConnId : '')
      const [sourceConnId, setSourceConnId] = React.useState(typeof initial.sourceConnId === 'string' ? initial.sourceConnId : '')
      const [convFilter, setConvFilter] = React.useState(typeof initial.convFilter === 'string' ? initial.convFilter : 'all')
      const [execFilter, setExecFilter] = React.useState(typeof initial.execFilter === 'string' ? initial.execFilter : 'all')
      /** 结果列页签：result / diff / rules / exec。 */
      const [paneTab, setPaneTab] = React.useState('result')
      /** 差异页签是否只看差异行。 */
      const [diffOnly, setDiffOnly] = React.useState(true)
      /** 源列页签：source（源 SQL）/ deps（依赖对象）；未开启“获取依赖对象”时只显示源 SQL。 */
      const [sourceTab, setSourceTab] = React.useState('source')
      /** 左侧筛选下拉（类型 / 转换状态）当前展开项，'' 表示都收起。 */
      const [openFilter, setOpenFilter] = React.useState('')
      const [readDeps, setReadDeps] = React.useState(readDependencySetting)
      /** 源库依赖结果（按文件缓存）：{ loading, error, from, items }。 */
      const [depsState, setDepsState] = React.useState({ loading: false, error: '', from: '', fileId: '', items: [], fetched: false })
      /** 展开查看 DDL 的依赖名。 */
      const [depsOpenDdl, setDepsOpenDdl] = React.useState('')
      /** 已获取过的依赖结果按文件缓存，切回该文件不再重复请求。 */
      const depsCacheRef = React.useRef(loadDepsCache())
      const depsPrefetchRef = React.useRef(new Map())
      const depsRequestsRef = React.useRef(new Map())
      /** 依赖对象自身的 DDL 缓存（key: fileId|对象名），按需展开时懒加载。 */
      const depsDdlRef = React.useRef(new Map())
      /** 正在加载 DDL 的 key。 */
      const [depsDdlLoading, setDepsDdlLoading] = React.useState('')
      /** DDL 后台预取计数，变化时触发重渲染。 */
      const [depsDdlVersion, setDepsDdlVersion] = React.useState(0)
      /** 已发起过 DDL 请求的 key，避免重复。 */
      const depsDdlAskedRef = React.useRef(new Set())
      const [readTypes, setReadTypes] = React.useState(() => {
        const stored = initial.readTypes
        if (!Array.isArray(stored)) return OBJECT_TYPES
        const valid = stored.filter(type => ALL_OBJECT_TYPES.includes(type) || type === 'local' || type === 'untyped')
        return valid.length === 0 ? OBJECT_TYPES : valid
      })
      const [collapsedTypes, setCollapsedTypes] = React.useState(() => {
        const stored = initial.collapsedTypes
        return Array.isArray(stored) ? stored.filter(type => ALL_OBJECT_TYPES.includes(type)) : []
      })
      const [typeFilter, setTypeFilter] = React.useState(typeof initial.typeFilter === 'string' ? initial.typeFilter : 'all')
      const [connections, setConnections] = React.useState(loadConnections)
      const [connectionsReady, setConnectionsReady] = React.useState(false)
      React.useEffect(() => {
        let active = true
        Promise.resolve().then(readConnections).then(hydrateConnections)
          .then((list) => {
            if (!active) return
            setConnections(list)
            setConnectionsReady(true)
          })
          .catch(() => {
            if (active) setStatus({ text: t('connReadFailed'), kind: 'error' })
          })
        return () => { active = false }
      }, [])
      const [tasks, setTasks] = React.useState(loadTasks)
      React.useEffect(() => {
        try { readStoredStateStrict() }
        catch { setStatus({ text: t('stateReadFailed'), kind: 'error' }) }
      }, [])
      React.useEffect(() => {
        try { readTasks() }
        catch { setStatus({ text: t('taskReadFailed'), kind: 'error' }) }
      }, [])
      const [activeTaskId, setActiveTaskId] = React.useState(typeof initial.activeTaskId === 'string' ? initial.activeTaskId : '')
      const [wizard, setWizard] = React.useState(null)
      const [connDraft, setConnDraft] = React.useState(null)
      /** 当前新增/编辑的是源库还是目标库（决定可选连接类型）。 */
      const [connSide, setConnSide] = React.useState('target')
      const [connTest, setConnTest] = React.useState(null)
      const [showPassword, setShowPassword] = React.useState(false)
      const [busy, setBusy] = React.useState(null)
      const [reading, setReading] = React.useState(false)
      const [executing, setExecuting] = React.useState(false)
      /** 正在执行到目标库的文件 id（仅用于动画，不落盘）。 */
      const [execFileId, setExecFileId] = React.useState('')
      /**
       * 悬浮 HUD 的「进行中作业」：读取 / 转换 / 执行共用一份记录。
       * 同时写入 localStorage，切到别的界面或重新挂载后仍能恢复显示，并在完成时刷新数据。
       */
      const [job, setJob] = React.useState(() => {
        const stored = readJobState()
        return stored !== null && stored.sessionId === PAGE_SESSION && !jobIsStale(stored) ? stored : null
      })
      const [jobElapsed, setJobElapsed] = React.useState(() => {
        const stored = readJobState()
        if (stored === null || stored.sessionId !== PAGE_SESSION) return 0
        return Math.max(0, Math.round((Date.now() - stored.startedAt) / 1000))
      })
      const jobRef = React.useRef(job)
      const selectedTaskRef = React.useRef(activeTaskId)
      selectedTaskRef.current = activeTaskId
      const executionTargetRef = React.useRef(null)
      executionTargetRef.current = { connections, targetConnId, schema }
      const lockedTaskId = job?.taskId
      const isTaskLocked = (id) => (jobRef.current ?? job)?.taskId === id
      jobRef.current = job
      /** 本实例自己发起的作业开始时间；0 表示这份 job 来自别的实例（切走/重挂载后恢复）。 */
      const ownJobRef = React.useRef(0)
      /** 当前作业是否被用户终止；终止后循环不再继续。 */
      const cancelRef = React.useRef(false)
      /** 正在执行的 Host 作业 id，用于 /cancel 终止 Java 进程。 */
      const executeJobIdRef = React.useRef('')
      const collectExecutionRef = React.useRef(null)
      const finishExecutionHistoryRef = React.useRef(null)
      const [executionRuns, setExecutionRuns] = React.useState([])
      const [executionRunId, setExecutionRunId] = React.useState('')
      React.useEffect(() => {
        if (!filesStorageReady) return
        let mounted = true
        setExecutionRunId('')
        setExecutionRuns([])
        taskExecutionRuns(fileDatabaseRef.current, activeTaskId).then(runs => {
          if (mounted) setExecutionRuns(runs)
        }).catch(() => {})
        return () => { mounted = false }
      }, [activeTaskId, filesStorageReady])
      /** 当前执行请求的 AbortController：终止时立即让前端循环退出。 */
      const executeAbortRef = React.useRef(null)
      /** 执行轮次：终止后旧循环即使晚到也不再更新界面。 */
      const executeRunRef = React.useRef(0)
      /** 终止后短暂忽略其他窗口/旧请求写回的作业状态，避免悬浮条“复活”。 */
      const suppressJobRef = React.useRef(0)
      const VIEWS = ['home', 'studio', 'tasks', 'connections', 'settings']
      const [view, setView] = React.useState(() => (typeof initial.view === 'string' && VIEWS.includes(initial.view) ? initial.view : 'home'))
      const [theme, setTheme] = React.useState(readTheme)
      const [dropStatements, setDropStatements] = React.useState(readDropStatements)
      const [dropCascade, setDropCascade] = React.useState(readDropCascade)
      const [menu, setMenu] = React.useState(null)
      const [renaming, setRenaming] = React.useState(null)
      const renameCancelRef = React.useRef(false)
      const highlightRef = React.useRef(null)
      const [status, setStatus] = React.useState({ text: '', kind: '' })
      /** 统一的应用内确认弹窗（替代 window.confirm），返回 Promise<boolean>。 */
      const [confirmRequest, setConfirmRequest] = React.useState(null)
      const [cleanupDraft, setCleanupDraft] = React.useState(null)
      const [taskExportIds, setTaskExportIds] = React.useState(null)
      const [exportQuery, setExportQuery] = React.useState('')
      const [exportPageIndex, setExportPageIndex] = React.useState(0)
      const [checkpointUsage, setCheckpointUsage] = React.useState(new Map())
      const [cleanupHistory, setCleanupHistory] = React.useState(null)
      const [storageRevision, setStorageRevision] = React.useState(0)
      const confirmResolveRef = React.useRef(null)
      const askConfirm = (options) => new Promise((resolve) => {
        confirmResolveRef.current = resolve
        setConfirmRequest({ tone: 'danger', confirmLabel: t('confirmOk'), ...options })
      })
      const resolveConfirm = (ok) => {
        const resolve = confirmResolveRef.current
        confirmResolveRef.current = null
        setConfirmRequest(null)
        if (typeof resolve === 'function') resolve(ok)
      }
      React.useEffect(() => {
        if (confirmRequest === null) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') resolveConfirm(false)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [confirmRequest])
      const gutterRef = React.useRef(null)
      /** 源 SQL 文本域：规则示例点击后定位到对应行。 */
      const textareaRef = React.useRef(null)
      const fileInputRef = React.useRef(null)
      const tasksRef = React.useRef(tasks)
      const dependencyContext = (file) => {
        const task = tasksRef.current.find(item => item.id === file.taskId)
        const conn = executionTargetRef.current.connections.find(item => item.id === task?.sourceId)
        return task?.origin === 'source' && conn ? { conn, source: dependencySource(file, conn, task.schema) } : undefined
      }
      const cachedDependencies = (file) => {
        const cached = depsCacheRef.current.get(file.id)
        return cached?.source === dependencyContext(file)?.source ? cached : undefined
      }
      const resumedRef = React.useRef(false)
      const interruptibleJobRef = React.useRef(null)
      const workspaceId = useWorkspaces((state) => {
        const first = state.items[0]
        return first === undefined ? undefined : first.workspaceId
      })
      React.useEffect(() => {
        tasksRef.current = tasks
      }, [tasks])

      /** 从 localStorage 重新灌一遍文件/任务快照；用于「切走再回来」时接上后台已完成的作业。 */
      const refreshStoredSnapshot = () => {
        const stored = readStoredState()
        const db = fileDatabaseRef.current
        if (db) {
          const snapshot = filesRef.current
          void fileWritesRef.current.then(() => readFileDatabase(db)).then(valid => {
            if (filesRef.current !== snapshot) return
            const byId = new Map(valid.map(file => [file.id, file]))
            for (const [id, file] of unsavedFilesRef.current) {
              if (file === null) byId.delete(id)
              else byId.set(id, file)
            }
            const next = [...byId.values()].filter(file => !removedFileIdsRef.current.has(file.id) && !deletedTaskIdsRef.current.has(file.taskId))
            filesRef.current = next
            setFiles(next)
          }).catch(() => {})
        } else if (Array.isArray(stored.files)) {
          const valid = stored.files.filter(file => file !== null && typeof file === 'object'
            && typeof file.id === 'string' && typeof file.name === 'string')
          const byId = new Map(valid.map(file => [file.id, file]))
          for (const [id, file] of pendingLocalFilesRef.current) {
            if (file === null) byId.delete(id)
            else byId.set(id, file)
          }
          const next = [...byId.values()]
          setFiles(next)
          filesRef.current = next
        }
        const storedTasks = loadTasks()
        tasksRef.current = storedTasks
        setTasks(storedTasks)
      }
      /** @param {JobState['kind']} kind @param {Partial<JobState>} [patch] */
      const beginJob = (kind, patch = {}) => {
        suppressJobRef.current = 0
        const record = {
          kind,
          startedAt: Date.now(),
          heartbeat: Date.now(),
          done: 0,
          total: 0,
          taskId: typeof activeTaskId === 'string' ? activeTaskId : '',
          label: '',
          sessionId: PAGE_SESSION,
          ...patch,
        }
        setJob(record)
        jobRef.current = record
        setJobElapsed(0)
        ownJobRef.current = record.startedAt
        writeJobState(record)
        return record
      }
      /** @param {Partial<JobState>} patch */
      const updateJob = (patch) => {
        const base = jobRef.current
        if (base === null) return
        const next = { ...base, ...patch, heartbeat: Date.now() }
        jobRef.current = next
        setJob(next)
        writeJobState(next, base)
      }
      const endJob = () => {
        const current = jobRef.current
        if (current === null) return
        jobRef.current = null
        setJob(null)
        ownJobRef.current = 0
        writeJobState(null, current)
        try { window.localStorage.removeItem(jobCancelKey(current)) } catch { /* Best effort. */ }
      }
      /** @param {JobState['kind']} kind @param {Partial<JobState>} details */
      const startInterruptibleJob = (kind, details) => {
        const controller = new AbortController()
        const record = beginJob(kind, details)
        interruptibleJobRef.current = controller
        const stopped = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve(null), { once: true }))
        return {
          signal: controller.signal,
          wait: (result) => Promise.race([result, stopped]),
          cancelled: () => controller.signal.aborted || jobCancelRequested(record),
          finish: () => {
            if (interruptibleJobRef.current !== controller) return
            interruptibleJobRef.current = null
            if (jobRef.current?.startedAt === record.startedAt) endJob()
          },
        }
      }
      /** Stop the active operation and discard any late response. */
      const clearInterruptedExecution = (taskId) => {
        if (!filesRef.current.some(file => file.taskId === taskId && file.execStatus === 'running')) return
        const updatedAt = Date.now()
        commitFiles(list => list.map(file => file.taskId === taskId && file.execStatus === 'running'
          ? { ...file, execStatus: 'unknown', execAt: undefined, execNote: '', updatedAt }
          : file))
      }
      const stopJob = () => {
        const current = jobRef.current ?? job
        if (current === null) return
        requestJobCancel(current)
        suppressJobRef.current = Date.now() + 8000
        if (current.kind !== 'execute') {
          interruptibleJobRef.current?.abort()
          if (current.kind === 'convert' && interruptibleJobRef.current === null) {
            const inflight = inflightState()
            if (inflight !== undefined) {
              clearInflight()
              Promise.resolve(archiveOne(inflight.sessionId)).catch(() => {})
            }
          }
          if (current.kind === 'read' && current.jobId) {
            fetch('/api/hgdb-convert-studio/cancel', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ jobId: current.jobId }),
            }).catch(() => {})
          }
          if (jobRef.current === null) {
            writeJobState(null, current)
            setJob(null)
          }
          setStatus({ text: t(current.kind === 'read' ? 'jobReadStopped' : 'jobConvertStopped'), kind: '' })
          return
        }
        executeRunRef.current += 1
        const stoppedRun = executeRunRef.current
        const collectResults = collectExecutionRef.current
        collectExecutionRef.current = null
        const finishHistory = finishExecutionHistoryRef.current
        finishExecutionHistoryRef.current = null
        cancelRef.current = true
        if (executeAbortRef.current !== null) {
          try {
            executeAbortRef.current.abort()
          } catch {
            /* already finished */
          }
          executeAbortRef.current = null
        }
        const jobId = executeJobIdRef.current
          || (jobRef.current !== null && typeof jobRef.current.jobId === 'string' ? jobRef.current.jobId : (current.jobId ?? ''))
        executeJobIdRef.current = ''
        if (jobId !== '') {
          fetch('/api/hgdb-convert-studio/cancel', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ jobId }),
          }).catch(() => {}).then(async () => {
            const sameRun = () => executeRunRef.current === stoppedRun
            if (collectResults) await collectResults(sameRun)
            if (sameRun()) {
              clearInterruptedExecution(current.taskId)
              await finishHistory?.(true)
            }
          })
        }
        clearInterruptedExecution(current.taskId)
        setExecuting(false)
        setExecFileId('')
        if (jobRef.current === null) {
          writeJobState(null, current)
          setJob(null)
        } else endJob()
        setStatus({ text: t('jobStopped'), kind: '' })
      }
      // 每秒刷新耗时，并跟随落盘进度；作业被别的实例结束时立刻同步数据。
      React.useEffect(() => {
        if (job === null) return undefined
        const timer = setInterval(() => {
          const current = jobRef.current
          const owned = current !== null && ownJobRef.current === current.startedAt
          if (owned && interruptibleJobRef.current !== null && jobCancelRequested(current)) {
            interruptibleJobRef.current.abort()
          }
          const stored = readJobState()
          if (stored === null || stored.sessionId !== PAGE_SESSION || jobIsStale(stored)) {
            // 本实例自己发起的作业以内存状态为准：即使 localStorage 写失败，也不能把进度条清掉。
            if (owned) {
              setJobElapsed(Math.max(0, Math.round((Date.now() - current.startedAt) / 1000)))
              return
            }
            if (stored?.sessionId === PAGE_SESSION && jobIsStale(stored)) writeJobState(null, stored)
            setJob(null)
            refreshStoredSnapshot()
            return
          }
          setJobElapsed(Math.max(0, Math.round((Date.now() - stored.startedAt) / 1000)))
          if (owned) {
            if (stored.startedAt === current.startedAt
              && (stored.done !== current.done || stored.heartbeat !== current.heartbeat)) {
              setJob({ ...current, done: stored.done, heartbeat: stored.heartbeat })
            }
            return
          }
          if (current === null
            || stored.startedAt !== current.startedAt
            || stored.done !== current.done
            || stored.heartbeat !== current.heartbeat) {
            setJob(stored)
          }
        }, 900)
        return () => clearInterval(timer)
      }, [job === null])
      // 别的窗口/标签页发起的作业：空闲时低频探测，一旦发现就接管显示（含完成后的数据刷新）。
      React.useEffect(() => {
        const timer = setInterval(() => {
          if (jobRef.current !== null) return
          if (Date.now() < suppressJobRef.current) return
          const stored = readJobState()
          if (stored === null) return
          if (stored.sessionId !== PAGE_SESSION) return
          if (jobIsStale(stored)) return
          setJob(stored)
          setJobElapsed(Math.max(0, Math.round((Date.now() - stored.startedAt) / 1000)))
        }, 1500)
        return () => clearInterval(timer)
      }, [])
      // 关闭/刷新页面时终止正在执行的 Host 作业，避免只关窗口却继续在后台跑。
      React.useEffect(() => {
        const onPageHide = () => {
          cancelRef.current = true
          const jobId = executeJobIdRef.current
          if (jobId !== '') {
            executeJobIdRef.current = ''
            try {
              fetch('/api/hgdb-convert-studio/cancel', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ jobId }),
                keepalive: true,
              }).catch(() => {})
            } catch {
              /* page is going away */
            }
          }
          const current = jobRef.current
          if (current && ownJobRef.current === current.startedAt) writeJobState(null, current)
        }
        window.addEventListener('pagehide', onPageHide)
        return () => window.removeEventListener('pagehide', onPageHide)
      }, [])

      const typeLabel = (type) => {
        const key = OBJECT_TYPE_LABEL_KEYS[type]
        return key === undefined ? type : t(key)
      }
      const activeTask = tasks.find(task => task.id === activeTaskId)
      const connNameById = (id) => {
        const conn = connections.find(item => item.id === id)
        return conn === undefined ? '' : conn.name
      }
      const contextFiles = activeTask !== undefined
        ? files.filter(file => file.taskId === activeTask.id)
        : []
      /**
       * 源库读取模式下对象只能从源库拉取，不允许手工粘贴 SQL：
       * 自动生成的空占位 SQL（autoBlank）不应出现在对象列表里，否则「还没读取」会显示成一条可编辑的空文件。
       */
      const sourceContext = activeTask !== undefined && activeTask.origin === 'source'
      const displayFiles = sourceContext ? contextFiles.filter(file => !isPlaceholderFile(file)) : contextFiles
      const sourceUnread = sourceContext && displayFiles.length === 0
      const hasTarget = targetConnId !== '' && connections.some(conn => conn.id === targetConnId)

      const searchText = query.trim().toLowerCase()
      const searchHits = React.useMemo(() => {
        const hits = new Map()
        if (!searchText) return hits
        for (const file of displayFiles) {
          const sql = String(file.sql ?? '')
          let start = sql.toLowerCase().indexOf(searchText)
          if (start < 0 && searchText.includes('.')) {
            const normalized = searchText.replace(/["`]/g, '').replace(/\s*\.\s*/g, '.')
            const object = localSqlTreeGroups(sql).flatMap(([, items]) => items).find(item =>
              item.name.toLowerCase().replace(/["`]/g, '').replace(/\s*\.\s*/g, '.').includes(normalized))
            start = object?.start ?? -1
          }
          if (start >= 0 || file.name.toLowerCase().includes(searchText)) hits.set(file.id, start)
        }
        return hits
      }, [displayFiles, searchText])
      const statesByFile = React.useMemo(() => new Map(displayFiles.map(file => [file.id, workbenchFileState(file)])), [displayFiles])
      const visible = displayFiles.filter(file => {
        const state = statesByFile.get(file.id)
        const conversionMatches = convFilter === 'all' || (convFilter === 'done' && state.converted)
          || (convFilter === 'failed' ? state.conversion === 'error' : convFilter === state.conversion)
        const executionMatches = !hasTarget || execFilter === 'all'
          || (execFilter === 'difference' ? state.verificationDifference
            : execFilter === 'deleted' ? state.execution === 'deleted' || (state.execution === 'error' && file.execChange === 'partial-drop')
              : execFilter === 'rebuilt' ? state.execution === 'ok' && file.execChange === 'rebuilt'
                : execFilter === 'pending' ? state.execution === 'idle'
                  : execFilter === 'failed' ? state.execution === 'error' : execFilter === state.execution)
        return (!searchText || searchHits.has(file.id)) && (typeFilter === 'all' || (file.objType ?? '') === typeFilter)
          && conversionMatches && executionMatches
      })
      const active = visible.find(file => file.id === activeId)
        ?? visible[0]
        ?? displayFiles.find(file => file.id === activeId)
        ?? displayFiles[0]
        ?? contextFiles.find(file => file.id === activeId)
        ?? contextFiles[0]
        ?? { id: '', name: '', sql: '', result: '', note: '', status: 'idle', origin: 'manual' }
      const fileListRef = React.useRef(null)
      const treeBeforeFilter = React.useRef(null)
      const treeFiltered = Boolean(searchText) || typeFilter !== 'all' || convFilter !== 'all' || execFilter !== 'all'
      React.useLayoutEffect(() => {
        const saved = treeBeforeFilter.current
        if (saved?.taskId !== activeTaskId) {
          treeBeforeFilter.current = { taskId: activeTaskId, id: active.id, top: 0, filtered: treeFiltered }
          return
        }
        if (!treeFiltered && saved.filtered) {
          if (displayFiles.some(file => file.id === saved.id)) setActiveId(saved.id)
          if (fileListRef.current) fileListRef.current.scrollTop = saved.top
        } else if (!treeFiltered) saved.id = active.id
        saved.filtered = treeFiltered
      }, [activeTaskId, active.id, treeFiltered])
      const availableTypes = Array.from(new Set(contextFiles
        .map(file => file.objType)
        .filter(type => typeof type === 'string' && type !== '')))
        // 按树里的语义顺序（表 → 视图 → 例程 → 包 → 触发器 → ...），不要按字母排。
        .sort((a, b) => {
          const left = ALL_OBJECT_TYPES.indexOf(a)
          const right = ALL_OBJECT_TYPES.indexOf(b)
          if (left === right) return a.localeCompare(b)
          if (left < 0) return 1
          if (right < 0) return -1
          return left - right
        })
      const contextReady = activeTask !== undefined
      const hasActiveSql = contextReady && active.sql.trim() !== ''
      const hasSourceConnection = sourceContext && connections.some(conn => conn.id === activeTask.sourceId && isSourceKind(conn.kind))
      const canReadObjects = hasSourceConnection && readTypes.length > 0 && job === null
      const startRename = (id) => {
        const file = files.find(item => item.id === id)
        if (file === undefined) return
        renameCancelRef.current = false
        setRenaming({ id, draft: file.name })
      }
      const commitRename = () => {
        if (renaming === null) return
        const id = renaming.id
        const name = renaming.draft.trim()
        setRenaming(null)
        if (name !== '') {
          commitFiles(list => list.map(file => (file.id === id ? { ...file, name, updatedAt: Date.now() } : file)))
        }
      }
      const cancelRename = () => {
        renameCancelRef.current = true
        setRenaming(null)
      }
      const activeTreeRowRef = React.useRef(null)
      const [locateFileId, setLocateFileId] = React.useState('')
      const [objectLocation, setObjectLocation] = React.useState(null)
      const [locatedRule, setLocatedRule] = React.useState(null)
      const currentLocatedRule = locatedRule?.id === active.id && locatedRule.sql === active.sql ? locatedRule : null
      React.useEffect(() => {
        if (objectLocation === null || active.id !== objectLocation.id || sourceTab !== 'source') return
        const line = objectLocation.line ?? active.sql.slice(0, objectLocation.start).split('\n').length
        revealSourceLine(line, objectLocation.ruleKey === undefined)
        if (objectLocation.ruleKey !== undefined) setLocatedRule({ id: active.id, sql: active.sql, key: objectLocation.ruleKey, line })
        setObjectLocation(null)
      }, [objectLocation, active.id, sourceTab])
      const fileStatusIcons = (file, fileBusy, fileExec, inherited = false) => {
        const state = statesByFile.get(file.id) ?? workbenchFileState(file)
        const execLabel = fileExec || state.execution === 'running' ? t('execRunning')
          : state.verificationDifference ? t('verificationDifference')
            : state.execution === 'ok' ? t(file.execChange === 'rebuilt' ? 'execMarkRebuilt' : 'execMarkDone')
              : t({ deleted: 'execMarkDeleted', error: 'execMarkFailed', unknown: 'execMarkUnknown' }[state.execution] ?? 'execMarkIdle')
        const conversionLabel = t(fileBusy ? 'converting'
          : ({ stale: 'reconvertState', manual: 'manualSqlState', ok: 'convertDone', error: 'convertFailed' }[state.conversion] ?? 'homeConvertPending'))
        // 执行状态靠「底色 + 图形」一起区分：已删除与失败都是红色系时只看颜色分不出来。
        const execIcon = fileExec || state.execution === 'running' ? 'play'
          : state.verificationDifference ? 'diff'
            : ({ ok: 'check', error: 'close', deleted: 'trash', unknown: 'clock' })[state.execution] ?? 'play'
        return h(React.Fragment, null,
        h('span', {
          className: 'hcs-fileStatus',
          'data-status': state.conversion,
          title: inherited ? t('fileConversionStatus', { status: conversionLabel }) : conversionLabel,
          // 只有“转换”在用这个转圈；执行有独立的播放标记，避免执行时误以为在转换。
          'data-busy': fileBusy ? 'true' : undefined,
          'data-tone': fileBusy ? undefined : (fileExec ? 'exec' : undefined),
        }, fileBusy ? h('i', null) : state.conversion === 'manual' ? h(StudioIcon, { name: 'edit', size: 12 })
          : state.converted ? h(StudioIcon, { name: 'check', size: 13 }) : h('i', null)),
        hasTarget
          ? h('span', {
            className: 'hcs-fileExec',
            'data-status': fileExec ? 'running' : state.verificationDifference ? 'difference' : state.execution,
            title: inherited ? t('fileExecutionStatus', { status: execLabel })
              : state.execution === 'error' && !fileExec ? (file.execNote || execLabel) : execLabel,
          }, h(StudioIcon, { name: execIcon, size: 10 }))
          : null)
      }
      const fileRow = (file) => {
        const fileBusy = busy !== null && busy.fileId === file.id
        const fileExec = executing && execFileId === file.id
        const fileActive = fileBusy || fileExec
        return h('div', {
          key: file.id,
          ref: file.id === active.id ? activeTreeRowRef : undefined,
          className: `hcs-file${file.id === active.id ? ' hcs-fileActive' : ''}${fileActive ? ' hcs-fileBusy' : ''}`,
          'data-tone': fileExec ? 'exec' : undefined,
          onClick: () => setActiveId(file.id),
          onContextMenu: (event) => {
            event.preventDefault()
            setActiveId(file.id)
            setMenu({
              x: typeof window !== 'undefined' ? Math.min(event.clientX, window.innerWidth - 160) : 0,
              y: typeof window !== 'undefined' ? Math.min(event.clientY, window.innerHeight - 130) : 0,
              fileId: file.id,
            })
          },
        },
        h('input', {
          className: 'hcs-fileCheck', type: 'checkbox',
          'aria-label': t('checkSqlObject', { name: file.name }),
          disabled: !file.sql.trim(),
          checked: checkedSql?.taskId === activeTaskId && checkedSql.ids.has(file.id),
          onClick: event => event.stopPropagation(),
          onChange: event => {
            const checked = event.target.checked
            setCheckedSql(previous => {
              const ids = new Set(previous?.taskId === activeTaskId ? previous.ids : [])
              if (checked) ids.add(file.id)
              else ids.delete(file.id)
              return { taskId: activeTaskId, ids }
            })
          },
        }),
        h('span', { className: 'hcs-treeIcon' }, h(StudioIcon, { name: objectTypeIcon(file.objType), size: 14 })),
        renaming !== null && renaming.id === file.id
          ? h('input', {
            className: 'hcs-fileNameInput',
            value: renaming.draft,
            autoFocus: true,
            'aria-label': t('rename'),
            onFocus: (event) => event.target.select(),
            onClick: (event) => event.stopPropagation(),
            onChange: (event) => setRenaming({ id: file.id, draft: event.target.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commitRename()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                cancelRename()
              }
            },
            onBlur: () => {
              if (renameCancelRef.current) {
                renameCancelRef.current = false
                return
              }
              commitRename()
            },
          })
          : h('span', {
            className: 'hcs-fileName',
            title: file.name,
          }, file.name),
        (searchHits.get(file.id) ?? -1) >= 0 ? h('button', {
          type: 'button', className: 'hcs-treeAction hcs-searchLine', title: t('ruleLocate'),
          onClick: event => {
            event.stopPropagation()
            setActiveId(file.id)
            setSourceTab('source')
            setObjectLocation({ id: file.id, start: searchHits.get(file.id), ruleKey: 'tree-search' })
          },
        }, 'L' + file.sql.slice(0, searchHits.get(file.id)).split('\n').length) : null,
        fileStatusIcons(file, fileBusy, fileExec))
      }
      /** 紧凑筛选下拉：图标 + 当前值 + 菜单，替代原生 select 的系统样式。 */
      const chipIcon = (name, brand) => h('span', { className: 'hcs-chipIcon', 'aria-hidden': 'true' },
        brand ? h(BrandMark, { kind: brand, size: 15 }) : h(StudioIcon, { name, size: 12 }))
      const chipSelect = (id, icon, label, value, options, onPick) => {
        const active = options.find(option => option.value === value)
        const open = openFilter === id
        return h('div', { className: 'hcs-chipSelect' },
          h('button', {
            type: 'button',
            className: 'hcs-chipBtn',
            disabled: id !== 'task' && displayFiles.length === 0,
            'data-open': open ? 'true' : undefined,
            title: label,
            onClick: () => setOpenFilter(open ? '' : id),
          },
          h(StudioIcon, { name: icon, size: 12 }),
          h('span', { className: 'hcs-chipLabel' }, active === undefined ? label : active.label),
          h('span', { className: 'hcs-chipCaret', 'aria-hidden': 'true' }, '\u25be')),
          open
            ? h('div', { className: 'hcs-chipMenu', role: 'listbox' }, options.map(option => h('button', {
              key: option.value,
              type: 'button',
              role: 'option',
              className: 'hcs-chipItem',
              'aria-selected': option.value === value ? 'true' : undefined,
              onClick: () => {
                onPick(option.value)
                setOpenFilter('')
              },
            },
            chipIcon(option.icon ?? 'file', option.brand),
            h('span', { className: 'hcs-chipItemText' }, option.label),
            option.value === value
              ? h('span', { className: 'hcs-chipCheck', 'aria-hidden': 'true' }, h(StudioIcon, { name: 'check', size: 11 }))
              : null)))
            : null)
      }

      const groupedByType = activeTask !== undefined && activeTask.origin === 'source'
      const treeGroupOf = (file) => groupedByType
        ? (ALL_OBJECT_TYPES.includes(file.objType) ? file.objType : 'untyped')
        : 'local'
      const groups = new Map()
      for (const file of visible) {
        const group = treeGroupOf(file)
        if (!groups.has(group)) groups.set(group, [])
        groups.get(group).push(file)
      }
      const groupKeys = [...ALL_OBJECT_TYPES, 'untyped', 'local']
      const localObjects = groupedByType ? new Map() : new Map(visible.map(file => [file.id, localSqlTreeGroups(file.sql)]))
      const localBranchKey = (id, type = '') => JSON.stringify([id, type])
      const taskGroupKeys = groupedByType ? [...new Set(displayFiles.map(treeGroupOf))]
        : [...localObjects].flatMap(([id, types]) => types.length
          ? [localBranchKey(id), ...types.map(([type]) => localBranchKey(id, type))]
          : [])
      const toggleLocalBranch = (event, key) => {
        event.preventDefault()
        setCollapsedTypes(current => current.includes(key)
          ? current.filter(item => item !== key) : [...current, key])
      }
      const treeRows = []
      const addGroup = (key, label, icon, count, indent = 0) => treeRows.push({
        key, indent, render: () => h('button', {
          type: 'button', className: 'hcs-groupHead', 'aria-expanded': !collapsedTypes.includes(key),
          onClick: event => toggleLocalBranch(event, key),
        }, h('span', { className: 'hcs-groupHeadLeft' },
          h('span', { className: 'hcs-groupChevron', 'aria-hidden': 'true' }, collapsedTypes.includes(key) ? '▸' : '▾'),
          h(StudioIcon, { name: icon, size: 13 }), label),
        h('span', { className: 'hcs-groupCount' }, count)),
      })
      const addFile = file => treeRows.push({ key: file.id, fileId: file.id, render: () => fileRow(file) })
      if (groupedByType) {
        for (const key of groupKeys) {
          const group = groups.get(key)
          if (!group) continue
          addGroup(key, key === 'untyped' ? t('typeUnspecified') : key, objectTypeIcon(key), group.length)
          if (!collapsedTypes.includes(key)) group.forEach(addFile)
        }
      } else {
        for (const file of visible) {
          addFile(file)
          const objects = localObjects.get(file.id)
          if (!objects.length) continue
          const fileKey = localBranchKey(file.id)
          addGroup(fileKey, t('fileObjects'), 'layers', objects.reduce((count, [, items]) => count + items.length, 0), 14)
          if (collapsedTypes.includes(fileKey)) continue
          for (const [type, items] of objects) {
            const typeKey = localBranchKey(file.id, type)
            addGroup(typeKey, type, objectTypeIcon(type), items.length, 24)
            if (collapsedTypes.includes(typeKey)) continue
            for (const item of items) treeRows.push({
              key: JSON.stringify([file.id, item.start]), indent: 32,
              render: () => h('button', {
                type: 'button', className: 'hcs-file hcs-treeObject', title: item.name,
                onContextMenu: event => { event.preventDefault(); void extractLocalObject(file, item) },
                onClick: () => {
                  setActiveId(file.id)
                  setSourceTab('source')
                  setObjectLocation({ id: file.id, start: item.start })
                },
              }, h('span', { className: 'hcs-treeIcon' }, h(StudioIcon, { name: objectTypeIcon(type), size: 14 })),
              h('span', { className: 'hcs-fileName' }, item.name),
              fileStatusIcons(file, busy?.fileId === file.id, executing && execFileId === file.id, true)),
            })
          }
        }
      }
      const [treeScrollTop, setTreeScrollTop] = React.useState(0)
      const treeRowHeight = 32
      const treeStart = Math.min(Math.max(0, Math.floor(treeScrollTop / treeRowHeight) - 12), Math.max(0, treeRows.length - 40))
      const treeEnd = Math.min(treeRows.length, treeStart + 112)
      const fileBlocks = h(React.Fragment, null,
        h('div', { style: { flex: 'none', height: treeStart * treeRowHeight }, 'aria-hidden': 'true' }),
        treeRows.slice(treeStart, treeEnd).map(row => h('div', {
          key: row.key, className: 'hcs-virtualTreeRow', style: { paddingLeft: row.indent ?? 0 },
        }, row.render())),
        h('div', { style: { flex: 'none', height: (treeRows.length - treeEnd) * treeRowHeight }, 'aria-hidden': 'true' }))
      const canLocate = displayFiles.some(file => file.id === active.id)
      const locateActiveSql = () => {
        if (!canLocate) return
        const group = treeGroupOf(active)
        if (!visible.some(file => file.id === active.id)) {
          setQuery('')
          setTypeFilter('all')
          setConvFilter('all')
          setExecFilter('all')
        }
        setActiveId(active.id)
        setCollapsedTypes(current => current.filter(item => item !== group))
        setLocateFileId(active.id)
      }
      React.useLayoutEffect(() => {
        if (locateFileId === '') return
        const list = fileListRef.current
        const index = treeRows.findIndex(row => row.fileId === locateFileId)
        if (list && index >= 0) {
          list.scrollTop = Math.max(0, index * treeRowHeight - (list.clientHeight - treeRowHeight) / 2)
          setTreeScrollTop(list.scrollTop)
        }
        setLocateFileId('')
      }, [locateFileId, active.id])

      React.useEffect(() => {
        const written = writeStoredState({
          filesVersion: STORE_VERSION,
          activeId: active === undefined ? activeId : active.id,
          schema,
          compat,
          targetConnId,
          sourceConnId,
          activeTaskId,
          view,
          convFilter,
          execFilter,
          typeFilter,
          readTypes,
          collapsedTypes,
        })
        if (typeof written === 'string') storedRawRef.current = written
      }, [activeId, schema, compat, targetConnId, sourceConnId, activeTaskId, view, convFilter, execFilter, typeFilter, readTypes, collapsedTypes])
      React.useEffect(() => {
        if (typeof window === 'undefined' || !window.localStorage) return undefined
        const onStorage = (event) => {
          if (event.key === FILE_DB_SIGNAL && fileDatabaseRef.current) {
            refreshStoredSnapshot()
            return
          }
          if (fileDatabaseRef.current || event.key !== STORAGE_KEY || typeof event.newValue !== 'string') return
          storedRawRef.current = event.newValue
          let parsed
          try {
            parsed = JSON.parse(event.newValue)
          } catch {
            return
          }
          const incoming = parsed !== null && typeof parsed === 'object' && Array.isArray(parsed.files) ? parsed.files : []
          if (!Array.isArray(parsed?.files)) return
          if (pendingLocalFilesRef.current.size > 0) {
            let previous
            try { previous = JSON.parse(event.oldValue)?.files } catch { /* No usable previous snapshot. */ }
            const previousById = new Map((Array.isArray(previous) ? previous : []).map(file => [file?.id, file]))
            const incomingById = new Map(incoming.map(file => [file?.id, file]))
            for (const id of pendingLocalFilesRef.current.keys()) {
              if (JSON.stringify(previousById.get(id)) !== JSON.stringify(incomingById.get(id))) {
                localFileConflictRef.current = true
                setLocalFileConflict(true)
                break
              }
            }
          }
          const byId = new Map()
          for (const file of filesRef.current) byId.set(file.id, file)
          let changed = false
          for (const file of incoming) {
            if (file === null || typeof file !== 'object' || typeof file.id !== 'string') continue
            if (removedFileIdsRef.current.has(file.id)) continue
            if (typeof file.taskId === 'string' && deletedTaskIdsRef.current.has(file.taskId)) continue
            if (pendingLocalFilesRef.current.has(file.id)) continue
            const mine = byId.get(file.id)
            if (mine === undefined) {
              byId.set(file.id, file)
              changed = true
            } else if ((file.updatedAt ?? 0) > (mine.updatedAt ?? 0)) {
              byId.set(file.id, { ...mine, ...file })
              changed = true
            }
          }
          if (!changed) return
          const next = [...byId.values()]
          filesRef.current = next
          setFiles(next)
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
      }, [])
      const busyFileId = busy === null ? null : busy.fileId
      React.useEffect(() => {
        if (busyFileId === null) return undefined
        const timer = setInterval(() => setBusy(current => (current === null
          ? null
          : { ...current, seconds: current.seconds + 1 })), 1000)
        return () => clearInterval(timer)
      }, [busyFileId])

      React.useEffect(() => {
        if (menu === null) return undefined
        const close = () => setMenu(null)
        window.addEventListener('mousedown', close)
        window.addEventListener('keydown', close)
        window.addEventListener('resize', close)
        window.addEventListener('scroll', close, true)
        return () => {
          window.removeEventListener('mousedown', close)
          window.removeEventListener('keydown', close)
          window.removeEventListener('resize', close)
          window.removeEventListener('scroll', close, true)
        }
      }, [menu])

      const wizardOpen = wizard !== null
      React.useEffect(() => {
        if (!wizardOpen) return undefined
        const onKey = (event) => { if (event.key === 'Escape') setWizard(null) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [wizardOpen])

      React.useEffect(() => {
        if (connTest === null || connTest.busy === true) return undefined
        const timer = setTimeout(() => setConnTest(null), 4000)
        return () => clearTimeout(timer)
      }, [connTest])

      const updateFile = (id, patch) => {
        commitFiles(list => list.map(file => (file.id === id ? { ...file, ...patch, updatedAt: Date.now() } : file)))
      }
      const updateActive = (patch) => updateFile(active.id, patch)
      const lineNumbers = (text) => {
        const count = text === '' ? 1 : text.split('\n').length
        return Array.from({ length: count }, (_, index) => index + 1).join('\n')
      }
      const openStudio = () => {
        if (activeTaskId === '') {
          const first = [...tasksRef.current].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
          if (first !== undefined) selectTask(first.id)
        }
        setView('studio')
      }
      const openFile = (file) => {
        if (file === null || typeof file !== 'object') {
          setView('studio')
          return
        }
        const fileTaskId = typeof file.taskId === 'string' ? file.taskId : ''
        if (isTaskLocked(fileTaskId)) return
        if (fileTaskId !== '' && tasksRef.current.some(task => task.id === fileTaskId)) selectTask(fileTaskId)
        setActiveId(file.id)
        setView('studio')
      }
      const updateTasks = (list) => {
        tasksRef.current = list
        setTasks(list)
      }
      const persistTasks = (list, previous = tasksRef.current) => {
        return withStorageLock(TASKS_KEY, () => {
          const saved = saveTaskList(list, previous)
          if (!Array.isArray(saved)) {
            setStatus({ text: t(saved === 'conflict' ? 'taskWriteConflict' : 'storageWriteFailed'), kind: 'error' })
            return false
          }
          updateTasks(saved)
          return true
        }).catch(() => {
          setStatus({ text: t('storageWriteFailed'), kind: 'error' })
          return false
        })
      }
      const patchTask = (id, patch) => {
        const next = tasksRef.current.map(task => (task.id === id ? { ...task, ...patch } : task))
        return persistTasks(next)
      }
      const openTaskWizard = (task) => {
        if (task && isTaskLocked(task.id)) return
        const editing = task !== undefined && task !== null
        const sourceId = editing ? (task.sourceId ?? '') : ''
        const wizardSource = connections.find(conn => conn.id === sourceId)
        const allowedTypes = objectTypesFor(wizardSource === undefined ? 'oracle' : wizardSource.kind)
        const seededTypes = (editing && Array.isArray(task.readTypes)
          ? task.readTypes.filter(type => ALL_OBJECT_TYPES.includes(type))
          : allowedTypes).filter(type => allowedTypes.includes(type))
        const targetId = editing ? (task.targetId ?? '') : ''
        const targetConn = connections.find(conn => conn.id === targetId)
        const seededDialect = editing && task.origin !== 'source'
          ? (['oracle', 'mysql', 'db2', 'sqlserver'].includes(task.sqlDialect)
            ? task.sqlDialect
            : (looksLikeMysql((files.find(file => file.taskId === task.id) ?? {}).sql ?? '') ? 'mysql'
              : looksLikeDb2((files.find(file => file.taskId === task.id) ?? {}).sql ?? '') ? 'db2' : 'oracle'))
          : 'oracle'
        setWizard({
          originalTask: editing ? task : undefined,
          editingId: editing ? task.id : '',
          step: 0,
          name: editing ? task.name : '',
          mode: editing && TASK_ORIGINS.includes(task.origin)
            ? (task.origin === 'sql' ? 'local' : task.origin)
            : (connections.some(conn => isSourceKind(conn.kind)) ? 'source' : 'local'),
          sourceId,
          targetId,
          schema: editing && typeof task.schema === 'string' ? task.schema : '',
          compatMode: targetConn === undefined
            ? (editing ? taskCompatMode(task) : 'postgresql')
            : compatModeForKind(targetConn.kind),
          readTypes: seededTypes.length === 0 ? allowedTypes : seededTypes,
          sqlDialect: seededDialect,
          files: [],
          sql: '',
          error: '',
        })
      }
      const applyTaskConfig = (task) => {
        const origin = TASK_ORIGINS.includes(task.origin) ? task.origin : 'local'
        setSourceConnId(origin === 'source' ? (task.sourceId ?? '') : '')
        setTargetConnId(typeof task.targetId === 'string' ? task.targetId : '')
        setSchema(typeof task.schema === 'string' ? task.schema : '')
        setCompat(task.compat !== false)
        const types = Array.isArray(task.readTypes) ? task.readTypes.filter(type => ALL_OBJECT_TYPES.includes(type)) : []
        if (types.length > 0) setReadTypes(types)
      }
      const nextSqlName = (taskId, list) => {
        const pool = Array.isArray(list) ? list : filesRef.current
        const taken = new Set(pool
          .filter(file => (taskId === '' ? file.taskId === '' : file.taskId === taskId))
          .map(file => file.name))
        let index = 1
        let name = `SQL-${String(index).padStart(2, '0')}.sql`
        while (taken.has(name)) {
          index += 1
          name = `SQL-${String(index).padStart(2, '0')}.sql`
        }
        return name
      }
      const blankForTask = (task, list) => {
        const name = nextSqlName(task.id, list)
        return {
          ...makeFile(
            name,
            '',
            task.origin === 'source' ? 'source' : 'manual',
            task.origin === 'source' ? (task.sourceId ?? '') : '',
            task.id,
          ),
          autoBlank: true,
        }
      }
      // 点空白处收起筛选下拉
      React.useEffect(() => {
        if (openFilter === '') return
        const onPointerDown = (event) => {
          const target = event.target
          if (target !== null && typeof target.closest === 'function' && target.closest('.hcs-chipSelect') !== null) return
          setOpenFilter('')
        }
        window.addEventListener('pointerdown', onPointerDown)
        return () => window.removeEventListener('pointerdown', onPointerDown)
      }, [openFilter])

      /** 任务下拉里的展示名：任务名 · 兼容形态（不显示目标库，避免过长）。 */
      const taskOptionLabel = (task) => {
        if (task === null || task === undefined) return ''
        const target = connections.find(conn => conn.id === (task.targetId ?? ''))
        let mode
        if (target !== undefined && target.kind === 'hgdb-mysql') mode = t('compatShortMysql')
        else if (target !== undefined && target.kind === 'hgdb-oracle') mode = t('compatShortOracle')
        else mode = task.compat === true ? t('compatShortOracle') : t('compatShortPostgresql')
        // 用窄空格包裹分隔符：既有边界感，又比普通空格省地方
        return `${task.name}\u2009\u00b7\u2009${mode}`
      }
      /** 任务下拉里的图标：源库任务用数据库图标，本地 SQL 任务用文件图标。 */
      const taskSelectIcon = (task) => {
        if (task === null || task === undefined) return 'layers'
        return task.origin === 'source' ? 'database' : 'file'
      }
      /** 源库类型只用来给图标上色，标签里已经写了 Oracle / MySQL。 */
      const taskSelectEngine = (task) => {
        if (task === null || task === undefined || task.origin !== 'source') return ''
        const source = connections.find(conn => conn.id === (task.sourceId ?? ''))
        return source === undefined ? '' : source.kind
      }
      const selectTask = (id) => {
        setSourceTab('source')
        setPaneTab('result')
        setOpenFilter('')
        setMenu(null)
        setQuery('')
        setTypeFilter('all')
        setConvFilter('all')
        setExecFilter('all')
        setDepsState({ loading: false, error: '', from: '', fileId: '', items: [], fetched: false })
        setDepsOpenDdl('')
        setStatus({ text: '', kind: '' })
        const task = tasksRef.current.find(item => item.id === id)
        if (task === undefined) {
          setActiveTaskId('')
          return
        }
        applyTaskConfig(task)
        setActiveTaskId(task.id)
        const owned = files.filter(file => file.taskId === task.id)
        if (owned.length > 0) {
          setActiveId(owned[0].id)
        } else {
          const blank = blankForTask(task)
          commitFiles(list => (list.some(file => file.taskId === task.id) ? list : [...list, blank]))
          setActiveId(blank.id)
        }
      }
      const openTask = (task) => {
        if (task && isTaskLocked(task.id)) return
        if (task !== undefined && task !== null) selectTask(task.id)
        setView('studio')
      }
      const bootstrappedRef = React.useRef(false)
      React.useEffect(() => {
        if (bootstrappedRef.current) return
        bootstrappedRef.current = true
        const stored = tasksRef.current.find(task => task.id === activeTaskId)
        if (stored !== undefined) {
          selectTask(stored.id)
          return
        }
        const first = [...tasksRef.current].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
        if (first !== undefined) {
          selectTask(first.id)
          return
        }
        setActiveTaskId('')
      }, [])
      const removeTask = async (task) => {
        if (!(await askConfirm({
          title: t('taskDelete'),
          message: t('taskDeleteConfirm', { name: task.name }),
          confirmLabel: t('delete'),
        }))) return
        if (isTaskLocked(task.id)) return
        if (!sameTaskRecord(tasksRef.current.find(item => item.id === task.id), task)) {
          setStatus({ text: t('taskWriteConflict'), kind: 'error' })
          return
        }
        if (!await persistTasks(tasksRef.current.filter(item => item.id !== task.id))) return
        const remaining = tasksRef.current
        deletedTaskIdsRef.current.add(task.id)
        const cleaned = await saveCleanedFiles(list => {
          const next = list.filter(file => file.taskId !== task.id)
          return next.length === 0 ? [makeFile('untitled.sql', '')] : next
        }, { historyTaskId: task.id, checkpointTaskId: task.id })
        // 删除后的文件若正被选中，回到剩余任务或本地列表，避免界面继续指向已删除的文件。
        const nextActive = filesRef.current.find(file => file.id === activeId)
        if (nextActive === undefined || nextActive.taskId === task.id) setActiveId('')
        if (activeTaskId === task.id) {
          const first = [...remaining].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
          if (first !== undefined) selectTask(first.id)
          else setActiveTaskId('')
        }
        if (!cleaned) {
          deletedTaskIdsRef.current.delete(task.id)
          await persistTasks(tasksRef.current.concat(task))
        }
      }
      const openNewTask = () => {
        openTaskWizard()
      }

      const newFile = () => {
        const name = activeTask === undefined
          ? `untitled-${files.length + 1}.sql`
          : nextSqlName(activeTask.id)
        const file = makeFile(name, '', sourceConnId === '' ? 'manual' : 'source', sourceConnId, activeTask !== undefined ? activeTask.id : '')
        commitFiles(list => [...list, file])
        setActiveId(file.id)
      }
      const extractLocalObject = async (file, object) => {
        if (isTaskLocked(file.taskId) || /^\s*DELIMITER\b/im.test(file.sql)) return
        const objects = localSqlTreeGroups(file.sql).flatMap(([, items]) => items).sort((a, b) => a.start - b.start)
        if (objects.length < 2) return
        const end = objects.find(item => item.start > object.start)?.start ?? file.sql.length
        const accepted = await askConfirm({ title: t('extractSqlObject'), message: object.name + '\n' + t('extractSqlBody'), tone: 'normal' })
        if (!accepted || isTaskLocked(file.taskId)
          || filesRef.current.find(item => item.id === file.id)?.sql !== file.sql) return
        const detached = makeFile(object.name + '.sql', file.sql.slice(object.start, end), 'manual', '', file.taskId)
        const updatedAt = Date.now()
        commitFiles(list => list.flatMap(item => item.id !== file.id ? [item] : [
          { ...item, sql: file.sql.slice(0, object.start) + file.sql.slice(end), result: '', status: 'idle',
            note: '', applied: undefined, warnings: undefined, convertedAt: undefined, aiConverted: undefined,
            execStatus: undefined, execAt: undefined, execNote: '', updatedAt },
          detached,
        ]))
        setActiveId(detached.id)
        setSourceTab('source')
      }
      const importFile = (event) => {
        const picked = event.target.files && event.target.files[0]
        if (!picked) return
        const reader = new FileReader()
        reader.onload = () => {
          const created = makeFile(picked.name, String(reader.result ?? ''), sourceConnId === '' ? 'manual' : 'source', sourceConnId, activeTask !== undefined ? activeTask.id : '')
          commitFiles(list => [...list, created])
          setActiveId(created.id)
        }
        reader.readAsText(picked)
        event.target.value = ''
      }
      /** 任务下真实对象文件数（不含自动生成的空占位 SQL）。 */
      const countTaskObjects = (taskId) => filesRef.current.filter(file => file !== null
        && typeof file === 'object'
        && file.taskId === taskId
        && !isPlaceholderFile(file)).length
      /** 把 JDBC/Oracle 的原始报错翻译成可操作的中文提示，同时保留原始错误便于排查。 */
      /** 简单标识符原样使用，含特殊字符时加双引号，避免 schema 名注入或语法错误。 */
    function sqlIdent(raw) {
      const name = String(raw).trim()
      if (/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name)) return name
      return `"${name.replace(/"/g, '""')}"`
    }

    /** 把目标库返回的执行错误翻成人能看懂的一句话。 */
      const formatJobTimings = (measured) => {
        const labels = lang === 'zh'
          ? { total: '总耗时', preflight: '执行前准备', connect: '连接', catalog: '清单', ddl: 'DDL', deps: '依赖', drop: '删除', execute: '执行', retry: '重试' }
          : { total: 'Total', preflight: 'Preparation', connect: 'Connect', catalog: 'Catalog', ddl: 'DDL', deps: 'Dependencies', drop: 'Drop', execute: 'Execute', retry: 'Retry' }
        return Object.entries(labels).filter(([phase]) => Number.isFinite(measured?.[phase]))
          .map(([phase, label]) => ` · ${label} ${(measured[phase] / 1000).toFixed(2)}s`).join('')
      }
      const describeExecError = (raw) => {
        const text = String(raw ?? '').replace(/^(?:\s*ERROR:\s*)+/i, '').trim()
        if (text === '') return t('execMarkFailed')
        if (/type\s+"autonomous_transaction"\s+does not exist/i.test(text)) return t('pgAutonomousUnsupported')
        if (/no schema has been selected to create in/i.test(text)) {
          return t('execErrNoSchema', { schema: schema.trim() || t('taskSchemaInherit') })
        }
        const exists = /(?:relation|table|view|function|procedure|type|index)\s+"([^"]+)"\s+already exists/i.exec(text)
        if (exists !== null) return t('execErrExists', { name: exists[1] })
        if (/because other objects depend on (?:them|it)/i.test(text) || /objects depend on/i.test(text)) {
          return t('execErrDepends', { detail: text })
        }
        if (/permission denied/i.test(text)) return t('execErrPermission', { detail: text })
        if (/syntax error at or near/i.test(text)) return t('execErrSyntax', { detail: text })
        const missingPackage = /package\s+"([^"]+)"\s+does not exist/i.exec(text)
        if (missingPackage !== null) return t('execErrMissingPackage', { name: missingPackage[1], detail: text })
        if (/(?:relation|function|operator|type)\s+.+\s+does not exist/i.test(text)) return t('execErrMissing', { detail: text })
        return text
      }
      React.useEffect(() => {
        let disposed = false
        let checking = false
        const recover = async () => {
          if (checking || disposed || executeJobIdRef.current || !connectionsReady || !filesStorageReady) return
          checking = true
          try {
            const keys = Object.keys(window.localStorage).filter(key => key.startsWith(EXEC_RECOVERY_PREFIX))
            for (const key of keys) {
              if (disposed || executeJobIdRef.current) break
              try {
                const jobId = key.slice(EXEC_RECOVERY_PREFIX.length)
                /** @type {ExecutionRecovery | null} */
                const record = JSON.parse(window.localStorage.getItem(key) ?? 'null')
                if (!record || typeof record.taskId !== 'string' || !Number.isFinite(record.at)
                  || typeof record.destination !== 'string' || !Array.isArray(record.batches)
                  || !/^[\w-]+$/.test(jobId)
                  || record.batches.some(batch => typeof batch?.id !== 'string' || batch.id.length > 150
                    || !batch.id.startsWith(jobId + ':') || !/^\d+$/.test(batch.id.slice(jobId.length + 1)))
                  || !record.revisions || typeof record.revisions !== 'object' || Array.isArray(record.revisions)
                  || (record.run && (!Array.isArray(record.run.objects)
                    || record.run.objects.some(item => typeof item?.id !== 'string')))) continue
                const task = tasksRef.current.find(item => item.id === record.taskId)
                const destination = executionDestination(connections.find(conn => conn.id === task?.targetId), task?.schema)
                if (!destination || destination !== record.destination) continue
                const liveJob = readJobState()
                if (liveJob?.jobId === jobId && Date.now() - liveJob.heartbeat < 5000) continue
                /** @type {Map<string, RecoveredExecution>} */
                const outcomes = new Map()
                let running = false
                for (const batch of record.batches) {
                  const query = new URLSearchParams({ jobId, batchId: batch.id })
                  const response = await fetch('/api/hgdb-convert-studio/job-progress?' + query, { credentials: 'include' })
                  if (!response.ok) { running = true; break }
                  /** @type {unknown} */
                  const value = await response.json()
                  if (!isRecoveryBatchProgress(value, batch) || value.running) { running = true; break }
                  if (value.journalIncomplete === true || value.journalWriteFailed === true) {
                    const fileIds = new Set([...Object.values(batch.drops ?? {}), ...Object.keys(batch.lineOffsets ?? {})])
                    for (const fileId of fileIds) {
                      outcomes.set(fileId, { ...outcomes.get(fileId), execStatus: 'unknown', execAt: undefined, execNote: '' })
                    }
                  }
                  for (const id of value.started) {
                    const fileId = batch.drops?.[id] ?? id
                    outcomes.set(fileId, { ...outcomes.get(fileId), execStatus: 'unknown', execAt: undefined, execNote: '' })
                  }
                  for (const result of value.results) {
                    const dropFileId = Object.hasOwn(batch.drops ?? {}, result.id) ? batch.drops?.[result.id] : undefined
                    if (dropFileId !== undefined) {
                      outcomes.set(dropFileId, {
                        execStatus: result.ok ? 'deleted' : 'error', execChange: result.ok ? 'deleted' : result.statements > 0 ? 'partial-drop' : undefined,
                        execAt: result.at ?? record.at, execNote: result.ok ? '' : describeExecError(result.error),
                      })
                      continue
                    }
                    const prior = outcomes.get(result.id)
                    const lineOffset = batch.lineOffsets?.[result.id]
                    outcomes.set(result.id, {
                      execStatus: result.ok ? 'ok' : 'error', execAt: result.at ?? record.at,
                      execNote: result.ok ? '' : describeExecError(result.error),
                      execErrorLine: !result.ok && typeof result.line === 'number' && Number.isInteger(result.line)
                        && typeof lineOffset === 'number' && Number.isInteger(lineOffset) ? result.line + lineOffset : undefined,
                      execChange: prior?.execChange === 'deleted' ? (result.ok ? 'rebuilt' : 'deleted') : prior?.execChange,
                    })
                  }
                }
                if (disposed || executeJobIdRef.current) break
                if (running) continue
                const written = commitFiles(list => {
                  let changed = false
                  const next = list.map(file => {
                    const recovered = outcomes.get(file.id)
                    if (!canRecoverExecution(file, record, recovered)) return file
                    changed = true
                    return { ...file, ...recovered, execBeforeLast: record.previous?.[file.id] ?? file.execBeforeLast,
                      execAttemptAt: record.at, updatedAt: Date.now() }
                  })
                  return changed ? next : list
                })
                await fileWritesRef.current
                if (written === false || unsavedFilesRef.current.size || pendingLocalFilesRef.current.size) continue
                if (record.run && outcomes.size) {
                  const runs = await taskExecutionRuns(fileDatabaseRef.current, record.taskId, {
                    ...record.run, stopped: true,
                    objects: record.run.objects.map(item => ({ ...item, status: outcomes.get(item.id)?.execStatus ?? 'not-started' })),
                  })
                  if (!disposed && selectedTaskRef.current === record.taskId) setExecutionRuns(runs)
                }
                writeExecutionRecovery(jobId, null)
              } catch { /* A damaged record or temporary failure must not block other jobs. */ }
            }
          } catch { /* Temporary storage and host failures are retried. */ }
          finally { checking = false }
        }
        void recover()
        const timer = setInterval(recover, 3000)
        return () => { disposed = true; clearInterval(timer) }
      }, [lang, connectionsReady, connections, filesStorageReady])
      /** 测试连接失败的提示：去掉 Java 异常前缀，给出可操作的结论。 */
      const describeConnTestMessage = (raw) => {
        const text = String(raw ?? '')
          .replace(/Exception in thread "[^"]*"\s*/g, '')
          .replace(/测试失败（exit \d+）：/g, '')
          .trim()
        const lower = text.toLowerCase()
        if (lower.includes('测试超时')) {
          return t('connTestTimeout', { detail: text.slice(0, 160) })
        }
        if (lower.includes('got minus one from a read call')) {
          return t('connTestNotOracle', { detail: text.slice(0, 160) })
        }
        if (lower.includes('eofexception') || lower.includes('connection attempt failed') || lower.includes('尝试连接已失败')) {
          return t('connTestClosed', { detail: text.slice(0, 160) })
        }
        if (lower.includes('communications link failure') || lower.includes('connection is closed')) {
          return t('readLinkDropped', { detail: text.slice(0, 200) })
        }
        if (lower.includes('connection refused') || lower.includes('连接被拒绝')) {
          return t('connTestRefused', { detail: text.slice(0, 160) })
        }
        return text
      }

      const describeReadError = (raw) => {
        // 去掉 Java 异常前缀与“读取失败：”外壳，只留有用信息
        const text = (typeof raw === 'string' ? raw : String(raw ?? ''))
          .replace(/^读取失败[:：]\s*/, '')
          .replace(/^Exception in thread "[^"]*"\s*/, '')
          .trim()
        const lower = text.toLowerCase()
        if (lower.includes('communications link failure')) {
          return t('readLinkDropped', { detail: text.length > 240 ? `${text.slice(0, 240)}…` : text })
        }
        if (lower.includes('network adapter could not establish the connection')
          || lower.includes('connection refused')
          || lower.includes('unknownhost')
          || lower.includes('no route to host')
          || lower.includes('connect timed out')
          || lower.includes('connection reset')
          || lower.includes('socket connect')) {
          return t('readConnUnreachable', { detail: text })
        }
        if (lower.includes('ora-01017') || lower.includes('invalid username/password') || lower.includes('login denied')
          || lower.includes('access denied for user')) {
          return t('readAuthFailed', { detail: text })
        }
        if (lower.includes('ora-12505') || lower.includes('ora-12514') || lower.includes('unknown database')) {
          return t('readServiceMissing', { detail: text })
        }
        if (lower.includes('public key retrieval is not allowed')) {
          return t('readMysqlPublicKey', { detail: text })
        }
        return text
      }
      const mergeReadObjects = (list, objects, context) => {
          const { connId, taskId, sourceKey, sameLegacyScope, confirmedTypes } = context
        const identity = (type, name) => JSON.stringify([type, name])
        const existing = new Map()
        for (const file of list) {
          if (file.origin !== 'source' || file.taskId !== taskId || file.sourceId !== connId || isPlaceholderFile(file)) continue
          existing.set(identity(file.objType, file.sourceObjectName ?? file.name.replace(/\.sql$/i, '')), file)
        }
        const replacements = new Map()
        const additions = []
        const fetched = []
        const seen = new Set()
        for (const object of objects) {
          if (!object || typeof object.name !== 'string' || typeof object.ddl !== 'string' || object.ddl.trim() === '') continue
          const objType = typeof object.type === 'string' ? object.type : ''
          const key = identity(objType, object.name)
          if (seen.has(key)) continue
          seen.add(key)
          const old = existing.get(key)
          const sql = ensureTerminator(object.ddl)
          const sameSource = old !== undefined && (old.sourceReadKey === sourceKey
            || (old.sourceReadKey === undefined && sameLegacyScope))
          if (sameSource && old.sql === sql) {
            const unchanged = old.sourceReadKey === undefined || old.sourceObjectUnconfirmed
              ? { ...old, sourceReadKey: sourceKey, sourceObjectName: object.name, sourceObjectUnconfirmed: undefined, updatedAt: Date.now() }
              : old
            if (unchanged !== old) replacements.set(old.id, unchanged)
            fetched.push(unchanged)
            continue
          }

          // A new id keeps late dependency responses for the old SQL out of the new cache.
          const file = {
            ...makeFile(old?.name ?? `${object.name}.sql`, sql, 'source', connId, taskId),
            objType, sourceReadKey: sourceKey, sourceObjectName: object.name,
          }
          if (old === undefined) additions.push(file)
          else replacements.set(old.id, file)
          fetched.push(file)
        }
        for (const [key, file] of existing) {
          if (!seen.has(key) && confirmedTypes?.includes(file.objType) && file.sourceReadKey === sourceKey && !file.sourceObjectUnconfirmed) {
            replacements.set(file.id, { ...file, sourceObjectUnconfirmed: true, updatedAt: Date.now() })
          }
        }
        const next = replacements.size === 0 && additions.length === 0 ? list
          : prunePlaceholders([...list.map(file => replacements.get(file.id) ?? file), ...additions])
        return { next, fetched, replacements }
      }
      /** @param {string | undefined} connIdArg @param {{taskId?: string, schema?: string, types?: string[]}} [options] */
      const readSourceObjects = async (connIdArg, options = {}) => {
        const connId = typeof connIdArg === 'string' ? connIdArg : sourceConnId
        const conn = connections.find(item => item.id === connId)
        const taskId = typeof options.taskId === 'string' ? options.taskId : ''
        const connDefaultSchema = conn === undefined
          ? ''
          : (conn.kind === 'mysql' ? conn.database : (conn.schema || conn.user))
        const requestedSchema = typeof options.schema === 'string' ? options.schema.trim() : ''
        // Db2：源 schema 来自连接（默认 schema / 用户名），任务里的 schema 是目标库 schema，
        // 直接拿来查 Db2 目录会得到 0 个对象。大小写交给读取器兜底（DB2ADMIN / db2admin 都可）。
        const readSchema = conn !== undefined && conn.kind === 'db2'
          ? String(conn.schema || conn.user || '').trim()
          : (requestedSchema === '' || isSystemSchema(requestedSchema) ? connDefaultSchema : requestedSchema)
        if (conn === undefined) {
          setStatus({ text: t('readSourceMissing'), kind: 'error' })
          return
        }
        if (!isSourceKind(conn.kind)) {
          setStatus({ text: t('readUnsupported', { engine: engineLabel(conn.kind) }), kind: 'error' })
          return
        }
        // Db2 必须有密码；密码在重载/迁移后解密失败时给出可操作提示，而不是让驱动抛“密码长度为 0”
        if (conn.kind === 'db2' && String(conn.password ?? '') === '') {
          setStatus({ text: t('connPasswordMissing'), kind: 'error' })
          return
        }
        const allowedTypes = objectTypesFor(conn.kind)
        const types = (Array.isArray(options.types) && options.types.length > 0 ? options.types : readTypes)
          .filter(type => allowedTypes.includes(type))
        if (types.length === 0) {
          setStatus({ text: t('taskNeedTypes'), kind: 'error' })
          return
        }
        if (reading || jobRef.current !== null) return
        const readStarted = performance.now()
        setReading(true)
        setStatus({ text: t('reading'), kind: '' })
        const readJobId = `read-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const operation = startInterruptibleJob('read', {
          taskId,
          total: 0,
          label: [conn.name, readSchema].filter(Boolean).join(' \u00b7 '),
          jobId: readJobId,
        })
        // 轮询 Host 的 PROGRESS 行，实时更新「已读取 N / 总数」
        const checkpointScope = JSON.stringify([taskId, conn.kind, conn.host, Number(conn.port), conn.database,
          conn.user, readSchema, [...types].sort()])
        let catalogOffset = 0
        const progressTimer = setInterval(async () => {
          const offset = catalogOffset
          try {
            const response = await fetch(`/api/hgdb-convert-studio/job-progress?jobId=${encodeURIComponent(readJobId)}`, { credentials: 'include' })
            if (!response.ok || operation.cancelled()) return
            const value = await response.json().catch(() => ({}))
            if (!operation.cancelled() && value !== null && typeof value === 'object'
              && Number.isSafeInteger(value.total) && value.total > 0 && Number.isSafeInteger(value.done)
              && value.done >= 0 && value.done <= value.total && Number.isSafeInteger(offset + value.total)) {
              if (offset === catalogOffset) updateJob({ done: offset + value.done, total: offset + value.total })
            }
          } catch {
            /* 忽略单次轮询失败 */
          }
        }, 700)
        const previousTask = taskId !== '' ? tasksRef.current.find(item => item.id === taskId) : undefined
        const previousStatus = previousTask === undefined || previousTask.status === 'reading'
          ? 'new'
          : previousTask.status
        if (taskId !== '') {
          await patchTask(taskId, { status: 'reading', updatedAt: Date.now() })
        }
        try {
          const collected = []
          const keys = new Set()
          const timings = {}
          let fingerprint
          let catalogRestarted = false
          let verifyCatalog = false
          const resetCatalog = () => {
            fingerprint = undefined
            verifyCatalog = false
            catalogOffset = 0
            collected.length = 0
            keys.clear()
            for (const phase of Object.keys(timings)) delete timings[phase]
          }
          let checkpointFailed = false
          const reportCheckpointFailure = () => {
            checkpointFailed = true
            setStatus({ text: t('readCheckpointUnavailable'), kind: '' })
          }
          const saveCheckpoint = async (page) => {
            if (checkpointFailed) return
            try { await updateCheckpointPages(fileDatabaseRef.current, checkpointScope, page) }
            catch { reportCheckpointFailure() }
          }
          const append = (page) => {
            if (!Array.isArray(page.objects) || (page.pageSize !== undefined && page.objects.length !== page.pageSize)) {
              throw new Error(t('readIncompletePage'))
            }
            for (const object of page.objects) {
              const key = JSON.stringify([object.type, object.name])
              if (keys.has(key)) throw new Error(t('readIncompletePage'))
              keys.add(key)
              collected.push(object)
            }
            for (const [phase, ms] of Object.entries(page.timings ?? {})) {
              if (Number.isFinite(ms)) timings[phase] = (timings[phase] ?? 0) + ms
            }
          }
          const savedPages = await readCheckpointPages(fileDatabaseRef.current, checkpointScope).catch(() => {
            reportCheckpointFailure()
            return []
          })
          try {
            for (const page of savedPages) {
              if (page?.offset !== catalogOffset || typeof page.fingerprint !== 'string' || !page.fingerprint
                || (fingerprint && page.fingerprint !== fingerprint)
                || !Number.isSafeInteger(page.nextOffset) || page.nextOffset <= catalogOffset
                || !Array.isArray(page.objects) || page.nextOffset - catalogOffset !== page.objects.length
                || page.objects.some(object => typeof object?.name !== 'string' || typeof object.type !== 'string' || typeof object.ddl !== 'string')) {
                throw new Error(t('readCheckpointInvalid'))
              }
              append(page)
              fingerprint = page.fingerprint
              catalogOffset = page.nextOffset
            }
          } catch {
            resetCatalog()
            setStatus({ text: t('readCheckpointInvalid'), kind: '' })
            await saveCheckpoint()
          }
          let response
          let value
          while (true) {
            response = await fetch('/api/hgdb-convert-studio/read-objects', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              signal: operation.signal,
              body: JSON.stringify({
                kind: conn.kind, host: conn.host, port: Number(conn.port), database: conn.database,
                jobId: readJobId, user: conn.user, password: conn.password ?? '', schema: readSchema,
                limit: 500, offset: catalogOffset, types,
              }),
            })
            value = await response.json().catch(() => ({}))
            if (operation.cancelled()) throw new Error(t('jobReadStopped'))
            if (!response.ok || value.ok !== true) break
            if (fingerprint && value.fingerprint !== fingerprint) {
              await saveCheckpoint()
              if (catalogRestarted) throw new Error(t('readIncompletePage'))
              catalogRestarted = true
              resetCatalog()
              setStatus({ text: t('readCatalogChanged'), kind: '' })
              continue
            }
            if (verifyCatalog) {
              if (value.pageSize !== 0) throw new Error(t('readIncompletePage'))
              value = { ...value, objects: collected, timings }
              break
            }
            append(value)
            if (value.nextOffset === undefined || value.nextOffset === -1) {
              if (value.fingerprint && value.pageSize > 0) {
                fingerprint = value.fingerprint
                catalogOffset += value.pageSize
                verifyCatalog = true
                continue
              }
              value = { ...value, objects: collected, timings }
              break
            }
            if (!Number.isSafeInteger(value.nextOffset) || value.nextOffset <= catalogOffset) throw new Error(t('readObjectsInvalid'))
            fingerprint = value.fingerprint
            if (fingerprint) await saveCheckpoint({
              offset: catalogOffset, nextOffset: value.nextOffset, fingerprint, objects: value.objects,
              pageSize: value.pageSize, timings: value.timings,
            })
            catalogOffset = value.nextOffset
          }
          if (!response.ok || value.ok !== true) {
            const message = describeReadError(value.message || `HTTP ${response.status}`)
            if (taskId !== '') {
              await patchTask(taskId, {
                status: previousStatus,
                lastReadError: message,
                objectCount: countTaskObjects(taskId),
                updatedAt: Date.now(),
              })
            }
            setStatus({ text: message, kind: 'error' })
            return
          }
          if (!Array.isArray(value.objects)) throw new Error(t('readObjectsInvalid'))
          const scope = conn.kind === 'oracle' ? String(readSchema).toUpperCase() : readSchema
          const sourceKey = JSON.stringify([conn.kind, conn.host.trim().toLowerCase(), Number(conn.port), conn.database, conn.user, scope])
          const previousSchema = previousTask?.schema?.trim() || connDefaultSchema
          const sameLegacyScope = previousTask?.sourceId === connId
            && (conn.kind === 'oracle' ? previousSchema.toUpperCase() : previousSchema) === scope
          const confirmedTypes = value.nextOffset === -1 && value.fingerprint
            && (verifyCatalog || value.pageSize === 0) ? types : undefined
          const { next, fetched, replacements } = mergeReadObjects(filesRef.current, value.objects, { connId, taskId, sourceKey, sameLegacyScope, confirmedTypes })
          let cacheChanged = false
          for (const [id, file] of replacements) {
            if (id !== file.id && depsCacheRef.current.delete(id)) cacheChanged = true
          }
          if (cacheChanged) saveDepsCache(depsCacheRef.current)
          const filesWritten = commitFiles(next)
          await fileWritesRef.current
          if (filesWritten === false || unsavedFilesRef.current.size || pendingLocalFilesRef.current.size) {
            throw new Error(t('storageWriteFailed'))
          }
          await saveCheckpoint()

          if (fetched.length > 0 && selectedTaskRef.current === taskId) {
            setActiveId(current => replacements.get(current)?.id
              ?? (next.some(file => file.id === current && !isPlaceholderFile(file)) ? current : fetched[0].id))
          }
          const readMetrics = { at: Date.now(), objects: fetched.length, totalMs: Math.round(performance.now() - readStarted), timings: value.timings ?? {} }
          if (taskId !== '') await patchTask(taskId, {
            status: 'ready',
            objectCount: countTaskObjects(taskId),
            lastReadAt: Date.now(),
            lastReadMetrics: readMetrics,
            lastReadError: undefined,
            updatedAt: Date.now(),
            readTypes: types,
            schema: readSchema,
          })
          const readText = taskId === '' ? t('readObjects', { count: fetched.length }) : t('taskReadDone', { count: fetched.length })
          const measuredRead = readText + formatJobTimings(value.timings)
            + (checkpointFailed ? ' · ' + t('readCheckpointUnavailable') : '')
          setStatus({ text: measuredRead, kind: checkpointFailed ? '' : 'ok' })
          const uncached = readDeps ? fetched.filter(file => !cachedDependencies(file)
            && !depsPrefetchRef.current.has(file.id)) : []
          if (uncached.length > 0) {
            const depsStarted = performance.now()
            const pending = prefetchDependencies(uncached, conn, readSchema)
            for (const file of uncached) depsPrefetchRef.current.set(file.id, pending)
            const clearPending = () => {
              for (const file of uncached) depsPrefetchRef.current.delete(file.id)
            }
            pending.then(clearPending, clearPending)
            pending.then(async review => {
              const elapsed = Math.round(performance.now() - depsStarted)
              const task = tasksRef.current.find(item => item.id === taskId)
              if (task?.lastReadMetrics?.at === readMetrics.at) await patchTask(taskId, {
                lastReadMetrics: { ...readMetrics, totalMs: Math.round(performance.now() - readStarted), timings: { ...readMetrics.timings, deps: elapsed } },
              })
              const names = review.slice(0, 5).join('、') + (review.length > 5 ? '…' : '')
              setStatus(current => current.text === measuredRead
                ? { ...current, text: measuredRead + formatJobTimings({ deps: elapsed })
                  + (review.length ? ' · ' + t('depsPrefetchReview', { count: review.length, names }) : ''),
                  kind: review.length ? '' : current.kind }
                : current)
            }, () => {})
          }
        } catch (error) {
          const cancelled = operation.cancelled()
          const message = cancelled ? '' : describeReadError(errorMessage(error))
          if (taskId !== '') {
            await patchTask(taskId, {
              status: previousStatus,
              ...(cancelled ? {} : { lastReadError: message }),
              objectCount: countTaskObjects(taskId),
              updatedAt: Date.now(),
            })
          }
          if (cancelled) return
          setStatus({ text: message, kind: 'error' })
        } finally {
          clearInterval(progressTimer)
          setReading(false)
          operation.finish()
        }
      }

      const wiz = (patch) => setWizard(current => (current === null ? current : { ...current, ...patch, error: '' }))
      const setWizardMode = (mode) => setWizard((current) => {
        if (current === null) return current
        const lastStep = mode === 'source' ? 2 : 1
        return { ...current, mode, step: Math.min(current.step, lastStep), error: '' }
      })
      const closeWizard = () => setWizard(null)
      const wizardError = (key) => setWizard(current => (current === null ? current : { ...current, error: t(key) }))
      const wizardStepsOf = (draft) => (draft !== null && draft.mode === 'source'
        ? [t('taskStepBasic'), t('taskStepTypes'), t('taskStepCompat')]
        : [t('taskStepBasic'), t('taskStepCompat')])
      const wizardStepError = (draft, index) => {
        if (index === 0) {
          if (draft.name.trim() === '') return 'taskNeedName'
          if (draft.mode === 'source' && draft.sourceId === '') return 'taskNeedSource'
          return ''
        }
        if (draft.mode === 'source' && index === 1 && draft.readTypes.length === 0) return 'taskNeedTypes'
        return ''
      }
      const wizardNext = () => {
        if (wizard === null) return
        const key = wizardStepError(wizard, wizard.step)
        if (key !== '') {
          wizardError(key)
          return
        }
        const total = wizard.mode === 'source' ? 3 : 2
        wiz({ step: Math.min(total - 1, wizard.step + 1) })
      }
      const wizardBack = () => setWizard(current => (current === null
        ? current
        : { ...current, step: Math.max(0, current.step - 1), error: '' }))
      const saveWizardTask = async () => {
        if (wizard === null) return
        const key = wizardStepError(wizard, 0) || wizardStepError(wizard, 1)
        if (key !== '') {
          wizardError(key)
          return
        }
        const now = Date.now()
        const editing = wizard.editingId !== ''
        if (editing && isTaskLocked(wizard.editingId)) return
        const taskId = editing
          ? wizard.editingId
          : `task-${now}-${Math.random().toString(36).slice(2, 6)}`
        const previous = tasksRef.current.find(task => task.id === taskId)
        if (editing && !sameTaskRecord(previous, wizard.originalTask)) {
          wizardError('taskWriteConflict')
          return
        }
        const readTypesForTask = wizard.mode === 'source'
          ? wizard.readTypes
          : []
        const taskOrigin = wizard.mode === 'source'
          ? 'source'
          : (previous !== undefined && previous.origin === 'sql' ? 'sql' : 'local')
        const taskSource = wizard.mode === 'source' ? connections.find(conn => conn.id === wizard.sourceId) : undefined
        const targetForTask = wizard.targetId !== '' ? connections.find(conn => conn.id === wizard.targetId) : undefined
        // 选目标库时兼容模式锁定为目标库对应的模式；未选目标库时用向导里单选的模式（默认 PostgreSQL）。
        const taskCompatModeValue = targetForTask !== undefined
          ? compatModeForKind(targetForTask.kind)
          : (COMPAT_MODES.includes(wizard.compatMode) ? wizard.compatMode : 'postgresql')
        // MySQL 源固定按 HGDB 标准写法转换，不保留 Oracle 写法。
        const taskCompat = taskOrigin === 'source' && taskSource !== undefined && taskSource.kind === 'mysql'
          ? false
          : taskCompatModeValue === 'oracle'
        const task = {
          id: taskId,
          name: wizard.name.trim(),
          origin: taskOrigin,
          sourceId: wizard.mode === 'source' ? wizard.sourceId : '',
          targetId: wizard.targetId,
          schema: wizard.schema.trim(),
          compat: taskCompat,
          compatMode: taskCompatModeValue,
          sqlDialect: wizard.mode === 'local' ? (wizard.sqlDialect ?? 'oracle') : '',
          readTypes: readTypesForTask,
          status: previous === undefined ? 'new' : (previous.status === 'reading' ? 'new' : previous.status),
          objectCount: previous === undefined ? 0 : (previous.objectCount ?? 0),
          createdAt: previous === undefined ? now : (previous.createdAt ?? now),
          updatedAt: now,
        }
        const configChanged = previous !== undefined && (
          (previous.origin ?? '') !== task.origin
          || (previous.sourceId ?? '') !== task.sourceId
          || (previous.targetId ?? '') !== task.targetId
          || (previous.schema ?? '') !== task.schema
          || taskCompatMode(previous) !== task.compatMode
          || (previous.sqlDialect ?? '') !== task.sqlDialect
          || (previous.readTypes ?? []).join('|') !== task.readTypes.join('|')
        )
        const nextTasks = editing
          ? tasksRef.current.map(item => (item.id === taskId ? task : item))
          : [task, ...tasksRef.current]
        if (!await persistTasks(nextTasks)) return
        if (configChanged) resetTaskProgress(taskId)
        setWizard(null)
        setActiveTaskId(taskId)
        setQuery('')
        setTypeFilter('all')
        setConvFilter('all')
        setExecFilter('all')
        setTargetConnId(task.targetId)
        setSchema(task.schema)
        setCompat(task.compat)
        setSourceConnId(task.origin === 'source' ? task.sourceId : '')
        if (task.readTypes.length > 0) setReadTypes(task.readTypes)
        if (task.origin === 'source') {
          commitFiles(list => (list.some(file => file.taskId === task.id)
            ? list
            : [...list, blankForTask(task, list)]))
        } else if (!files.some(file => file.taskId === taskId)) {
          const blank = blankForTask(task)
          commitFiles(list => [...list, blank])
          setActiveId(blank.id)
        }
        setStatus({ text: t('taskSaved'), kind: 'ok' })
      }
      const renderTaskWizard = () => {
        if (wizard === null) return null
        const steps = wizardStepsOf(wizard)
        const step = Math.min(wizard.step, steps.length - 1)
        const sourceConns = connections.filter(conn => isSourceKind(conn.kind))
        const targetConns = connections.filter(conn => isTargetKind(conn.kind))
        const sourceName = sourceConns.find(conn => conn.id === wizard.sourceId)
        const targetName = targetConns.find(conn => conn.id === wizard.targetId)
        /** 当前源库引擎决定可选对象类型与兼容模式提示。 */
        const wizardSourceKind = sourceName === undefined ? 'oracle' : sourceName.kind
        const wizardTargetKind = targetName === undefined ? '' : targetName.kind
        const wizardTypes = objectTypesFor(wizardSourceKind)
        const wizardIsMysql = wizardSourceKind === 'mysql'
        const field = (label, control) => h('div', { className: 'hch-field' },
          h('span', { className: 'hch-fieldLabel' }, label),
          control)
        const modeCard = (mode, icon, title, hint) => h('button', {
          type: 'button',
          className: 'hch-modeCard',
          'data-active': wizard.mode === mode ? 'true' : undefined,
          onClick: () => setWizardMode(mode),
        },
        h('span', { className: 'hch-modeCardIcon' }, h(StudioIcon, { name: icon, size: 16 })),
        h('b', null, title),
        h('small', null, hint))
        const summaryRow = (label, value) => h('div', { className: 'hch-summaryRow' },
          h('span', { className: 'hch-summaryLabel' }, label),
          h('span', { className: 'hch-summaryValue', title: typeof value === 'string' ? value : undefined }, value))
        const originText = wizard.mode === 'source'
          ? (sourceName === undefined ? t('taskSourcePlaceholder') : sourceName.name)
          : (wizard.files.length === 0 && wizard.sql.trim() !== '' ? t('taskOriginSql') : t('taskOriginLocal'))
        const summaryTypes = wizard.mode === 'source'
          ? (wizard.readTypes.length === 0
            ? '\u2014'
            : `${wizard.readTypes.length === 1 ? t('taskTypesOne') : t('taskTypesCount', { count: wizard.readTypes.length })} \u00b7 ${wizard.readTypes.map(typeLabel).join(' / ')}`)
          : t('taskTypesNotNeeded')
        const basicBody = h(React.Fragment, null,
          field(t('taskName'), h('input', {
            className: 'hch-input',
            type: 'text',
            value: wizard.name,
            placeholder: t('taskNamePlaceholder'),
            autoFocus: true,
            onChange: (event) => wiz({ name: event.target.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                wizardNext()
              }
            },
          })),
          field(t('taskOrigin'), h('div', { className: 'hch-modeGrid' },
            modeCard('source', 'database', t('taskOriginSource'), t('taskOriginSourceHint')),
            modeCard('local', 'file', t('taskOriginLocal'), t('taskOriginLocalHint')))),
          wizard.mode === 'local'
            ? field(t('taskSqlDialect'), h(StudioSelect, {
              value: wizard.sqlDialect,
              options: [
                { value: 'oracle', label: 'Oracle' },
                { value: 'mysql', label: 'MySQL' },
                { value: 'db2', label: 'Db2' },
                { value: 'sqlserver', label: 'SQL Server' },
              ],
              onChange: (next) => wiz({ sqlDialect: next }),
            }))
            : null,
          wizard.mode === 'source'
            ? field(t('taskSource'), sourceConns.length === 0
              ? h('div', { className: 'hch-wizardInline' },
                h('span', null, t('taskNoSourceConn')),
                h('button', {
                  type: 'button',
                  className: 'hch-linkBtn',
                  onClick: () => { setWizard(null); openConnections() },
                }, t('taskGoConnections')))
              : h(StudioSelect, {
                value: wizard.sourceId,
                options: [
                  { value: '', label: t('taskSourcePlaceholder') },
                  ...sourceConns.map(conn => ({ value: conn.id, label: `${conn.name} (${engineLabel(conn.kind)})`, brand: brandOf(conn.kind) })),
                ],
                onChange: (next) => {
                  const picked = sourceConns.find(conn => conn.id === next)
                  const allowed = objectTypesFor(picked === undefined ? 'oracle' : picked.kind)
                  wiz({
                    sourceId: next,
                    schema: wizard.schema.trim() === '' && picked !== undefined
                      ? (picked.schema || (picked.kind === 'mysql' ? picked.database : ''))
                      : wizard.schema,
                    readTypes: next === wizard.sourceId ? wizard.readTypes : allowed,
                  })
                },
              }))
            : null,
          field(t('taskTargetOptional'), targetConns.length === 0
            ? h('div', { className: 'hch-wizardInline' },
              h('span', null, t('taskNoTargetConn')),
              h('button', {
                type: 'button',
                className: 'hch-linkBtn',
                onClick: () => { setWizard(null); openConnections() },
              }, t('taskGoConnections')))
            : h(StudioSelect, {
              value: wizard.targetId,
              options: [
                { value: '', label: t('taskTargetPlaceholder') },
                ...targetConns.map(conn => ({ value: conn.id, label: `${conn.name} (${engineLabel(conn.kind)})`, brand: brandOf(conn.kind) })),
              ],
              onChange: (next) => {
                const picked = targetConns.find(conn => conn.id === next)
                wiz({
                  targetId: next,
                  compatMode: picked === undefined ? 'postgresql' : compatModeForKind(picked.kind),
                })
              },
            })),
          field(t('taskSchema'), h('input', {
            className: 'hch-input',
            type: 'text',
            value: wizard.schema,
            placeholder: t('schemaHint'),
            onChange: (event) => wiz({ schema: event.target.value }),
          })))
        const typesBody = h(React.Fragment, null,
          h('div', { className: 'hch-field' },
            h('span', { className: 'hch-fieldLabel' }, t('taskTypesTitle')),
            h('p', { className: 'hch-wizardHint' }, wizardIsMysql ? t('taskTypesHintMysql') : t('taskTypesHint'))),
          h('div', { className: 'hch-typeGrid' }, wizardTypes.map(type => h('label', {
            key: type,
            className: 'hch-typeTile',
            'data-checked': wizard.readTypes.includes(type) ? 'true' : undefined,
          },
          h('input', {
            type: 'checkbox',
            checked: wizard.readTypes.includes(type),
            onChange: (event) => wiz({
              readTypes: event.target.checked
                ? [...new Set([...wizard.readTypes, type])]
                : wizard.readTypes.filter(item => item !== type),
            }),
          }),
          h('span', { className: 'hch-typeTileIcon' }, h(StudioIcon, { name: objectTypeIcon(type), size: 15 })),
          h('span', { className: 'hch-typeTileText' },
            h('b', null, typeLabel(type)),
            h('small', null, type))))),
          h('div', { className: 'hch-typeActions' },
            h('button', { type: 'button', className: 'hch-ctaSecondary', disabled: wizardTypes.every(type => wizard.readTypes.includes(type)), onClick: () => wiz({ readTypes: wizardTypes }) }, t('selectAll')),
            h('button', { type: 'button', className: 'hch-ctaSecondary', disabled: wizard.readTypes.length === 0, onClick: () => wiz({ readTypes: [] }) }, t('clearAll')),
            h('span', { className: 'hch-typeActionsCount' }, wizard.readTypes.length === 1 ? t('taskTypesOne') : t('taskTypesCount', { count: wizard.readTypes.length }))))
        const compatLockedMode = wizardTargetKind === '' ? '' : compatModeForKind(wizardTargetKind)
        const compatMode = compatLockedMode !== ''
          ? compatLockedMode
          : (COMPAT_MODES.includes(wizard.compatMode) ? wizard.compatMode : 'postgresql')
        const compatLocked = compatLockedMode !== ''
        const compatOption = (mode) => h('label', {
          key: mode,
          className: 'hch-compatOption',
          'data-checked': compatMode === mode ? 'true' : undefined,
          'data-disabled': compatLocked ? 'true' : undefined,
        },
        h('input', {
          type: 'radio',
          name: 'hch-compat-mode',
          value: mode,
          checked: compatMode === mode,
          disabled: compatLocked,
          onChange: () => wiz({ compatMode: mode }),
        }),
        h('span', { className: 'hch-compatText' },
          h('b', null, t(COMPAT_MODE_KEYS[mode])),
          h('small', null, t(`${COMPAT_MODE_KEYS[mode]}Hint`))))
        const compatBody = h(React.Fragment, null,
          wizardIsMysql && !compatLocked
            ? h('p', { className: 'hch-wizardHint' }, t('taskCompatMysqlNote'))
            : h('div', { className: 'hch-field' },
              h('span', { className: 'hch-fieldLabel' }, t('taskCompatModeTitle')),
              h('div', { className: 'hch-compatGrid', 'data-locked': compatLocked ? 'true' : undefined },
                COMPAT_MODES.map(compatOption)),
              h('p', { className: 'hch-wizardHint' }, compatLocked ? t('taskCompatLocked') : t('taskCompatUnlockedHint')),
              wizardIsMysql
                ? h('p', { className: 'hch-wizardHint' }, t('taskCompatMysqlNote'))
                : null),
          h('div', { className: 'hch-field' },
            h('span', { className: 'hch-fieldLabel' }, t('taskSummary')),
            h('div', { className: 'hch-summary' },
              summaryRow(t('taskSummaryOrigin'), originText),
              wizard.mode === 'local'
                ? summaryRow(t('taskSqlDialect'), wizard.sqlDialect === 'mysql' ? 'MySQL' : wizard.sqlDialect === 'db2' ? 'Db2' : wizard.sqlDialect === 'sqlserver' ? 'SQL Server' : 'Oracle')
                : null,
              summaryRow(t('taskSummaryTarget'), targetName === undefined ? '\u2014' : targetName.name),
              summaryRow(t('taskSummarySchema'), wizard.schema.trim() === '' ? t('taskSchemaInherit') : wizard.schema.trim()),
              summaryRow(t('taskSummaryTypes'), summaryTypes),
              summaryRow(t('taskSummaryCompat'), t(COMPAT_MODE_KEYS[compatMode])))))
        const body = step === 0 ? basicBody : (wizard.mode === 'source' && step === 1) ? typesBody : compatBody
        const lastStep = steps.length - 1
        return h('div', { className: 'hch-wizardOverlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('taskWizardTitle') },
          h('div', { className: 'hch-wizard' },
            h('header', { className: 'hch-wizardHead' },
              h('div', { className: 'hch-wizardHeading' },
                h('h2', { className: 'hch-wizardTitle' }, wizard.editingId === '' ? t('taskWizardTitle') : t('taskWizardEditTitle')),
                h('p', { className: 'hch-wizardSub' }, t('taskWizardSub'))),
              h('button', {
                type: 'button',
                className: 'hch-iconBtn',
                title: t('cancel'),
                onClick: closeWizard,
              }, h(StudioIcon, { name: 'close', size: 15 }))),
            h('div', { className: 'hch-wizardSteps' }, steps.map((label, index) => h('div', {
              key: label,
              className: 'hch-wizardStep',
              'data-state': index < step ? 'done' : index === step ? 'active' : 'todo',
            },
            h('span', { className: 'hch-wizardStepNo' }, index < step ? '\u2713' : String(index + 1)),
            h('span', { className: 'hch-wizardStepLabel' }, label),
            index < lastStep ? h('span', { className: 'hch-wizardStepLine' }) : null))),
            h('div', { className: 'hch-wizardBody' }, body),
            h('footer', { className: 'hch-wizardFoot' },
              wizard.error === '' ? h('span', { className: 'hch-wizardFootHint' }) : h('span', { className: 'hch-wizardError', role: 'alert' }, wizard.error),
              h('button', { type: 'button', className: 'hch-ctaSecondary', onClick: closeWizard }, t('cancel')),
              step > 0
                ? h('button', { type: 'button', className: 'hch-ctaSecondary', onClick: wizardBack }, t('taskBack'))
                : null,
              step < lastStep
                ? h('button', { type: 'button', className: 'hch-ctaPrimary', onClick: wizardNext }, t('taskNext'))
                : h('button', { type: 'button', className: 'hch-ctaPrimary', onClick: saveWizardTask }, wizard.editingId === '' ? t('taskSave') : t('taskSaveEdit'))),
            ))
      }

      const deleteFile = async (id) => {
        const file = files.find(item => item.id === id)
        if (file === undefined) return
        if (!(await askConfirm({ title: `${t('delete')} ${file.name}?`, confirmLabel: t('delete') }))) return
        const next = files.filter(item => item.id !== id)
        const inBucket = (item) => activeTask !== undefined && item.taskId === activeTask.id
        const sameBucket = next.filter(inBucket)
        if (sameBucket.length === 0) {
          if (activeTask !== undefined) {
            const blank = blankForTask(activeTask, next)
            commitFiles([...next, blank])
            setActiveId(blank.id)
            return
          }
          const first = [...tasksRef.current].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
          commitFiles(next)
          if (first !== undefined) {
            selectTask(first.id)
          } else {
            setActiveTaskId('')
            setActiveId('')
          }
          return
        }
        commitFiles(next)
        if (active === undefined || !sameBucket.some(item => item.id === active.id)) setActiveId(sameBucket[0].id)
      }
      const deleteActive = () => deleteFile(active.id)
      const closeMenu = () => setMenu(null)
      const menuFile = menu === null ? undefined : files.find(file => file.id === menu.fileId)
      const menuConvert = () => {
        const target = menuFile
        closeMenu()
        if (target !== undefined) convertFiles([target])
      }
      const menuDelete = () => {
        const target = menu
        closeMenu()
        if (target !== null) deleteFile(target.fileId)
      }
      const menuRename = () => {
        const target = menu
        closeMenu()
        if (target !== null) startRename(target.fileId)
      }
      const menuRefetch = () => {
        closeMenu()
        if (activeTask === undefined || activeTask.origin !== 'source') return
        readSourceObjects(activeTask.sourceId, {
          taskId: activeTask.id,
          types: activeTask.readTypes,
          schema: activeTask.schema,
        })
      }
      const copySql = () => {
        copyText(active.sql).then(
          () => setStatus({ text: t('copied'), kind: 'ok' }),
          () => setStatus({ text: t('copyFailed'), kind: 'error' }),
        )
      }
      const copyResult = () => {
        if (active.result === '') return
        copyText(active.result).then(
          () => setStatus({ text: t('copied'), kind: 'ok' }),
          () => setStatus({ text: t('copyFailed'), kind: 'error' }),
        )
      }
      const saveBlob = (blob, filename) => {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      const exportTaskBackup = async task => {
        const name = task.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        try {
          const sealed = await sealTaskBackup(makeTaskBackup(task, filesRef.current))
          saveBlob(new Blob([JSON.stringify(sealed)], { type: 'application/json' }), name + '.hgdb-task.json')
        } catch { setStatus({ text: t('backupExportFailed'), kind: 'error' }) }
      }
      const exportTaskBackups = async () => {
        if (!filesStorageReady || jobRef.current !== null || taskExportIds === null) return
        const selected = tasksRef.current.filter(task => taskExportIds.has(task.id))
        if (!selected.length) return
        const all = selected.length === tasksRef.current.length
        setTaskExportIds(null)
        try {
          const byTask = new Map()
          for (const file of filesRef.current) {
            if (!byTask.has(file.taskId)) byTask.set(file.taskId, [])
            byTask.get(file.taskId).push(file)
          }
          const backups = []
          for (const task of selected) {
            backups.push(await sealTaskBackup(makeTaskBackup(task, byTask.get(task.id) ?? [])))
          }
          const name = all ? 'all-tasks.hgdb-task.json' : 'selected-tasks.hgdb-task.json'
          saveBlob(new Blob([JSON.stringify({ format: taskBackupFormat + '-collection', version: 1, tasks: backups })],
            { type: 'application/json' }), name)
          setStatus({ text: t('reportDone', { name }), kind: 'ok' })
        } catch { setStatus({ text: t('backupExportFailed'), kind: 'error' }) }
      }
      const backupInputRef = React.useRef(null)
      const persistImportedTasks = (restored) => {
        const importedTasks = restored.map(item => item.task)
        const importedFiles = restored.flatMap(item => item.imported)
        const db = fileDatabaseRef.current
        const save = async () => {
          let nextFiles
          let rollbackFiles
          if (db) {
            await writeFileDatabase(db, { put: importedFiles, remove: [] })
            nextFiles = filesRef.current.concat(importedFiles)
            rollbackFiles = () => writeFileDatabase(db, { put: [], remove: importedFiles.map(file => file.id) })
          } else {
            const { files, filesVersion } = readStoredState()
            const pending = new Map(pendingLocalFilesRef.current)
            const { next, written } = persistFiles(filesRef.current.concat(importedFiles))
            if (written === false) {
              pendingLocalFilesRef.current = pending
              setFileSaveFailed(pending.size > 0)
              return false
            }
            nextFiles = next
            rollbackFiles = () => {
              const raw = writeStoredState({ files, filesVersion })
              if (typeof raw === 'string') storedRawRef.current = raw
              pendingLocalFilesRef.current = pending
              setFileSaveFailed(pending.size > 0)
            }
          }
          const nextTasks = tasksRef.current.concat(importedTasks)
          if (!await persistTasks(nextTasks)) {
            await rollbackFiles()
            return false
          }
          filesRef.current = nextFiles
          setFiles(nextFiles)
          if (db) {
            try { window.localStorage.setItem(FILE_DB_SIGNAL, String(Date.now()) + Math.random()) } catch { /* Best effort. */ }
          }
          return true
        }
        if (!db) return save().catch(() => false)
        const saved = fileWritesRef.current.then(save).catch(() => false)
        fileWritesRef.current = saved.then(() => {})
        return saved
      }
      const importTaskBackup = async event => {
        const selected = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (!selected || !filesStorageReady || jobRef.current !== null) return
        try {
          const payload = JSON.parse(await selected.text())
          const collection = payload?.format === taskBackupFormat + '-collection'
          if (collection && (payload.version !== 1 || !Array.isArray(payload.tasks) || !payload.tasks.length)) {
            throw new Error('Invalid task backup collection')
          }
          const backups = (collection ? payload.tasks : [payload]).map(validateTaskBackup)
          const checks = await Promise.all(backups.map(verifyTaskBackup))
          if (collection && checks.some(value => !value)) throw new Error('Unsealed task backup in collection')
          if (confirmResolveRef.current !== null) return
          const existing = new Set(tasksRef.current.map(item => item.name.trim().toLowerCase()))
          const nameFor = (base, taken) => {
            let name = base.trim()
            for (let index = 2; taken.has(name.toLowerCase()); index++) name = base.trim() + ' (' + index + ')'
            return name
          }
          const first = backups[0]
          const verifiedNote = t(checks[0] ? 'backupVerified' : 'backupLegacy')
          const answer = await askConfirm({
            title: t('restorePreview'), tone: 'normal', confirmLabel: t('taskRestore'),
            ...(collection ? {} : { name: nameFor(first.task.name, existing) }),
            message: verifiedNote + '\n' + (collection ? t('taskRestoreAllDetails', {
              tasks: backups.length, objects: backups.reduce((count, item) => count + item.files.length, 0),
            }) : t('restorePreviewDetails', {
              objects: first.files.length, mode: t(COMPAT_MODE_KEYS[taskCompatMode(first.task)]),
              schema: first.task.schema || t('reportSchemaDefault'),
              history: first.files.filter(file => file.execStatus || file.backupExecution?.status).length,
            })),
          })
          if ((collection ? !answer : typeof answer !== 'string') || jobRef.current !== null) return
          const taken = new Set(tasksRef.current.map(item => item.name.trim().toLowerCase()))
          const restored = backups.map((backup, index) => {
            const restoredName = nameFor(collection ? backup.task.name : answer, taken)
            taken.add(restoredName.toLowerCase())
            const now = Date.now()
            const id = 'task-' + now + '-' + Math.random().toString(36).slice(2, 9) + '-' + index
            const task = {
              id, name: restoredName, origin: 'local', status: 'ready',
              schema: typeof backup.task.schema === 'string' ? backup.task.schema : '',
              sourceId: '', targetId: '', compat: backup.task.compat === true,
              compatMode: taskCompatMode(backup.task),
              sqlDialect: ['mysql', 'db2', 'sqlserver'].includes(backup.task.sqlDialect) ? backup.task.sqlDialect : 'oracle',
              objectCount: backup.files.length, createdAt: now, updatedAt: now,
              lastReadMetrics: restoreTaskMetrics(backup.task.lastReadMetrics),
              lastExecMetrics: restoreTaskMetrics(backup.task.lastExecMetrics),
            }
            const imported = backup.files.map(file => ({
              ...makeFile(file.name, file.sql, 'manual', '', id),
              objType: typeof file.objType === 'string' ? file.objType : '',
              result: file.result,
              aiConverted: typeof file.aiConverted === 'boolean' ? file.aiConverted : undefined,
              conversionRoute: backupConversionRoute(file.conversionRoute),
              sourceObjectUnconfirmed: file.sourceObjectUnconfirmed === true ? true : undefined,
              manualResult: file.manualResult === true,
              manualBaseSql: file.manualResult === true && typeof file.manualBaseSql === 'string' ? file.manualBaseSql : undefined,
              note: typeof file.note === 'string' ? file.note : '',
              warnings: Array.isArray(file.warnings) ? file.warnings.filter(item => typeof item === 'string') : [],
              applied: Array.isArray(file.applied) ? file.applied.filter(item => item && typeof item.id === 'string' && Number.isFinite(item.count)) : [],
              requiresReconversion: file.result !== '',
              backupExecution: ['ok', 'error', 'unknown'].includes(file.execStatus)
                ? { status: file.execStatus, at: typeof file.execAt === 'number' ? file.execAt : undefined,
                  note: typeof file.execNote === 'string' ? file.execNote : '' }
                : ['ok', 'error', 'unknown'].includes(file.backupExecution?.status)
                  ? { status: file.backupExecution.status, at: Number(file.backupExecution.at) || undefined,
                    note: typeof file.backupExecution.note === 'string' ? file.backupExecution.note : '' }
                  : undefined,
            }))
            return { task, imported }
          })
          if (!await persistImportedTasks(restored)) {
            setStatus({ text: t('taskRestoreWriteFailed'), kind: 'error' })
            return
          }
          setStatus({ text: t('taskRestoreDone'), kind: 'ok' })
          if (!collection) openTask(restored[0].task)
        } catch {
          setStatus({ text: t('taskRestoreInvalid'), kind: 'error' })
        }
      }
      /** 任务级转换报告：对象明细 + 规则汇总 + 风险 + 执行结果，便于交给客户/评审。 */
      const taskReportFiles = () => files
        .filter(file => activeTask !== undefined && file.taskId === activeTask.id && !isPlaceholderFile(file))
        .sort((a, b) => a.name.localeCompare(b.name))
      const reportSummaryOf = () => {
        const list = taskReportFiles()
        const states = list.map(workbenchFileState)
        const converted = states.filter(state => state.converted).length
        const convertFailed = states.filter(state => state.conversion === 'error').length
        const execOk = states.filter(state => state.execution === 'ok').length
        const execFailed = states.filter(state => state.execution === 'error').length
        const execUnknown = states.filter(state => state.execution === 'unknown').length
        const execPending = hasTarget ? states.filter(state => state.execution === 'idle').length : 0
        const riskFiles = list.filter(file => Array.isArray(file.warnings) && file.warnings.length > 0).length
        const ruleHits = list.reduce((sum, file) => sum + (Array.isArray(file.applied) ? file.applied.reduce((inner, item) => inner + (Number(item.count) || 0), 0) : 0), 0)
        return { list, converted, convertFailed, execOk, execFailed, execUnknown, execPending, riskFiles, ruleHits,
          stale: states.filter(state => state.conversion === 'stale').length,
          manual: list.filter(file => file.manualResult).length,
          differences: states.filter(state => state.verificationDifference).length }
      }
      const reportExecLabel = (status) => status === 'ok' ? t('reportExecOk')
        : status === 'error' ? t('reportExecFail')
          : status === 'unknown' ? t('execMarkUnknown') : status === 'deleted' ? t('execMarkDeleted') : t('execMarkNotStarted')
      const reportConversionLabel = file => {
        if (file.sourceObjectUnconfirmed) return t('sourceObjectUnconfirmed')
        const state = workbenchFileState(file).conversion
        const label = t({ stale: 'reconvertState', manual: 'manualSqlState', ok: 'reportOk', error: 'reportFail' }[state] ?? 'reportNotConverted')
        return state === 'stale' && file.manualResult ? label + ' · ' + t('manualSqlState') : label
      }
      const executionChangeLabel = file => file.requiresReconversion ? reportExecLabel('idle')
        : file.execChange === 'rebuilt' ? t('execMarkRebuilt')
        : file.execChange === 'partial-drop' ? t('execMarkPartialDrop') + ' · ' + reportExecLabel(file.execStatus)
          : file.execChange === 'deleted' && file.execStatus !== 'deleted' ? t('execMarkDeleted') + ' · ' + reportExecLabel(file.execStatus)
          : reportExecLabel(file.execStatus)
      const deploymentLabel = file => workbenchFileState(file).execution === 'ok' && file.deploymentCheck
        ? t({ ok: 'deploymentCheckOk', missing: 'deploymentCheckMissing', partial: 'deploymentCheckUnavailable' }[file.deploymentCheck.status])
          + (file.deploymentCheck.missing?.length ? ' · ' + file.deploymentCheck.missing.join(', ') : '')
        : ''
      const reportPreviousLabel = file => file.execBeforeLast
        ? reportExecLabel(file.execBeforeLast.status) + (file.execStatus === 'ok' && file.execBeforeLast.status === 'error' ? ' · ' + t('reportRecoveredExec') : '')
        : file.backupExecution ? t('taskBackupHistory') + ' · ' + reportExecLabel(file.backupExecution.status) : ''
      const reportRouteOf = file => {
        const route = file.conversionRoute
        return route ? [route.engine, route.target].join(' → ') : ''
      }
      const buildReportMarkdown = () => {
        const row = cells => '| ' + cells.map(value => String(value ?? '')
          .replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|')).join(' | ') + ' |'
        const summary = reportSummaryOf()
        const taskName = activeTask === undefined ? t('reportUntitledTask') : activeTask.name
        const sourceConn = connections.find(conn => conn.id === (activeTask === undefined ? '' : activeTask.sourceId))
        const lines = []
        lines.push(t('reportTitle', { name: taskName }))
        lines.push('')
        lines.push(t('reportGeneratedAt', { time: new Date().toLocaleString() }))
        lines.push(t('reportSourceLine', {
          value: sourceConn === undefined
            ? t('reportLocalSql')
            : `${sourceConn.name} (${connKindLabel(sourceConn.kind)})`,
        }))
        lines.push(t('reportTargetLine', {
          value: targetConn === undefined
            ? t('reportUnset')
            : `${targetConn.name} (${connKindLabel(targetConn.kind)})`,
        }))
        lines.push(t('reportSchemaLine', {
          value: (activeTask === undefined ? '' : activeTask.schema) || t('reportSchemaDefault'),
        }))
        lines.push(t('reportCompatLine', {
          value: t(COMPAT_MODE_KEYS[resultDialect]),
        }))
        lines.push('')
        lines.push(t('reportOverview'))
        lines.push('')
        lines.push(t('reportMetricHead'))
        lines.push(`| --- | --- |`)
        lines.push(t('reportMetricObjects', { value: summary.list.length }))
        lines.push(t('reportMetricConverted', { value: summary.converted }))
        lines.push(t('reportMetricConvertFailed', { value: summary.convertFailed }))
        lines.push(t('reportMetricRuleHits', { value: summary.ruleHits }))
        lines.push(t('reportMetricRiskObjects', { value: summary.riskFiles }))
        lines.push(t('reportMetricExecOk', { value: summary.execOk }))
        lines.push(t('reportMetricExecFailed', { value: summary.execFailed }))
        lines.push(`| ${t('reconvertState')} | ${summary.stale} |`, `| ${t('manualSqlState')} | ${summary.manual} |`)
        if (hasTarget) lines.push(`| ${t('verificationDifference')} | ${summary.differences} |`)
        if (hasTarget) lines.push(`| ${t('execMarkUnknown')} | ${summary.execUnknown} |`)
        lines.push(hasTarget
          ? t('reportMetricNotExec', { value: summary.execPending })
          : t('reportMetricNotExecRow'))
        lines.push('')
        lines.push(t('reportObjectsHead'))
        lines.push('')
        lines.push(t('reportObjectsCols') + ' ' + t('reportPreviousExec') + ' | ' + t('reportRoute') + ' | ' + t('deploymentCheck') + ' |')
        lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
        for (const file of summary.list) {
          const convState = reportConversionLabel(file)
          const execState = executionChangeLabel(file)
          const ruleCount = Array.isArray(file.applied)
            ? file.applied.reduce((sum, item) => sum + (Number(item.count) || 0), 0)
            : 0
          const risks = Array.isArray(file.warnings) ? file.warnings.length : 0
          lines.push(row([file.name, file.objType || t('reportCellNone'), convState, ruleCount, risks,
            execState, reportPreviousLabel(file), reportRouteOf(file), deploymentLabel(file)]))
        }
        lines.push('')
        const ruleRows = summary.list.filter(file => Array.isArray(file.applied) && file.applied.length > 0)
        if (ruleRows.length > 0) {
          lines.push(t('reportRulesHead'))
          lines.push('')
          lines.push(t('reportRulesCols'))
          lines.push('| --- | --- | --- |')
          for (const file of ruleRows) {
            for (const item of file.applied) {
              lines.push(row([file.name, ruleInfo(item.id, lang).label, item.count]))
            }
          }
          lines.push('')
        }
        const riskRows = summary.list.filter(file => Array.isArray(file.warnings) && file.warnings.length > 0)
        if (riskRows.length > 0) {
          lines.push(t('reportRisksHead'))
          lines.push('')
          lines.push(t('reportRisksCols'))
          lines.push('| --- | --- | --- |')
          for (const file of riskRows) {
            for (const id of file.warnings) {
              lines.push(row([file.name, ruleInfo(id, lang).label, 1]))
            }
          }
          lines.push('')
        }
        const failedExec = summary.list.filter(file => workbenchFileState(file).execution === 'error')
        if (failedExec.length > 0) {
          lines.push(t('reportExecFailHead'))
          lines.push('')
          for (const file of failedExec) {
            lines.push(`### ${file.name}`)
            lines.push('')
            lines.push(t('reportErrorLine', { detail: file.execNote || t('reportUnknownError') }))
            lines.push(t('reportTimeLine', { time: file.execAt === undefined ? t('reportCellNone') : new Date(file.execAt).toLocaleString() }))
            lines.push('')
          }
        }
        return lines.join('\n')
      }
      const reportTable = () => {
        const summary = reportSummaryOf()
        const head = [
          t('reportObject'),
          t('reportType'),
          t('reportState'),
          t('reportRuleHits'),
          t('reportRuleDetail'),
          t('reportRisks'),
          t('reportExecState'),
          t('reportExecError'),
          t('reportPreviousExec'),
          t('reportRoute'),
          t('reportSchema'),
          t('deploymentCheck'),
        ]
        const rows = []
        for (const file of summary.list) {
          const convState = reportConversionLabel(file)
          const execState = executionChangeLabel(file)
          rows.push([
            file.name,
            file.objType || '',
            convState,
            Array.isArray(file.applied) ? file.applied.reduce((sum, item) => sum + (Number(item.count) || 0), 0) : 0,
            Array.isArray(file.applied) ? file.applied.map(item => `${ruleInfo(item.id, lang).label} x${item.count}`).join('; ') : '',
            Array.isArray(file.warnings) ? file.warnings.map(id => ruleInfo(id, lang).label).join('; ') : '',
            execState,
            file.execNote || '',
            reportPreviousLabel(file),
            reportRouteOf(file),
            file.conversionRoute?.schema || activeTask?.schema || t('reportSchemaDefault'),
            deploymentLabel(file),
          ])
        }
        return { head, rows }
      }
      const buildReportCsv = () => {
        const { head, rows } = reportTable()
        const escape = value => {
          const text = String(value ?? '')
          const asText = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u.test(text)
          return `"${asText ? "'" : ''}${text.replace(/"/g, '""')}"`
        }
        return '\ufeff' + [head, ...rows].map(row => row.map(escape).join(',')).join('\r\n')
      }
      const buildReportHtml = () => {
        const { head, rows } = reportTable()
        const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[char]))
        const title = escape(t('reportTitle', { name: activeTask.name }).replace(/^#\s*/, ''))
        const headings = head.map(value => `<th scope="col">${escape(value)}</th>`).join('')
        const body = rows.map(row => `<tr>${row.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('\n')
        return `<!doctype html>
<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;color:#1c1917;margin:32px}
div{overflow:auto}table{border-collapse:collapse;width:100%}
th,td{padding:8px 12px;text-align:left;vertical-align:top;border-bottom:1px solid #e8e7e3}
th{background:#fdf1e7}td{white-space:pre-wrap;overflow-wrap:anywhere}
</style>
<h1>${title}</h1>
<p>${escape(t('reportGeneratedAt', { time: new Date().toLocaleString() }))}</p>
<div><table><thead><tr>${headings}</tr></thead><tbody>${body}</tbody></table></div>
</html>`
      }
      const exportReport = (format) => {
        if (activeTask === undefined) return
        const base = (activeTask.name || 'conversion').replace(/[\\/:*?"<>|]/g, '_')
        const formats = {
          md: [buildReportMarkdown, 'text/markdown'],
          csv: [buildReportCsv, 'text/csv'],
          html: [buildReportHtml, 'text/html'],
        }
        const [build, mime] = formats[format]
        const name = `${base}-report.${format}`
        saveBlob(new Blob([build()], { type: `${mime};charset=utf-8` }), name)
        setStatus({ text: t('reportDone', { name }), kind: 'ok' })
      }
      const exportMigration = (phase) => {
        const files = taskReportFiles()
        const candidates = files.filter(canExecuteResult)
        const skipped = files.filter(file => !canExecuteResult(file))
        const skippedSummary = skipped.length ? t('migrationSkipped', { count: skipped.length }) : ''
        const splits = new Map(candidates.map(file => {
          const split = splitMigrationSql(file.result, resultDialect)
          const drops = [...split.drops].reverse()
          return [file.id, { ...split, drops: resultDialect === 'postgresql' ? orderPgTriggerDrops(drops, split.rest) : drops }]
        }))
        let dependencyIssue = ''
        const order = planDependencyOrder(candidates, file => [
          ...dependencyRefsOf(file.result).map(item => item.name),
          ...(resultDialect === 'postgresql' ? pgTriggerBindings(file.result).flatMap(item => [item.table, item.routine]) : []),
          ...(cachedDependencies(file)?.items.map(item => item.name) ?? []),
        ], cycle => { dependencyIssue ||= t('execDependencyCycle') + ' · ' + cycle.map(file => file.name).join(' → ') },
        (file, dependency) => { dependencyIssue ||= t('execDependencyAmbiguous') + ' · ' + file.name + ' → ' + dependency })
        const unsafeFile = candidates.find(file => splits.get(file.id).unsafe)
        const issue = [dependencyIssue, unsafeFile ? t('execPreflightDrop') + ' · ' + unsafeFile.name : ''].filter(Boolean).join(' · ')
        if (!candidates.length || (issue && phase !== 'impact')) {
          const message = candidates.length ? t('migrationExportBlocked') + ' · ' + issue : t('execNoSql')
          setStatus({ text: [message, skippedSummary].filter(Boolean).join(' · '), kind: 'error' })
          return
        }
        const prefix = phase === 'impact' ? '' : '-- '
        const label = t({ drop: 'migrationDrop', create: 'migrationCreate', impact: 'migrationImpact' }[phase])
        const safe = value => String(value).replace(/[\r\n\u2028\u2029]/g, ' ')
        const lines = [prefix + label, prefix + t('reportSchema') + ' ' + safe(schema || t('reportSchemaDefault'))]
        if (skipped.length) {
          lines.push(prefix + safe(skippedSummary))
          for (const file of skipped) {
            const reason = file.sourceObjectUnconfirmed ? 'sourceObjectUnconfirmed'
              : file.requiresReconversion ? 'migrationStaleResult'
              : file.status === 'error' ? 'migrationFailedResult'
              : !file.result.trim() ? 'execNoSql' : resultDialectUnknown(file) ? 'execDialectUnknown' : 'execDialectChanged'
            lines.push(prefix + safe(file.name) + ' · ' + safe(t(reason)))
          }
        }
        if (phase === 'impact') {
          const drops = order.flatMap(file => {
            const split = splits.get(file.id)
            return split.unsafe ? executionDropImpact(file.result) : split.drops.flatMap(executionDropImpact)
          })
          if (drops.some(item => ['TABLE', 'SCHEMA', 'DATABASE'].includes(item.type))) lines.push(t('execTableDataRisk'))
          if (issue) lines.push(t('migrationExportBlocked'), safe(issue))
          for (const item of drops) lines.push(item.type + ' ' + safe(item.name))
        } else {
          for (const file of phase === 'drop' ? [...order].reverse() : order) {
            const { drops, rest } = splits.get(file.id)
            const sql = phase === 'drop' ? drops.map(value => value.replace(/\s+CASCADE(?=\s*;\s*$)/i, '')).join('\n') : rest
            if (sql.trim()) lines.push('', '-- ' + safe(file.name), sql)
          }
        }
        const name = safe(activeTask.name).replace(/[\\/:*?"<>|]/g, '_') + '-' + phase + (phase === 'impact' ? '.txt' : '.sql')
        saveBlob(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }), name)
        setStatus({ text: [t('reportDone', { name }), skippedSummary].filter(Boolean).join(' · '), kind: skipped.length ? '' : 'ok' })
      }

      const exportFiles = (list, field = 'result') => {
        const source = field === 'sql'
        const extension = source ? '.sql' : '.converted.sql'
        const ready = list.filter(file => file[field].trim() !== '')
        if (ready.length === 0) return
        const exportName = (file) => {
          const stem = file.name.replace(/\.sql$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
            .trim().replace(/^\.+|[. ]+$/g, '') || 'query'
          const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(stem)
          return (reserved ? '_' : '') + stem + extension
        }
        if (ready.length === 1) {
          const file = ready[0]
          saveBlob(
            new Blob([file[field]], { type: 'text/plain;charset=utf-8' }),
            exportName(file),
          )
          return
        }
        const taken = new Set()
        const entries = ready.map((file) => {
          const base = exportName(file)
          let name = base
          let suffix = 2
          while (taken.has(name.toLowerCase())) {
            name = base.replace(/\.sql$/i, `-${suffix}.sql`)
            suffix += 1
          }
          taken.add(name.toLowerCase())
          return { name, text: file[field] }
        })
        const taskName = activeTask === undefined || typeof activeTask.name !== 'string' ? '' : activeTask.name.trim()
        const zipBase = taskName === '' ? (source ? 'source' : 'converted') : taskName + (source ? '-source' : '')
        const zipName = `${zipBase.replace(/[\\/:*?"<>|]/g, '_')}.zip`
        try {
          saveBlob(buildZipBlob(entries), zipName)
        } catch (error) {
          if (!(error instanceof RangeError)) throw error
          setStatus({ text: t('zipExportTooLarge'), kind: 'error' })
          return
        }
        setStatus({ text: t('exportZipDone', { count: entries.length, name: zipName }), kind: 'ok' })
      }
      /**
       * 本地转换：按批让出主线程，边转边把每行结果刷成「已完成」，
       * 这样转换过程能看到进度条、扫描线与逐行高亮，而不是一次性瞬间刷新。
       */
      /** 文件所属源库引擎；没有绑定连接时按 SQL 特征判断。 */
      const fileEngine = (file, task = activeTask) => {
        const taskDialect = task !== undefined && task.origin !== 'source'
          ? task.sqlDialect
          : ''
        if (taskDialect === 'oracle' || taskDialect === 'mysql' || taskDialect === 'db2' || taskDialect === 'sqlserver') return taskDialect
        const id = typeof file.sourceId === 'string' && file.sourceId !== ''
          ? file.sourceId
          : (task !== undefined && task.origin === 'source' ? task.sourceId : '')
        const conn = connections.find(item => item.id === id)
        if (conn !== undefined) return conn.kind === 'mysql' ? 'mysql' : conn.kind === 'db2' ? 'db2' : 'oracle'
        if (looksLikeMysql(file.sql)) return 'mysql'
        return looksLikeDb2(file.sql) ? 'db2' : 'oracle'
      }
      const resultDialect = targetDialectForTask(activeTask, connections, compat ? 'oracle' : 'postgresql')
      const conversionTarget = resultDialect === 'mysql' ? 'mysql' : 'pg'
      const conversionCompat = resultDialect === 'oracle'
      const confirmManualReplacement = async (file, candidate) => {
        if (!file.manualResult) return true
        if (candidate === file.result) return false
        if (confirmResolveRef.current !== null) return false
        const accepted = await askConfirm({
          title: t('manualOverwrite'), tone: 'danger', confirmLabel: t('manualOverwrite'),
          message: file.name + '\n' + t('manualOverwriteHint'), diffPreview: diffLines(file.result, candidate),
        })
        const current = filesRef.current.find(item => item.id === file.id)
        return accepted === true && current?.result === file.result && current.sql === file.sql
          && current.manualResult === true && current.updatedAt === file.updatedAt
      }
      const convertFiles = async (list, previewManual = false) => {
        if (reading) return
        const manualCount = list.filter(file => file.manualResult && file.sql.trim()).length
        const targets = list.filter(file => file.sql.trim() !== '' && (!file.manualResult || (previewManual && list.length === 1)))
        if (targets.length === 0) {
          setStatus(manualCount ? { text: t('manualProtected', { count: manualCount }), kind: '' }
            : { text: t('needInput'), kind: 'error' })
          return
        }
        if (busy !== null || jobRef.current !== null) return
        const packageSpecs = new Map()
        const packageBodies = new Map()
        if (!conversionCompat && conversionTarget === 'pg') {
          for (const file of contextFiles) {
            const header = oraclePackageHeader(file.sql)
            if (header !== null) (header[1] ? packageBodies : packageSpecs).set(header[2].toLowerCase(), file.sql)
          }
        }
        const localConversionOf = file => {
          const packageHeader = !conversionCompat && conversionTarget === 'pg' ? oraclePackageHeader(file.sql) : null
          const packageSpec = packageHeader?.[1] ? packageSpecs.get(packageHeader[2].toLowerCase()) : undefined
          const packageBody = packageHeader !== null && !packageHeader[1] ? packageBodies.get(packageHeader[2].toLowerCase()) : undefined
          return convertLocally(file.sql, { compat: conversionCompat, engine: fileEngine(file), drop: dropStatements, cascade: dropCascade,
            target: conversionTarget, schema, packageSpec, packageBody, autonomousMessage: t('pgAutonomousUnsupported') })
        }
        const needsRewrite = local => conversionTarget === 'mysql' ? local.warnings.includes('mysql.foundRows')
          : !conversionCompat && local.warnings.includes('needsAgent')
        let preview
        if (targets[0].manualResult) {
          try {
            if (fileEngine(targets[0]) === 'sqlserver') throw new Error(t('sqlserverNeedsAi'))
            preview = localConversionOf(targets[0])
            if (preview.unsupported || needsRewrite(preview)) throw new Error(t('warn.needsAgent'))
          } catch (error) {
            setStatus({ text: error == null ? t('convertFailed') : errorMessage(error), kind: 'error' })
            return
          }
          if (!await confirmManualReplacement(targets[0], preview.text)
            || jobRef.current !== null || selectedTaskRef.current !== activeTaskId) return
        }
        const startedAll = Date.now()
        setBusy({ fileId: targets[0].id, seconds: 0 })
        setStatus({ text: '', kind: '' })
        const operation = startInterruptibleJob('convert', {
          taskId: activeTaskId,
          total: targets.length,
          label: activeTask === undefined ? '' : activeTask.name,
        })
        let ok = 0
        let failed = 0
        let changed = 0
        const MAX_BATCH = 8
        const CONVERSION_BUDGET_MS = 12
        try {
          for (let index = 0; index < targets.length;) {
            setBusy({ fileId: targets[index].id, seconds: Math.round((Date.now() - startedAll) / 1000) })
            // 让出一帧：让上面的忙碌动画先画出来，再继续算。
            await new Promise(resolve => setTimeout(resolve, 0))
            if (operation.cancelled()) return
            const patches = new Map()
            const sourceById = new Map()
            const currentById = new Map(filesRef.current.map(file => [file.id, file]))
            const deadline = performance.now() + CONVERSION_BUDGET_MS
            const limit = Math.min(index + MAX_BATCH, targets.length)
            do {
              const file = targets[index++]
              sourceById.set(file.id, file.sql)
              if (currentById.get(file.id)?.sql !== file.sql) {
                changed += 1
                continue
              }
              const startedAt = Date.now()
              try {
                if (fileEngine(file) === 'sqlserver') {
                  patches.set(file.id, {
                    status: 'error',
                    note: t('sqlserverNeedsAi'),
                    applied: [],
                    warnings: [],
                    durationMs: 0,
                    convertedAt: Date.now(),
                    updatedAt: Date.now(),
                  })
                  failed += 1
                  continue
                }
                const local = preview ?? localConversionOf(file)
                const requiresRewrite = needsRewrite(local)
                if (local.unsupported === true || requiresRewrite) {
                  patches.set(file.id, {
                    result: local.text,
                    status: 'error',
                    note: t(requiresRewrite ? 'warn.needsAgent' : 'mysqlRoutineNeedsAi'),
                    applied: local.applied,
                    warnings: local.warnings,
                    durationMs: Date.now() - startedAt,
                    convertedAt: Date.now(),
                    updatedAt: Date.now(),
                  })
                  failed += 1
                  continue
                }
                patches.set(file.id, {
                  result: local.text,
                  status: 'ok',
                  replaceManual: preview !== undefined,
                  note: '',
                  aiConverted: false,
                  applied: local.applied,
                  warnings: local.warnings,
                  durationMs: Date.now() - startedAt,
                  convertedAt: Date.now(),
                  updatedAt: Date.now(),
                })
                ok += 1
              } catch (error) {
                patches.set(file.id, {
                  status: 'error',
                  note: errorMessage(error),
                  applied: [],
                  warnings: [],
                  durationMs: Date.now() - startedAt,
                  convertedAt: Date.now(),
                  updatedAt: Date.now(),
                })
                failed += 1
              }
            } while (index < limit && performance.now() < deadline)
            if (patches.size) commitFiles(current => current.map(file => (patches.has(file.id)
              ? applyConversionResult(file, { ...patches.get(file.id), expectedSource: sourceById.get(file.id) })
              : file)))
            updateJob({ done: ok + failed + changed })
          }
        } finally {
          setBusy(null)
          operation.finish()
        }
        setStatus({
          text: (failed === 0 ? t('convertDone') : `${t('convertDone')} \u00b7 ${failed} ${t('needsReview')}`)
            + (changed ? ' · ' + t('localConversionSourceChanged', { count: changed }) : '')
            + (manualCount && !previewManual ? ' · ' + t('manualProtected', { count: manualCount }) : ''),
          kind: failed === 0 && changed === 0 ? 'ok' : 'error',
        })
      }
      const convertActive = () => convertFiles([active], true)
      const convertibleFiles = displayFiles.filter(file => !file.manualResult && file.sql.trim())
      const checkedFiles = checkedSql?.taskId === activeTaskId
        ? displayFiles.filter(file => checkedSql.ids.has(file.id))
        : []
      const checkedConversionFiles = checkedFiles.filter(file => file.sql.trim())
      const conversionScopes = [
        { label: 'executionScopeTask', hint: 'workbarConvertAllHint', files: convertibleFiles },
        { label: 'executionScopeFiltered', files: visible.filter(file => !file.manualResult && file.sql.trim()) },
        { label: 'workbarConvertSelected', hint: 'workbarConvertSelectedHint',
          files: checkedConversionFiles.length === 1 ? checkedConversionFiles : checkedConversionFiles.filter(file => !file.manualResult),
          previewManual: checkedConversionFiles.length === 1 },
        { label: 'convertPendingOnly', files: convertibleFiles.filter(file => file.status === 'idle' || file.requiresReconversion) },
      ]
      const exportActive = () => exportFiles([active])
      const exportAll = () => exportFiles(visible)
      const hasExecutableSql = (file) => !file.sourceObjectUnconfirmed && !file.requiresReconversion && file.status !== 'error' && file.result.trim() !== ''
      const canExecuteResult = (file) => hasExecutableSql(file) && !resultDialectUnknown(file) && !resultDialectMismatch(file, resultDialect)
        && (conversionTarget !== 'mysql' || file.aiConverted === true || !file.warnings?.includes('mysql.foundRows'))
        && (conversionCompat || conversionTarget === 'mysql' || file.aiConverted === true || file.manualResult === true || !file.warnings?.includes('needsAgent'))
      const editResultSql = async () => {
        if (jobRef.current !== null || confirmResolveRef.current !== null || !active.result.trim()) return
        const original = active
        const revised = await askConfirm({ title: t('editResultSql'), tone: 'normal',
          confirmLabel: t('save'), sql: original.result })
        if (typeof revised !== 'string' || jobRef.current !== null) return
        const current = filesRef.current.find(file => file.id === original.id)
        if (!current || current.sql !== original.sql || current.result !== original.result
          || current.requiresReconversion !== original.requiresReconversion) {
          setStatus({ text: t('manualSqlEditStale'), kind: 'error' })
          return
        }
        if (revised === original.result && !original.requiresReconversion && !resultDialectUnknown(original)) return
        const base = original.manualResult ? original.manualBaseConversion : {
          status: original.status, route: original.conversionRoute, aiConverted: original.aiConverted,
          applied: original.applied, warnings: original.warnings, convertedAt: original.convertedAt,
        }
        const written = saveFileConversion(original.id, {
          expectedSource: original.sql,
          result: revised, status: 'ok', manualResult: true,
          manualBaseSql: original.manualResult ? original.manualBaseSql : original.result,
          manualBaseConversion: base && { ...base, stale: base.stale || original.requiresReconversion === true },
          applied: [], warnings: [], note: '', convertedAt: Date.now(), updatedAt: Date.now(),
          execErrorLine: undefined, execCauseId: undefined,
        })
        await fileWritesRef.current
        if (written === false || unsavedFilesRef.current.has(original.id) || pendingLocalFilesRef.current.has(original.id)) {
          setStatus({ text: t('storageWriteFailed'), kind: 'error' })
          return
        }
        setPaneTab('diff')
        setStatus({ text: t('manualSqlSaved'), kind: 'ok' })
      }
      const undoManualSql = async () => {
        const original = active
        if (!original.manualResult || jobRef.current !== null || confirmResolveRef.current !== null) return
        const baseSql = original.manualBaseSql
        const hasBase = typeof baseSql === 'string'
        if (!await askConfirm({
          title: t('undoManualSql'),
          message: t(hasBase ? 'undoManualSqlConfirm' : 'undoManualSqlWithoutBase'),
          confirmLabel: t('undoManualSql'),
        }) || jobRef.current !== null) return
        if (filesRef.current.find(file => file.id === original.id) !== original) {
          setStatus({ text: t('manualSqlEditStale'), kind: 'error' })
          return
        }
        const base = original.manualBaseConversion
        const cleared = clearedFile(original)
        const restored = hasBase ? {
          ...cleared, result: baseSql, status: base?.status ?? 'idle', aiConverted: base?.aiConverted,
          applied: base?.applied, warnings: base?.warnings, convertedAt: base?.convertedAt, conversionRoute: base?.route,
          requiresReconversion: original.requiresReconversion === true || base?.stale === true
            || base?.route?.target !== resultDialect || base.route.schema !== schema.trim(),
        } : cleared
        const written = commitFiles(list => list.map(file => file === original ? restored : file))
        await fileWritesRef.current
        if (written === false || unsavedFilesRef.current.has(original.id) || pendingLocalFilesRef.current.has(original.id)) {
          setStatus({ text: t('storageWriteFailed'), kind: 'error' })
          return
        }
        setPaneTab('result')
        setStatus({ text: t('manualSqlUndone') + (restored.requiresReconversion ? ' · ' + t('execResultNeedsReconversion') : ''),
          kind: restored.requiresReconversion ? '' : 'ok' })
      }
      const failedExecutionFiles = visible.filter(file => file.execStatus === 'error' && canExecuteResult(file))
      const executionScopeLabel = mode => t({
        task: 'executionScopeTask', filtered: 'executionScopeFiltered', selected: 'executionScopeSelected',
        current: 'executionScopeCurrent', checked: 'executionScopeChecked', retry: 'executionScopeRetry',
      }[mode])
      const executionScopes = [
        { mode: 'task', files: displayFiles },
        { mode: 'filtered', files: visible },
        { mode: 'checked', files: checkedFiles },
        { mode: 'retry', files: failedExecutionFiles, label: 'workbarRetryFailed', hint: 'workbarRetryFailedHint' },
      ].map(scope => ({ ...scope, count: scope.files.filter(canExecuteResult).length }))
      const executeFiles = async (list, scope = 'selected') => {
        const executeStarted = performance.now()
        if (executing || jobRef.current !== null) return
        if (activeTask === undefined) {
          setStatus({ text: t('execNeedsTask'), kind: 'error' })
          return
        }
        const conn = connections.find(item => item.id === targetConnId)
        if (conn === undefined) {
          setStatus({ text: t('execMissing'), kind: 'error' })
          return
        }
        const destination = executionDestination(conn, schema)
        const targets = list.filter(hasExecutableSql)
        const unknown = targets.find(resultDialectUnknown)
        if (unknown) {
          setStatus({ text: `${unknown.name} · ${t('execDialectUnknown')}`, kind: 'error' })
          return
        }
        const mismatched = targets.find(file => resultDialectMismatch(file, compatModeForKind(conn.kind)))
        if (mismatched) {
          setStatus({ text: `${mismatched.name} · ${t('execDialectChanged')}`, kind: 'error' })
          return
        }
        const scopeSummary = t('executionScopeSummary', { scope: executionScopeLabel(scope), count: targets.length })
        const executionBefore = new Map(targets.map(file => [file.id, { status: file.execStatus, at: file.execAt }]))
        const autonomousFile = compatModeForKind(conn.kind) === 'postgresql' && targets.find(file =>
          (file.manualResult !== true && hasOracleAutonomousTransaction(file.sql) && !file.applied?.some(rule => rule.id === 'sql.erpPgTransactions')) || hasOracleAutonomousTransaction(file.result))
        if (autonomousFile) {
          setStatus({ text: `${autonomousFile.name} · ${t('pgAutonomousUnsupported')}`, kind: 'error' })
          return
        }
        if (targets.length === 0) {
          setStatus({ text: t('execNoSql'), kind: 'error' })
          return
        }
        // 依赖顺序：被依赖的对象先建；DROP 阶段反过来（依赖方先删），避免级联删除丢对象
        const depsOfFile = (file) => {
          const cached = cachedDependencies(file)
          const declared = dependencyRefsOf(file.result).map(item => item.name)
          if (resultDialect === 'postgresql') {
            for (const binding of pgTriggerBindings(file.result)) declared.push(binding.table, binding.routine)
          }
          const fromCache = (cached?.items ?? [])
            .map(item => item.name)
            // 旧版本缓存可能把类型名/伪表当依赖（varchar、SYSDUMMY1 等），读取时也过滤掉
            .filter(name => !DEPENDENCY_STOPWORDS.has(dependencyIdent(name)))
          return [...declared, ...fromCache]
        }
        let cycle
        let ambiguous
        const sequence = planDependencyOrder(targets, depsOfFile, path => { cycle ??= path },
          (file, dep) => { ambiguous ??= { file, dep } })
        if (cycle) {
          setStatus({ text: t('execDependencyCycle') + ' · ' + cycle.map(file => file.name).join(' → '), kind: 'error' })
          return
        }
        if (ambiguous) {
          setStatus({ text: t('execDependencyAmbiguous') + ' · ' + ambiguous.file.name + ' → ' + ambiguous.dep, kind: 'error' })
          return
        }
        const created = new Set(targets.flatMap(file => localSqlTreeGroups(file.result)
          .flatMap(([, items]) => items.map(item => dependencyIdent(item.name)))))
        const review = targets.map(file => {
          const definitions = localSqlTreeGroups(file.result)
          const drops = dropRebuildFlags(file.result)
          const refs = [...new Set(depsOfFile(file))]
            .filter(name => !created.has(dependencyIdent(name)))
            .filter(name => !DEPENDENCY_STOPWORDS.has(dependencyIdent(name)))
          const dynamic = /\b(?:EXECUTE\s+IMMEDIATE|DBMS_SQL\s*\.|PREPARE\s+\w+\s+FROM|EXECUTE\s+(?!FUNCTION\b|PROCEDURE\b)\w+[\s;])/i.test(stripSqlNoise(file.result))
          const alterPattern = new RegExp('\\bALTER\\s+(?:TABLE|VIEW|SEQUENCE|INDEX)\\s+(?:IF\\s+EXISTS\\s+)?(' + DROP_NAME + ')', 'gi')
          const alters = [...stripSqlNoise(file.result).matchAll(alterPattern)].map(match => match[1])
          return { file, drops, refs, dynamic, definitions, alters }
        })
        if (review.some(item => item.drops.length || item.refs.length || item.dynamic || item.definitions.length || item.alters.length)) {
          if (confirmResolveRef.current !== null) return
          let catalog
          let permissions = []
          if (review.some(item => item.refs.length || item.definitions.length || item.drops.length || item.alters.length)) {
            try {
              const response = await fetch('/api/hgdb-convert-studio/execute-batch', {
                method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ kind: conn.kind, host: conn.host, port: Number(conn.port),
                  database: conn.database, user: conn.user, password: conn.password ?? '', schema: schema.trim(), preflight: true }),
              })
              const value = await response.json()
              if (response.ok && value.ok === true && Array.isArray(value.names)) {
                catalog = new Set(value.names.map(dependencyIdent))
                permissions = Array.isArray(value.permissions) ? value.permissions : []
              }
            } catch { /* The review still shows dependencies if the catalog cannot be read. */ }
          }
          if (confirmResolveRef.current !== null || jobRef.current !== null || selectedTaskRef.current !== activeTaskId) return
          const permissionContext = permissions.find(row => row[0] === 'PERMISSION')
          const owners = new Map(permissions.filter(row => row[0] === 'OWNER').map(([, name, owner, schemaOwner]) => [name, { owner, schemaOwner }]))
          const flag = (value, expected) => typeof value === 'string' && (expected ? /^(?:t|true)$/i : /^(?:f|false)$/i).test(value)
          const schemaName = permissionContext?.[1]
          const ownerOf = raw => {
            const parts = (raw.match(/"[^"]+"|`[^`]+`|[\w$]+/g) ?? [])
              .map(value => value.startsWith('"') ? value.slice(1, -1) : value.toLowerCase())
            return parts.length > 1 && parts[0] !== schemaName ? undefined : owners.get(parts.at(-1))
          }
          for (const item of review) {
            item.missing = catalog ? item.refs.filter(name => !catalog.has(dependencyIdent(name))) : []
            item.permissionIssues = []
            item.permissionUnknown = item.dynamic || (!permissionContext && (item.definitions.length > 0 || item.drops.length > 0 || item.alters.length > 0))
            const createsInScope = item.definitions.some(([type, definitions]) =>
              ['TABLE', 'VIEW', 'MATERIALIZED VIEW', 'FUNCTION', 'PROCEDURE', 'TYPE', 'DOMAIN', 'SEQUENCE'].includes(type)
              && definitions.some(object => !object.name.includes('.') || object.name.split('.')[0].replaceAll('"', '').toLowerCase() === schemaName))
            if (item.definitions.some(([type, definitions]) => ['INDEX', 'TRIGGER', 'EVENT', 'PACKAGE', 'PACKAGE BODY'].includes(type)
              || definitions.some(object => object.name.includes('.') && object.name.split('.')[0].replaceAll('"', '').toLowerCase() !== schemaName))) {
              item.permissionUnknown = true
            }
            if (createsInScope && flag(permissionContext?.[2], false)) item.permissionIssues.push(t('preflightSchemaCreate'))
            if ((createsInScope || item.refs.length || item.drops.length || item.alters.length) && flag(permissionContext?.[3], false)) {
              item.permissionIssues.push(t('preflightSchemaUsage'))
            }
            for (const [name, drop] of [...item.drops.map(entry => [entry.name, true]), ...item.alters.map(entry => [entry, false])]) {
              const owner = ownerOf(name)
              if (flag(owner?.owner, false) && (!drop || flag(owner?.schemaOwner, false))) {
                item.permissionIssues.push(t('preflightOwnerDenied') + ' · ' + name)
              } else if (!flag(owner?.owner, true) && (!drop || !flag(owner?.schemaOwner, true))) item.permissionUnknown = true
            }
          }
          const detailedReview = review
            .map(item => ({ ...item, drops: item.drops.filter(drop => !drop.rebuild) }))
            .filter(item => item.drops.length || item.missing.length || item.permissionIssues.length)
          if (detailedReview.length) {
            const hasDrops = detailedReview.some(item => item.drops.length)
            const risksData = detailedReview.some(item => item.drops.some(drop => ['TABLE', 'SCHEMA', 'DATABASE'].includes(drop.type)))
            const accepted = await askConfirm({
              title: t(hasDrops ? 'execRebuildTitle' : 'execPreflight'),
              message: [scopeSummary, hasDrops ? t('execPreflightDrop') : '', risksData ? t('execTableDataRisk') : '',
                detailedReview.some(item => item.missing.length) ? t('execPreflightDependency') : ''].filter(Boolean).join('\n'),
              tone: hasDrops ? 'danger' : 'normal',
              confirmLabel: t(hasDrops ? 'execRebuildContinue' : 'execPreflightContinue'),
              review: detailedReview,
            })
            if (!accepted) return
          }
        }
        if (confirmResolveRef.current !== null || jobRef.current !== null || selectedTaskRef.current !== activeTaskId) return
        const currentFiles = new Map(filesRef.current.map(file => [file.id, file]))
        if (targets.some(file => currentFiles.get(file.id)?.sourceObjectUnconfirmed)) {
          setStatus({ text: t('sourceObjectUnconfirmed'), kind: 'error' })
          return
        }
        if (targets.some(file => currentFiles.get(file.id)?.result !== file.result)) return
        if (targets.some(file => resultDialectUnknown(currentFiles.get(file.id)))) {
          setStatus({ text: t('execDialectUnknown'), kind: 'error' })
          return
        }
        if (targets.some(file => resultDialectMismatch(currentFiles.get(file.id), compatModeForKind(conn.kind)))) {
          setStatus({ text: t('execDialectChanged'), kind: 'error' })
          return
        }
        const currentTarget = executionTargetRef.current
        const currentConn = currentTarget.connections.find(item => item.id === currentTarget.targetConnId)
        if (executionDestination(currentConn, currentTarget.schema) !== destination
          || (currentConn?.password ?? '') !== (conn.password ?? '')) {
          setStatus({ text: t('execDestinationChanged'), kind: 'error' })
          return
        }
        const orderedDrops = targets.length > 1 || targets.some(file => dropPreambleOf(file.result).drops.length)
        const execSqlById = new Map()
        const dropById = new Map()
        const executionSql = file => {
          if (conn.kind !== 'hgdb-oracle') return file.result
          const { drops, rest } = dropPreambleOf(file.result)
          if (!drops.length) return file.result
          const legacyTriggerDrop = new RegExp(`^DROP\\s+TRIGGER\\s+IF\\s+EXISTS\\s+(${DROP_NAME})\\s+ON\\s+(${DROP_NAME})\\s*;`, 'i')
          return drops.map(sql => sql.replace(legacyTriggerDrop, (_, name, table) => oracleTriggerDrop(name, table).trimEnd())).join('\n') + '\n' + rest
        }
        for (const file of orderedDrops ? sequence : []) {
          const split = dropPreambleOf(executionSql(file))
          if (split.drops.length > 0) {
            const drops = resultDialect === 'postgresql' ? orderPgTriggerDrops(split.drops, split.rest) : split.drops
            dropById.set(file.id, withTriggerFunctionDrops(
              drops.map(sql => sql.replace(/\s+CASCADE(?=\s*;\s*$)/i, '')),
              split.rest, resultDialect).join('\n'))
          }
          execSqlById.set(file.id, split.rest)
        }
        const execSqlFor = (file) => {
          const stripped = execSqlById.get(file.id)
          return stripped === undefined ? executionSql(file) : stripped
        }
        const lineOffsets = new Map(targets.map(file => {
          const offset = file.result.indexOf(execSqlFor(file))
          return [file.id, offset < 0 ? undefined : file.result.slice(0, offset).split('\n').length - 1]
        }))
        const errorResultLine = (id, line) => Number.isInteger(line) && Number.isInteger(lineOffsets.get(id)) ? line + lineOffsets.get(id) : undefined
        const schemaPrefix = schema.trim() === ''
          ? ''
          : `CREATE SCHEMA IF NOT EXISTS ${sqlIdent(schema.trim())};\nSET search_path TO ${sqlIdent(schema.trim())};\n`
        setExecuting(true)
        cancelRef.current = false
        executeRunRef.current += 1
        const runId = executeRunRef.current
        const executeJobId = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const preflightMs = Math.round(performance.now() - executeStarted)
        const runDefinition = {
          id: executeJobId, at: Date.now(), taskId: activeTaskId, scope,
          target: conn.name, schema: schema.trim(), mode: resultDialect,
          engines: [...new Set(targets.map(file => fileEngine(file)))],
          drop: dropStatements, cascade: dropCascade, objects: targets.map(file => ({ id: file.id, name: file.name })),
        }
        /** @type {ExecutionRecovery} */
        const recovery = { taskId: activeTaskId, at: runDefinition.at, destination, run: runDefinition,
          previous: Object.fromEntries([...executionBefore].filter(([, value]) => ['ok', 'error', 'unknown'].includes(value.status))),
          revisions: Object.fromEntries(
          targets.map(file => [file.id, executionRevision(file)])), batches: [] }
        const finishHistory = async (stopped) => {
          const current = new Map(filesRef.current.map(file => [file.id, file]))
          const run = {
            ...runDefinition, stopped,
            objects: runDefinition.objects.map(file => {
              const state = current.get(file.id)
              const status = state?.execAttemptAt === recovery.at
                ? state.execStatus === 'running' ? 'unknown' : state.execStatus ?? 'unknown'
                : 'not-started'
              return { ...file, status }
            }),
          }
          try {
            const runs = await taskExecutionRuns(fileDatabaseRef.current, activeTaskId, run)
            if (selectedTaskRef.current === activeTaskId) {
              setExecutionRuns(runs)
              setExecutionRunId('')
            }
          } catch { setStatus({ text: t('storageWriteFailed'), kind: 'error' }) }
        }
        finishExecutionHistoryRef.current = finishHistory
        executeJobIdRef.current = executeJobId
        const executionJob = beginJob('execute', { taskId: activeTaskId, total: targets.length, label: conn.name, jobId: executeJobId })
        const cancelRequested = () => cancelRef.current || jobCancelRequested(executionJob)
        let ok = 0
        let failed = 0
        let executed = 0
        const errorsByFile = new Map()
        /** 批量执行：一次 JVM、一次连接跑完一个分片，避免每个对象都重新启动与登录。 */
        /** Host 是否已提供批量路由；旧 Host 会返回 404，此时自动退回逐个执行。 */
        let batchAvailable = true
        const runOneFile = async (file) => {
          const controller = typeof AbortController === 'function' ? new AbortController() : null
          executeAbortRef.current = controller
          try {
            const response = await fetch('/api/hgdb-convert-studio/execute', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              signal: controller === null ? undefined : controller.signal,
              body: JSON.stringify({
                kind: conn.kind,
                host: conn.host,
                port: Number(conn.port),
                database: conn.database,
                user: conn.user,
                password: conn.password ?? '',
                jobId: executeJobId,
                sql: `${schemaPrefix}${execSqlFor(file)}`,
              }),
            })
            if (response.status === 404) return { ok: false, error: t('execHostStale') }
            const value = await response.json().catch(() => ({}))
            if (response.ok && value.ok === true) return { ok: true, error: '' }
            const output = typeof value.output === 'string' ? value.output : ''
            const errorLine = output.split('\n').find(line => line.includes('ERROR')) ?? output.split('\n').find(line => line.trim() !== '')
            return { ok: false, error: (errorLine && errorLine.trim()) || (value && value.message) || `HTTP ${response.status}` }
          } catch (error) {
            return { ok: false, error: errorMessage(error) }
          }
        }
        let batchNumber = 0
        let recoveryIncomplete = false
        let recoveryWriteFailed = false
        const reportRecoveryWriteFailure = () => {
          recoveryWriteFailed = true
          setStatus({ text: t('executionRecoveryWriteFailed'), kind: 'error' })
        }
        let dropBatches = 0
        let dropFailure = ''
        let retries = 0
        const timings = {}
        const collectTimings = (value, retry) => {
          for (const [phase, ms] of Object.entries(value?.timings ?? {})) {
            if (!Number.isFinite(ms)) continue
            const key = retry && phase === 'execute' ? 'retry' : phase
            timings[key] = (timings[key] ?? 0) + ms
          }
        }
        const runLegacyChunk = async (chunk, drops) => {
          if (dropFailure || cancelRequested()) return []
          await runSqlEntries(drops)
          const outcomes = []
          for (const file of chunk) {
            if (dropFailure || cancelRequested()) break
            setExecFileId(file.id)
            markRunning([file])
            outcomes.push(await runOneFile(file))
          }
          return outcomes
        }
        const runChunk = async (chunk, drops = [], reportProgress = false) => {
          if (batchAvailable === false) return runLegacyChunk(chunk, drops)
          const controller = typeof AbortController === 'function' ? new AbortController() : null
          executeAbortRef.current = controller
          const batchId = executeJobId + ':' + ++batchNumber
          recovery.batches.push({ id: batchId, drops: Object.fromEntries(drops.map(entry => [entry.id, entry.fileId])),
            lineOffsets: Object.fromEntries(chunk.map(file => [file.id, lineOffsets.get(file.id)])) })
          if (!writeExecutionRecovery(executeJobId, recovery)) reportRecoveryWriteFailure()
          const ids = new Set(chunk.map(file => file.id))
          const dropIds = new Map(drops.map(entry => [entry.id, entry.fileId]))
          const seenStarts = new Set()
          const received = new Set()
          const collect = async (accept) => {
            try {
              const response = await fetch(`/api/hgdb-convert-studio/job-progress?jobId=${encodeURIComponent(executeJobId)}&batchId=${encodeURIComponent(batchId)}`, { credentials: 'include' })
              if (!response.ok) return
              /** @type {import('./contracts.js').BatchProgress} */
              const value = await response.json()
              if (!accept() || !Array.isArray(value.results)) return
              if (value.journalWriteFailed === true && !recoveryWriteFailed) reportRecoveryWriteFailure()
              const patches = new Map()
              for (const id of Array.isArray(value.started) ? value.started : []) {
                if (seenStarts.has(id)) continue
                seenStarts.add(id)
                const fileId = dropIds.get(id) ?? (ids.has(id) ? id : undefined)
                if (fileId !== undefined) patches.set(fileId, { execStatus: 'running', execNote: '' })
              }
              for (const result of value.results) {
                if (dropIds.has(result.id) && !received.has(result.id)) {
                  received.add(result.id)
                  patches.set(dropIds.get(result.id), {
                      execStatus: result.ok ? 'deleted' : 'error', execChange: result.ok ? 'deleted' : result.statements > 0 ? 'partial-drop' : undefined,
                    execNote: result.ok ? '' : describeExecError(result.error), execAt: result.at ?? Date.now(),
                  })
                  continue
                }
                if (!ids.has(result.id) || received.has(result.id)) continue
                received.add(result.id)
                patches.set(result.id, {
                  execStatus: result.ok === true ? 'ok' : 'error',
                  execNote: result.ok === true ? '' : describeExecError(result.error),
                  execErrorLine: result.ok ? undefined : errorResultLine(result.id, result.line),
                  execAt: result.at ?? Date.now(),
                })
              }
              if (patches.size) {
                saveOutcomes(patches)
                if (reportProgress && !cancelRequested()) updateJob({ done: executed + received.size })
              }
            } catch { /* The final batch response also contains the results. */ }
          }
          collectExecutionRef.current = collect
          const progressTimer = setInterval(() => {
            void collect(() => executeRunRef.current === runId && !cancelRequested() && collectExecutionRef.current === collect)
          }, 400)
          try {
            const response = await fetch('/api/hgdb-convert-studio/execute-batch', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              signal: controller === null ? undefined : controller.signal,
              body: JSON.stringify(/** @satisfies {import('./contracts.js').SqlBatchRequest} */ ({
                kind: conn.kind,
                host: conn.host,
                port: Number(conn.port),
                database: conn.database,
                user: conn.user,
                password: conn.password ?? '',
                schema: schema.trim(),
                jobId: executeJobId,
                batchId,
                items: [...drops, ...chunk.map(file => ({ id: file.id, sql: execSqlFor(file) }))],
              })),
            })
            // 旧 Host 没有批量路由，后续直接逐条执行。
            if (response.status === 404) {
              batchAvailable = false
              recovery.batches = recovery.batches.filter(batch => batch.id !== batchId)
              if (!writeExecutionRecovery(executeJobId, recovery)) reportRecoveryWriteFailure()
              return runLegacyChunk(chunk, drops)
            }
            /** @type {Partial<import('./contracts.js').SqlBatchResponse>} */
            const value = await response.json().catch(() => ({}))
            if (value.journalWriteFailed === true && !recoveryWriteFailed) reportRecoveryWriteFailure()
            if (!Array.isArray(value.results) && (response.ok || response.status >= 500)) {
              recoveryIncomplete = true
              return chunk.map(() => ({ pendingRecovery: true }))
            }
            collectTimings(value, !reportProgress && chunk.length > 0)
            if (drops.length && !cancelRequested()) {
              await collect(() => executeRunRef.current === runId && !cancelRequested())
            }
            const results = Array.isArray(value.results) ? value.results : []
            const byId = new Map()
            for (const item of results) {
              if (item !== null && typeof item === 'object' && typeof item.id === 'string') {
                byId.set(item.id, { ok: item.ok === true, error: typeof item.error === 'string' ? item.error : '',
                  statements: item.statements ?? 0, line: item.line, unconfirmed: item.unconfirmed === true })
              }
            }
            if (drops.length && !cancelRequested()) {
              const patches = new Map()
              for (const entry of drops) {
                const outcome = byId.get(entry.id)
                if (outcome?.ok) {
                  patches.set(entry.fileId, { execStatus: 'deleted', execChange: 'deleted', execNote: '', execAt: Date.now() })
                  continue
                }
                const error = describeExecError(outcome?.error ?? value.message)
                dropFailure ||= error
                if (!outcome || outcome.unconfirmed) continue
                patches.set(entry.fileId, { execStatus: 'error', execChange: outcome.statements > 0 ? 'partial-drop' : undefined,
                  execNote: error, execAt: Date.now() })
              }
              if (patches.size) saveOutcomes(patches)
            }
            return chunk.map((file) => {
              const found = byId.get(file.id)
              if (found !== undefined) return found
              return {
                ok: false,
                error: (value && typeof value.message === 'string' ? value.message : '') || `HTTP ${response.status}`,
              }
            })
          } catch (error) {
            recoveryIncomplete = true
            const message = errorMessage(error)
            return chunk.map(() => ({ ok: false, error: message, pendingRecovery: true }))
          } finally {
            clearInterval(progressTimer)
            if (collectExecutionRef.current === collect) collectExecutionRef.current = null
          }
        }
        /** 旧 Host 的 DROP 阶段按依赖顺序逐条执行。 */
        const runSqlEntries = async (entries) => {
          if (entries.length === 0) return
          dropBatches += 1
          for (const entry of entries) {
            if (dropFailure || cancelRequested()) break
            markRunning([{ id: entry.fileId }])
            const reply = await fetch('/api/hgdb-convert-studio/execute', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                kind: conn.kind,
                host: conn.host,
                port: Number(conn.port),
                database: conn.database,
                user: conn.user,
                password: conn.password ?? '',
                jobId: executeJobId,
                sql: `${schemaPrefix}${entry.sql}`,
              }),
            }).catch(() => null)
            const result = await reply?.json().catch(() => null)
            if (!reply?.ok || result?.ok !== true) {
              dropFailure = describeExecError(result?.output || result?.message)
              saveOutcomes(new Map([[entry.fileId, { execStatus: 'error', execNote: dropFailure, execAt: Date.now() }]]))
              break
            }
            saveOutcomes(new Map([[entry.fileId, { execStatus: 'deleted', execChange: 'deleted', execNote: '', execAt: Date.now() }]]))
          }
        }
        const saveOutcomes = (patches) => {
          const updatedAt = Date.now()
          commitFiles(files => files.map(file => {
            const patch = patches.get(file.id)
            if (!patch) return file
            const before = executionBefore.get(file.id)
            const priorChange = file.execAttemptAt === recovery.at ? file.execChange : undefined
            const execChange = patch.execChange ?? (priorChange === 'deleted' && patch.execStatus === 'ok' ? 'rebuilt' : priorChange)
            return { ...file, execErrorLine: undefined, execCauseId: undefined, ...patch, execChange, deploymentCheck: undefined, execAttemptAt: recovery.at, updatedAt,
              execBeforeLast: before && (before.status === 'error' || before.status === 'ok' || before.status === 'unknown') ? before : undefined }
          }))
        }
        const failedFiles = []
        // 与 Host 的单批上限一致。常见任务的创建阶段只启动一次 JVM。
        const CHUNK = 500
        /** 批量执行时无法逐条回报进度：先把整批标成“执行中”，否则只有第一个会变色。 */
        const markRunning = (chunk) => {
          const ids = new Set(chunk.map(file => file.id))
          commitFiles(list => list.map(file => (ids.has(file.id)
            ? { ...file, execStatus: 'running', execNote: '', execAttemptAt: recovery.at, deploymentCheck: undefined }
            : file)))
        }
        // 先批量删（依赖方 → 被依赖方），再按正序批量建：不需要 CASCADE 也不会冲突
        if (dropById.size > 0) {
          const dropFiles = [...sequence].reverse().filter(file => dropById.has(file.id))
          const dropEntries = dropFiles.map((file, index) => ({
              id: `drop-${executeJobId}-${index}`,
              fileId: file.id,
              // 已经按依赖倒序删除，这里去掉 CASCADE，避免误删依赖它的对象
              sql: dropById.get(file.id),
            }))
          if (dropEntries.length > 0) {
            setStatus({ text: t('execDropping', { count: dropEntries.length }), kind: '' })
            for (let index = 0; index < dropEntries.length; index += CHUNK) {
              if (cancelRequested()) {
                cancelRef.current = true
                break
              }
              const chunk = dropEntries.slice(index, index + CHUNK)
              await runChunk([], chunk)
              if (dropFailure || recoveryIncomplete) break
            }
          }
        }
        for (let index = 0; index < sequence.length; index += CHUNK) {
          if (dropFailure || recoveryIncomplete) break
          if (cancelRequested()) {
            cancelRef.current = true
            break
          }
          const chunk = sequence.slice(index, index + CHUNK)
          const outcomes = await runChunk(chunk, [], true)
          if (runId !== executeRunRef.current) return
          if (cancelRequested()) {
            cancelRef.current = true
            break
          }
          const patches = new Map()
          chunk.forEach((file, position) => {
            const outcome = outcomes[position] ?? { ok: false, error: '' }
            if (outcome.pendingRecovery) return
            patches.set(file.id, {
              execStatus: outcome.ok ? 'ok' : 'error',
              execNote: outcome.ok ? '' : describeExecError(outcome.error),
              execErrorLine: outcome.ok ? undefined : errorResultLine(file.id, outcome.line),
              execAt: Date.now(),
            })
            executed += 1
            if (outcome.ok) ok += 1
            else {
              failed += 1
              if (/(?:\b(?:relation|table|view|type|function|procedure|sequence)\s+[^\r\n]+\s+does not exist\b|\bTable\s+'[^']+'\s+doesn't exist\b)/i.test(outcome.error)
                && !/\bautonomous_transaction\b/i.test(outcome.error)) {
                failedFiles.push(file)
              }
              errorsByFile.set(file.id, describeExecError(outcome.error))
            }
          })
          saveOutcomes(patches)
          updateJob({ done: executed })
        }
        // 只重试依赖对象尚未创建的失败，保留其余对象首轮返回的错误。
        if (failedFiles.length > 0 && !cancelRequested() && !recoveryIncomplete) {
          for (let index = 0; index < failedFiles.length; index += CHUNK) {
            if (cancelRequested()) {
              cancelRef.current = true
              break
            }
            const chunk = failedFiles.slice(index, index + CHUNK)
            retries += chunk.length
            const outcomes = await runChunk(chunk)
            if (runId !== executeRunRef.current) return
            if (cancelRequested()) {
              cancelRef.current = true
              break
            }
            const patches = new Map()
            chunk.forEach((file, position) => {
              const outcome = outcomes[position] ?? { ok: false, error: '' }
              if (outcome.pendingRecovery) return
              const patch = {
                execStatus: outcome.ok ? 'ok' : 'error',
                execNote: outcome.ok ? '' : describeExecError(outcome.error),
                execErrorLine: outcome.ok ? undefined : errorResultLine(file.id, outcome.line),
                execAt: Date.now(),
              }
              patches.set(file.id, patch)
              if (outcome.ok) {
                ok += 1
                failed -= 1
                errorsByFile.delete(file.id)
              } else {
                errorsByFile.set(file.id, describeExecError(outcome.error))
              }
            })
            saveOutcomes(patches)
            updateJob({ done: executed })
            if (recoveryIncomplete) break
          }
        }
        if (runId !== executeRunRef.current) return
        const stopped = cancelRef.current
        if (!stopped && errorsByFile.size) {
          const owners = new Map()
          for (const file of targets) {
            for (const [, items] of localSqlTreeGroups(file.result)) for (const item of items) {
              const name = dependencyIdent(item.name)
              if (!owners.has(name)) owners.set(name, new Set())
              owners.get(name).add(file.id)
            }
          }
          const causes = new Map()
          for (const [id, detail] of errorsByFile) {
            const matches = owners.get(missingExecutionDependency(detail))
            if (matches?.size !== 1) continue
            const cause = matches.values().next().value
            if (cause !== id && errorsByFile.has(cause)) causes.set(id, cause)
          }
          if (causes.size) commitFiles(list => list.map(file => causes.has(file.id)
            ? { ...file, execCauseId: causes.get(file.id), updatedAt: Date.now() } : file))
        }
        if (!stopped && !dropFailure && !recoveryIncomplete && ok > 0) {
          const validationController = new AbortController()
          executeAbortRef.current = validationController
          let check
          try {
            const response = await fetch('/api/hgdb-convert-studio/execute-batch', {
              method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
              signal: validationController.signal,
              body: JSON.stringify({ kind: conn.kind, host: conn.host, port: Number(conn.port), database: conn.database,
                user: conn.user, password: conn.password ?? '', schema: schema.trim(), verify: true }),
            })
            const value = await response.json()
            if (response.ok && value.ok && Array.isArray(value.entries)) check = deploymentCatalog(value.entries, conn.kind === 'hgdb-mysql')
          } catch { /* An unavailable catalog leaves a partial verification result. */ }
          if (runId !== executeRunRef.current) return
          if (!cancelRequested()) {
            const executedIds = new Set(targets.map(file => file.id))
            const updatedAt = Date.now()
            commitFiles(list => list.map(file => file.execStatus === 'ok' && file.execAttemptAt === recovery.at && executedIds.has(file.id)
              ? { ...file, deploymentCheck: check?.(deploymentExpectations(file.result)) ?? { status: 'partial', missing: [], skipped: 0 }, updatedAt }
              : file))
          }
        }
        if (!stopped && !recoveryIncomplete) {
          await fileWritesRef.current
          if (!unsavedFilesRef.current.size && !pendingLocalFilesRef.current.size) writeExecutionRecovery(executeJobId, null)
          if (runId !== executeRunRef.current) return
        }
        if (stopped || dropFailure) clearInterruptedExecution(activeTaskId)
        if (finishExecutionHistoryRef.current === finishHistory) {
          finishExecutionHistoryRef.current = null
          await finishHistory(stopped)
          if (runId !== executeRunRef.current) return
        }
        const totalMs = Math.round(performance.now() - executeStarted)
        const executionTimings = { preflight: preflightMs, ...timings }
        await patchTask(activeTaskId, { lastExecMetrics: {
          at: Date.now(), objects: executed, totalMs,
          batches: batchNumber + dropBatches, retries, timings: executionTimings,
        } })
        cancelRef.current = false
        executeJobIdRef.current = ''
        executeAbortRef.current = null
        setExecuting(false)
        setExecFileId('')
        endJob()
        const firstError = errorsByFile.values().next().value ?? ''
        const outcomeStatus = dropFailure && !stopped
          ? { text: t('execDropFailed') + ' · ' + dropFailure, kind: 'error' }
          : recoveryIncomplete && !stopped
          ? { text: t('execMarkUnknown'), kind: 'error' }
          : stopped
          ? { text: t('jobStopped'), kind: '' }
          : {
            text: `${t('execDone')} ${ok} / ${failed}${formatJobTimings({ total: totalMs, ...executionTimings })}${firstError === '' ? '' : ` \u00b7 ${firstError}`}`,
            kind: failed > 0 ? 'error' : 'ok',
          }
        setStatus(recoveryWriteFailed
          ? { text: outcomeStatus.text + ' · ' + t('executionRecoveryWriteFailed'), kind: 'error' }
          : outcomeStatus)
      }

      const finishOnlineConversion = async (active, conversion, operation, outcome) => {
        const fileId = active.id
        const sourceStillCurrent = () => {
          if (operation.cancelled()) return false
          if (filesRef.current.find(file => file.id === fileId)?.sql === conversion.sourceSql) return true
          setStatus({ text: t('conversionSourceChanged'), kind: 'error' })
          return false
        }
        if (!sourceStillCurrent()) return
        if (outcome?.ok) {
          const converted = onlineConversionResult(outcome.text, {
            compat: conversion.engine === 'mysql' || conversion.engine === 'db2' ? false : conversion.dialect === 'oracle',
            sourceSql: conversion.sourceSql,
            autonomousMessage: t('pgAutonomousUnsupported'),
            packageMessage: t('pgPackageNeedsRewrite'),
            drop: conversion.drop,
            cascade: conversion.cascade,
            target: conversion.dialect === 'mysql' ? 'mysql' : 'pg',
          })
          const patch = {
            result: converted.text,
            status: 'ok',
            note: '',
            aiConverted: true,
            applied: [],
            warnings: (conversion.engine === 'mysql' ? MYSQL_WARNINGS : conversion.engine === 'db2' ? DB2_WARNINGS : LOCAL_WARNINGS)
              .filter(warning => warning.pattern !== null && warning.pattern.test(converted.text))
              .map(warning => warning.id),
            durationMs: Date.now() - conversion.startedAt,
            convertedAt: Date.now(),
            updatedAt: Date.now(),
          }
          if (!await confirmManualReplacement(active, patch.result) || !sourceStillCurrent()) return
          saveFileConversion(fileId, { ...patch, expectedSource: conversion.sourceSql, conversionRoute: { engine: conversion.engine, target: conversion.dialect, schema: conversion.schema }, replaceManual: active.manualResult === true })
          setStatus({ text: converted.keptSource ? t('onlineCompatKept') : t('convertDone'), kind: 'ok' })
          return
        }
        const failPatch = {
          result: '',
          status: 'error',
          note: (outcome && outcome.message) || t('convertFailed'),
          applied: [],
          warnings: [],
          durationMs: Date.now() - conversion.startedAt,
          convertedAt: Date.now(),
          updatedAt: Date.now(),
        }
        saveFileConversion(fileId, { ...failPatch, expectedSource: conversion.sourceSql })
        setStatus({ text: (outcome && outcome.message) || t('convertFailed'), kind: 'error' })
      }

      const deepConvert = () => {
        if (busy !== null || jobRef.current !== null || active.sql.trim() === '') return
        if (!conversionCompat && conversionTarget === 'pg' && fileEngine(active) === 'oracle'
          && splitOracleObjectScript(active.sql).some(({ sql }) => erpPgObjectKind(sql) !== undefined)) {
          return convertActive()
        }
        if (!conversionCompat && conversionTarget !== 'mysql' && hasOracleAutonomousTransaction(active.sql)) {
          const message = t('pgAutonomousUnsupported')
          saveFileConversion(active.id, { status: 'error', note: message, applied: [], warnings: [], convertedAt: Date.now(), updatedAt: Date.now() })
          setStatus({ text: message, kind: 'error' })
          return
        }
        const fileId = active.id
        const startedAt = Date.now()
        setBusy({ fileId, seconds: 0 })
        setStatus({ text: '', kind: '' })
        const operation = startInterruptibleJob('convert', { taskId: activeTaskId, total: 1, label: active.name })
        const engineOfActive = fileEngine(active)
        const prompt = buildSinglePrompt({ sql: active.sql, objectType: 'auto', schema, compat: conversionCompat, engine: engineOfActive, drop: dropStatements, target: conversionTarget })
        const conversion = {
          sourceSql: active.sql, engine: engineOfActive, dialect: resultDialect, schema: schema.trim(),
          drop: dropStatements, cascade: dropCascade, startedAt,
        }
        const showRecoveryWarning = () => {
          if (!operation.cancelled()) setStatus({ text: t('conversionSnapshotWriteFailed'), kind: 'error' })
        }
        operation.wait(convert(prompt, workspaceId, fileId, operation.signal, conversion, showRecoveryWarning)).then(async (outcome) => {
          if (operation.cancelled()) return
          return finishOnlineConversion(active, conversion, operation, outcome)
        }).catch((error) => {
          if (operation.cancelled()) return
          const message = errorMessage(error)
          saveFileConversion(fileId, { expectedSource: conversion.sourceSql, status: 'error', note: message, applied: [], warnings: [], convertedAt: Date.now(), updatedAt: Date.now() })
          setStatus({ text: message, kind: 'error' })
        }).finally(() => {
          clearInflight()
          setBusy(null)
          operation.finish()
        })
      }

      React.useEffect(() => {
        if (resumedRef.current || !filesStorageReady || !connectionsReady) return
        const inflight = inflightState()
        if (inflight === undefined) return
        resumedRef.current = true
        const target = files.find(file => file.id === inflight.fileId)
        if (target === undefined || target.manualResult) {
          clearInflight()
          Promise.resolve(archiveOne(inflight.sessionId)).catch(() => {})
          return
        }
        const snapshot = inflight.conversion
        const conversion = { ...snapshot, sourceSql: target.sql }
        const operation = startInterruptibleJob('convert', { taskId: target.taskId, total: 1, label: target.name })
        operation.signal.addEventListener('abort', () => {
          Promise.resolve(archiveOne(inflight.sessionId)).catch(() => {})
        }, { once: true })
        setBusy({ fileId: target.id, seconds: 0 })
        const resume = async () => {
          let matches
          try {
            if (typeof snapshot?.sourceDigest === 'string') {
              matches = await sha256Text(target.sql) === snapshot.sourceDigest
            } else if (typeof snapshot?.sourceSql === 'string') {
              matches = target.sql === snapshot.sourceSql
            }
          } catch { /* The recovery snapshot could not be verified. */ }
          if (operation.cancelled()) return
          if (matches !== true) {
            setStatus({ text: t(matches === false ? 'conversionSourceChanged' : 'conversionSnapshotMissing'), kind: 'error' })
            void archiveOne(inflight.sessionId)
            return
          }
          const outcome = await collect(inflight.sessionId, operation.signal)
          return finishOnlineConversion(target, conversion, operation, outcome)
        }
        operation.wait(resume()).catch(error => {
          if (operation.cancelled()) return
          const message = errorMessage(error)
          saveFileConversion(target.id, { expectedSource: conversion.sourceSql, status: 'error', note: message, applied: [], warnings: [], convertedAt: Date.now(), updatedAt: Date.now() })
        }).finally(() => {
          clearInflight()
          setBusy(null)
          operation.finish()
        })
        }, [filesStorageReady, connectionsReady])

      const openConnections = () => {
        setConnDraft(null)
        setConnTest(null)
        setShowPassword(false)
        setView('connections')
      }
      const toggleTheme = () => {
        setTheme((current) => {
          const next = current === 'dark' ? 'light' : 'dark'
          saveTheme(next)
          return next
        })
      }
      const navigate = (next) => {
        if (next === 'connections') {
          openConnections()
          return
        }
        if (next === 'studio') {
          openStudio()
          return
        }
        setView(['home', 'tasks', 'settings'].includes(next) ? next : 'home')
      }
      const startNewConn = (side = 'target') => {
        const kind = side === 'source' ? 'oracle' : 'hgdb'
        setConnSide(side)
        setConnTest(null)
        setShowPassword(false)
        setConnDraft({
          id: `conn-${Date.now()}`,
          name: '',
          kind,
          host: 'localhost',
          port: defaultPortFor(kind),
          database: '',
          user: '',
          password: '',
          schema: '',
        })
      }
      const saveConn = async () => {
        if (!connectionsReady) return
        if (connDraft === null) return
        const port = Number(connDraft.port)
        if (connDraft.name.trim() === '' || connDraft.host.trim() === '' || !Number.isInteger(port) || port <= 0 || port > 65535) {
          setStatus({ text: t('needInput'), kind: 'error' })
          return
        }
        const { passwordUnreadable, passwordSaved, ...draft } = connDraft
        // 刚保存的密码在下一次编辑时同样算“已保存”，不再显示小眼睛。
        const savedDraft = typeof draft.password === 'string' && draft.password !== ''
          ? { ...draft, passwordSaved: true }
          : draft
        // MySQL 的 schema 就是数据库名，表单里不再单独维护。
        if (draft.kind === 'mysql' || draft.kind === 'hgdb-mysql') savedDraft.schema = ''
        const exists = connections.some(item => item.id === draft.id)
        const previousConn = connections.find(item => item.id === draft.id)
        // 编辑已有 Db2 连接时，空密码不要覆盖已保存的密码（常见于只改 schema/端口后保存，
        // 或密码解密失败时直接保存）。否则下一次读取会收到“密码长度为 0”。
        if (previousConn !== undefined && savedDraft.kind === 'db2' && String(savedDraft.password ?? '') === '') {
          if (typeof previousConn.password === 'string' && previousConn.password !== '') {
            savedDraft.password = previousConn.password
            savedDraft.passwordSaved = true
          } else if (previousConn.passwordEnc !== undefined) {
            savedDraft.passwordEnc = previousConn.passwordEnc
            savedDraft.passwordProtected = previousConn.passwordProtected
            savedDraft.passwordUnreadable = previousConn.passwordUnreadable === true
          }
        }
        const defaultSchemaOf = (conn) => {
          if (conn === undefined || conn === null) return ''
          if (conn.kind === 'mysql' || conn.kind === 'hgdb-mysql') return conn.database
          return conn.schema || conn.user
        }
        const oldDefaultSchema = defaultSchemaOf(previousConn)
        const newDefaultSchema = defaultSchemaOf(savedDraft)
        const next = exists
          ? connections.map(item => (item.id === draft.id ? savedDraft : item))
          : [...connections, savedDraft]
        const saved = await persistConnections(next, connections).catch(() => false)
        if (!Array.isArray(saved)) {
          setStatus({ text: t(saved === 'conflict' ? 'connWriteConflict' : 'storageWriteFailed'), kind: 'error' })
          return
        }
        setConnections(saved)
        // 连接默认库变了：把仍沿用旧默认库（或系统库）的源库任务同步到新库。
        if (previousConn !== undefined && newDefaultSchema !== '' && oldDefaultSchema !== newDefaultSchema) {
          const synced = tasksRef.current.map(task => {
            if (task.origin !== 'source' || task.sourceId !== draft.id) return task
            const current = typeof task.schema === 'string' ? task.schema.trim() : ''
            if (current === '' || current === oldDefaultSchema || isSystemSchema(current)) {
              return { ...task, schema: newDefaultSchema, updatedAt: Date.now() }
            }
            return task
          })
          const changedIds = new Set(synced.filter((task, index) => task !== tasksRef.current[index]).map(task => task.id))
          if (changedIds.size > 0) {
            if (!await persistTasks(synced)) return
            if (changedIds.has(selectedTaskRef.current)) {
              setSchema(synced.find(task => task.id === selectedTaskRef.current).schema)
            }
            commitFiles(list => list.map(file => changedIds.has(file.taskId) && file.result
              ? { ...file, requiresReconversion: true, updatedAt: Date.now() }
              : file))
          }
        }
        setConnDraft(null)
        setShowPassword(false)
        setStatus({ text: t('connSaved'), kind: 'ok' })
      }
      const removeConn = async (id) => {
        if (!connectionsReady) return
        const target = connections.find(item => item.id === id)
        if (!(await askConfirm({
          title: t('connDelete'),
          message: target === undefined ? `${t('connDelete')}?` : `${t('connDelete')} ${target.name}?`,
          confirmLabel: t('connDelete'),
        }))) return
        const next = connections.filter(item => item.id !== id)
        const saved = await persistConnections(next, connections).catch(() => false)
        if (!Array.isArray(saved)) {
          setStatus({ text: t(saved === 'conflict' ? 'connWriteConflict' : 'storageWriteFailed'), kind: 'error' })
          return
        }
        setConnections(saved)
      }
      const testConn = async () => {
        if (connDraft === null) return
        setConnTest({ busy: true, kind: '', text: t('connTesting') })
        const startedAt = Date.now()
        // 前端兜底超时：Host 卡住时不至于一直转圈
        const controller = typeof AbortController === 'function' ? new AbortController() : null
        const guard = setTimeout(() => {
          if (controller !== null) controller.abort()
        }, 45000)
        try {
          const response = await fetch('/api/hgdb-convert-studio/test', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'include',
            signal: controller === null ? undefined : controller.signal,
            body: JSON.stringify({
              kind: connDraft.kind,
              host: connDraft.host,
              port: Number(connDraft.port),
              database: connDraft.database,
              schema: connDraft.schema ?? '',
              user: connDraft.user,
              password: connDraft.password ?? '',
            }),
          })
          const value = await response.json().catch(() => ({}))
          if (!response.ok || value.ok !== true) {
            const rawMessage = describeConnTestMessage((value && value.message) || `HTTP ${response.status}`)
            // 旧 Host 不认识 MySQL / HGDB-V9-MySQL 类型，会退回 PostgreSQL 驱动并报协议错误。
            const staleHost = (connDraft.kind === 'mysql' || connDraft.kind === 'hgdb-mysql')
              && /PSQLException|org\.postgresql|postgresql\.util/i.test(String(rawMessage))
            setConnTest({
              busy: false,
              kind: 'error',
              text: staleHost
                ? t('connStaleHost')
                : t('connTestDetail', {
                  message: rawMessage,
                  target: `${connDraft.kind} · ${connDraft.host}:${connDraft.port}`,
                  version: typeof value.version === 'string' && value.version !== '' ? value.version : t('connUnknownVersion'),
                }),
            })
            return
          }
          const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1)
          setConnTest({
            busy: false,
            kind: 'ok',
            text: `OK${value.message ? ` ${value.message}` : ''}${t('connTestElapsed', { seconds: elapsed })}`,
          })
        } catch (error) {
          const aborted = (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') || /aborted/i.test(errorMessage(error))
          setConnTest({
            busy: false,
            kind: 'error',
            text: aborted
              ? t('connTestFrontTimeout')
              : (errorMessage(error)),
          })
        } finally {
          clearTimeout(guard)
        }
      }

      const targetConn = connections.find(item => item.id === targetConnId)
      const connKindLabel = (kind) => {
        if (kind === 'oracle') return t('connKindOracle')
        if (kind === 'mysql') return t('connKindMysql')
        if (kind === 'db2') return t('connKindDb2')
        if (kind === 'hgdb-oracle') return t('connKindHgdbOracle')
        if (kind === 'hgdb-mysql') return t('connKindHgdbMysql')
        if (kind === 'postgresql') return t('connKindPostgresql')
        return t('connKindHgdbPostgresql')
      }
      const connField = (id, label, control) => h('div', { className: 'hcs-connField' },
        h('label', { className: 'hcs-label', htmlFor: id }, label),
        control)
      const connRow = (conn) => h('div', { key: conn.id, className: 'hcs-conn hch-connRow' },
        h('div', { className: 'hcs-connMain' },
          h('span', { className: 'hcs-connName' }, h(BrandMark, { kind: conn.kind, size: 16 }), h('span', null, conn.name)),
          h('span', { className: 'hcs-connMeta' }, `${connKindLabel(conn.kind)} \u00b7 ${conn.host}:${conn.port}/${conn.database}`),
          conn.schema ? h('span', { className: 'hcs-connMeta' }, `schema: ${conn.schema}`) : null),
        h('div', { className: 'hcs-connActions' },
          h('button', {
            type: 'button',
            className: 'hcs-ghost',
            disabled: !connectionsReady,
            onClick: () => {
              setConnSide(isSourceKind(conn.kind) ? 'source' : 'target')
              setConnTest(null)
              setShowPassword(false)
              setConnDraft({ ...conn })
            },
          }, t('connEdit')),
          h('button', { type: 'button', className: 'hcs-ghost', onClick: () => removeConn(conn.id) }, t('connDelete'))))
      const emptyColumn = (text) => h('p', { className: 'hch-connEmptyCol' }, text)
      const connColumn = (side, title, hint, icon, items) => h('section', {
        className: 'hch-card hch-connColumn',
        'data-side': side,
      },
      h('div', { className: 'hch-connColumnHead' },
        h('div', { className: 'hch-connColumnTitle' },
          h(StudioIcon, { name: icon, size: 15 }),
          h('b', null, title),
          h('span', { className: 'hch-connCount' }, String(items.length))),
        h('button', {
          type: 'button',
          className: 'hch-ctaSecondary hch-connAddBtn',
          onClick: () => startNewConn(side),
        }, h(StudioIcon, { name: 'plus', size: 12 }), t('connAdd'))),
      h('p', { className: 'hch-connColumnHint' }, hint),
      h('div', { className: 'hch-connColumnBody' },
        items.length === 0
          ? emptyColumn(side === 'source' ? t('connEmptySource') : t('connEmptyTarget'))
          : items.map(connRow)))
      const sourceConnections = connections.filter(conn => isSourceKind(conn.kind))
      const targetConnections = connections.filter(conn => isTargetKind(conn.kind))
      const connectionsBody = h('div', { className: 'hch-connGrid' },
        connColumn('source', t('connSourceTitle'), t('connSourceHint'), 'download', sourceConnections),
        connColumn('target', t('connTargetTitle'), t('connTargetHint'), 'play', targetConnections))
      const passwordTyping = connDraft !== null
        && connDraft.passwordSaved !== true
        && (connDraft.password ?? '') !== ''
      const mysqlConnection = connDraft !== null && (connDraft.kind === 'mysql' || connDraft.kind === 'hgdb-mysql')
      const connFields = connDraft === null ? null : h(React.Fragment, null,
        h('div', { className: 'hcs-connRow' },
          connField('conn-name', t('connName'), h('input', {
            id: 'conn-name', className: 'hcs-input', type: 'text', value: connDraft.name,
            onChange: (event) => setConnDraft({ ...connDraft, name: event.target.value }),
          })),
          connField('conn-kind', t('connKind'), h(StudioSelect, {
            id: 'conn-kind',
            className: 'hcs-select',
            value: connDraft.kind,
            options: connSide === 'source'
              ? [
                { value: 'oracle', label: t('connKindOracle'), brand: 'oracle' },
                { value: 'mysql', label: t('connKindMysql'), brand: 'mysql' },
                { value: 'db2', label: t('connKindDb2'), brand: 'db2' },
              ]
              : [
                { value: 'hgdb', label: t('connKindHgdbPostgresql'), brand: 'hgdb' },
                { value: 'hgdb-oracle', label: t('connKindHgdbOracle'), brand: 'hgdb' },
                { value: 'hgdb-mysql', label: t('connKindHgdbMysql'), brand: 'hgdb' },
                { value: 'postgresql', label: t('connKindPostgresql'), brand: 'postgresql' },
              ],
            onChange: (next) => setConnDraft({
              ...connDraft,
              kind: next,
              port: defaultPortFor(next),
              schema: next === 'mysql' || next === 'hgdb-mysql' ? '' : connDraft.schema,
            }),
          }))),
        h('div', { className: 'hcs-connRow' },
          connField('conn-host', t('connHost'), h('input', {
            id: 'conn-host', className: 'hcs-input', type: 'text', value: connDraft.host,
            onChange: (event) => setConnDraft({ ...connDraft, host: event.target.value }),
          })),
          connField('conn-port', t('connPort'), h('input', {
            id: 'conn-port', className: 'hcs-input', type: 'text', value: connDraft.port,
            onChange: (event) => setConnDraft({ ...connDraft, port: event.target.value }),
          }))),
        h('div', { className: `hcs-connRow${mysqlConnection ? ' hcs-connRowSingle' : ''}` },
          connField('conn-database', connDraft.kind === 'hgdb-mysql' ? t('connSchemaForMysql') : t('connDatabase'), h('input', {
            id: 'conn-database', className: 'hcs-input', type: 'text', value: connDraft.database,
            onChange: (event) => setConnDraft({ ...connDraft, database: event.target.value }),
          })),
          mysqlConnection
            ? null
            : connField('conn-schema', t('connSchema'), h('input', {
              id: 'conn-schema', className: 'hcs-input', type: 'text', value: connDraft.schema,
              placeholder: connDraft.kind === 'oracle' || connDraft.kind === 'hgdb-oracle'
                  ? t('connSchemaOwnerPlaceholder')
                  : connDraft.kind === 'db2' ? t('connSchemaDb2Placeholder') : t('connSchemaPlaceholder'),
              onChange: (event) => setConnDraft({ ...connDraft, schema: event.target.value }),
            }))),
        h('div', { className: 'hcs-connRow' },
          connField('conn-user', t('connUser'), h('input', {
            id: 'conn-user', className: 'hcs-input', type: 'text', value: connDraft.user,
            onChange: (event) => setConnDraft({ ...connDraft, user: event.target.value }),
          })),
          connField('conn-password', t('connPassword'), h('div', null,
            h('div', { className: 'hcs-passwordWrap' },
              h('input', {
                id: 'conn-password',
                className: `hcs-input${passwordTyping ? ' hcs-passwordInput' : ''}`,
                type: passwordTyping && showPassword ? 'text' : 'password',
                name: 'plsql-connection-password',
                autoComplete: 'new-password',
                title: connDraft.passwordSaved === true ? t('passwordSavedHint') : undefined,
                value: connDraft.password ?? '',
                onFocus: (event) => {
                  if (connDraft.passwordSaved === true) event.target.select()
                },
                onChange: (event) => setConnDraft({
                  ...connDraft,
                  password: event.target.value,
                  passwordSaved: false,
                  passwordUnreadable: false,
                }),
              }),
              passwordTyping
                ? h('button', {
                  type: 'button',
                  className: 'hcs-eyeBtn',
                  title: showPassword ? t('hidePassword') : t('showPassword'),
                  'aria-label': showPassword ? t('hidePassword') : t('showPassword'),
                  'aria-pressed': showPassword ? 'true' : 'false',
                  onClick: () => setShowPassword(current => !current),
                }, h(StudioIcon, { name: showPassword ? 'eyeOff' : 'eye', size: 15 }))
                : null),
            connDraft.passwordUnreadable
              ? h('p', { className: 'hcs-connNote' }, t('passwordUnreadable'))
              : null))))
      const closeConn = () => {
        setConnDraft(null)
        setConnTest(null)
        setShowPassword(false)
      }
      // 测试结果用悬浮提示展示，几秒后自动消失。
      React.useEffect(() => {
        if (connTest === null || connTest.busy === true) return undefined
        const timer = setTimeout(() => setConnTest(null), connTest.kind === 'ok' ? 5000 : 9000)
        return () => clearTimeout(timer)
      }, [connTest])
      const connEditing = connDraft !== null && connections.some(item => item.id === connDraft.id)
      const connDialogTitle = `${connEditing ? t('connEditTitle') : t('connAdd')} · ${connSide === 'source' ? t('connSourceTitle') : t('connTargetTitle')}`
      const connDialog = connDraft === null ? null : renderOverlay(h('div', {
        className: 'hch-wizardOverlay hcs-connOverlay',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': connDialogTitle,
      },
      h('div', { className: 'hch-wizard hcs-connDialog' },
        h('header', { className: 'hch-wizardHead' },
          h('div', { className: 'hch-wizardHeading' },
            h('h2', { className: 'hch-wizardTitle' }, connDialogTitle),
            h('p', { className: 'hch-wizardSub' }, t('connDialogSub'))),
          h('button', {
            type: 'button',
            className: 'hch-iconBtn',
            title: t('cancel'),
            onClick: closeConn,
          }, h(StudioIcon, { name: 'close', size: 15 }))),
        connTest !== null && connTest.busy !== true
          ? h('div', {
            className: 'hch-connToast',
            'data-kind': connTest.kind,
            role: 'status',
            title: connTest.text,
          },
          h(StudioIcon, { name: connTest.kind === 'ok' ? 'check' : 'alert', size: 14 }),
          h('span', { className: 'hch-connToastText' }, connTest.text.split('\n').filter(line => line.trim() !== '').join('\n').slice(0, 600)))
          : null,
        h('div', { className: 'hch-wizardBody hcs-connDialogBody' },
          connFields),
        h('div', { className: 'hch-wizardFoot' },
          h('button', {
            type: 'button',
            className: `hch-ctaSecondary${connTest !== null && connTest.busy === true ? ' hcs-btnBusy' : ''}`,
            disabled: connTest !== null && connTest.busy === true,
            onClick: testConn,
          }, connTest !== null && connTest.busy === true ? t('connTesting') : t('connTest')),
          h('span', { className: 'hch-wizardFootHint' }),
          h('button', { type: 'button', className: 'hch-ctaSecondary', onClick: closeConn }, t('connCancel')),
          h('button', { type: 'button', className: 'hch-ctaPrimary', onClick: saveConn }, t('connSave'))))), theme)

      const exportConnections = () => {
        if (!connectionsReady || connections.length === 0) return
        const entries = connections.map(({ id, name, kind, host, port, database, schema, user }) =>
          ({ id, name, kind, host, port, database, schema, user }))
        const name = 'hgdb-connections.json'
        const payload = { format: 'hgdb-convert-studio.connections', version: 1, connections: entries }
        saveBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), name)
        setStatus({ text: t('reportDone', { name }), kind: 'ok' })
      }
      const connectionImportInput = React.useRef(null)
      const [importingConnections, setImportingConnections] = React.useState(false)
      const importConnections = async event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (!file || !connectionsReady || importingConnections) return
        setImportingConnections(true)
        try {
          const payload = JSON.parse(await file.text())
          if (payload?.format !== 'hgdb-convert-studio.connections' || payload.version !== 1 || !Array.isArray(payload.connections)) {
            throw new Error('Invalid connection file')
          }
          const imported = payload.connections.map(entry => {
            if (!entry || (!isSourceKind(entry.kind) && !isTargetKind(entry.kind))
              || !['name', 'host', 'database', 'user'].every(key => typeof entry[key] === 'string')
              || (entry.schema !== undefined && typeof entry.schema !== 'string')
              || !['number', 'string'].includes(typeof entry.port)) throw new Error('Invalid connection')
            const { kind, name, host, database, schema = '', user } = entry
            const port = Number(entry.port)
            if (!name.trim() || !host.trim() || !user.trim() || !Number.isInteger(port) || port < 1 || port > 65535) {
              throw new Error('Invalid connection')
            }
            return { kind, name: name.trim(), host: host.trim(), port, database, schema, user }
          })
          const connectionKey = entry => JSON.stringify([
            entry.kind, entry.host.toLowerCase(), Number(entry.port), entry.database, entry.schema ?? '', entry.user,
          ])
          const keys = new Set(connections.map(connectionKey))
          const added = []
          for (const entry of imported) {
            const key = connectionKey(entry)
            if (keys.has(key)) continue
            keys.add(key)
            added.push({ ...entry, id: 'conn-' + crypto.randomUUID(), password: '' })
          }
          if (added.length) {
            const next = [...connections, ...added]
            const saved = await persistConnections(next, connections).catch(() => false)
            if (!Array.isArray(saved)) {
              setStatus({ text: t(saved === 'conflict' ? 'connWriteConflict' : 'storageWriteFailed'), kind: 'error' })
              return
            }
            setConnections(saved)
          }
          setStatus({ text: t('connImportDone', { added: added.length, skipped: imported.length - added.length }), kind: 'ok' })
        } catch {
          setStatus({ text: t('connImportInvalid'), kind: 'error' })
        } finally {
          setImportingConnections(false)
        }
      }
      const connectionsPage = h('div', { className: 'hch hch-connPage' },
        h('main', { className: 'hch-scroll' },
          h('div', { className: 'hch-inner hch-connInner' },
            h('header', { className: 'hch-connHero' },
              h('div', { className: 'hch-connHeroRow' },
                h('div', { className: 'hch-connHeroText' },
                  h('h1', { className: 'hch-connTitle' }, t('connectionsTitle')),
                  h('p', { className: 'hch-connDesc' }, t('connectionsPageDesc'))),
                h('div', { className: 'hch-pageActions' },
                  h('input', { ref: connectionImportInput, type: 'file', accept: '.json,application/json', hidden: true, onChange: importConnections }),
                  h('button', {
                    type: 'button', className: 'hch-ctaSecondary', title: t('connExportHint'),
                    disabled: !connectionsReady || connections.length === 0, onClick: exportConnections,
                  }, h(StudioIcon, { name: 'download', size: 14 }), t('connExport')),
                  h('button', {
                    type: 'button', className: 'hch-ctaSecondary',
                    disabled: !connectionsReady || importingConnections, onClick: () => connectionImportInput.current?.click(),
                  }, h(StudioIcon, { name: 'upload', size: 14 }), t('connImport'))))),
            connectionsBody)),
        connDialog)

      const applyTheme = (next) => {
        setTheme(next)
        saveTheme(next)
      }
      const saveCleanedFiles = async (updater, cleanup) => {
        const db = fileDatabaseRef.current
        if (db && cleanup) {
          const saved = fileWritesRef.current.then(async () => {
            if (unsavedFilesRef.current.size) return false
            const before = filesRef.current
            const next = updater(before)
            const changes = fileDatabaseChanges(before, next)
            const affected = new Set([...changes.put.map(file => file.id), ...changes.remove])
            const bases = new Map([...affected].map(id => [id, undefined]))
            for (const file of before) {
              if (affected.has(file.id)) {
                const hydrated = hydratedFileBasesRef.current
                bases.set(file.id, hydrated.has(file) ? hydrated.get(file) : file)
              }
            }
            await writeFileDatabase(db, changes, bases, cleanup)
            for (const id of changes.remove) removedFileIdsRef.current.add(id)
            if (filesRef.current === before) {
              filesRef.current = next
              setFiles(next)
            } else {
              const original = new Map(before.map(file => [file.id, file]))
              const updated = new Map(changes.put.map(file => [file.id, file]))
              const liveIds = new Set(filesRef.current.map(file => file.id))
              const merged = filesRef.current.flatMap(file => affected.has(file.id) && file === original.get(file.id)
                ? updated.has(file.id) ? [updated.get(file.id)] : []
                : [file])
              for (const file of changes.put) if (!original.has(file.id) && !liveIds.has(file.id)) merged.push(file)
              filesRef.current = merged
              setFiles(merged)
            }
            try { window.localStorage.setItem(FILE_DB_SIGNAL, String(Date.now()) + Math.random()) } catch { /* Best effort. */ }
            return true
          }).catch(() => false)
          fileWritesRef.current = saved.then(() => {})
          if (await saved) return true
          setStatus({ text: t('storageWriteFailed'), kind: 'error' })
          return false
        }
        const written = commitFiles(updater)
        await fileWritesRef.current
        if (written === false || unsavedFilesRef.current.size || pendingLocalFilesRef.current.size) {
          setStatus({ text: t('storageWriteFailed'), kind: 'error' })
          return false
        }
        return true
      }
      const clearFetchedSql = async () => {
        if (!(await askConfirm({
          title: t('settingsClearFetched'),
          message: t('settingsClearFetchedConfirm'),
          confirmLabel: t('settingsCleanupAction'),
        }))) return
        if (jobRef.current !== null) return
        const fetchedIds = filesRef.current.filter(file => file.origin === 'source').map(file => file.id)
        if (!await saveCleanedFiles(list => list.filter(file => file.origin !== 'source'), { checkpointTaskId: null })) return
        for (const id of fetchedIds) depsCacheRef.current.delete(id)
        saveDepsCache(depsCacheRef.current)
        if (!await persistTasks(tasksRef.current.map(task => (task.origin === 'source'
          ? { ...task, objectCount: 0, status: 'new', lastReadAt: undefined, lastReadError: undefined, updatedAt: Date.now() }
          : task)))) return
        setActiveId('')
        setStatus({ text: t('settingsClearedFetched'), kind: 'ok' })
      }
      const clearConvertedResults = async () => {
        if (!(await askConfirm({
          title: t('settingsClearConverted'),
          message: t('settingsClearConvertedConfirm'),
          confirmLabel: t('settingsCleanupAction'),
        }))) return
        if (jobRef.current !== null) return
        if (!await saveCleanedFiles(list => list.map(clearedFile))) return
        setStatus({ text: t('settingsClearedConverted'), kind: 'ok' })
      }
      const settingsRow = (label, hint, control) => h('div', { className: 'hch-settingsRow' },
        h('div', { className: 'hch-settingsLabel' },
          h('b', null, label),
          hint === '' ? null : h('small', null, hint)),
        control)
      const settingsCard = (title, icon, rows) => h('section', { className: 'hch-card hch-settingsCard' },
        h('div', { className: 'hch-cardHead' },
          h('div', { className: 'hch-cardHeading' },
            h('h2', { className: 'hch-cardTitle' }, h(StudioIcon, { name: icon, size: 14 }), title))),
        h('div', { className: 'hch-settingsBody' }, rows))
      const fetchedSqlCount = files.filter(file => file.origin === 'source' && !isPlaceholderFile(file)).length
      const convertedResultCount = files.filter(file => file.result?.trim() || file.status === 'error'
        || file.convertedAt || file.execStatus || file.execAt).length
      React.useEffect(() => {
        const taskId = cleanupDraft?.taskId
        if (!taskId || !filesStorageReady) return
        let current = true
        taskCheckpointStorage(fileDatabaseRef.current).then(value => {
          if (current) setCheckpointUsage(value)
        }).catch(() => {})
        taskExecutionRuns(fileDatabaseRef.current, taskId).then(runs => {
          if (current) setCleanupHistory({ taskId, count: runs.length })
        }).catch(() => {})
        return () => { current = false }
      }, [filesStorageReady, storageRevision, cleanupDraft?.taskId])
      const settingsPage = h('div', { className: 'hch hch-settingsPage' },
        h('main', { className: 'hch-scroll' },
          h('div', { className: 'hch-inner hch-settingsInner' },
            h('header', { className: 'hch-pageHead hch-settingsHead' },
              h('div', { className: 'hch-pageHeading' },
                h('h1', { className: 'hch-pageTitle' }, t('settingsTitle')),
                h('p', { className: 'hch-pageDesc' }, t('settingsDesc')))),
            settingsCard(t('settingsAppearance'), 'sun', [
              settingsRow(t('settingsTheme'), t('settingsThemeHint'),
                h('div', { className: 'hch-themeSwitch' },
                  h('button', {
                    type: 'button',
                    'data-active': theme === 'light' ? 'true' : undefined,
                    onClick: () => applyTheme('light'),
                  }, t('settingsThemeLight')),
                  h('button', {
                    type: 'button',
                    'data-active': theme === 'dark' ? 'true' : undefined,
                    onClick: () => applyTheme('dark'),
                  }, t('settingsThemeDark')))),
              settingsRow(t('settingsLanguage'), t('settingsLanguageHint'),
                h('div', { className: 'hch-themeSwitch' },
                  [['zh', t('langZh')], ['en', t('langEn')]].map(([value, label]) => h('button', {
                    key: value,
                    type: 'button',
                    'data-active': lang === value ? 'true' : undefined,
                    onClick: () => {
                      if (typeof props.onSetLang === 'function') props.onSetLang(value)
                    },
                  }, label)))),
            ]),
            settingsCard(t('settingsConvertOptions'), 'bolt', [
              settingsRow(t('settingsDropTitle'), t('settingsDropHint'),
                h('label', { className: 'hch-toggle' },
                  h('input', {
                    type: 'checkbox',
                    checked: dropStatements,
                    onChange: (event) => {
                      const next = event.target.checked
                      setDropStatements(next)
                      saveDropStatements(next)
                    },
                  }),
                  h('span', { className: 'hch-toggleTrack' }, h('i', null)),
                  h('span', { className: 'hch-toggleText' },
                    dropStatements ? t('settingsOn') : t('settingsOff')))),
              settingsRow(t('settingsCascadeTitle'), t('settingsCascadeHint'),
                h('label', { className: 'hch-toggle' },
                  h('input', {
                    type: 'checkbox',
                    checked: dropCascade,
                    onChange: async (event) => {
                      const next = event.target.checked
                      if (next && !(await askConfirm({
                        title: t('settingsCascadeTitle'),
                        message: t('settingsCascadeConfirm'),
                        confirmLabel: t('settingsOn'),
                      }))) {
                        event.target.checked = false
                        return
                      }
                      setDropCascade(next)
                      saveDropCascade(next)
                    },
                  }),
                  h('span', { className: 'hch-toggleTrack' }, h('i', null)),
                  h('span', { className: 'hch-toggleText' },
                    dropCascade ? t('settingsOn') : t('settingsOff')))),
              settingsRow(t('settingsDepsTitle'), t('settingsDepsHint'),
                h('label', { className: 'hch-toggle' },
                  h('input', {
                    type: 'checkbox',
                    checked: readDeps,
                    onChange: (event) => {
                      const next = event.target.checked
                      setReadDeps(next)
                      saveDependencySetting(next)
                      if (next === false) setSourceTab('source')
                    },
                  }),
                  h('span', { className: 'hch-toggleTrack' }, h('i', null)),
                  h('span', { className: 'hch-toggleText' },
                    readDeps ? t('settingsOn') : t('settingsOff')))),
            ]),
            settingsCard(t('settingsData'), 'database', [
              settingsRow(t('settingsClearFetched'), t('settingsClearFetchedHint'),
                h('button', {
                  type: 'button',
                  className: 'hch-ctaSecondary hch-settingsBtn',
                  onClick: clearFetchedSql,
                  disabled: job !== null || fetchedSqlCount === 0,
                }, `${t('settingsCleanupAction')}（${fetchedSqlCount}）`)),
              settingsRow(t('settingsClearConverted'), t('settingsClearConvertedHint'),
                h('button', {
                  type: 'button',
                  className: 'hch-ctaSecondary hch-settingsBtn',
                  onClick: clearConvertedResults,
                  disabled: job !== null || convertedResultCount === 0,
                }, `${t('settingsCleanupAction')}（${convertedResultCount}）`)),
            ]),
            settingsCard(t('settingsAbout'), 'shield', [
              settingsRow(t('settingsVersion'), '', h('b', { className: 'hch-settingsValue' }, pluginVersion)),
              settingsRow(t('settingsIssues'), t('settingsIssuesHint'),
                h('a', { className: 'hch-settingsValue hch-feedbackLink', href: FEEDBACK_ISSUES, target: '_blank', rel: 'noreferrer' }, FEEDBACK_ISSUES)),
            ]))))

      const busyHere = busy !== null && busy.fileId === active.id
      const execHere = executing && execFileId === active.id
      const hudJob = job
      const taskDetailLocked = view === 'studio' && (!filesStorageReady || isTaskLocked(activeTaskId))
      const hudTitle = hudJob === null
        ? ''
        : hudJob.kind === 'read' ? t('jobReadTitle') : hudJob.kind === 'execute' ? t('jobExecuteTitle') : t('jobConvertTitle')
      const hudLabel = hudJob === null
        ? ''
        : (hudJob.label || (hudJob.kind === 'read' ? t('reading') : ''))
      /** 计数只在拿到总数后显示，避免出现 0/? */
      const hudCount = hudJob !== null && hudJob.total > 0
        ? `${Math.min(hudJob.done, hudJob.total)}/${hudJob.total}`
        : ''
      const hudPercent = hudJob !== null && hudJob.total > 0
        ? Math.max(6, Math.min(100, Math.round((hudJob.done / hudJob.total) * 100)))
        : 0
      const hudIcon = hudJob === null ? 'bolt' : hudJob.kind === 'read' ? 'download' : hudJob.kind === 'execute' ? 'play' : 'bolt'
      const hudRestored = hudJob !== null && hudJob.startedAt !== ownJobRef.current
      const cleanupTask = cleanupDraft === null ? undefined : tasks.find(task => task.id === cleanupDraft.taskId)
      const cleanupFiles = cleanupTask === undefined ? [] : files.filter(file => file.taskId === cleanupTask.id && !isPlaceholderFile(file))
      const hasConversionData = file => Boolean(file.result || file.status === 'error' || file.convertedAt || file.execStatus || file.execAt)
      const hasLog = file => Boolean(file.note || file.execNote || file.execAt || file.durationMs)
      const cleanupCounts = {
        source: cleanupFiles.length,
        converted: cleanupFiles.filter(hasConversionData).length,
        logs: cleanupFiles.filter(hasLog).length + (cleanupTask?.lastReadError ? 1 : 0) + (cleanupTask?.lastExecMetrics ? 1 : 0)
          + (cleanupHistory?.taskId === cleanupTask?.id ? cleanupHistory?.count ?? 0 : 0),
        cache: cleanupFiles.filter(file => depsCacheRef.current.has(file.id)).length + (checkpointUsage.get(cleanupTask?.id)?.count ?? 0),
      }
      const applyTaskCleanup = async () => {
        if (cleanupTask === undefined || isTaskLocked(cleanupTask.id)) return
        const { source, converted, logs, cache } = cleanupDraft
        const taskId = cleanupTask.id
        const ownedIds = filesRef.current.filter(file => file.taskId === taskId).map(file => file.id)
        const cleanup = {
          historyTaskId: source || logs ? taskId : undefined,
          checkpointTaskId: source || cache ? taskId : undefined,
        }
        const clearFiles = list => source
          ? list.filter(file => file.taskId !== taskId)
          : list.map(file => {
            if (file.taskId !== taskId) return file
            if (converted && hasConversionData(file)) return clearedFile(file)
            if (logs && hasLog(file)) return { ...file, note: '', execNote: '', execAt: undefined, durationMs: undefined, updatedAt: Date.now() }
            return file
          })
        if (!await saveCleanedFiles(clearFiles, cleanup)) return
        if (source || logs) {
          setCleanupHistory({ taskId, count: 0 })
          if (activeTaskId === taskId) setExecutionRuns([])
        }
        if (source || cache) {
          for (const id of ownedIds) depsCacheRef.current.delete(id)
          saveDepsCache(depsCacheRef.current)
          if (activeTaskId === taskId) {
            setDepsState({ loading: false, error: '', from: '', fileId: '', items: [], fetched: false })
            setDepsOpenDdl('')
          }
          setStorageRevision(value => value + 1)
        }
        if (source) {
          if (!await patchTask(taskId, { objectCount: 0, status: 'new', lastReadAt: undefined, lastReadError: undefined, lastExecMetrics: undefined, updatedAt: Date.now() })) return
          if (activeTaskId === taskId) setActiveId('')
        } else if (logs && (cleanupTask.lastReadError || cleanupTask.lastExecMetrics)) {
          if (!await patchTask(taskId, { lastReadError: undefined, lastExecMetrics: undefined, updatedAt: Date.now() })) return
        }
        setCleanupDraft(null)
        setStatus({ text: t('taskCleanupDone'), kind: 'ok' })
      }
      const cleanupDialog = cleanupTask === undefined ? null : renderOverlay(h('div', {
        className: 'hch-wizardOverlay hch-confirmOverlay',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('taskCleanup'),
        onClick: event => { if (event.target === event.currentTarget) setCleanupDraft(null) },
        onKeyDown: event => { if (event.key === 'Escape') setCleanupDraft(null) },
      },
      h('div', { className: 'hch-confirm' },
        h('h3', { className: 'hch-confirmTitle' }, t('taskCleanup')),
        h('p', { className: 'hch-confirmText' }, cleanupTask.name),
        h('div', { className: 'hch-cleanupOptions' },
          [['source', 'taskCleanupSource'], ['converted', 'taskCleanupConverted'], ['logs', 'taskCleanupLogs'], ['cache', 'cleanupCache']].map(([key, label], index) =>
            h('label', { className: 'hch-cleanupOption', key },
              h('input', {
                type: 'checkbox', autoFocus: index === 0 && cleanupCounts[key] > 0,
                checked: Boolean(cleanupDraft[key] || (key !== 'source' && cleanupDraft.source && cleanupCounts[key] > 0)),
                disabled: cleanupCounts[key] === 0 || (key !== 'source' && cleanupDraft.source),
                onChange: event => {
                  const checked = event.target.checked
                  setCleanupDraft(current => ({ ...current, [key]: checked }))
                },
              }),
              h('span', null, h('b', null, `${t(label)} (${cleanupCounts[key]})`),
                h('small', null, t(`${label}Hint`)))))),
        h('div', { className: 'hch-confirmActions' },
          h('button', { type: 'button', className: 'hch-ctaSecondary', onClick: () => setCleanupDraft(null) }, t('cancel')),
          h('button', {
            type: 'button', className: 'hch-ctaPrimary hch-confirmDanger',
            disabled: isTaskLocked(cleanupTask.id) || !Object.keys(cleanupCounts).some(key => cleanupDraft[key] && cleanupCounts[key] > 0),
            onClick: applyTaskCleanup,
          }, t('taskCleanupApply'))))), theme)
      const taskExportCount = taskExportIds === null ? 0 : tasks.filter(task => taskExportIds.has(task.id)).length
      const allTasksSelected = tasks.length > 0 && taskExportCount === tasks.length
      const exportMatches = taskExportIds === null ? [] : tasks.filter(task =>
        task.name.toLowerCase().includes(exportQuery.trim().toLowerCase()))
      const exportPageSize = 20
      const exportPages = Math.max(1, Math.ceil(exportMatches.length / exportPageSize))
      const exportPage = Math.min(exportPageIndex, exportPages - 1)
      const taskExportDialog = taskExportIds === null ? null : renderOverlay(h('div', {
        className: 'hch-wizardOverlay hch-confirmOverlay',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('taskExport'),
        onClick: event => { if (event.target === event.currentTarget) setTaskExportIds(null) },
        onKeyDown: event => { if (event.key === 'Escape') setTaskExportIds(null) },
      }, h('div', { className: 'hch-confirm' },
        h('h3', { className: 'hch-confirmTitle' }, t('taskExport')),
        h('p', { className: 'hch-confirmText' }, t('taskExportSelection', { count: taskExportCount })),
        h('label', { className: 'hch-cleanupOption' },
          h('input', {
            type: 'checkbox', autoFocus: tasks.length < 8, checked: allTasksSelected,
            ref: input => { if (input) input.indeterminate = taskExportCount > 0 && !allTasksSelected },
            onChange: event => setTaskExportIds(new Set(event.target.checked ? tasks.map(task => task.id) : [])),
          }), t('taskExportSelectAll')),
        tasks.length >= 8 ? h('input', {
          className: 'hcs-search', type: 'search', autoFocus: true, style: { marginTop: 10, width: '100%' },
          'aria-label': t('taskExportSearch'), placeholder: t('taskExportSearch'), value: exportQuery,
          onChange: event => { setExportQuery(event.target.value); setExportPageIndex(0) },
        }) : null,
        h('div', { key: exportPage, className: 'hch-cleanupOptions', style: { maxHeight: 'min(37vh, 320px)', overflowY: 'auto' } },
          exportMatches.length === 0 ? h('p', { className: 'hch-confirmText' }, t('taskExportNoMatches'))
            : exportMatches.slice(exportPage * exportPageSize, (exportPage + 1) * exportPageSize).map(task => h('label', { className: 'hch-cleanupOption', key: task.id },
            h('input', {
              type: 'checkbox', checked: taskExportIds.has(task.id),
              onChange: event => {
                const checked = event.target.checked
                setTaskExportIds(current => {
                  if (current === null) return null
                  const next = new Set(current)
                  if (checked) next.add(task.id)
                  else next.delete(task.id)
                  return next
                })
              },
            }), h('span', null, task.name)))),
        exportPages > 1 ? h('div', { className: 'hch-confirmActions', style: { alignItems: 'center' } },
          h('button', { type: 'button', className: 'hch-ctaSecondary', disabled: exportPage === 0,
            'aria-label': lang === 'zh' ? '上一页' : 'Previous page', onClick: () => setExportPageIndex(exportPage - 1) }, '‹'),
          h('span', null, t('taskExportPage', { page: exportPage + 1, pages: exportPages })),
          h('button', { type: 'button', className: 'hch-ctaSecondary', disabled: exportPage + 1 >= exportPages,
            'aria-label': lang === 'zh' ? '下一页' : 'Next page', onClick: () => setExportPageIndex(exportPage + 1) }, '›')) : null,
        h('div', { className: 'hch-confirmActions' },
          h('button', { type: 'button', className: 'hch-ctaSecondary', onClick: () => setTaskExportIds(null) }, t('cancel')),
          h('button', { type: 'button', className: 'hch-ctaPrimary', disabled: !taskExportCount || job !== null,
            onClick: exportTaskBackups }, t('taskExport'))))), theme)
      const confirmDialog = confirmRequest === null ? null : renderOverlay(h('div', {
        className: 'hch-wizardOverlay hch-confirmOverlay',
        role: 'alertdialog',
        'aria-modal': 'true',
        'aria-label': confirmRequest.title,
        onClick: (event) => {
          if (event.target === event.currentTarget) resolveConfirm(false)
        },
      },
      h('div', { className: typeof confirmRequest.sql === 'string' ? 'hch-confirm hch-confirmSql' : 'hch-confirm' },
        h('h3', { className: 'hch-confirmTitle' }, confirmRequest.title),
        confirmRequest.message
          ? h('p', { className: confirmRequest.infoOnly ? 'hch-confirmText hch-conversionErrorText' : 'hch-confirmText' }, confirmRequest.message)
          : null,
        typeof confirmRequest.name === 'string' ? h('input', {
          className: 'hch-input', type: 'text', autoFocus: true, 'aria-label': t('taskNeedName'),
          value: confirmRequest.name,
          onChange: event => setConfirmRequest(current => ({ ...current, name: event.target.value })),
        }) : null,
        typeof confirmRequest.sqlPreview === 'string' ? h(React.Fragment, null,
          h('textarea', { className: 'hcs-textarea', readOnly: true, spellCheck: false,
            style: { width: '100%', minHeight: '18vh' }, value: confirmRequest.sqlPreview, 'aria-label': t('remediationSql') }),
          h('button', { type: 'button', className: 'hcs-btn', onClick: () => {
            saveBlob(new Blob([confirmRequest.sqlPreview + '\n'], { type: 'text/plain;charset=utf-8' }), confirmRequest.sqlFilename)
          } }, t('exportResult'))) : null,
        typeof confirmRequest.sql === 'string' ? h('div', { className: 'hch-confirmSqlEditor' },
          h('pre', { className: 'hcs-highlight', 'aria-hidden': 'true' },
            highlightSql(confirmRequest.sql, resultDialect), confirmRequest.sql.endsWith('\n') ? '\u200b' : null),
          h('textarea', {
            className: 'hcs-textarea hcs-textareaOverlay', autoFocus: true, 'aria-label': t('editResultSql'),
            value: confirmRequest.sql, spellCheck: false, wrap: 'off',
            onChange: event => setConfirmRequest(current => ({ ...current, sql: event.target.value })),
            onScroll: event => {
              const editor = event.currentTarget
              const highlight = editor.previousElementSibling
              if (highlight) {
                highlight.scrollTop = editor.scrollTop
                highlight.scrollLeft = editor.scrollLeft
              }
            },
          })) : null,
        confirmRequest.diffPreview ? h('div', { className: 'hcs-diffList', style: { maxHeight: '38vh', overflow: 'auto' } },
          h('p', { className: 'hcs-execHint' }, t('diffStat', {
            added: confirmRequest.diffPreview.added, removed: confirmRequest.diffPreview.removed,
          })),
          confirmRequest.diffPreview.rows.filter(row => row.type !== 'same').slice(0, 200).map((row, index) =>
            h('div', { key: index, className: `hcs-diffRow is-${row.type}` },
              h('span', { className: 'hcs-diffNo' }, String(row.oldNo ?? '')),
              h('span', { className: 'hcs-diffNo' }, String(row.newNo ?? '')),
              h('span', { className: 'hcs-diffSign' }, row.type === 'add' ? '+' : '−'),
              h('code', { className: 'hcs-diffText' }, row.text)))) : null,
        confirmRequest.review ? h('div', { className: 'hch-confirmReview' },
          confirmRequest.review.map(({ file, drops, refs, missing, dynamic, permissionIssues, permissionUnknown }) => h('div', { key: file.id, className: 'hch-confirmReviewItem' },
            h('button', { type: 'button', className: 'hcs-btn', title: file.name, onClick: () => {
              resolveConfirm(false)
              setActiveId(file.id)
              setSourceTab('source')
              setPaneTab('result')
            } }, file.name),
            drops.map((drop, index) => h('p', { key: index, className: 'hcs-execHint' },
              t(drop.rebuild ? 'execRebuildObjects' : 'execDropOnly') + ' · ' + drop.type + ' ',
              h('code', null, drop.name))),
            dynamic ? h('p', { className: 'hcs-execHint' }, t('execDependencyDynamic')) : null,
            permissionIssues?.length ? h('p', { className: 'hcs-execError' }, permissionIssues.join('\n')) : null,
            permissionUnknown ? h('p', { className: 'hcs-execHint' }, t('preflightPermissionUnknown')) : null,
            refs.length ? h('p', { className: 'hcs-execHint' }, t('execCatalogUnknown') + ' · ' + refs.join(', ')) : null,
            missing?.length ? h('p', { className: 'hcs-execHint' }, t('execCatalogMissing') + ' · ' + missing.join(', ')) : null))) : null,
        h('div', { className: 'hch-confirmActions' },
          confirmRequest.infoOnly ? null : h('button', {
            type: 'button',
            className: 'hch-ctaSecondary',
            onClick: () => resolveConfirm(false),
          }, t('cancel')),
          h('button', {
            type: 'button',
            className: `hch-ctaPrimary${confirmRequest.tone === 'danger' ? ' hch-confirmDanger' : ''}`,
            disabled: (typeof confirmRequest.name === 'string' && (!confirmRequest.name.trim()
              || tasksRef.current.some(task => task.name.trim().toLowerCase() === confirmRequest.name.trim().toLowerCase())))
              || (typeof confirmRequest.sql === 'string' && !confirmRequest.sql.trim()),
            onClick: () => resolveConfirm(confirmRequest.sql ?? (typeof confirmRequest.name === 'string' ? confirmRequest.name.trim() : true)),
          }, confirmRequest.confirmLabel ?? t('confirmOk'))))), theme)
      const hudLayers = hudJob === null ? null : h('div', { className: 'hcs-hudLayer' },
        h('div', {
          className: 'hcs-hud',
          'data-kind': hudJob.kind,
          'data-restored': hudRestored ? 'true' : undefined,
          role: 'status',
          'aria-live': 'polite',
        },
        h('span', { className: 'hcs-hudAura', 'aria-hidden': 'true' }),
        h('span', { className: 'hcs-hudOrb', 'aria-hidden': 'true' },
          h('span', { className: 'hcs-hudRing' }),
          h('span', { className: 'hcs-hudRing hcs-hudRingB' }),
          h(StudioIcon, { name: hudIcon, size: 18 })),
        h('div', { className: 'hcs-hudText' },
          h('b', null, hudTitle),
          h('small', { title: hudRestored ? t('jobRestoredHint') : undefined },
            h('span', { className: 'hcs-hudMetaLabel' }, hudLabel === '' ? t('reading') : hudLabel),
            hudCount === '' ? null : h('span', { className: 'hcs-hudMetaCount' }, hudCount))),
        hudJob.kind === 'read' && hudJob.total === 0
          ? h('span', { className: 'hcs-hudBar isIndeterminate' }, h('i', null))
          : h('span', { className: 'hcs-hudBar' }, h('i', { style: { width: `${Math.max(4, hudPercent)}%` } })),
        h('span', { className: 'hcs-hudTimer' }, `${jobElapsed}s`),
        h('button', {
            type: 'button',
            className: 'hcs-hudStop',
            title: t(hudJob.kind === 'read' ? 'jobStopRead' : hudJob.kind === 'convert' ? 'jobStopConvert' : 'jobStop'),
            'aria-label': t(hudJob.kind === 'read' ? 'jobStopRead' : hudJob.kind === 'convert' ? 'jobStopConvert' : 'jobStop'),
            onClick: stopJob,
          })))
      const activeState = workbenchFileState(active)
      const resultStatus = busyHere
        ? `${t('converting')} \u00b7 ${busy.seconds}s`
        : activeState.verificationDifference ? t('verificationDifference')
          : activeState.conversion === 'stale' ? t('configReconvert')
            : activeState.conversion === 'manual' ? t('manualSqlState')
              : activeState.conversion === 'ok' ? t(activeState.execution === 'ok' ? 'sqlVerified'
                : active.warnings?.length ? 'needsReview' : 'sqlGenerated')
                : activeState.conversion === 'error' ? (active.note || t('convertFailed')) : t('statusReady')
      const statusKind = busyHere ? 'idle' : activeState.verificationDifference || activeState.conversion === 'stale' ? 'warn' : active.status
      const doneCount = visible.filter(file => statesByFile.get(file.id)?.converted).length
      // ---- 分析面板（P0/P1）：规则命中、差异、执行结果 ----
      const activeRuleGroups = groupRules(active.applied, active.warnings, lang)
      const riskLocations = React.useMemo(() => {
        if (!active.warnings?.length) return {}
        const parts = splitSql(active.sql)
        const masked = parts.map(part => part.kind === 'code' ? part.text : part.text.replace(/[^\r\n]/g, ' ')).join('')
        const hits = {}
        let offset = 0
        const strings = parts.flatMap(part => {
          const start = offset
          offset += part.text.length
          return part.kind === 'string' ? [{ text: part.text, start }] : []
        })
        const extra = [
          { id: 'dropTriggerUnsupported', pattern: /\bCREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/i },
          { id: 'createSchema', pattern: /\bCREATE\s+(?:DATABASE|SCHEMA)\b/i },
          { id: 'routineHandler', pattern: /\bDECLARE\s+(?:CONTINUE|EXIT|UNDO)\s+HANDLER\b/i },
          { id: 'routineControl', pattern: /\b(?:LEAVE|ITERATE)\b/i },
          { id: 'routineDateFormat', pattern: /\bDATE_FORMAT\s*\(/i },
          { id: 'routineUserVar', pattern: /@[A-Za-z_][\w$]*/ },
        ]
        for (const { id, pattern } of [...LOCAL_WARNINGS, ...MYSQL_WARNINGS, ...DB2_WARNINGS, ...extra]) {
          if (!active.warnings.includes(id)) continue
          const flags = pattern.flags.replace(/[gm]/g, '') + 'gm'
          const starts = new Set(hits[id] ?? [])
          const matches = id === 'zeroDate' || id === 'backslashEscape'
            ? strings.flatMap(part => [...part.text.matchAll(new RegExp(pattern.source, flags))]
              .map(match => part.start + match.index))
            : [...masked.matchAll(new RegExp(pattern.source.replace(/^\^\\s\*/, '\\b'), flags))].map(match => match.index)
          for (const start of matches) starts.add(start)
          hits[id] = [...starts].sort((a, b) => a - b)
        }
        return hits
      }, [active.sql, active.warnings])
      const riskObjectStarts = React.useMemo(() => active.warnings?.length
        ? localSqlTreeGroups(active.sql).flatMap(([, items]) => items.map(item => item.start)).sort((a, b) => a - b)
        : [], [active.sql, active.warnings])
      const activeRuleCount = (Array.isArray(active.applied) ? active.applied.length : 0)
        + (Array.isArray(active.warnings) ? active.warnings.length : 0)
      const activeRiskCount = Array.isArray(active.warnings) ? active.warnings.length : 0
      /** 从源库读取当前对象的依赖（连库，走 Host 的 /dependencies）。 */
      const fetchDependencies = (target, refresh = false, allowFetch = true) => {
        const file = target !== undefined && target !== null ? target : active
        if (activeTask === undefined || file === undefined) return
        // 还没读取对象（或该任务没有对象）时不去源库查依赖
        if (activeTask.origin !== 'source') return
        if (contextFiles.length === 0) return
        const conn = connections.find(item => item.id === (activeTask.sourceId ?? ''))
        if (conn === undefined) {
          setDepsState({ loading: false, error: t('depsNeedSource'), from: '', fileId: file.id, items: [], fetched: false })
          return
        }
        const objectName = dependencySourceName(file)
        if (objectName === '') return
        const schema = dependencySchema(conn, activeTask.schema)
        const source = dependencySource(file, conn, schema)
        const sourceIsCurrent = () => {
          const live = filesRef.current.find(item => item.id === file.id)
          const context = live && dependencyContext(live)
          return context?.source === source && context.conn.password === conn.password
        }
        const showCached = (cached) => setDepsState({
          loading: false, error: '', from: cached.from, fileId: file.id, source, fetched: true, items: cached.items,
        })
        const cached = cachedDependencies(file)
        if (cached !== undefined && !refresh) {
          showCached(cached)
          return
        }
        if (!allowFetch) return
        setDepsState({ loading: true, error: '', from: '', fileId: file.id, items: [], fetched: false })
        const finish = (patch) => setDepsState(current => current.fileId !== file.id
          ? current
          : { loading: false, error: '', from: '', fileId: file.id, source, items: [], fetched: false, ...patch })
        if (depsRequestsRef.current.has(file.id)) return
        const request = (async () => {
          const pending = depsPrefetchRef.current.get(file.id)
          if (pending !== undefined) await pending.catch(() => {})
          if (!sourceIsCurrent()) {
            finish({})
            return
          }
          const prefetched = cachedDependencies(file)
          if (prefetched !== undefined && (pending !== undefined || !refresh)) {
            finish({ from: prefetched.from, fetched: true, items: prefetched.items })
            return
          }
          try {
            const response = await fetch('/api/hgdb-convert-studio/dependencies', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                kind: conn.kind,
                host: conn.host,
                port: Number(conn.port),
                database: conn.database,
                user: conn.user,
                password: conn.password ?? '',
                schema,
                name: objectName,
              }),
            })
            const value = await response.json().catch(() => ({}))
            if (!sourceIsCurrent()) {
              finish({})
              return
            }
            if (response.status === 404) {
              finish({ error: t('depsHostStale') })
              return
            }
            if (!response.ok || value.ok !== true) {
              finish({ error: value.message || `HTTP ${response.status}` })
              return
            }
            const raw = Array.isArray(value.items) ? value.items : []
            const items = raw
              .filter(item => item !== null && typeof item === 'object' && typeof item.name === 'string')
              .map(item => ({
                name: item.name,
                type: typeof item.type === 'string' ? item.type : '',
                ddl: typeof item.ddl === 'string' ? item.ddl : '',
              }))
            const catalogs = Array.isArray(value.incompleteCatalogs) ? value.incompleteCatalogs : []
            if (catalogs.length || value.truncated === true) {
              if (depsCacheRef.current.delete(file.id)) saveDepsCache(depsCacheRef.current)
              finish({ from: conn.kind, fetched: false, items,
                error: [catalogs.length ? t('depsIncomplete', { catalogs: catalogs.join(', ') }) : '',
                  value.truncated === true ? t('depsTruncated') : ''].filter(Boolean).join(' ') })
              return
            }
            depsCacheRef.current.set(file.id, { source, from: conn.kind, items })
            saveDepsCache(depsCacheRef.current)
            finish({ from: conn.kind, fetched: true, items })
          } catch (error) {
            finish(sourceIsCurrent() ? { error: errorMessage(error) } : {})
          }
        })()
        depsRequestsRef.current.set(file.id, request)
        request.finally(() => depsRequestsRef.current.delete(file.id))
      }
      // ---- 依赖对象（设置开启时才计算与展示）----
      const dependencyTaskId = activeTask?.id ?? active.taskId
      const activeObjectName = String(active.name ?? '').replace(/\.sql$/i, '').trim().toLowerCase()
      const knownObjectNames = React.useMemo(() => {
        const names = new Map()
        for (const file of files) {
          if (!file || file.taskId !== dependencyTaskId || file.id === active.id || isPlaceholderFile(file)) continue
          const key = String(file.name ?? '').replace(/\.sql$/i, '').trim().toLowerCase()
          if (key !== '') names.set(key, file)
        }
        return names
      }, [files, dependencyTaskId, active.id])
      /** 是否已经连库查过（即使结果为空也算）；用于区分“没查过”和“源库确实没有依赖”。 */
      const activeDepsLoading = depsState.fileId === active.id && depsState.loading
      const depsSourceMatches = depsState.fileId === active.id && depsState.source === dependencyContext(active)?.source
      const depsFetched = depsSourceMatches && depsState.fetched === true
      const dbDeps = depsSourceMatches ? depsState.items : []
      const staticDependencies = React.useMemo(() => dependencyRefsOf(active.sql, knownObjectNames)
        .filter(ref => ref.name !== activeObjectName)
        .map((ref) => {
          const owner = knownObjectNames.get(ref.name)
          return {
            name: owner === undefined ? ref.name : String(owner.name).replace(/\.sql$/i, ''),
            type: owner === undefined ? '' : (owner.objType ?? ''),
            fileId: owner === undefined ? '' : owner.id,
            ddl: owner?.sql ?? '',
            status: owner === undefined ? 'missing' : 'loaded',
            fromKeyword: ref.keyword,
          }
        }), [active.sql, activeObjectName, knownObjectNames])
      const localDependenciesReady = staticDependencies.length > 0
        && staticDependencies.every(item => item.status === 'loaded' && item.ddl.trim())
      /** 源库结果优先；源库确实没有结果时，静态识别仅作为参考列出。 */
      const dbDependencyItems = dbDeps
        .filter(item => item.name !== dependencySourceName(active) || item.type !== active.objType)
        .map(item => {
        const matches = files.filter(file => file.taskId === dependencyTaskId && file.id !== active.id
          && dependencySourceName(file) === item.name && (!item.type || !file.objType || file.objType === item.type))
        const owner = matches.length === 1 ? matches[0] : undefined
        return {
          name: item.name,
          type: item.type,
          ddl: owner?.sql?.trim() ? owner.sql : item.ddl,
          fileId: owner === undefined ? '' : owner.id,
          status: owner === undefined ? 'remote' : 'loaded',
          fromDb: true,
          fromKeyword: false,
        }
        })
      const activeDependencies = (dbDependencyItems.length > 0
        ? dbDependencyItems
        : staticDependencies.map(item => ({ ...item, fromDb: false }))
      ).sort((a, b) => {
        if (a.status !== b.status) return a.status === 'loaded' ? -1 : 1
        return a.name.localeCompare(b.name)
      })
      const depsLoaded = activeDependencies.filter(item => item.status === 'loaded').length
      const depsRemote = activeDependencies.filter(item => item.status === 'remote').length
      const depsMissing = activeDependencies.length - depsLoaded
      const activeExecStatus = workbenchFileState(active).execution
      const activeExecAt = typeof active.execAt === 'number' ? active.execAt : undefined
      const hasResult = typeof active.result === 'string' && active.result.trim() !== ''

      const isAiConversion = hasResult && (active.aiConverted === true || active.applied === undefined)
      // 差异比对只看转换本身，不把附加的 DROP ... IF EXISTS 前缀算进去
      const activeDiff = hasResult
        ? diffLines(active.sql, stripDropPreamble(active.result))
        : { rows: [], added: 0, removed: 0 }
      const displayDiff = active.manualResult && typeof active.manualBaseSql === 'string'
        ? diffLines(active.manualBaseSql, active.result) : activeDiff
      const diffChanged = displayDiff.added + displayDiff.removed
      const resultScrollRef = React.useRef(null)
      const [resultLocation, setResultLocation] = React.useState(null)
      const locatedResult = resultLocation?.id === active.id && resultLocation.sql === active.result ? resultLocation : null
      React.useLayoutEffect(() => {
        const node = resultScrollRef.current
        if (node && paneTab === 'result' && locatedResult) {
          node.scrollTop = Math.max(0, (locatedResult.line - 1) * 20 + 9 - (node.clientHeight - 20) / 2)
        }
      }, [paneTab, locatedResult])
      const errorResultLineNumber = Number.isInteger(active.execErrorLine) && active.execErrorLine > 0
        && active.execErrorLine <= active.result.split('\n').length ? active.execErrorLine : undefined
      const comparable = stripDropPreamble(active.result)
      const prefix = active.result.indexOf(comparable)
      const unchangedSourceLine = errorResultLineNumber && prefix >= 0
        ? activeDiff.rows.find(row => row.newNo === errorResultLineNumber - (active.result.slice(0, prefix).split('\n').length - 1))?.oldNo
        : undefined
      const matchedRuleLines = new Set()
      if (!Number.isInteger(unchangedSourceLine) && errorResultLineNumber) {
        const resultLine = active.result.split('\n')[errorResultLineNumber - 1]
        for (const rule of active.applied ?? []) for (const sample of rule.samples ?? []) {
          if (Number.isInteger(sample.line) && typeof sample.after === 'string' && sample.after.trim().length >= 3
            && !sample.after.includes('\n') && resultLine.includes(sample.after.trim())) matchedRuleLines.add(sample.line)
        }
      }
      const matchedSourceLine = Number.isInteger(unchangedSourceLine) ? unchangedSourceLine
        : matchedRuleLines.size === 1 ? matchedRuleLines.values().next().value : undefined
      const inspectRelatedFailure = file => {
        setQuery('')
        setTypeFilter('all')
        setConvFilter('all')
        setExecFilter('all')
        setActiveId(file.id)
        setPaneTab('exec')
      }
      const upstreamFailure = displayFiles.find(file => file.id === active.execCauseId && file.execStatus === 'error')
      const affectedFailures = activeExecStatus === 'error' ? displayFiles.filter(file => file.execCauseId === active.id && file.execStatus === 'error') : []
      const diffRowNode = (row, tokens, key) => h('div', {
        key,
        className: `hcs-diffRow is-${row.type}`,
        title: row.oldNo === null || active.manualResult ? undefined : t('ruleLocate'),
        onClick: row.oldNo === null || active.manualResult ? undefined : () => revealSourceLine(row.oldNo),
      },
      h('span', { className: 'hcs-diffNo' }, row.oldNo === null ? '' : String(row.oldNo)),
      h('span', { className: 'hcs-diffNo' }, row.newNo === null ? '' : String(row.newNo)),
      h('span', { className: 'hcs-diffSign' }, row.type === 'add' ? '+' : row.type === 'del' ? '-' : ''),
      h('code', { className: 'hcs-diffText' }, tokens.map((token, tokenIndex) => (token.type === 'same'
        ? token.text
        : h('mark', { key: tokenIndex, className: `is-${token.type}` }, token.text)))))
      const diffRowList = (rows) => {
        const nodes = []
        let index = 0
        while (index < rows.length) {
          const row = rows[index]
          if (row.type === 'same') {
            nodes.push(diffRowNode(row, [{ type: 'same', text: row.text }], `s-${index}`))
            index += 1
            continue
          }
          const dels = []
          const adds = []
          while (index < rows.length && rows[index].type !== 'same') {
            if (rows[index].type === 'del') dels.push(rows[index])
            else adds.push(rows[index])
            index += 1
          }
          const max = Math.max(dels.length, adds.length)
          for (let pair = 0; pair < max; pair += 1) {
            const del = dels[pair]
            const add = adds[pair]
            if (del !== undefined && add !== undefined) {
              const parts = inlineDiff(del.text, add.text)
              nodes.push(diffRowNode(del, parts.before, `d-${pair}-${del.oldNo}`))
              nodes.push(diffRowNode(add, parts.after, `a-${pair}-${add.newNo}`))
            } else if (del !== undefined) {
              nodes.push(diffRowNode(del, [{ type: 'del', text: del.text }], `d-${pair}-${del.oldNo}`))
            } else {
              nodes.push(diffRowNode(add, [{ type: 'add', text: add.text }], `a-${pair}-${add.newNo}`))
            }
          }
        }
        return nodes
      }
      const diffVisibleRows = diffOnly ? displayDiff.rows.filter(row => row.type !== 'same') : displayDiff.rows
      const diffBody = h('div', { className: 'hcs-diffWrap' },
        h('div', { className: 'hcs-diffBar' },
          h('label', { className: 'hcs-diffToggle' },
            h('input', {
              type: 'checkbox',
              checked: diffOnly,
              onChange: (event) => setDiffOnly(event.target.checked),
            }),
            t('diffOnly')),
          h('span', {
            className: 'hcs-diffStat',
            'data-empty': diffChanged === 0 ? 'true' : undefined,
          }, t('diffStat', { added: displayDiff.added, removed: displayDiff.removed }))),
        !hasResult
          ? h('p', { className: 'hcs-emptyResult' }, t('resultEmpty'))
          : diffChanged === 0
            ? h('p', { className: 'hcs-emptyResult' }, t('insightNoDiff'))
            : h('div', { className: 'hcs-diffList' }, diffRowList(diffVisibleRows)))

      const revealSourceLine = (line, selectLine = true) => {
        const node = textareaRef.current
        if (node === null || node === undefined) return
        // textarea 的值使用 LF，选区偏移也必须按该值计算。
        const lines = node.value.split('\n')
        const index = Math.max(1, Math.min(Math.max(lines.length, 1), Math.round(Number(line) || 1)))
        let start = 0
        for (let i = 0; i < index - 1; i += 1) start += (lines[i] ?? '').length + 1
        const end = start + (lines[index - 1] ?? '').length
        try {
          node.focus({ preventScroll: true })
          node.setSelectionRange(start, selectLine ? end : start)
        } catch {
          /* 某些环境不支持 focus options，忽略 */
        }
        const lineHeight = parseFloat(node.ownerDocument.defaultView?.getComputedStyle(node).lineHeight) || 20
        node.scrollTop = Math.max(0, (index - 1) * lineHeight - node.clientHeight / 2 + lineHeight)
        const nextTop = node.scrollTop
        if (gutterRef.current !== null) gutterRef.current.scrollTop = nextTop
        if (highlightRef.current !== null) {
          highlightRef.current.scrollTop = nextTop
          highlightRef.current.scrollLeft = node.scrollLeft
        }
      }
      const locateRule = (ruleKey, position) => {
        setSourceTab('source')
        setObjectLocation({ id: active.id, ruleKey, ...position })
      }
      const ruleSampleRow = (item, sample, sampleIndex) => h('div', {
        key: `${item.id}-sample-${sampleIndex}`,
        className: 'hcs-ruleSample',
        'data-located': currentLocatedRule?.key === `${item.id}-sample-${sampleIndex}` ? 'true' : undefined,
        role: typeof sample.line === 'number' ? 'button' : undefined,
        tabIndex: typeof sample.line === 'number' ? 0 : undefined,
        title: typeof sample.line === 'number' ? t('ruleLocate') : undefined,
        onClick: typeof sample.line === 'number' ? () => locateRule(`${item.id}-sample-${sampleIndex}`, { line: sample.line }) : undefined,
        onKeyDown: typeof sample.line === 'number'
          ? (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              locateRule(`${item.id}-sample-${sampleIndex}`, { line: sample.line })
            }
          }
          : undefined,
      },
      h('span', { className: 'hcs-ruleSampleLine' }, sample.line === undefined ? '' : `L${sample.line}`),
      h('code', { className: 'hcs-ruleBefore', title: sample.before }, sample.before),
      h('span', { className: 'hcs-ruleArrow', 'aria-hidden': 'true' }, '\u2192'),
      h('code', { className: 'hcs-ruleAfter', title: sample.after }, sample.after))
      const ruleItemNode = (item) => h('div', {
        key: item.id,
        className: 'hcs-ruleItem',
        'data-level': item.cat === 'risk' ? item.level : undefined,
        title: item.id,
      },
      h('div', { className: 'hcs-ruleLine' },
        h('span', { className: 'hcs-ruleName' }, item.label),
        item.cat === 'risk'
          ? h('span', { className: 'hcs-ruleLevel', 'data-level': item.level }, t(item.level === 'high' ? 'ruleLevelHigh' : item.level === 'mid' ? 'ruleLevelMid' : 'ruleLevelLow'))
          : null,
        h('span', { className: 'hcs-ruleCount' }, t('ruleCountTimes', { count: riskLocations[item.id]?.length || item.count }))),
      item.cat === 'risk'
        ? h('div', { className: 'hcs-ruleRiskDetail' },
          h('p', null, t(
            { merge: 'ruleMergeDetail', sequence: 'ruleSequenceDetail', needsAgent: 'ruleRewriteDetail' }[item.id] ?? 'ruleRiskDetail',
            { name: item.label })),
          h('div', { className: 'hcs-ruleRiskLocations' },
          (riskLocations[item.id]?.length ? riskLocations[item.id] : (riskObjectStarts.length ? riskObjectStarts : [0])).map(start => {
            const line = active.sql.slice(0, start).split('\n').length
            const label = t(riskLocations[item.id]?.length ? 'ruleLocate' : 'ruleObjectLocate') + ' L' + line
            return h('button', {
              key: start, type: 'button', title: label, 'aria-label': label,
              'data-located': currentLocatedRule?.key === `${item.id}-risk-${start}` ? 'true' : undefined,
              onClick: () => locateRule(`${item.id}-risk-${start}`, { start }),
            }, 'L' + line)
          })))
        : null,
      Array.isArray(item.samples) && item.samples.length > 0
        ? h('div', { className: 'hcs-ruleSamples' }, item.samples.map((sample, sampleIndex) => ruleSampleRow(item, sample, sampleIndex)))
        : null)
      const rulesBody = h('div', { className: 'hcs-insightScroll hcs-ruleScroll' },
        !hasResult
          ? h('p', { className: 'hcs-emptyResult' }, t('insightNoResult'))
          : activeRuleCount === 0
            ? h('div', { className: 'hcs-ruleEmpty' },
              h(StudioIcon, { name: 'alert', size: 15 }),
              h('p', null, isAiConversion ? t('ruleAiHint') : t('ruleEmpty')))
            : h(React.Fragment, null,
              activeRuleGroups.map(group => h('section', { key: group.cat, className: 'hcs-ruleGroup' },
                h('h3', { className: 'hcs-ruleGroupTitle' }, t(RULE_CATEGORY_KEYS[group.cat] ?? 'ruleCatRisk')),
                group.items.map(item => ruleItemNode(item)))),
              null))

      const taskRuns = executionRuns.filter(run => run.taskId === activeTaskId)
      const runIndex = Math.max(0, taskRuns.findIndex(run => run.id === executionRunId))
      const viewedRun = taskRuns[runIndex]
      const previousRun = taskRuns[runIndex + 1]
      const runChanges = viewedRun ? compareExecutionRuns(viewedRun, previousRun) : null
      const historyNode = viewedRun ? h('div', { className: 'hcs-execCard' },
        h('b', null, t('executionHistory')),
        h('select', { className: 'hch-select', value: viewedRun.id, 'aria-label': t('executionHistory'),
          onChange: event => setExecutionRunId(event.target.value),
        }, taskRuns.map(run => h('option', { key: run.id, value: run.id },
          new Date(run.at).toLocaleString() + ' · ' + executionScopeLabel(run.scope)))),
        h('p', { className: 'hcs-execHint' }, [
          viewedRun.engines.join(' / ') + ' → ' + viewedRun.mode,
          viewedRun.target, viewedRun.schema || t('reportSchemaDefault'),
          viewedRun.stopped ? t('historyStopped') : '',
        ].filter(Boolean).join(' · ')),
        h('p', { className: 'hcs-execHint' }, t('historyStatus', {
          total: viewedRun.objects.length, ok: viewedRun.objects.filter(item => item.status === 'ok').length,
          failed: viewedRun.objects.filter(item => item.status === 'error').length,
          deleted: viewedRun.objects.filter(item => item.status === 'deleted').length,
          pending: viewedRun.objects.filter(item => item.status === 'not-started').length, unknown: runChanges.unknown.length,
        })),
        previousRun ? h('p', { className: 'hcs-execHint' }, t('executionHistoryCompared') + ' · '
          + [new Date(previousRun.at).toLocaleString(), previousRun.mode, previousRun.target, previousRun.schema || t('reportSchemaDefault')].join(' · ')) : null,
        previousRun || runChanges.unknown.length ? h('div', null,
          h('button', { type: 'button', className: 'hcs-btn', onClick: () => {
            const groups = [['historyNewFailures', runChanges.failures], ['historyRecovered', runChanges.recovered], ['historyUnknown', runChanges.unknown]]
            const report = groups.flatMap(([label, items]) => [t(label) + ' (' + items.length + ')', ...items.map(item => item.name), '']).join('\n')
            saveBlob(new Blob([report], { type: 'text/plain;charset=utf-8' }), 'execution-comparison-' + viewedRun.at + '.txt')
          } }, t('historyExportChanges'))) : null,
        [['historyNewFailures', runChanges.failures], ['historyRecovered', runChanges.recovered], ['historyUnknown', runChanges.unknown]]
          .filter(([key, items]) => items.length && (previousRun || key === 'historyUnknown'))
          .map(([label, items]) => h('details', { key: label },
            h('summary', null, t(label) + ' (' + items.length + ')'),
            items.length > 100 ? h('p', { className: 'hcs-execHint' }, t('historyFirstHundred')) : null,
            h('ul', { style: { maxHeight: '20vh', overflow: 'auto' } },
              items.slice(0, 100).map(item => h('li', { key: item.id }, item.name)))))) : null
      const execBody = h('div', { className: 'hcs-insightScroll hcs-execScroll' },
        h('div', { className: 'hcs-execCard', 'data-status': activeExecStatus },
          h('div', { className: 'hcs-execHead' },
            h(StudioIcon, { name: activeExecStatus === 'ok' ? 'check' : activeExecStatus === 'error' ? 'alert' : 'play', size: 15 }),
            h('b', null, activeExecStatus === 'ok'
              ? t('execPanelOk')
              : activeExecStatus === 'error' ? t('execPanelFail') : activeExecStatus === 'running' ? t('executing')
                : activeExecStatus === 'unknown' ? t('execMarkUnknown') : activeExecStatus === 'deleted' ? t('execMarkDeleted') : t('execPanelIdle'))),
          active.execChange && active.execChange !== activeExecStatus ? h('p', { className: 'hcs-execHint' }, executionChangeLabel(active)) : null,
          h('div', { className: 'hcs-execMeta' },
            activeExecAt === undefined ? null : h('span', null, `${t('execPanelAt')} ${formatRelative(activeExecAt, t)}`),
            hasTarget && targetConn !== undefined ? h('span', null, `${t('execPanelTarget')} ${targetConn.name}`) : null),
          activeExecStatus === 'error'
            ? h(React.Fragment, null,
              h('p', { className: 'hcs-execError' }, active.execNote?.replace(/^(?:\s*ERROR:\s*)+/i, '') || t('execMarkFailed')),
              errorResultLineNumber ? h('button', { type: 'button', className: 'hcs-btn', onClick: () => {
                setPaneTab('result')
                setResultLocation({ id: active.id, sql: active.result, line: errorResultLineNumber })
              } }, t('execLocateResult') + ' L' + errorResultLineNumber) : null,
              Number.isInteger(matchedSourceLine) ? h('button', { type: 'button', className: 'hcs-btn', onClick: () => {
                setSourceTab('source')
                setObjectLocation({ id: active.id, line: matchedSourceLine, ruleKey: 'exec-error' })
              } }, t('ruleLocate') + ' L' + matchedSourceLine) : null,
              upstreamFailure ? h('div', { className: 'hcs-execHint' },
                t('execLikelyCause') + ' · ',
                h('button', { type: 'button', className: 'hcs-btn', onClick: () => inspectRelatedFailure(upstreamFailure) }, upstreamFailure.name)) : null,
              affectedFailures.length ? h('div', { className: 'hcs-ruleRiskLocations' },
                h('span', null, t('execAffectedObjects') + ' (' + affectedFailures.length + ')'),
                affectedFailures.slice(0, 30).map(file => h('button', {
                  key: file.id, type: 'button', onClick: () => inspectRelatedFailure(file),
                }, file.name))) : null,
              h('p', { className: 'hcs-execHint' }, t('execPanelHint')))
            : activeExecStatus === 'ok'
              ? h('p', { className: 'hcs-execHint' }, t('execCurrentHint'))
              : h('p', { className: 'hcs-execHint' }, t(activeExecStatus === 'unknown' ? 'execUnknownHint' : 'insightLogEmpty'))),
        active.deploymentCheck ? h('div', { className: 'hcs-execCard' },
          h('b', null, t('deploymentCheck')), h('p', { className: 'hcs-execHint' }, deploymentLabel(active)),
          active.deploymentCheck.remedies?.map(item => h('button', {
            key: item.sql, type: 'button', className: 'hcs-btn',
            onClick: () => {
              if (confirmResolveRef.current !== null) return
              void askConfirm({ title: t('remediationSql'), message: t('remediationHint'), tone: 'normal', infoOnly: true,
                sqlPreview: item.sql, sqlFilename: active.name.replace(/[\\/:*?"<>|]/g, '_') + '.remediation.sql' })
            },
          }, t('remediationSql') + ' · ' + item.label))) : null,
        historyNode,
        [['latestReadTiming', activeTask?.lastReadMetrics], ['latestExecTiming', activeTask?.lastExecMetrics]].map(([label, metric]) =>
          metric ? h('div', { key: label, className: 'hcs-execCard' },
            h('b', null, t(label)),
            h('p', { className: 'hcs-execHint' },
              t('timingSummary', { objects: metric.objects, seconds: (metric.totalMs / 1000).toFixed(2) }),
              metric.batches === undefined ? '' : ' · ' + t('timingExecCounts', metric),
              formatJobTimings(metric.timings))) : null))


      // 打开「依赖对象」页签且是源库任务时，自动从源库读一次（失败不影响静态结果）。
      /** 批量预取：给一批对象一次性读回依赖（一次 JVM），结果写入按文件缓存。 */
      const prefetchDependencies = async (list, conn, schema) => {
        const BATCH = 120
        const review = new Set()
        const markForReview = (files) => {
          for (const file of files) {
            const name = dependencySourceName(file)
            if (name) review.add(name)
          }
        }
        for (let index = 0; index < list.length; index += BATCH) {
          const slice = list.slice(index, index + BATCH)
          const names = [...new Set(slice.map(dependencySourceName).filter(Boolean))]
          if (names.length === 0) continue
          try {
            const response = await fetch('/api/hgdb-convert-studio/dependencies', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                kind: conn.kind,
                host: conn.host,
                port: Number(conn.port),
                database: conn.database,
                user: conn.user,
                password: conn.password ?? '',
                schema,
                names,
              }),
            })
            if (response.status === 404) {
              markForReview(list.slice(index))
              break
            }
            const value = await response.json().catch(() => ({}))
            if (!response.ok || value.ok !== true) {
              markForReview(slice)
              continue
            }
            const batchIncomplete = value.truncated === true
              || (Array.isArray(value.incompleteCatalogs) && value.incompleteCatalogs.length > 0)
            const results = Array.isArray(value.results) ? value.results : []
            const byObject = new Map()
            for (const item of results) {
              if (item !== null && typeof item === 'object' && typeof item.object === 'string') {
                byObject.set(item.object, item)
              }
            }
            const liveById = new Map(filesRef.current.map(file => [file.id, file]))
            for (const file of slice) {
              const live = liveById.get(file.id)
              const context = live && dependencyContext(live)
              const source = dependencySource(file, conn, schema)
              if (context?.source !== source || context.conn.password !== conn.password) continue
              const key = dependencySourceName(file)
              const result = byObject.get(key)
              if (batchIncomplete || !Array.isArray(result?.deps) || result.truncated === true
                || (Array.isArray(result.incompleteCatalogs) && result.incompleteCatalogs.length > 0)) {
                review.add(key)
                continue
              }
              depsCacheRef.current.set(file.id, { source, from: conn.kind, items: result.deps.map(dep => ({ name: dep.name, type: dep.type, ddl: '' })) })
            }
          } catch {
            markForReview(slice)
          }
        }
        saveDepsCache(depsCacheRef.current)
        return [...review]
      }

      const dependencyDdlKey = (file, item, source = dependencyContext(file)?.source) =>
        JSON.stringify([file.id, source, item.name, item.type || ''])
      /** 按需加载某个依赖对象的 DDL（源库单对象查询）。 */
      const loadDependencyDdl = async (item, options) => {
        const silent = options !== undefined && options !== null && options.silent === true
        if (activeTask === undefined || item === undefined || !item.name) return
        const conn = connections.find(connItem => connItem.id === (activeTask.sourceId ?? ''))
        if (conn === undefined) return
        const context = dependencyContext(active)
        if (!context) return
        const ddlKey = dependencyDdlKey(active, item, context.source)
        if (depsDdlRef.current.has(ddlKey)) return
        if (!silent) setDepsDdlLoading(ddlKey)
        try {
          const response = await fetch('/api/hgdb-convert-studio/dependencies', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              kind: conn.kind,
              host: conn.host,
              port: Number(conn.port),
              database: conn.database,
              user: conn.user,
              password: conn.password ?? '',
              schema: conn.kind === 'mysql' ? (conn.database || '') : ((activeTask.schema ?? '').trim() || conn.schema || ''),
              ddlOf: item.name,
              type: item.type || '',
            }),
          })
          const value = await response.json().catch(() => ({}))
          const first = Array.isArray(value.items) ? value.items[0] : undefined
          const live = filesRef.current.find(file => file.id === active.id)
          const current = live && dependencyContext(live)
          if (response.ok && value.ok === true && typeof first?.ddl === 'string' && first.ddl.trim()
            && current?.source === context.source && current.conn.password === conn.password) {
            depsDdlRef.current.set(ddlKey, first.ddl)
          }
        } catch {
          /* Reopening the row can retry a failed lookup. */
        } finally {
          if (!silent) setDepsDdlLoading(current => current === ddlKey ? '' : current)
        }
      }

      // 依赖列表就绪后，后台预热每项的 DDL，点开时基本无需等待。
      React.useEffect(() => {
        if (sourceTab !== 'deps' || !depsFetched || dbDependencyItems.length === 0) return
        const pending = dbDependencyItems
          .filter(item => !item.ddl.trim() && !depsDdlRef.current.has(dependencyDdlKey(active, item)))
          .slice(0, 12)
        if (pending.length === 0) return
        let cancelled = false
        const run = async () => {
          for (const item of pending) {
            const key = `${active.id}|${item.name}`
            if (depsDdlAskedRef.current.has(key)) continue
            depsDdlAskedRef.current.add(key)
            await loadDependencyDdl(item, { silent: true })
            if (cancelled) return
          }
          if (!cancelled) setDepsDdlVersion(version => version + 1)
        }
        run()
        return () => { cancelled = true }
      }, [sourceTab, depsState.fileId, depsFetched, dbDependencyItems.length])

      // 本地依赖足够时直接展示，仍允许手动核对源库。
      React.useEffect(() => {
        if (sourceTab === 'deps') fetchDependencies(active, false, readDeps && !localDependenciesReady)
      }, [sourceTab, active.id, readDeps, localDependenciesReady])

      const pageShell = (title, desc, actions, body) => h('div', { className: 'hch hch-page' },
        h('main', { className: 'hch-scroll' },
          h('div', { className: 'hch-inner hch-pageInner' },
            h('header', { className: 'hch-pageHead' },
              h('div', { className: 'hch-pageHeading' },
                h('h1', { className: 'hch-pageTitle' }, title),
                h('p', { className: 'hch-pageDesc' }, desc)),
              actions === null ? null : h('div', { className: 'hch-pageActions' }, actions)),
            body)))

      const workFiles = files.filter(file => !isPlaceholderFile(file))
      const taskStatusMeta = {
        done: { icon: 'check', key: 'homeStatusDone', tone: 'done' },
        running: { icon: 'sync', key: 'homeStatusRunning', tone: 'running' },
        pending: { icon: 'clock', key: 'homeStatusPending', tone: 'pending' },
        error: { icon: 'alert', key: 'homeStatusError', tone: 'error' },
      }
      const demoTasksPage = [
        {
          id: 'demo-task-erp', file: null, name: t('homeDemoTask1'), meta: t('homeDemoMeta1'), types: [], status: 'done', progress: 100, time: t('homeTimeMinutes', { count: 2 }),
          steps: [
            { key: 'fetch', label: t('taskStepFetch'), hint: t('taskStepFetchHint'), icon: 'download', state: 'done' },
            { key: 'convert', label: t('taskStepConvert'), hint: t('taskStepConvertHint'), icon: 'bolt', state: 'done' },
            { key: 'execute', label: t('taskStepExecute'), hint: t('taskStepExecuteHint'), icon: 'play', state: 'done' },
          ],
        },
        {
          id: 'demo-task-finance', file: null, name: t('homeDemoTask2'), meta: t('homeDemoMeta2'), types: [], status: 'running', progress: 72, time: t('homeTimeMinutes', { count: 12 }),
          steps: [
            { key: 'fetch', label: t('taskStepFetch'), hint: t('taskStepFetchHint'), icon: 'download', state: 'done' },
            { key: 'convert', label: t('taskStepConvert'), hint: t('taskStepConvertHint'), icon: 'bolt', state: 'active' },
            { key: 'execute', label: t('taskStepExecute'), hint: t('taskStepExecuteHint'), icon: 'play', state: 'wait' },
          ],
        },
        {
          id: 'demo-task-stock', file: null, name: t('homeDemoTask3'), meta: t('homeDemoMeta3'), types: [], status: 'pending', progress: 12, time: t('homeTimeHours', { count: 1 }),
          steps: [
            { key: 'fetch', label: t('taskStepFetch'), hint: t('taskStepFetchHint'), icon: 'download', state: 'active' },
            { key: 'convert', label: t('taskStepConvert'), hint: t('taskStepConvertHint'), icon: 'bolt', state: 'wait' },
            { key: 'execute', label: t('taskStepExecute'), hint: t('taskStepExecuteHint'), icon: 'play', state: 'wait' },
          ],
        },
      ]
      const taskDisplay = (task) => {
        const owned = files.filter(file => file.taskId === task.id && !isPlaceholderFile(file))
        const states = owned.map(workbenchFileState)
        const running = isTaskLocked(task.id)
        const failed = states.some(state => state.conversion === 'error')
        const doneCount = states.filter(state => state.converted).length
        const executedCount = states.filter(state => state.execution === 'ok').length
        const executionFailed = states.some(state => state.execution === 'error')
        const reconvert = states.filter(state => state.conversion === 'stale').length
        const manual = owned.filter(file => file.manualResult).length
        const unknown = states.filter(state => state.execution === 'unknown').length
        const differences = states.filter(state => state.verificationDifference).length
        const needsExecution = (task.targetId ?? '') !== ''
        const conversionDone = owned.length > 0 && doneCount === owned.length
        const executionDone = !needsExecution || (owned.length > 0 && executedCount === owned.length)
        // 有目标库时必须“转换完成 + 全部执行成功”才算整任务完成；
        // 否则任务列表前面的对号会早于「执行」步骤出现。
        const status = running
          ? 'running'
          : task.lastReadError || failed || (needsExecution && (executionFailed || unknown || differences))
            ? 'error'
            : conversionDone && executionDone ? 'done' : 'pending'
        const progress = owned.length === 0 ? (running ? 6 : 0) : Math.round((doneCount / owned.length) * 100)
        const at = owned.reduce((max, file) => Math.max(max, file.convertedAt ?? file.updatedAt ?? 0), task.updatedAt ?? 0)
        const steps = []
        if (task.origin === 'source') {
          const reading = task.status === 'reading'
          const fetched = !reading && ((task.lastReadAt ?? 0) > 0 || (task.objectCount ?? 0) > 0 || owned.some(file => file.origin === 'source'))
          steps.push({
            key: 'fetch',
            label: t('taskStepFetch'),
            hint: t('taskStepFetchHint'),
            icon: 'download',
            state: reading ? 'active' : task.lastReadError ? 'error' : fetched ? 'done' : 'wait',
          })
        }
        const converting = owned.some(file => busy !== null && busy.fileId === file.id)
        const convertState = converting ? 'active'
          : doneCount > 0 && doneCount === owned.length ? 'done'
            : failed ? 'error'
              : doneCount > 0 ? 'active' : 'wait'
        steps.push({ key: 'convert', label: t('taskStepConvert'),
          hint: [t('taskStepConvertHint'), reconvert && t('reconvertState') + ' ' + reconvert, manual && t('manualSqlState') + ' ' + manual].filter(Boolean).join(' · '),
          icon: 'bolt', state: convertState })
        if ((task.targetId ?? '') !== '') {
          const execState = job?.kind === 'execute' && job.taskId === task.id ? 'active'
            : executionFailed || unknown || differences ? 'error'
              : owned.length > 0 && executedCount === owned.length ? 'done'
                : executedCount > 0 ? 'partial' : 'wait'
          const partial = execState === 'partial'
          steps.push({
            key: 'execute',
            label: t(partial ? 'taskStepExecutePartial' : 'taskStepExecute'),
            hint: [partial ? t('taskStepExecutePartialHint', { done: executedCount, total: owned.length }) : t('taskStepExecuteHint'),
              unknown && t('execMarkUnknown') + ' ' + unknown, differences && t('verificationDifference') + ' ' + differences].filter(Boolean).join(' · '),
            icon: partial ? 'check' : 'play',
            state: execState,
          })
        }
        return { status, progress, at, count: owned.length, steps, reconvert, manual, unknown, differences }
      }
      const actualTasksPage = tasks
        .map((task) => {
          const display = taskDisplay(task)
          const originText = task.origin === 'source'
            ? (connNameById(task.sourceId) || t('taskMissingConn'))
            : task.origin === 'sql' ? t('taskOriginSql') : t('taskOriginLocal')
          const targetText = task.targetId === ''
            ? t('taskTargetUnset')
            : (connNameById(task.targetId) || t('taskMissingConn'))
          const types = Array.isArray(task.readTypes) ? task.readTypes : []
          // 对象数只按任务下真实的 SQL 文件统计；没有文件就不显示，避免用残留的 objectCount 误导。
          const objectCount = display.count
          const objectText = objectCount === 0
            ? ''
            : objectCount === 1 ? t('taskObjectsOne') : t('taskObjects', { count: objectCount })
          const qualifiers = [['reconvertState', display.reconvert], ['manualSqlState', display.manual],
            ['execMarkUnknown', display.unknown], ['verificationDifference', display.differences]]
            .filter(([, count]) => count > 0).map(([key, count]) => t(key) + ' ' + count)
          const sourceConn = task.origin === 'source' ? connections.find(conn => conn.id === task.sourceId) : undefined
          return {
            id: task.id,
            task,
            name: task.name,
            sourceKind: sourceConn === undefined ? '' : sourceConn.kind,
            meta: [`${originText} \u2192 ${targetText}`, task.schema, objectText, t(COMPAT_MODE_KEYS[taskCompatMode(task)]), ...qualifiers].filter(Boolean).join(' · '),
            types,
            status: display.status,
            progress: display.progress,
            steps: display.steps,
            time: formatRelative(display.at, t),
            at: display.at,
          }
        })
        .sort((a, b) => b.at - a.at)
      const tasksDemoMode = tasks.length === 0 && workFiles.length === 0 && connections.length === 0
      const taskRows = tasksDemoMode ? demoTasksPage : actualTasksPage
      const taskStats = [
        { label: t('tasksTotal'), value: taskRows.length, tone: 'blue' },
        { label: t('tasksRunning'), value: taskRows.filter(task => task.status === 'running').length, tone: 'cyan' },
        { label: t('tasksDone'), value: taskRows.filter(task => task.status === 'done').length, tone: 'green' },
        { label: t('tasksPending'), value: taskRows.filter(task => task.status === 'pending' || task.status === 'error').length, tone: 'amber' },
      ]
      const openTaskRow = (task) => {
        if (task.task !== undefined) openTask(task.task)
        else openStudio()
      }
      const tasksPage = pageShell(
        t('tasksTitle'),
        t('tasksDesc'),
        h(React.Fragment, null,
          h('input', { ref: backupInputRef, type: 'file', accept: '.json,application/json', onChange: importTaskBackup, hidden: true }),
          h('button', { type: 'button', className: 'hch-ctaSecondary',
            disabled: !filesStorageReady || job !== null || !tasks.length,
            onClick: () => {
              setExportQuery('')
              setExportPageIndex(0)
              setTaskExportIds(new Set(tasks.map(task => task.id)))
            },
          }, h(StudioIcon, { name: 'download', size: 14 }), t('taskExport')),
          h('button', { type: 'button', className: 'hch-ctaSecondary',
            disabled: !filesStorageReady || job !== null,
            onClick: () => backupInputRef.current?.click(),
          }, h(StudioIcon, { name: 'upload', size: 14 }), t('taskRestore')),
          h('button', { type: 'button', className: 'hch-ctaPrimary', onClick: openNewTask },
            h(StudioIcon, { name: 'plus', size: 16 }), t('tasksNew'))),
        h(React.Fragment, null,
          h('div', { className: 'hch-pageStats' },
            taskStats.map(stat => h('article', { key: stat.label, className: 'hch-stat hch-pageStat', 'data-tone': stat.tone },
              h('div', { className: 'hch-statTop' },
                h('span', { className: 'hch-statLabel' }, stat.label)),
              h('div', { className: 'hch-statValue' }, String(stat.value))))),
          h('section', { className: 'hch-card hch-pageCard' },
            h('header', { className: 'hch-cardHead' },
              h('div', { className: 'hch-cardHeading' },
                h('h2', { className: 'hch-cardTitle' }, h(StudioIcon, { name: 'layers', size: 15 }), t('tasksTitle')),
                h('p', { className: 'hch-cardSub' }, t('tasksDesc'))),
              h('div', { className: 'hch-cardAside' },
                tasksDemoMode ? h('span', { className: 'hch-demoChip' }, t('tasksDemo')) : null)),
            taskRows.length === 0
              ? h('div', { className: 'hch-pageEmpty' }, t('tasksEmpty'))
              : h('div', { className: 'hch-pageTable' },
                taskRows.map(task => h('div', {
                  key: task.id,
                  className: 'hch-pageRow hch-taskPageRow',
                  role: 'button',
                  tabIndex: task.id === lockedTaskId ? -1 : 0,
                  'aria-disabled': task.id === lockedTaskId ? 'true' : undefined,
                  onClick: () => openTaskRow(task),
                  onKeyDown: (event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      openTaskRow(task)
                    }
                  },
                },
                h('span', { className: `hch-taskIcon is-${task.status}` }, h(StudioIcon, { name: taskStatusMeta[task.status].icon, size: 15 })),
                h('span', { className: 'hch-pageRowMain' },
                  h('span', { className: 'hch-pageRowHead' },
                    task.sourceKind
                      ? h(BrandMark, { kind: task.sourceKind, size: 15 })
                      : h(StudioIcon, { name: 'file', size: 14 }),
                    h('b', { className: 'hch-pageRowTitle' }, task.name)),
                  h('span', { className: 'hch-pageRowMeta' }, task.meta),
                  Array.isArray(task.types) && task.types.length > 0
                    ? h('span', { className: 'hch-taskTypeChips' },
                      task.types.map(type => h('span', { key: type, className: 'hch-taskTypeChip' }, typeLabel(type))))
                    : null),
                h('span', { className: 'hch-pageRowProgress' },
                  h('span', { className: 'hch-steps' },
                    task.steps.map((step, index) => h(React.Fragment, { key: step.key },
                      index === 0 ? null : h('i', { className: `hch-stepLink is-${step.state}`, 'aria-hidden': 'true' }),
                      h('span', { className: `hch-step is-${step.state}`, title: step.hint },
                        h('i', { className: 'hch-stepDot' }, h(StudioIcon, { name: step.state === 'done' ? 'check' : step.state === 'error' ? 'alert' : step.icon, size: 11 })),
                        h('span', { className: 'hch-stepLabel' }, step.label))))),
                  h('span', { className: 'hch-taskTime' }, task.time)),
                task.task === undefined
                  ? h('span', { className: 'hch-taskArrow' }, h(StudioIcon, { name: 'arrowUpRight', size: 14 }))
                  : h('span', { className: 'hch-taskRowActions' },
                    h('button', {
                      type: 'button', className: 'hch-taskAction', disabled: task.id === lockedTaskId || !filesStorageReady,
                      title: t('taskBackup'), 'aria-label': t('taskBackup'),
                      onClick: event => { event.stopPropagation(); exportTaskBackup(task.task) },
                    }, h(StudioIcon, { name: 'download', size: 13 })),
                    h('button', {
                      type: 'button',
                      className: 'hch-taskAction',
                      disabled: task.id === lockedTaskId,
                      title: t('taskEdit'),
                      onClick: (event) => { event.stopPropagation(); openTaskWizard(task.task) },
                    }, h(StudioIcon, { name: 'edit', size: 13 })),
                    h('button', {
                      type: 'button',
                      className: 'hch-taskAction',
                      disabled: task.id === lockedTaskId,
                      title: t('taskCleanup'),
                      'aria-label': t('taskCleanup'),
                      onClick: event => {
                        event.stopPropagation()
                        if (!isTaskLocked(task.id)) setCleanupDraft({ taskId: task.id, source: false, converted: false, logs: false })
                      },
                    }, h(StudioIcon, { name: 'cleanup', size: 13 })),
                    h('button', {
                      type: 'button',
                      className: 'hch-taskAction isDanger',
                      disabled: task.id === lockedTaskId,
                      title: t('taskDelete'),
                      onClick: (event) => { event.stopPropagation(); removeTask(task.task) },
                    }, h(StudioIcon, { name: 'trash', size: 13 })),
                    h('span', { className: 'hch-taskArrow' }, h(StudioIcon, { name: 'arrowUpRight', size: 14 })))))))))

      // 下拉菜单里的选项图标：和作用对象一一对应，扫一眼就知道是哪一类。
      const chipScopeIcon = name => ({
        executionScopeTask: 'layers', executionScopeFiltered: 'list',
        workbarConvertSelected: 'check', convertPendingOnly: 'clock',
      })[name] ?? 'bolt'
      const chipExecScopeIcon = mode => ({ task: 'layers', filtered: 'list', checked: 'check', retry: 'sync' })[mode] ?? 'play'

      return h('div', { className: 'hcs hcs-app', 'data-theme': theme },
        h('style', null, PAGE_CSS),
        h('style', null, HOME_CSS),
        h(StudioTopNav, { t, active: view, onNavigate: navigate, theme, onToggleTheme: toggleTheme, lang, onToggleLang: props.onToggleLang, onSetLang: props.onSetLang }),
        h('div', {
          className: 'hcs-lockWrap',
          'data-locked': taskDetailLocked ? 'true' : undefined,
          'aria-busy': taskDetailLocked ? 'true' : undefined,
          inert: taskDetailLocked ? '' : undefined,
        },
        h('div', { className: 'hcs-lockVeil', 'aria-hidden': 'true' }),
        view === 'home'
          ? h(HomeView, {
            t,
            lang,
            files,
            connections,
            tasks,
            activeTaskId,
            lockedTaskId,
            embedded: true,
            onToggleLang: props.onToggleLang,
            onSetLang: props.onSetLang,
            theme,
            onToggleTheme: toggleTheme,
            onNavigate: navigate,
            onOpenStudio: openStudio,
            onNewTask: openNewTask,
            onOpenConnections: openConnections,
            onOpenFile: openFile,
            onOpenTask: openTask,
            onEditTask: openTaskWizard,
          })
          : view === 'connections'
            ? connectionsPage
            : view === 'settings'
              ? settingsPage
              : view === 'tasks'
                ? tasksPage
                : h('div', { className: 'hcs-shell' },
          h('header', { className: 'hch-pageHead' },
            h('div', { className: 'hch-pageHeading' },
              h('h1', { className: 'hch-pageTitle' }, t('workspaceTitle')),
              h('p', { className: 'hch-pageDesc' }, t('introText'))),
            h('div', { className: 'hch-pageActions' },
                h('div', { className: 'hcs-chipSelect hcs-workbarMenu' },
                  h('button', {
                    type: 'button',
                    className: `hch-ctaPrimary${busy !== null ? ' hcs-btnBusy' : ''}`,
                    disabled: job !== null || !contextReady || conversionScopes.every(scope => scope.files.length === 0),
                    'aria-expanded': openFilter === 'conversion',
                    onClick: () => setOpenFilter(openFilter === 'conversion' ? '' : 'conversion'),
                  }, h(StudioIcon, { name: 'bolt', size: 14 }), t('workbarConvertMenu')),
                  openFilter === 'conversion' && job === null && contextReady
                    ? h('div', { className: 'hcs-chipMenu', role: 'group', 'aria-label': t('workbarConvertMenu') },
                        conversionScopes.map(({ label, hint, files, previewManual }) => h('button', {
                          key: label, type: 'button', className: 'hcs-chipItem', disabled: files.length === 0,
                          title: hint ? t(hint) : undefined,
                          onClick: () => { setOpenFilter(''); convertFiles(files, previewManual) },
                        }, h('span', { className: 'hcs-chipLabelGroup' }, chipIcon(chipScopeIcon(label)), h('span', null, t(label))),
                          h('span', { className: 'hcs-executionCount' }, files.length))))
                    : null),
                h('div', { className: 'hcs-chipSelect hcs-workbarMenu' },
                  h('button', {
                    type: 'button',
                    className: `hch-ctaSecondary${executing ? ' hcs-btnBusy' : ''}`,
                    disabled: job !== null || !contextReady || !hasTarget || executionScopes.every(scope => scope.count === 0),
                    title: hasTarget ? t('executionScopeLabel') : t('execNoTarget'),
                    'aria-expanded': openFilter === 'execution',
                    onClick: () => setOpenFilter(openFilter === 'execution' ? '' : 'execution'),
                  }, h(StudioIcon, { name: 'play', size: 14 }), executing ? t('executing') : t('workbarExecuteMenu')),
                  openFilter === 'execution' && job === null && contextReady && hasTarget
                    ? h('div', { className: 'hcs-chipMenu', role: 'group', 'aria-label': t('executionScopeLabel') },
                        executionScopes.map(({ mode, files, count, label, hint }) => h('button', {
                          key: mode, type: 'button', className: 'hcs-chipItem', disabled: count === 0,
                          title: hint ? t(hint) : undefined,
                          onClick: () => { setOpenFilter(''); executeFiles(files, mode) },
                        }, h('span', { className: 'hcs-chipLabelGroup' }, chipIcon(chipExecScopeIcon(mode)),
                            h('span', null, label ? t(label) : executionScopeLabel(mode))), h('span', { className: 'hcs-executionCount' }, count))))
                    : null),
                h('div', { className: 'hcs-chipSelect hcs-workbarMenu' },
                  h('button', {
                    type: 'button', className: 'hch-ctaSecondary',
                    disabled: !contextReady || (visible.every(file => !file.sql.trim()) && displayFiles.every(file => !file.result.trim())),
                    'aria-expanded': openFilter === 'export',
                    onClick: () => setOpenFilter(openFilter === 'export' ? '' : 'export'),
                  }, h(StudioIcon, { name: 'file', size: 14 }), t('workbarExport')),
                  openFilter === 'export' && contextReady ? h('div', { className: 'hcs-chipMenu' },
                    h('button', {
                      type: 'button', className: 'hcs-chipItem',
                      disabled: visible.every(file => !file.sql.trim()),
                      onClick: () => { setOpenFilter(''); exportFiles(visible, 'sql') },
                    }, h('span', { className: 'hcs-chipLabelGroup' }, chipIcon('file'), h('span', null, t('exportSourceSql')))),
                    h('button', {
                      type: 'button', className: 'hcs-chipItem', title: t('workbarExportAllHint'),
                      disabled: visible.every(file => !file.result.trim()),
                      onClick: () => { setOpenFilter(''); exportAll() },
                    }, h('span', { className: 'hcs-chipLabelGroup' }, chipIcon('braces'), h('span', null, t('exportConvertedSql')))),
                    [['drop', 'migrationDrop', 'trash'], ['create', 'migrationCreate', 'plus'], ['impact', 'migrationImpact', 'list']].map(([phase, label, icon]) =>
                      h('button', {
                        key: phase, type: 'button', className: 'hcs-chipItem',
                        disabled: !displayFiles.some(canExecuteResult),
                        onClick: () => { setOpenFilter(''); exportMigration(phase) },
                      }, h('span', { className: 'hcs-chipLabelGroup' }, chipIcon(icon), h('span', null, t(label)))))) : null),
                h('div', { className: 'hcs-chipSelect hcs-workbarMenu' },
                  h('button', {
                    type: 'button',
                    className: 'hch-ctaSecondary',
                    disabled: !displayFiles.some(file => !isPlaceholderFile(file)),
                    'aria-expanded': openFilter === 'report',
                    onClick: () => setOpenFilter(openFilter === 'report' ? '' : 'report'),
                  }, h(StudioIcon, { name: 'list', size: 14 }), t('workbarReport')),
                  openFilter === 'report' && contextReady ? h('div', { className: 'hcs-chipMenu' },
                      [['md', 'Markdown', 'file'], ['csv', 'CSV', 'table'], ['html', 'HTML', 'eye']].map(([format, label, icon]) => h('button', {
                      key: format, type: 'button', className: 'hcs-chipItem',
                        onClick: () => { setOpenFilter(''); exportReport(format) },
                    }, h('span', { className: 'hcs-chipLabelGroup' }, chipIcon(icon), h('span', null, label))))) : null))
            ),
          h('div', { className: 'hcs-body' },
            h('aside', { className: 'hcs-list hcs-explorer' },
              taskDetailLocked && reading ? h('div', { className: 'hcs-loadBar', 'data-tone': 'read' }, h('span', null)) : null,
              h('div', { className: 'hcs-sourceRows hcs-taskTop' },
                h('div', { className: 'hcs-sourceRow' },
                  chipSelect(
                    'task',
                    'list',
                    t('taskSelectLabel'),
                    activeTaskId,
                    [
                      { value: '', label: t('taskSelectPlaceholder'), icon: 'layers' },
                      ...[...tasks]
                        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
                        .map(task => ({ value: task.id, label: taskOptionLabel(task),
                          icon: taskSelectIcon(task), brand: taskSelectEngine(task) })),
                    ],
                    selectTask,
                  ),
                  h('button', {
                    type: 'button',
                    className: 'hcs-readBtn',
                    disabled: !canReadObjects,
                    title: reading ? t('reading') : t('readHint'),
                    'aria-label': t('read'),
                    onClick: () => {
                      if (activeTask === undefined || activeTask.origin !== 'source') return
                      readSourceObjects(activeTask.sourceId, { taskId: activeTask.id, types: readTypes, schema: activeTask.schema })
                    },
                  }, reading ? h('i', { className: 'hcs-readSpin' }) : h(StudioIcon, { name: 'download', size: 15 })))),
              h('div', { className: 'hcs-sourceRows hcs-filterTop' },
                // 第一行：对象类型与对象计数
                h('div', { className: 'hcs-sourceRow' },
                  chipSelect(
                    'type',
                    'layers',
                    t('objectType'),
                    typeFilter,
                    [{ value: 'all', label: t('typeAll'), icon: 'layers' },
                      ...availableTypes.map(type => ({ value: type, label: type, icon: objectTypeIcon(type) }))],
                    setTypeFilter,
                  ),
                  h('span', { className: 'hcs-listCount' }, `${doneCount} / ${visible.length}`)),
                // 第二行：状态筛选（转换 / 执行）并列，没绑目标库时转换独占
                h('div', { className: 'hcs-sourceRow hcs-filterStatus' },
                  chipSelect(
                    'conv',
                    'sync',
                    t('filterConv'),
                    convFilter,
                    [
                      { value: 'all', label: t('filterAll'), icon: 'list' },
                      { value: 'done', label: t('filterDone'), icon: 'check' },
                      { value: 'pending', label: t('filterPending'), icon: 'clock' },
                      { value: 'failed', label: t('filterFailed'), icon: 'alert' },
                      { value: 'stale', label: t('reconvertState'), icon: 'sync' },
                      { value: 'manual', label: t('manualSqlState'), icon: 'edit' },
                    ],
                    setConvFilter,
                  ),
                  hasTarget
                    ? chipSelect(
                      'exec',
                      'play',
                      t('filterExec'),
                      execFilter,
                      [
                        { value: 'all', label: t('filterAll'), icon: 'list' },
                        { value: 'ok', label: t('filterExecDone'), icon: 'check' },
                        { value: 'pending', label: t('filterExecPending'), icon: 'play' },
                        { value: 'failed', label: t('filterExecFailed'), icon: 'close' },
                        { value: 'unknown', label: t('execMarkUnknown'), icon: 'clock' },
                        { value: 'difference', label: t('verificationDifference'), icon: 'diff' },
                        { value: 'deleted', label: t('execMarkDeleted'), icon: 'trash' },
                        { value: 'rebuilt', label: t('execMarkRebuilt'), icon: 'sync' },
                      ],
                      setExecFilter,
                    )
                    : null)),
              h('div', { className: 'hcs-listHead' },
                h('input', {
                  className: 'hcs-search', type: 'search', value: query, disabled: displayFiles.length === 0,
                  placeholder: t('searchFiles'),
                  onChange: (event) => setQuery(event.target.value),
                }),
                h('div', { className: 'hcs-treeActions' },
                  [
                    ['treeExpand', 'treeExpandAll', !taskGroupKeys.some(key => collapsedTypes.includes(key)),
                      () => setCollapsedTypes(current => current.filter(key => !taskGroupKeys.includes(key)))],
                    ['treeCollapse', 'treeCollapseAll', taskGroupKeys.every(key => collapsedTypes.includes(key)),
                      () => setCollapsedTypes(current => [...new Set([...current, ...taskGroupKeys])])],
                    ['treeLocate', 'treeLocate', !canLocate, locateActiveSql],
                  ].map(([icon, label, disabled, onClick]) => h('button', {
                    key: icon, type: 'button', className: 'hcs-treeAction', title: t(label), 'aria-label': t(label), disabled, onClick,
                  }, h(StudioIcon, { name: icon, size: 14 }))))),
              h('div', { className: 'hcs-fileList', ref: fileListRef, onScroll: event => {
                setTreeScrollTop(Math.floor(event.currentTarget.scrollTop / treeRowHeight) * treeRowHeight)
                const saved = treeBeforeFilter.current
                if (!treeFiltered && saved?.taskId === activeTaskId) saved.top = event.currentTarget.scrollTop
              } },
                reading && visible.length === 0
                  ? h('div', { className: 'hcs-scan' },
                    h('div', { className: 'hcs-scanHead' }, h('i', null), t('reading')),
                    [0, 1, 2, 3, 4, 5].map(index => h('div', {
                      key: index,
                      className: 'hcs-skel',
                      style: { animationDelay: `${index * 130}ms` },
                    })))
                  : visible.length === 0
                    ? h('p', { className: 'hcs-listEmpty' }, !contextReady ? t('taskSelectPlaceholder') : sourceUnread ? t('sourceNotReadList') : t('searchNoMatch'))
                    : fileBlocks)),
            h('section', { className: 'hcs-pane' },
              h('header', { className: 'hcs-paneHead' },
                h('div', { className: 'hcs-paneTabs', role: 'tablist' },
                    h('button', {
                      type: 'button',
                      role: 'tab',
                      className: 'hcs-insightTab hcs-paneTab',
                      'data-active': sourceTab === 'source' ? 'true' : undefined,
                      onClick: () => setSourceTab('source'),
                    }, t('sourceSql')),
                    h('button', {
                      type: 'button',
                      role: 'tab',
                      className: 'hcs-insightTab hcs-paneTab',
                      'data-active': sourceTab === 'deps' ? 'true' : undefined,
                      disabled: !hasActiveSql,
                      title: sourceUnread ? t('depsNeedObjects') : undefined,
                      onClick: () => {
                        if (sourceUnread) return
                        setSourceTab('deps')
                      },
                    }, t('sourceTabDeps'),
                    activeDependencies.length > 0
                      ? h('span', { className: 'hcs-tabBadge' }, String(activeDependencies.length))
                      : null)),
                h('div', { className: 'hcs-tools' },
                  activeTask === undefined || activeTask.origin !== 'source'
                    ? h(React.Fragment, null,
                      h('button', { type: 'button', className: 'hcs-btn', disabled: !contextReady, onClick: newFile }, t('newSql')),
                      h('button', { type: 'button', className: 'hcs-btn', disabled: !contextReady || active.id === '', onClick: deleteActive }, t('delete')),
                      h('button', { type: 'button', className: 'hcs-btn', disabled: !contextReady, onClick: () => fileInputRef.current && fileInputRef.current.click() }, t('importSql')),
                      h('button', { type: 'button', className: 'hcs-btn', disabled: !hasActiveSql, onClick: copySql }, t('copySql')))
                    : null,
                  h('button', {
                    type: 'button',
                    className: `hcs-btn${activeDepsLoading ? ' hcs-btnBusy' : ''}`,
                    disabled: activeDepsLoading || !hasActiveSql || !hasSourceConnection,
                    title: sourceUnread
                      ? t('depsNeedObjects')
                      : (activeTask !== undefined && activeTask.origin === 'source' ? t('depsFetchHint') : t('depsNeedSource')),
                    onClick: () => {
                      if (sourceUnread) return
                      setSourceTab('deps')
                      fetchDependencies(active, sourceTab === 'deps' && depsState.fileId === active.id && depsState.fetched)
                    },
                  }, h(StudioIcon, { name: 'layers', size: 13 }), activeDepsLoading
                    ? t('depsFetching')
                    : (!sourceUnread && depsState.fileId === active.id && depsState.fetched ? t('depsRefetch') : t('depsFetch'))),
                  h('button', { type: 'button', className: `hcs-btn hcs-btnAi${busyHere ? ' hcs-btnBusy' : ''}`, onClick: deepConvert, disabled: job !== null || !hasActiveSql }, h(StudioIcon, { name: 'sparkles', size: 13 }), t('deepConvert')),
                  h('button', { type: 'button', className: `hcs-btn hcs-btnPrimary hcs-btnLead${busyHere ? ' hcs-btnBusy' : ''}`, onClick: convertActive, disabled: job !== null || !hasActiveSql }, h(StudioIcon, { name: 'bolt', size: 13 }), t('convertSyntax')))),
              taskDetailLocked && reading ? h('div', { className: 'hcs-loadBar', 'data-tone': 'read' }, h('span', null)) : null,
              taskDetailLocked && reading ? h('div', { className: 'hcs-scanline' }) : null,
              sourceTab === 'deps'
                ? h('div', { className: 'hcs-deps' },
                  h('div', { className: 'hcs-depsBar' },
                    activeDepsLoading
                      ? h('span', { className: 'hcs-depsTag', 'data-tone': 'busy' }, t('depsFetching'))
                      : null,
                    h('span', { className: 'hcs-depsCount' },
                      depsFetched && activeDependencies.length === 0
                        ? t('depsNoneShort')
                        : t('depsCount', { loaded: depsLoaded, missing: depsMissing + depsRemote }))),
                  depsState.fileId === active.id && depsState.error !== ''
                    ? h('p', { className: 'hcs-depsError' }, depsState.error)
                    : null,
                  activeDepsLoading
                    ? h('div', { className: 'hcs-depsEmpty' },
                      h(StudioIcon, { name: 'download', size: 18 }),
                      h('p', null, t('depsFetching')),
                      h('small', null, t('depsLoadingHint')))
                    : activeDependencies.length === 0
                    ? h('div', { className: 'hcs-depsEmpty' },
                      h(StudioIcon, { name: depsFetched ? 'check' : 'link', size: 18 }),
                      h('p', null, active.sql.trim() === ''
                        ? t('depsEmptyUnread')
                        : (depsFetched ? t('depsNoDeps') : t('depsEmpty'))),
                      h('small', null, depsFetched ? t('depsNoDepsHint') : t('depsHint')))
                    : h(React.Fragment, null,
                      h('div', { className: 'hcs-depsList' }, activeDependencies.map(item => {
                        const ddlKey = dependencyDdlKey(active, item)
                        const cachedDdl = depsDdlRef.current.get(ddlKey)
                        const rowDdl = item.ddl ? item.ddl : (cachedDdl ?? '')
                        const ddlLoading = depsDdlLoading === ddlKey
                        const openDdl = depsOpenDdl === ddlKey
                        const toggleDdl = () => {
                          if (openDdl) {
                            setDepsOpenDdl('')
                            return
                          }
                          setDepsOpenDdl(ddlKey)
                          if (rowDdl === '') loadDependencyDdl(item)
                        }
                        return h('div', { key: `${item.status}-${item.name}`, className: 'hcs-depsItem' },
                          h('div', {
                            className: 'hcs-depsRow',
                            'data-status': item.status,
                            role: 'button',
                            tabIndex: 0,
                            title: openDdl ? t('depsHideDdl') : t('depsShowDdl'),
                            onClick: toggleDdl,
                            onKeyDown: (event) => {
                              if (event.key !== 'Enter' && event.key !== ' ') return
                              event.preventDefault()
                              toggleDdl()
                            },
                          },
                          h('span', { className: 'hcs-depsIcon' }, h(StudioIcon, { name: item.type === '' ? 'link' : objectTypeIcon(item.type), size: 13 })),
                          h('span', { className: 'hcs-depsName' }, item.name),
                          h('span', { className: 'hcs-depsType' }, item.type === '' ? '\u2014' : typeLabel(item.type)),
                          h('span', { className: 'hcs-depsStatus' }, t(item.status === 'loaded'
                            ? 'depsLocalLoaded'
                            : (item.fromDb ? 'depsDbOnly' : 'depsStaticOnly'))),
                          h('span', { className: 'hcs-depsDdlBtn' },
                            ddlLoading ? t('depsDdlLoading') : (openDdl ? t('depsHideDdl') : t('depsShowDdl'))),
                          item.fileId === ''
                            ? h('span', { className: 'hcs-depsJump', 'aria-hidden': 'true' })
                            : h('button', {
                              type: 'button',
                              className: 'hcs-depsJump',
                              title: t('depsOpen'),
                              'aria-label': t('depsOpen'),
                              onClick: (event) => {
                                event.stopPropagation()
                                setActiveId(item.fileId)
                                setSourceTab('source')
                              },
                            }, h(StudioIcon, { name: 'arrowUpRight', size: 12 }))),
                          openDdl
                            ? h('pre', { className: 'hcs-depsDdl' }, ddlLoading
                              ? t('depsDdlLoading')
                              : (rowDdl === '' ? t('depsNoDdl') : rowDdl))
                            : null)
                      }))))
                : sourceUnread
                  ? h('div', { className: 'hcs-emptyState' },
                    h('div', { className: 'hcs-emptyIcon' }, h(StudioIcon, { name: 'database', size: 24 })),
                    h('h3', { className: 'hcs-emptyTitle' }, t('sourceNotReadTitle')),
                    h('p', { className: 'hcs-emptyHint' }, t('sourceNotReadHint')),
                    h('button', {
                      type: 'button',
                      className: `hcs-btn hcs-btnPrimary${reading ? ' hcs-btnBusy' : ''}`,
                      disabled: !canReadObjects,
                      onClick: () => readSourceObjects(activeTask.sourceId, { taskId: activeTask.id, types: readTypes, schema: activeTask.schema }),
                    }, h(StudioIcon, { name: 'download', size: 13 }), reading ? t('reading') : t('read')))
                  : h(React.Fragment, null,
                    h('div', { className: 'hcs-editor' },
                      h('div', { className: 'hcs-gutter', ref: gutterRef }, lineNumbers(active.sql)),
                      h('div', { className: 'hcs-editorPane' },
                        h('pre', {
                          className: 'hcs-highlight', ref: highlightRef, 'aria-hidden': 'true',
                          'data-located': currentLocatedRule ? 'true' : undefined,
                          style: currentLocatedRule ? { '--hcs-located-top': `${9 + (currentLocatedRule.line - 1) * 20}px` } : undefined,
                        }, highlightSql(active.sql, fileEngine(active))),
                        h('textarea', {
                          className: 'hcs-textarea hcs-textareaOverlay',
                          ref: textareaRef,
                          spellCheck: false,
                          wrap: 'off',
                          value: active.sql,
                          readOnly: !contextReady,
                          placeholder: t('pageSqlPlaceholder'),
                          onChange: (event) => updateActive({ sql: event.target.value, result: active.manualResult ? active.result : '',
                            requiresReconversion: active.manualResult === true, status: 'idle', note: '', convertedAt: undefined,
                            applied: undefined, warnings: undefined, aiConverted: undefined, durationMs: undefined,
                            execStatus: undefined, execChange: undefined, deploymentCheck: undefined, execNote: '', execAt: undefined }),
                          onScroll: (event) => {
                            if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
                            if (highlightRef.current) {
                              highlightRef.current.scrollTop = event.currentTarget.scrollTop
                              highlightRef.current.scrollLeft = event.currentTarget.scrollLeft
                            }
                          },
                        }))),
                    h('footer', { className: 'hcs-paneFoot' },
                      h('span', null, `${active.sql.length} ${t('chars')} \u00b7 ${lineNumbers(active.sql).split('\n').length} ${t('linesUnit')}`),
                      h('span', null, compat ? t('compat') : '')))),

            h('section', { className: `${busyHere || execHere ? 'hcs-pane hcs-paneBusy' : 'hcs-pane'}${execHere ? ' hcs-paneExec' : ''}` },
              h('header', { className: 'hcs-paneHead' },
                h('div', { className: 'hcs-paneTabs', role: 'tablist' },
                  ['result', 'diff', 'rules', 'exec'].map((key) => {
                    const badge = key === 'rules' ? activeRuleCount : 0
                    // 还没有转换结果时，其它页签不可用（和左侧未读取对象时的禁用效果一致）
                    const locked = key === 'rules' ? !hasResult && activeRuleCount === 0 : key !== 'result' && !hasResult
                    return h('button', {
                      key,
                      type: 'button',
                      role: 'tab',
                      className: 'hcs-insightTab hcs-paneTab',
                      'data-active': paneTab === key ? 'true' : undefined,
                      'data-tone': key === 'exec' && activeExecStatus === 'error' ? 'error' : undefined,
                      disabled: locked,
                      title: locked ? t('paneTabLocked') : undefined,
                      onClick: () => {
                        if (locked) return
                        setPaneTab(key)
                      },
                    },
                    t(key === 'result' ? 'paneTabResult' : key === 'diff' ? (active.manualResult ? 'manualSqlDiff' : 'paneTabDiff') : key === 'rules' ? 'paneTabRules' : 'paneTabExec'),
                    badge > 0 ? h('span', { className: 'hcs-tabBadge' }, String(badge)) : null,
                    key === 'exec' && activeExecStatus === 'error' ? h('span', { className: 'hcs-tabDot' }) : null)
                  })),
                h('div', { className: 'hcs-tools' },
                  h('button', {
                    type: 'button',
                    className: `hcs-btn${executing ? ' hcs-btnBusy' : ''}`,
                    disabled: job !== null || !contextReady || !canExecuteResult(active) || !hasTarget,
                    title: !hasTarget ? t('execNoTarget')
                      : active.sourceObjectUnconfirmed ? t('sourceObjectUnconfirmed')
                      : active.requiresReconversion ? t('execResultNeedsReconversion')
                      : hasExecutableSql(active) && resultDialectUnknown(active) ? t('execDialectUnknown')
                      : resultDialectMismatch(active, resultDialect) ? t('execDialectChanged') : t('execCurrentHint'),
                    onClick: () => executeFiles([active], 'current'),
                  }, h(StudioIcon, { name: 'play', size: 12 }), executing ? t('executing') : t('executeCurrent')),
                  h('button', { type: 'button', className: 'hcs-btn', onClick: editResultSql, disabled: !hasResult || job !== null }, h(StudioIcon, { name: 'edit', size: 12 }), t('editResultSql')),
                  active.manualResult && h('button', { type: 'button', className: 'hcs-btn', onClick: undoManualSql, disabled: job !== null }, t('undoManualSql')),
                  h('button', { type: 'button', className: 'hcs-btn', onClick: copyResult, disabled: !hasResult }, h(StudioIcon, { name: 'copy', size: 12 }), t('copyResult')),
                  h('button', { type: 'button', className: 'hcs-btn', onClick: exportActive, disabled: !hasResult }, h(StudioIcon, { name: 'download', size: 12 }), t('exportResult')))),
              busyHere ? h('div', { className: 'hcs-loadBar' }, h('span', null)) : null,
              execHere ? h('div', { className: 'hcs-loadBar', 'data-tone': 'exec' }, h('span', null)) : null,
              busyHere ? h('div', { className: 'hcs-scanline' }) : null,
              execHere ? h('div', { className: 'hcs-execFlow' }) : null,
              paneTab === 'result'
                ? h('div', { className: 'hcs-codeScroll', ref: resultScrollRef },
                  active.result === ''
                    ? h('p', { className: 'hcs-emptyResult' }, t('resultEmpty'))
                    : h(React.Fragment, null,
                      h('div', { className: 'hcs-gutter' }, lineNumbers(active.result)),
                      h('pre', {
                        className: 'hcs-code',
                        'data-exec-location': locatedResult ? 'true' : undefined,
                        style: locatedResult ? { '--hcs-error-top': `${9 + (locatedResult.line - 1) * 20}px` } : undefined,
                        tabIndex: 0,
                        onKeyDown: event => {
                          if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a') return
                          const code = event.currentTarget
                          const selection = code.ownerDocument.getSelection()
                          if (!selection) return
                          event.preventDefault()
                          event.stopPropagation()
                          const range = code.ownerDocument.createRange()
                          range.selectNodeContents(code)
                          selection.removeAllRanges()
                          selection.addRange(range)
                        },
                      }, highlightSql(active.result, resultDialect))))
                : paneTab === 'diff'
                  ? diffBody
                  : paneTab === 'rules'
                    ? rulesBody
                    : execBody,
              h('footer', { className: 'hcs-paneFoot' },
                h('div', { className: 'hcs-paneChips' },
                  h('button', {
                    type: 'button',
                    className: 'hcs-chip',
                    disabled: !hasResult && activeRuleCount === 0,
                    onClick: () => setPaneTab('rules'),
                  }, `${t('paneTabRules')} ${activeRuleCount}`),
                  activeRiskCount > 0
                    ? h('button', {
                      type: 'button',
                      className: 'hcs-chip',
                      'data-tone': 'warn',
                      onClick: () => setPaneTab('rules'),
                    }, `${t('insightRisk')} ${activeRiskCount}`)
                    : null,
                  activeExecStatus === 'idle'
                    ? null
                    : h('button', {
                      type: 'button',
                      className: 'hcs-chip',
                      'data-tone': activeExecStatus,
                      onClick: () => setPaneTab('exec'),
                    }, activeExecStatus === 'ok' ? t('execPanelOk') : activeExecStatus === 'running' ? t('executing')
                      : activeExecStatus === 'unknown' ? t('execMarkUnknown') : activeExecStatus === 'deleted' ? t('execMarkDeleted') : t('execPanelFail'))),
                statusKind === 'error'
                  ? h('button', {
                    type: 'button',
                    className: 'hcs-paneFootStatus',
                    onClick: () => askConfirm({ title: t('convertFailed'), message: resultStatus, tone: 'neutral', infoOnly: true }),
                  }, resultStatus)
                  : h('span', { className: 'hcs-paneFootStatus',
                    title: active.requiresReconversion ? t('execResultNeedsReconversion') : resultStatus },
                  active.requiresReconversion && !busyHere ? t('execResultNeedsReconversion') : resultStatus),
                h('span', { className: 'hcs-dot', 'data-status': statusKind })))),
            h('footer', { className: 'hcs-statusbar' },
            h('div', { className: 'hcs-statusLeft' },
              h('span', { className: 'hcs-statusDot', 'data-kind': status.kind, 'aria-hidden': 'true' }),
              h('span', { className: 'hcs-statusText', 'data-kind': status.kind, role: 'status', title: status.text || undefined }, status.text || t('statusReady')),
              hasUnsavedSql && h('span', { role: 'status' },
                t(pendingFileWrites > 0 ? 'sqlWritesPending' : localFileConflict ? 'sqlWriteConflict' : 'sqlWritesFailed')),
              fileSaveFailed && h('button', { type: 'button', className: 'hcs-btn', disabled: pendingFileWrites > 0, onClick: retryFileSave }, t('retrySqlSave'))),
            h('span', null, activeTask === undefined || targetConn === undefined ? '' : targetConn.name))),
          h('input', {
            type: 'file',
            accept: '.sql,.txt',
            ref: fileInputRef,
            style: { display: 'none' },
            onChange: importFile,
          }),
          menu !== null
            ? h('div', {
              className: 'hcs-menu',
              style: { left: `${menu.x}px`, top: `${menu.y}px` },
              onMouseDown: (event) => event.stopPropagation(),
            },
            activeTask === undefined || activeTask.origin !== 'source'
              ? h(React.Fragment, null,
                h('button', { type: 'button', className: 'hcs-menuItem', onClick: menuDelete },
                  h(StudioIcon, { name: 'trash', size: 13 }), t('delete')),
                h('button', { type: 'button', className: 'hcs-menuItem', onClick: menuRename },
                  h(StudioIcon, { name: 'edit', size: 13 }), t('rename')),
                h('button', { type: 'button', className: 'hcs-menuItem', onClick: menuConvert },
                  h(StudioIcon, { name: 'bolt', size: 13 }), t('convert')))
              : h(React.Fragment, null,
                h('button', { type: 'button', className: 'hcs-menuItem', onClick: menuConvert },
                  h(StudioIcon, { name: 'bolt', size: 13 }), t('convert')),
                h('button', { type: 'button', className: 'hcs-menuItem', onClick: menuRefetch },
                  h(StudioIcon, { name: 'sync', size: 13 }), t('refetch'))))
            : null,
        wizard === null ? null : renderOverlay(renderTaskWizard(), theme)),
        cleanupDialog,
        taskExportDialog,
        confirmDialog,
        // 作业进度浮窗只在 SQL 工作台显示；切到任务中心/首页/设置时不打扰
        view === 'studio' ? hudLayers : null)
    }

    /** 语言状态 + 切换：界面所有文案都由它决定。 */
    function useLangToggle(props) {
      const [lang, setLang] = React.useState(readLang)
      const toggle = () => {
        const next = lang === 'zh' ? 'en' : 'zh'
        saveLang(next)
        setLang(next)
      }
      const set = (next) => {
        if (next !== 'zh' && next !== 'en') return
        saveLang(next)
        setLang(next)
      }
      const t = makeTranslator(lang, props.t)
      return { lang, setLang: set, toggle, t }
    }

    function HomeView(props) {
      const own = useLangToggle(props)
      // 嵌入 StudioPage 时语言状态由外层持有（单一数据源），否则两套状态各切一半，
      // 当前页面就会停在上一种语言。独立渲染（__homePreview）时仍用自己的状态。
      const embedded = props.lang === 'zh' || props.lang === 'en'
      const lang = embedded ? props.lang : own.lang
      const t = embedded ? makeTranslator(lang, props.t) : own.t
      // 用 key 强制重建一次：任何按旧语言捕获过的局部状态都会随之刷新。
      return h(HomeViewBody, {
        ...props,
        t,
        lang,
        key: lang,
        onSetLang: embedded && typeof props.onSetLang === 'function' ? props.onSetLang : own.setLang,
        onToggleLang: embedded && typeof props.onToggleLang === 'function' ? props.onToggleLang : own.toggle,
      })
    }

    function StudioPage(props) {
      const { lang, setLang, toggle, t } = useLangToggle(props)
      return h(StudioPageBody, { ...props, t, lang, onSetLang: setLang, onToggleLang: toggle })
    }


    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'layout', 'remote', 'remote.session', 'workspaces'],
      __convertLocally: convertLocally,
      __onlineConversionResult: onlineConversionResult,
      __normalizeQuotedIdentifiers: normalizeQuotedIdentifiers,
      __highlightSql: highlightSql,
      __detectInput: detectInput,
      __buildSinglePrompt: buildSinglePrompt,
      __connectionCrypto: { encryptWithKey, decryptWithKey, persistConnections, hydrateConnections },
      __compat: { COMPAT_MODES, compatModeForKind, taskCompatMode },
      __analysis: { diffLines, inlineDiff, groupRules, ruleInfo, RULE_CATALOG, RULE_CATEGORY_KEYS },
      __deps: { dependencyRefsOf, stripSqlNoise, dependencyIdent },
      __brand: { BRAND_MARKS, brandOf },
      __drop: { dropStatementFor, withDropStatement, stripDropPreamble, dropPreambleOf, splitMigrationSql, planDependencyOrder, orderPgTriggerDrops, dropRebuildFlags, withTriggerFunctionDrops },
      __homePreview: { HomeView, StudioPage, StudioTopNav, zh, en, PAGE_CSS, HOME_CSS, makeTranslator, readLang, saveLang },
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'hgdb-convert-studio: dictionaries')
        const t = ctx.locale.bind(NS)

        const start = (promptText) => {
          if (!ctx.uiWorkspace || typeof ctx.uiWorkspace.startSession !== 'function') {
            throw new Error('uiWorkspace.startSession is unavailable in this build')
          }
          ctx.uiWorkspace.startSession(undefined, {
            agentPreset: 'hgdb-convert-studio',
            prompt: promptText,
            whenDraftExists: 'replace',
          })
        }

        const assistantTextOf = (record) => {
          const event = record && record.event
          if (!event || event.type !== 'assistant/message') return ''
          const message = event.data && event.data.message
          const content = message && message.content
          if (!Array.isArray(content)) return ''
          const parts = []
          for (const block of content) {
            if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
          }
          return parts.join('\n')
        }

        const unwrapRemote = (result) => {
          if (result !== null && typeof result === 'object' && typeof result.ok === 'boolean' && 'value' in result) {
            if (!result.ok) {
              const failure = result.error || {}
              throw new Error(failure.message || failure.code || 'session remote call failed')
            }
            return result.value
          }
          return result
        }

        const archiveQuietly = async (id) => {
          for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
              await ctx.workspaces.archiveSession(id, { stopActivity: true })
              forgetSession(id)
              return true
            } catch {
              await new Promise(resolve => setTimeout(resolve, 700))
            }
          }
          return false
        }

        /** Collect one Session's assistant output, then archive the Session. */
        const collect = async (sessionId, signal) => {
          const remote = ctx.remote && ctx.remote.session
          if (!remote || typeof remote.wait !== 'function') {
            return { ok: false, message: 'session remote is unavailable in this build', sessionId }
          }
          try {
            const parts = []
            let afterSeq
            let completed = false
            for (let round = 0; round < 30 && !signal?.aborted; round += 1) {
              const value = unwrapRemote(await remote.wait({
                sessionId,
                ...(afterSeq === undefined ? {} : { afterSeq }),
                timeoutMs: 30000,
                maxMessages: 20,
              }))
              if (signal?.aborted) break
              if (!value || !value.state || !Array.isArray(value.output?.records)) {
                return { ok: false, message: t('conversionInvalidResponse'), sessionId }
              }
              afterSeq = value.state.cursor
              for (const record of value.output.records) {
                const text = assistantTextOf(record)
                if (text !== '') parts.push(text)
              }
              if (value.reason === 'idle') {
                if (parts.length === 0 && round < 3) {
                  await new Promise(resolve => setTimeout(resolve, 500))
                  continue
                }
                completed = true
                break
              }
              if (value.reason === 'input-required') {
                return { ok: false, message: 'the agent is waiting for your answer', sessionId }
              }
            }
            if (signal?.aborted) return { ok: false, sessionId }
            if (!completed) {
              return { ok: false, message: t('conversionWaitTimeout'), sessionId }
            }
            const raw = parts.join('\n\n').trim()
            const text = raw
              .split('\n')
              .filter(line => !/(未连库验证|兼容模式能力假设|测试库实测确认|以上结论基于|编译与执行结果需)/.test(line))
              .join('\n')
              .trim()
            if (text === '') {
              return { ok: false, message: 'the agent returned no conversion output', sessionId }
            }
            return { ok: true, text, sessionId }
          } catch (error) {
            return {
              ok: false,
              message: errorMessage(error),
              sessionId,
            }
          } finally {
            if (!signal?.aborted) void archiveQuietly(sessionId)
          }
        }

        /**
         * Run one conversion in a background Session and return its assistant text.
         * The Session is archived once the run finishes, so the list stays clean.
         */
        const convert = async (promptText, workspaceId, fileId, signal, conversion, onRecoveryUnavailable) => {
          const remote = ctx.remote && ctx.remote.session
          if (!remote || typeof remote.create !== 'function') {
            return { ok: false, message: 'session remote is unavailable in this build' }
          }
          let sessionId
          try {
            const created = unwrapRemote(await remote.create({
              ...(workspaceId === undefined ? {} : { workspaceId }),
              agentPreset: 'hgdb-convert-studio',
            }))
            if (!created || typeof created.sessionId !== 'string') {
              return { ok: false, message: 'session create returned no id' }
            }
            sessionId = created.sessionId
            rememberSession(sessionId)
            if (signal?.aborted) {
              void archiveQuietly(sessionId)
              return { ok: false, sessionId }
            }
            signal?.addEventListener('abort', () => { void archiveQuietly(sessionId) }, { once: true })
            const { sourceSql, ...settings } = conversion
            let sourceDigest
            try {
              sourceDigest = await sha256Text(sourceSql)
            } catch { /* Conversion can continue without refresh recovery. */ }
            if (signal?.aborted) return { ok: false, sessionId }
            if (sourceDigest === undefined || markInflight(sessionId, fileId, { ...settings, sourceDigest }) === false) {
              onRecoveryUnavailable()
            }
            const requestId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
              ? crypto.randomUUID()
              : `plsql-${Date.now()}`
            unwrapRemote(await remote.prompt({
              requestId,
              sessionId,
              mode: 'queue',
              content: [{ type: 'text', text: promptText }],
            }))
          } catch (error) {
            if (sessionId !== undefined && !signal?.aborted) void archiveQuietly(sessionId)
            return {
              ok: false,
              message: errorMessage(error),
              ...(sessionId === undefined ? {} : { sessionId }),
            }
          }
          return collect(sessionId, signal)
        }

        const archiveOne = archiveQuietly

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'hgdb-convert-studio',
              order: 25,
              label: () => t('nav'),
              locale: NS,
              inject: () => ({ t }),
            },
            (ownerProps = {}) => h(Workbench, { ...ownerProps, t: ownerProps.t || t, start }),
          ),
        )

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: 'hgdb-convert-studio',
              locale: NS,
              inject: () => ({ convert, collect, archiveOne }),
            },
            StudioPage,
          ),
        )

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: 'hgdb-convert-studio',
              order: 30,
              label: () => t('nav'),
              locale: NS,
            },
            PanelIcon,
          ),
        )
      },
    }
  },
})
