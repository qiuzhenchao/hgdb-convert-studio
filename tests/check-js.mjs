// @ts-check
import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { delimiter, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const typescript = require(process.env.TYPESCRIPT_PATH || 'typescript')
const root = fileURLToPath(new URL('../', import.meta.url))
const tests = fileURLToPath(new URL('./', import.meta.url))
const rootNames = readdirSync(root).filter(name => name.endsWith('.js')).map(name => fileURLToPath(new URL('../' + name, import.meta.url)))
rootNames.push(...readdirSync(tests).filter(name => name.endsWith('.mjs')).map(name => fileURLToPath(new URL(name, import.meta.url))))
const program = typescript.createProgram(rootNames, {
  allowJs: true,
  checkJs: true,
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  types: ['node'],
  ...(process.env.TYPESCRIPT_TYPE_ROOTS ? { typeRoots: process.env.TYPESCRIPT_TYPE_ROOTS.split(delimiter) } : {}),
  target: typescript.ScriptTarget.ES2023,
  module: typescript.ModuleKind.NodeNext,
})
const diagnostics = typescript.getPreEmitDiagnostics(program)
const counts = new Map()
for (const diagnostic of diagnostics) {
  const file = diagnostic.file ? relative(root, diagnostic.file.fileName) : '(compiler)'
  counts.set(file, (counts.get(file) ?? 0) + 1)
}
console.log(`TypeScript ${typescript.version} · ${rootNames.length} JavaScript files · ${diagnostics.length} diagnostics`)
for (const [file, count] of counts) console.log(`${file}: ${count}`)
if (process.argv.includes('--details')) {
  console.log(typescript.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: name => name,
    getCurrentDirectory: () => root,
    getNewLine: () => '\n',
  }))
}
if (diagnostics.length && !process.argv.includes('--report')) process.exitCode = 1
