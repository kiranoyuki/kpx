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

/** Every module, in the order `build.sh` runs them. */
const build = (into: Database.Database) => {
  const modules = join(import.meta.dirname, 'modules')
  for (const file of readdirSync(modules).filter((f) => f.endsWith('.sql')).sort()) into.exec(readFileSync(join(modules, file), 'utf8'))
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kpx-upgrade-'))
  path = join(dir, 'live.db')
  db = new Database(path)
  build(db)
  db.exec(`UPDATE treatment_plan SET status = 'PendingApproval' WHERE id = 'tp-02';
    DELETE FROM plan_decision WHERE id = 'pd-05';
    UPDATE special_procedure_proposal SET status = 'Pending', reviewed_by = NULL, reviewed_at = NULL WHERE id = 'sp-02';`)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const upgrade = (fix = FIX) => spawnSync('bash', [join(import.meta.dirname, 'upgrade.sh'), fix], { env: { ...process.env, DATABASE_PATH: path }, encoding: 'utf8' })
const contents = () => TABLES.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all())

describe('2026-12-23-patient-decides', () => {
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

describe('2026-12-26-tooth-conditions', () => {
  const CONDITIONS = '2026-12-26-tooth-conditions'
  const COLUMNS = 'id, patient_id, tooth_code, surfaces, condition_type, status, severity, note, observed_during_procedure_id, observed_by, observed_at, resolved_at'
  /** Tables, indexes and views, without the quotes and spaces a rename leaves behind. */
  const schema = () => db.prepare("SELECT name, replace(replace(sql, '\"', ''), ' ', '') AS sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name").all()
  const findings = () => db.prepare(`SELECT ${COLUMNS} FROM tooth_condition ORDER BY id`).all()
  const links = () => db.prepare('SELECT * FROM procedure_tooth ORDER BY id').all()

  /** The two views and the table as they were before the clinic's list. */
  const before = () => {
    db.pragma('foreign_keys = OFF')
    db.exec(`DROP VIEW v_tooth_chart; DROP VIEW v_finding_treatment;
      CREATE TABLE was (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE, tooth_code TEXT NOT NULL REFERENCES tooth(code), surfaces TEXT,
        condition_type TEXT NOT NULL CHECK (condition_type IN ('Caries','Fracture','Attrition','Erosion','Abrasion','Abscess','Mobility','Sensitivity','Discolouration','Filling','Crown','Veneer',
          'BridgeAbutment','BridgePontic','Implant','RootCanalTreated','Denture','Missing','Unerupted','Impacted','Supernumerary')),
        status TEXT NOT NULL DEFAULT 'Active', severity TEXT, note TEXT, observed_during_procedure_id TEXT REFERENCES treatment_procedure(id) ON DELETE SET NULL,
        observed_by TEXT NOT NULL REFERENCES app_user(id), observed_at TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT);
      INSERT INTO was SELECT ${COLUMNS} FROM tooth_condition;
      DROP TABLE tooth_condition; ALTER TABLE was RENAME TO tooth_condition; DROP TABLE condition_type;
      CREATE VIEW v_tooth_chart AS SELECT id FROM tooth_condition; CREATE VIEW v_finding_treatment AS SELECT id FROM tooth_condition;`)
    db.pragma('foreign_keys = ON')
  }

  it('ends with the schema a fresh build has, every condition as it was, and every plan item still linked to its own', () => {
    const fresh = schema()
    const rows = findings()
    const linked = links()
    expect(linked.filter((l) => (l as { addresses_condition_id: string | null }).addresses_condition_id !== null)).not.toHaveLength(0)
    before()
    expect(schema()).not.toEqual(fresh)

    expect(upgrade(CONDITIONS)).toMatchObject({ status: 0 })
    expect(schema()).toEqual(fresh)
    expect(findings()).toEqual(rows)
    expect(links()).toEqual(linked)
  })

  it('changes nothing when a condition is one it does not know, or when it has already run', () => {
    before()
    db.pragma('ignore_check_constraints = ON')
    db.exec("UPDATE tooth_condition SET condition_type = 'Cavity' WHERE id = 'tc-01'")
    const was = [schema(), findings(), links()]
    expect(upgrade(CONDITIONS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([schema(), findings(), links()]).toEqual(was)

    db.exec("UPDATE tooth_condition SET condition_type = 'Caries' WHERE id = 'tc-01'")
    expect(upgrade(CONDITIONS).status).toBe(0)
    const done = [schema(), findings(), links()]
    expect(upgrade(CONDITIONS).status).toBe(1)
    expect([schema(), findings(), links()]).toEqual(done)
  })
})
