import { loadConfig } from './config.ts'
import { applySchema } from './schema.ts'

/**
 * Rebuilds the sandbox database from `db/modules/*.sql`. Run with
 * `npm run schema`.
 */
function main(): void {
  const config = loadConfig()
  const report = applySchema(config)

  console.log('schema: applied')
  console.log(`  database  : ${report.databasePath}`)
  console.log(`  modules   : ${String(report.files.length)} files from ${report.modulesDir}`)
  console.log(`  schema    : ${String(report.tables)} tables, ${String(report.views)} views`)
  console.log(`  integrity : ${report.integrity}, ${String(report.foreignKeyErrors)} fk errors`)
}

try {
  main()
} catch (error) {
  console.error('schema: FAIL')
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
