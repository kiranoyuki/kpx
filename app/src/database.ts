import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

import type { AppConfig } from './config.ts'

const BUSY_TIMEOUT_MS = 5000

/**
 * Opens an existing SQLite database with the pragmas every KPX connection
 * needs. `foreign_keys` is per-connection and off by default, so it is set
 * explicitly rather than trusted.
 */
export function openDatabase(filename: string): DatabaseSync {
  if (!existsSync(filename)) {
    throw new Error(
      `database file does not exist: ${filename} — apply the schema first with "npm run schema"`,
    )
  }

  const db = new DatabaseSync(filename)
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA journal_mode = WAL')
  db.exec(`PRAGMA busy_timeout = ${String(BUSY_TIMEOUT_MS)}`)
  db.exec('PRAGMA synchronous = NORMAL')
  return db
}

export interface ConnectivityReport {
  databasePath: string
  foreignKeys: boolean
  journalMode: string
  tables: number
  views: number
  visits: number
}

function count(db: DatabaseSync, sql: string): number {
  const row = db.prepare(sql).get() as { n?: number } | undefined
  return row?.n ?? 0
}

/**
 * Proves the file really is a usable KPX database: SQLite answers, foreign
 * keys are enforced, and the module 12 operating layer is present.
 */
export function inspectDatabase(
  db: DatabaseSync,
  databasePath: string,
): ConnectivityReport {
  const tables = count(
    db,
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  )

  if (tables === 0) {
    throw new Error(
      `database has no tables: ${databasePath} — apply the schema first with "npm run schema"`,
    )
  }

  const foreignKeys = db.prepare('PRAGMA foreign_keys').get() as
    | Record<string, unknown>
    | undefined
  const journalMode = db.prepare('PRAGMA journal_mode').get() as
    | Record<string, unknown>
    | undefined

  return {
    databasePath,
    foreignKeys: Number(foreignKeys?.['foreign_keys']) === 1,
    journalMode: String(journalMode?.['journal_mode'] ?? ''),
    tables,
    views: count(db, "SELECT count(*) AS n FROM sqlite_master WHERE type = 'view'"),
    visits: count(db, 'SELECT count(*) AS n FROM visit'),
  }
}

export function checkConnectivity(config: AppConfig, db: DatabaseSync): ConnectivityReport {
  const report = inspectDatabase(db, config.databasePath)
  if (!report.foreignKeys) {
    throw new Error('foreign_keys pragma is off on this connection')
  }
  return report
}
