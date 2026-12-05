import { existsSync } from 'node:fs'
import path from 'node:path'

/**
 * The `app/` directory, whether this module runs from `src/` (node's native
 * type stripping) or from compiled `dist/` output.
 */
const APP_DIR = path.resolve(import.meta.dirname, '..')

const DEFAULT_REPO_ROOT = path.resolve(APP_DIR, '..')
const ENV_FILE = path.join(APP_DIR, '.env')

// Optional local configuration; a missing file is normal.
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE)
}

function envPath(name: string, fallback: string): string {
  const value = process.env[name]?.trim()
  return value ? path.resolve(value) : fallback
}

export interface AppConfig {
  /** Repository root; the parent of `app/` unless overridden. */
  repoRoot: string
  /** Directory holding the `MMSS_name.sql` module files. */
  modulesDir: string
  /** SQLite file to build and open. */
  databasePath: string
}

/**
 * Reads configuration from the environment. Blank values count as unset so a
 * commented-out `.env.example` copy is harmless.
 */
export function loadConfig(): AppConfig {
  const repoRoot = envPath('KPX_REPO_ROOT', DEFAULT_REPO_ROOT)

  return {
    repoRoot,
    modulesDir: envPath('KPX_MODULES_DIR', path.join(repoRoot, 'db', 'modules')),
    databasePath: envPath(
      'KPX_DB_PATH',
      path.join(APP_DIR, '.sandbox', 'kpx.db'),
    ),
  }
}
