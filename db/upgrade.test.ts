import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// Through the real sqlite3 CLI, as on the server: a failed statement does not
// stop the CLI by itself, so only this way of running it proves all or nothing.
const FIX = '2026-12-23-patient-decides'
const TABLES = ['treatment_plan', 'plan_decision', 'special_procedure_proposal']
let dir: string
let path: string
let db: Database.Database

/** The seed, with tp-02 as the dropped approval step left it. */
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kpx-upgrade-'))
  path = join(dir, 'live.db')
  db = new Database(path)
  const modules = join(import.meta.dirname, 'modules')
  for (const file of readdirSync(modules).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(join(modules, file), 'utf8'))
  db.exec(`UPDATE treatment_plan SET status = 'PendingApproval' WHERE id = 'tp-02';
    DELETE FROM plan_decision WHERE id = 'pd-05';
    UPDATE special_procedure_proposal SET status = 'Pending', reviewed_by = NULL, reviewed_at = NULL WHERE id = 'sp-02';`)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const upgrade = () => spawnSync('bash', [join(import.meta.dirname, 'upgrade.sh'), FIX], { env: { ...process.env, DATABASE_PATH: path }, encoding: 'utf8' })
const contents = () => TABLES.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all())

describe('upgrade.sh', () => {
  it('starts the plan, closes its waiting proposal, adds one history row, keeps a backup, and does nothing twice', () => {
    const before = contents()
    expect(upgrade()).toMatchObject({ status: 0 })
    expect(db.prepare("SELECT status FROM treatment_plan WHERE id = 'tp-02'").pluck().get()).toBe('Active')
    expect(db.prepare("SELECT status, reviewed_by FROM special_procedure_proposal WHERE id = 'sp-02'").get()).toEqual({ status: 'Approved', reviewed_by: 'u-mgr01' })
    const after = contents()
    expect(after[1]).toHaveLength((before[1]?.length ?? 0) + 1)

    expect(upgrade()).toMatchObject({ status: 0 })
    expect(contents()).toEqual(after)

    const backup = new Database(join(dir, readdirSync(dir).filter((f) => f.includes('.before-')).sort()[0] ?? ''))
    expect(TABLES.map((table) => backup.prepare(`SELECT * FROM ${table} ORDER BY id`).all())).toEqual(before)
    backup.close()
  })

  it.each(['plan_decision', 'treatment_plan', 'special_procedure_proposal'])('changes nothing when writing to %s fails', (table) => {
    db.exec(`CREATE TRIGGER broken BEFORE ${table === 'plan_decision' ? 'INSERT' : 'UPDATE'} ON ${table} BEGIN SELECT RAISE(ABORT, 'forced'); END`)
    const before = contents()
    expect(upgrade()).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect(contents()).toEqual(before)
  })

  it('changes nothing while something else is writing', () => {
    const before = contents()
    db.exec('BEGIN IMMEDIATE')
    expect(upgrade().status).toBe(1)
    db.exec('ROLLBACK')
    expect(contents()).toEqual(before)
  }, 20_000)
})
