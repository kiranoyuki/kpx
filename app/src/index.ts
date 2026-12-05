import { loadConfig } from './config.ts'
import { checkConnectivity, openDatabase } from './database.ts'

/**
 * Minimal entry point: open the configured SQLite file and prove connectivity.
 * It does not create the schema — `db/modules/*.sql` is the source of truth,
 * applied by `npm run schema` or `npm run smoke`.
 */
function main(): void {
  const config = loadConfig()
  const db = openDatabase(config.databasePath)

  try {
    const report = checkConnectivity(config, db)
    console.log('kpx app: connected')
    console.log(`  database : ${report.databasePath}`)
    console.log(`  modules  : ${config.modulesDir}`)
    console.log(`  schema   : ${String(report.tables)} tables, ${String(report.views)} views`)
    console.log(
      `  pragmas  : foreign_keys=${report.foreignKeys ? 'on' : 'off'} journal_mode=${report.journalMode}`,
    )
    console.log(`  visits   : ${String(report.visits)} rows`)
  } finally {
    db.close()
  }
}

try {
  main()
} catch (error) {
  console.error('kpx app: connection failed')
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
