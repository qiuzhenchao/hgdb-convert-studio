// @ts-check
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

/** @typedef {{engine: string, target: string, compat?: boolean, drop?: boolean, cascade?: boolean, schema?: string}} ConversionOptions */
/** @typedef {{text: string, warnings: string[], applied: {id: string, count: number}[]}} ConversionResult */
/** @typedef {{__convertLocally: (sql: string, options: ConversionOptions) => ConversionResult, __mysqlTypeMap?: Record<string, unknown>}} Converter */

/** @param {boolean} [withMysqlTypes] @returns {Converter} */
export function loadClientConverter(withMysqlTypes = false) {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const code = withMysqlTypes ? source.replace('__convertLocally: convertLocally,',
    '__convertLocally: convertLocally, __mysqlTypeMap: MYSQL_TYPE_MAP,') : source
  const module = /** @type {{definition?: unknown}} */ ({})
  runInNewContext(code, {
    window: { __ModuleLoader__: { load(/** @type {unknown} */ value) { module.definition = value } } },
  })
  const definition = module.definition
  if (!definition || typeof definition !== 'object' || !('factory' in definition) || typeof definition.factory !== 'function') {
    throw new Error('Could not load the client converter')
  }
  const exports = definition.factory(() => ({}))
  if (typeof exports?.__convertLocally !== 'function' || (withMysqlTypes && !exports.__mysqlTypeMap)) {
    throw new Error('Client converter exports are incomplete')
  }
  return exports
}
