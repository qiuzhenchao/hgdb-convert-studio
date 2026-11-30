// @ts-check

/** @typedef {'read' | 'convert' | 'execute'} JobKind */
/**
 * @typedef {object} JobState
 * @property {JobKind} kind
 * @property {number} startedAt
 * @property {number} heartbeat
 * @property {number} done
 * @property {number} total
 * @property {string} taskId
 * @property {string} label
 * @property {string} [jobId]
 * @property {string} sessionId
 */

/** @typedef {{id: string, sql: string}} SqlBatchItem */
/**
 * @typedef {object} SqlBatchRequest
 * @property {string} kind
 * @property {string} host
 * @property {number} port
 * @property {string} database
 * @property {string} user
 * @property {string} password
 * @property {string} schema
 * @property {string} jobId
 * @property {string} batchId
 * @property {SqlBatchItem[]} items
 */
/**
 * @typedef {object} SqlBatchResult
 * @property {string} id
 * @property {boolean} ok
 * @property {string} error
 * @property {number} statements
 * @property {number} [line]
 * @property {number} [at]
 * @property {boolean} [unconfirmed]
 */
/** @typedef {{results: SqlBatchResult[], journalWriteFailed?: boolean, timings?: Record<string, number | undefined>, message?: string}} SqlBatchResponse */
/**
 * @typedef {object} BatchProgress
 * @property {boolean} running
 * @property {string[]} started
 * @property {SqlBatchResult[]} results
 * @property {boolean} [journalIncomplete]
 * @property {boolean} [journalWriteFailed]
 */
/** @typedef {{started: string[], results: SqlBatchResult[], journalComplete: boolean, journalWriteFailed?: boolean}} ExecutionJournal */

/** @typedef {{id: string, drops?: Record<string, string>, lineOffsets?: Record<string, number>}} RecoveryBatch */
/** @typedef {{status: string, at?: number}} PreviousExecution */
/**
 * @typedef {object} ExecutionRun
 * @property {string} id
 * @property {number} at
 * @property {string} taskId
 * @property {string} scope
 * @property {string} target
 * @property {string} schema
 * @property {string} mode
 * @property {string[]} engines
 * @property {boolean} drop
 * @property {boolean} cascade
 * @property {{id: string, name: string}[]} objects
 */
/**
 * @typedef {object} ExecutionRecovery
 * @property {string} taskId
 * @property {number} at
 * @property {string} destination
 * @property {ExecutionRun} [run]
 * @property {Record<string, PreviousExecution>} [previous]
 * @property {Record<string, string>} revisions
 * @property {RecoveryBatch[]} batches
 */
/** @typedef {{id: string, taskId?: string, result?: string, convertedAt?: number, execAttemptAt?: number, execAt?: number}} RecoverableFile */
/**
 * @typedef {object} RecoveredExecution
 * @property {'ok' | 'error' | 'unknown' | 'deleted'} execStatus
 * @property {number} [execAt]
 * @property {string} execNote
 * @property {'deleted' | 'partial-drop' | 'rebuilt'} [execChange]
 * @property {number} [execErrorLine]
 */

export {}
