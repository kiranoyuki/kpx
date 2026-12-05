import assert from 'node:assert/strict'

import { applySchema } from './schema.ts'
import { loadConfig } from './config.ts'
import { checkConnectivity, openDatabase } from './database.ts'

const MODULE_12_TABLES = ['visit', 'visit_wait', 'chair_choice'] as const

function rowCount(db: ReturnType<typeof openDatabase>, table: string): number {
  const row = db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as
    | { n?: number }
    | undefined
  return row?.n ?? 0
}

function main(): void {
  const config = loadConfig()

  const applied = applySchema(config)
  assert.equal(applied.integrity, 'ok', 'PRAGMA integrity_check must return ok')
  assert.equal(applied.foreignKeyErrors, 0, 'PRAGMA foreign_key_check must report no errors')
  assert.ok(applied.files.includes('1201_visit_operations_schema.sql'), 'module 12 schema applied')
  assert.ok(applied.files.includes('1209_visit_operations_seed.sql'), 'module 12 seed applied')

  const db = openDatabase(config.databasePath)
  try {
    const report = checkConnectivity(config, db)
    assert.equal(report.foreignKeys, true, 'foreign keys are enforced')
    assert.ok(report.tables > 0, 'schema tables are present')

    for (const table of MODULE_12_TABLES) {
      assert.ok(rowCount(db, table) > 0, `module 12 table ${table} has seed rows`)
    }

    const queued = rowCount(db, 'v_visit_queue')
    assert.ok(queued > 0, 'v_visit_queue returns the open visits')

    console.log('smoke: PASS')
    console.log(`  database    : ${config.databasePath}`)
    console.log(`  modules     : ${String(applied.files.length)} files applied`)
    console.log(`  schema      : ${String(report.tables)} tables, ${String(report.views)} views`)
    console.log(`  module 12   : ${MODULE_12_TABLES.map((t) => `${t}=${String(rowCount(db, t))}`).join(' ')}`)
    console.log(`  queue view  : ${String(queued)} open visits`)
    console.log(`  integrity   : ${applied.integrity}, ${String(applied.foreignKeyErrors)} fk errors`)
  } finally {
    db.close()
  }
}

try {
  main()
} catch (error) {
  console.error('smoke: FAIL')
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
