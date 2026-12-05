import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { loadConfig, type AppConfig } from './config.ts'

const MODULE_FILE = /^\d{4}_.*\.sql$/

export interface SchemaReport {
  databasePath: string
  modulesDir: string
  files: string[]
  integrity: string
  foreignKeyErrors: number
  tables: number
  views: number
}

function scalar(db: DatabaseSync, sql: string, column: string): unknown {
  const row = db.prepare(sql).get() as Record<string, unknown> | undefined
  return row?.[column]
}

/**
 * The module files in build order. `MMSS_name.sql` sorts correctly under plain
 * code-unit ordering, which is what `db/build.sh` pins with LC_ALL=C.
 */
export function listModuleFiles(modulesDir: string): string[] {
  if (!existsSync(modulesDir)) {
    throw new Error(`schema modules directory does not exist: ${modulesDir}`)
  }

  const files = readdirSync(modulesDir)
    .filter((file) => MODULE_FILE.test(file))
    .sort()

  if (files.length === 0) {
    throw new Error(`no MMSS_*.sql module files found in: ${modulesDir}`)
  }

  return files
}

function removeDatabaseFiles(databasePath: string): void {
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    rmSync(`${databasePath}${suffix}`, { force: true })
  }
}

/**
 * Rebuilds the sandbox database from the repository's own SQL modules, in
 * order, through the same SQLite client the app uses. `db/` is the source of
 * truth and is never modified.
 */
export function applySchema(config: AppConfig = loadConfig()): SchemaReport {
  const files = listModuleFiles(config.modulesDir)

  mkdirSync(path.dirname(config.databasePath), { recursive: true })
  removeDatabaseFiles(config.databasePath)

  const db = new DatabaseSync(config.databasePath)
  const applied: string[] = []

  try {
    db.exec('PRAGMA foreign_keys = ON')

    for (const file of files) {
      const sql = readFileSync(path.join(config.modulesDir, file), 'utf8')
      try {
        db.exec(sql)
      } catch (error) {
        throw new Error(`failed to apply ${file}`, { cause: error })
      }
      applied.push(file)
    }

    const integrity = String(scalar(db, 'PRAGMA integrity_check', 'integrity_check'))
    const foreignKeyErrors = db.prepare('PRAGMA foreign_key_check').all().length

    return {
      databasePath: config.databasePath,
      modulesDir: config.modulesDir,
      files: applied,
      integrity,
      foreignKeyErrors,
      tables: Number(
        scalar(
          db,
          "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
          'n',
        ),
      ),
      views: Number(
        scalar(db, "SELECT count(*) AS n FROM sqlite_master WHERE type = 'view'", 'n'),
      ),
    }
  } finally {
    db.close()
  }
}
