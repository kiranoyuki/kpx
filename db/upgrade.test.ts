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
/** Tables, indexes and views, without comments, quotes, spaces and the order of columns. */
const plainSchema = () => (db.prepare('SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name').all() as Array<{ name: string; sql: string }>)
  .map(({ name, sql }) => [name, sql.replace(/--.*$/gm, '').replace(/["\s]/g, '').split(',').sort().join()])
const RECORDS = '2026-12-28-clinical-records'
/** As it was with one record for each patient, which was no row of its own. */
const withoutRecords = () => {
  db.pragma('foreign_keys = OFF')
  db.pragma('legacy_alter_table = ON')
  for (const table of ['treatment_plan', 'tooth_condition']) {
    const { sql } = db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table) as { sql: string }
    const columns = (db.pragma(`table_info(${table})`) as Array<{ name: string }>).map((c) => c.name).filter((c) => c !== 'clinical_record_id').join()
    db.exec(`ALTER TABLE ${table} RENAME TO was; ${sql.replace(/^\s*clinical_record_id .*$/m, '').replace(/^\s*FOREIGN KEY .*$/m, '')};
      INSERT INTO ${table} (${columns}) SELECT ${columns} FROM was; DROP TABLE was;`)
  }
  db.exec(`DROP TABLE clinical_record; DROP VIEW v_tooth_chart; CREATE VIEW v_tooth_chart AS SELECT id FROM tooth_condition;
    CREATE INDEX idx_plan_patient ON treatment_plan(patient_id); CREATE INDEX idx_plan_doctor ON treatment_plan(doctor_id); CREATE INDEX idx_plan_status ON treatment_plan(status);
    CREATE INDEX idx_cond_patient ON tooth_condition(patient_id, status); CREATE INDEX idx_cond_tooth ON tooth_condition(tooth_code); CREATE INDEX idx_cond_observed ON tooth_condition(observed_during_procedure_id);`)
  db.pragma('legacy_alter_table = OFF')
  db.pragma('foreign_keys = ON')
}
const PRICE_LIST = '2026-12-28-price-list'
/** As it was with one price for each day, and every priced service shown to patients. */
const withoutPriceList = () => db.exec(`DROP VIEW v_current_price; DROP INDEX uq_price_base; DROP INDEX uq_price_material;
  ALTER TABLE price_list DROP COLUMN set_at; ALTER TABLE price_list DROP COLUMN taken_back; ALTER TABLE service_category DROP COLUMN shown_to_patients;
  CREATE UNIQUE INDEX uq_price_base ON price_list(service_category_id, effective_from) WHERE material_option_id IS NULL;
  CREATE UNIQUE INDEX uq_price_material ON price_list(service_category_id, material_option_id, effective_from) WHERE material_option_id IS NOT NULL;
  CREATE VIEW v_current_price AS SELECT id AS service_category_id FROM service_category;`)
const GROUPS = '2026-12-28-service-groups'
/** As it was with the thirteen groups in a CHECK, and nothing said about what was changed. */
const withoutGroups = () => {
  db.pragma('foreign_keys = OFF')
  db.exec(`DROP TABLE service_change; ALTER TABLE service_category DROP COLUMN added_by; ALTER TABLE service_category DROP COLUMN added_at;
    ALTER TABLE service_category ADD COLUMN was TEXT CHECK (was IS NULL OR was IN ('Exam','Perio','Filling','Endodontic','Extraction','Child','Crown','Implant','Denture','Orthodontic','Bite','Whitening','Imaging'));
    UPDATE service_category SET was = service_group; ALTER TABLE service_category DROP COLUMN service_group; ALTER TABLE service_category RENAME COLUMN was TO service_group;
    DROP TABLE service_group;`)
  db.pragma('foreign_keys = ON')
}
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
  const findings = () => db.prepare(`SELECT ${COLUMNS} FROM tooth_condition ORDER BY id`).all()
  const links = () => db.prepare('SELECT * FROM procedure_tooth ORDER BY id').all()

  /** The two views and the table as they were before the clinic's list, which was before the records. */
  const before = () => {
    withoutRecords()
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

  it('ends, with the one for the records, with the schema a fresh build has, every condition as it was, and every plan item still linked to its own', () => {
    const fresh = plainSchema()
    const rows = findings()
    const linked = links()
    expect(linked.filter((l) => (l as { addresses_condition_id: string | null }).addresses_condition_id !== null)).not.toHaveLength(0)
    before()
    expect(plainSchema()).not.toEqual(fresh)

    expect(upgrade(CONDITIONS)).toMatchObject({ status: 0 })
    expect(upgrade(RECORDS)).toMatchObject({ status: 0 })
    expect(plainSchema()).toEqual(fresh)
    expect(findings()).toEqual(rows)
    expect(links()).toEqual(linked)
  })

  it('changes nothing when a condition is one it does not know, or when it has already run', () => {
    before()
    db.pragma('ignore_check_constraints = ON')
    db.exec("UPDATE tooth_condition SET condition_type = 'Cavity' WHERE id = 'tc-01'")
    const was = [plainSchema(), findings(), links()]
    expect(upgrade(CONDITIONS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), findings(), links()]).toEqual(was)

    db.exec("UPDATE tooth_condition SET condition_type = 'Caries' WHERE id = 'tc-01'")
    expect(upgrade(CONDITIONS).status).toBe(0)
    const done = [plainSchema(), findings(), links()]
    expect(upgrade(CONDITIONS).status).toBe(1)
    expect([plainSchema(), findings(), links()]).toEqual(done)
  })
})

describe('2026-12-26-clinic-services', () => {
  const SERVICES = '2026-12-26-clinic-services'
  const OLD = 'id, name, description, is_special, tooth_scope, pricing_basis, vat_rate, requires_material_choice, required_chair_type_id, warranty_days, resulting_condition_type, is_active, display_order'
  const rows = () => ['service_category', 'treatment_procedure', 'material_option', 'price_list', 'commission_rule', 'booking_request', 'procedure_tooth'].map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all())

  /** As it was with KPX's nine services: names unique, and what they leave listed in the table. */
  const before = () => {
    withoutGroups()
    withoutPriceList()
    db.pragma('foreign_keys = OFF')
    db.pragma('legacy_alter_table = ON')
    db.exec(`DELETE FROM service_category WHERE code IS NOT NULL;
      ALTER TABLE treatment_procedure DROP COLUMN area; ALTER TABLE treatment_procedure DROP COLUMN quantity;
      CREATE TABLE was (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT, is_special INTEGER NOT NULL DEFAULT 0, tooth_scope TEXT NOT NULL DEFAULT 'None', pricing_basis TEXT NOT NULL DEFAULT 'PerProcedure',
        vat_rate NUMERIC NOT NULL DEFAULT 0, requires_material_choice INTEGER NOT NULL DEFAULT 0, required_chair_type_id TEXT REFERENCES chair_type(id), warranty_days INTEGER,
        resulting_condition_type TEXT CHECK (resulting_condition_type IS NULL OR resulting_condition_type IN ('Filling','Crown','Veneer','BridgeAbutment','BridgePontic','Implant','RootCanalTreated','Denture','Missing')),
        is_active INTEGER NOT NULL DEFAULT 1, display_order INTEGER NOT NULL DEFAULT 0);
      INSERT INTO was SELECT ${OLD} FROM service_category; UPDATE was SET is_active = 1;
      DROP TABLE service_category; ALTER TABLE was RENAME TO service_category; CREATE INDEX idx_service_chairtype ON service_category(required_chair_type_id);`)
    db.pragma('legacy_alter_table = OFF')
    db.pragma('foreign_keys = ON')
  }

  it('ends, with the ones for the picker and the price list, as a fresh build is; every price, plan item and rule still has its own', () => {
    const fresh = [plainSchema(), rows()]
    before()
    expect(plainSchema()).not.toEqual(fresh[0])

    const ran = upgrade(SERVICES)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect(upgrade('2026-12-26-service-picker').status).toBe(0)
    expect(upgrade(PRICE_LIST).status).toBe(0)
    expect(upgrade(GROUPS).status).toBe(0)
    expect(plainSchema()).toEqual(fresh[0])
    expect(rows()).toEqual(fresh[1])
  })

  it('changes nothing when it has already run, or when a service would be lost on the way', () => {
    before()
    db.exec("UPDATE service_category SET resulting_condition_type = 'Denture' WHERE id = 'sc-09'")
    db.pragma('foreign_keys = OFF')
    db.exec("DELETE FROM condition_type WHERE code = 'Denture'")
    const was = [plainSchema(), rows()]
    expect(upgrade(SERVICES)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), rows()]).toEqual(was)
  })

  it('does nothing twice', () => {
    const was = [plainSchema(), rows()]
    expect(upgrade(SERVICES).status).toBe(1)
    expect([plainSchema(), rows()]).toEqual(was)
  })
})

const QUESTIONS = '2027-01-01-health-questions'

describe('2026-12-27-health-survey', () => {
  const SURVEY = '2026-12-27-health-survey'
  const schema = () => db.prepare("SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name").all()
  const people = () => ['app_user', 'patient_profile', 'health_record', 'clinical_entry_log'].map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all())

  it('ends, with the one for the questions, with the schema a fresh build has and every record as it was; run again it changes nothing', () => {
    const fresh = schema()
    const was = people()
    db.exec('DROP TABLE health_question_set; DROP TABLE health_survey')
    expect(upgrade(SURVEY)).toMatchObject({ status: 0 })
    expect(upgrade(QUESTIONS)).toMatchObject({ status: 0 })
    expect(schema()).toEqual(fresh)
    expect(people()).toEqual(was)

    db.exec("INSERT INTO health_survey (id, patient_id, code, questions_version, opened_by, opened_at, expires_at) VALUES ('hs-1', 'pp-01', 'c', 1, 'u-rec01', '2026-12-27T01:00:00Z', '2026-12-27T17:00:00Z')")
    expect(upgrade(SURVEY)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect(db.prepare('SELECT count(*) FROM health_survey').pluck().get()).toBe(1)
  })
})

describe(QUESTIONS, () => {
  it('leaves every form as it was signed, and changes nothing when it is run again', () => {
    db.exec(`INSERT INTO health_survey (id, patient_id, code, questions_version, answers, opened_by, opened_at, expires_at, signer, signature, language, signed_at)
      VALUES ('hs-1', 'pp-01', 'c', 1, '{"m7":{"choice":"Yes","options":[],"detail":""}}', 'u-rec01', '2026-12-27T01:00:00Z', '2026-12-27T17:00:00Z', 'Patient', 'data:image/png;base64,AAAA', 'vi', '2026-12-27T02:00:00Z')`)
    const form = () => db.prepare('SELECT * FROM health_survey').all()
    const was = form()
    expect(was).toMatchObject([{ record_added: null }])
    db.exec('DROP TABLE health_question_set; ALTER TABLE health_survey DROP COLUMN record_added')

    expect(upgrade(QUESTIONS)).toMatchObject({ status: 0 })
    expect(form()).toEqual(was)
    db.exec("INSERT INTO health_question_set (version, pages, made_by, made_at) VALUES (2, '[]', 'u-mgr01', '2027-01-01T01:00:00Z')")
    expect(upgrade(QUESTIONS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect(form()).toEqual(was)
    expect(db.prepare('SELECT count(*) FROM health_question_set').pluck().get()).toBe(1)
  })
})

describe(RECORDS, () => {
  const rows = (table: string) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()
  const WORK = ['clinical_record', 'treatment_plan', 'tooth_condition', 'procedure_tooth', 'treatment_procedure', 'invoice', 'plan_decision', 'clinical_entry_log']

  it('ends as a fresh build is: one record for each patient, with everything of theirs in it and every link kept', () => {
    const fresh = [plainSchema(), ...WORK.map(rows)]
    withoutRecords()
    expect(plainSchema()).not.toEqual(fresh[0])

    const ran = upgrade(RECORDS)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect([plainSchema(), ...WORK.map(rows)]).toEqual(fresh)
  })

  it('dates the record by the earliest thing in it, however its time is written; without any there is no record', () => {
    withoutRecords()
    db.exec(`DELETE FROM tooth_condition WHERE patient_id IN ('pp-04', 'pp-06');
      UPDATE tooth_condition SET observed_at = '2026-08-25T02:10:00.000Z', observed_by = 'u-ast01' WHERE id = 'tc-03'`)
    expect(upgrade(RECORDS)).toMatchObject({ status: 0 })
    const of = (patient: string) => db.prepare('SELECT number, opened_by, opened_at FROM clinical_record WHERE patient_id = ?').all(patient)
    expect(of('pp-01')).toEqual([{ number: 1, opened_by: 'u-ast01', opened_at: '2026-08-25T02:10:00.000Z' }])
    // Only a plan: the doctor who leads it.
    expect(of('pp-04')).toEqual([{ number: 1, opened_by: 'u-doc04', opened_at: '2026-08-30 04:00:00' }])
    expect(of('pp-06')).toEqual([])
  })

  it('changes nothing when a row would be lost or point nowhere, or when it has already run', () => {
    withoutRecords()
    const was = () => [plainSchema(), ...WORK.slice(1).map(rows)]
    db.pragma('foreign_keys = OFF')
    db.exec("UPDATE treatment_plan SET doctor_id = 'st-nobody' WHERE id = 'tp-04'")
    const before = was()
    expect(upgrade(RECORDS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect(was()).toEqual(before)

    db.exec("UPDATE treatment_plan SET doctor_id = 'st-doc04' WHERE id = 'tp-04'")
    expect(upgrade(RECORDS).status).toBe(0)
    const done = was()
    expect(upgrade(RECORDS).status).toBe(1)
    expect(was()).toEqual(done)
  })
})

describe('2026-12-28-patient-pictures', () => {
  const PICTURES = '2026-12-28-patient-pictures'
  const OLD_ROW = "('pm-01','pp-01','CBCT','Before','s3://kpx/media/pp-01/cbct-20260825.dcm','2026-08-25','u-ast01','pr-01',NULL)"
  /** As it was when no screen used it, with one of the seed's rows. */
  const before = (row = OLD_ROW) => {
    db.exec(`DROP TABLE patient_media_tooth; DROP TABLE patient_media;
      CREATE TABLE patient_media (id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE, type TEXT NOT NULL CHECK (type IN ('Xray','CBCT','Photograph','Other')),
        stage TEXT CHECK (stage IS NULL OR stage IN ('Before','During','After')), file_url TEXT NOT NULL, taken_at TEXT, uploaded_by TEXT NOT NULL REFERENCES app_user(id),
        procedure_id TEXT REFERENCES treatment_procedure(id) ON DELETE SET NULL, notes TEXT);
      CREATE INDEX idx_media_patient ON patient_media(patient_id); CREATE INDEX idx_media_procedure ON patient_media(procedure_id);
      INSERT INTO patient_media VALUES ${row};`)
  }
  const pictures = () => db.prepare('SELECT * FROM patient_media').all()

  it('ends with the schema a fresh build has, and without the rows that never had a file', () => {
    const fresh = plainSchema()
    before()
    expect(plainSchema()).not.toEqual(fresh)
    const ran = upgrade(PICTURES)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect([plainSchema(), pictures()]).toEqual([fresh, []])
  })

  it('comes after the one for the records', () => {
    const fresh = plainSchema()
    before()
    withoutRecords()
    expect(upgrade(RECORDS).status).toBe(0)
    expect(upgrade(PICTURES).status).toBe(0)
    expect(plainSchema()).toEqual(fresh)
  })

  it('changes nothing when a picture is one it does not know, or when it has already run', () => {
    before("('pm-9','pp-01','Xray',NULL,'somewhere/else.jpg',NULL,'u-ast01',NULL,NULL)")
    const was = [plainSchema(), pictures()]
    expect(upgrade(PICTURES)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), pictures()]).toEqual(was)

    db.exec('DELETE FROM patient_media')
    expect(upgrade(PICTURES).status).toBe(0)
    db.exec(`INSERT INTO patient_media (id, patient_id, clinical_record_id, type, taken_at, taken_by, uploaded_by, uploaded_at, file_url, file_name, file_bytes)
      VALUES ('p-1', 'pp-01', 'cr-pp-01', 'Xray', '2026-12-28', 'u-ast01', 'u-mgr01', '2026-12-28T03:00:00.000Z', 'p-1.png', 'phim.png', 9)`)
    expect(upgrade(PICTURES).status).toBe(1)
    expect(pictures()).toHaveLength(1)
  })
})

describe('2026-12-28-vat-included', () => {
  const VAT = '2026-12-28-vat-included'
  const TABLES_READ = ['invoice', 'invoice_line', 'payment', 'payment_allocation', 'deposit_allocation', 'procedure_session', 'treatment_procedure', 'price_list']
  const rows = () => TABLES_READ.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Array<Record<string, unknown>>)
  /** As it was when VAT was added on top of every price. */
  const before = () => {
    db.pragma('foreign_keys = OFF')
    db.pragma('legacy_alter_table = ON')
    for (const table of ['invoice', 'invoice_line']) {
      const { sql } = db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table) as { sql: string }
      const columns = (db.pragma(`table_info(${table})`) as Array<{ name: string }>).map((c) => c.name).filter((c) => c !== 'vat_included').join()
      const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").pluck().all(table).join(';')
      const old = sql.replace(/^\s*vat_included .*$/m, '').replace(/CASE vat_included WHEN 1 THEN 0 ELSE vat_total END/, 'vat_total').replace(/CASE vat_included WHEN 1 THEN 100.0 \+ vat_rate ELSE 100.0 END/, '100.0')
      db.exec(`ALTER TABLE ${table} RENAME TO was; ${old}; INSERT INTO ${table} (${columns}) SELECT ${columns} FROM was; DROP TABLE was; ${indexes};`)
    }
    for (const view of ['v_invoice_detail', 'v_vat_check', 'v_visit_reconciliation']) db.exec(`DROP VIEW ${view}; CREATE VIEW ${view} AS SELECT id FROM invoice;`)
    db.pragma('legacy_alter_table = OFF')
    db.pragma('foreign_keys = ON')
  }

  it('ends with the schema a fresh build has, and every issued invoice with the figures it was issued with', () => {
    const fresh = plainSchema()
    before()
    expect(plainSchema()).not.toEqual(fresh)
    const was = rows()

    const ran = upgrade(VAT)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect(plainSchema()).toEqual(fresh)
    const [invoices = [], lines = [], ...others] = rows()
    expect([...invoices, ...lines].map((r) => r.vat_included)).toEqual([...invoices, ...lines].map(() => 0))
    const withoutMark = (all: Array<Record<string, unknown>>) => all.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => column !== 'vat_included')))
    expect([withoutMark(invoices), withoutMark(lines), ...others]).toEqual(was)
  })

  it('a draft keeps its prices, with the VAT inside them now, and so does what its work is worth', () => {
    before()
    db.exec(`INSERT INTO invoice (id, treatment_plan_id, patient_id, subtotal, vat_total, total) VALUES ('d-1', 'tp-03', 'pp-03', 6000000, 600000, 6600000);
      INSERT INTO procedure_session (id, procedure_id, session_number, performed_by, status, billable_amount) VALUES ('s-1', 'pr-08', 1, 'st-doc01', 'Scheduled', 2500000), ('s-2', 'pr-08', 2, 'st-doc01', 'Scheduled', 2500000);
      UPDATE procedure_session SET billable_amount = 1000000 WHERE id = 'ps-05';
      INSERT INTO invoice_line (id, invoice_id, session_id, procedure_id, description, unit_price, quantity, vat_rate, vat_amount, line_total) VALUES
        ('dl-1', 'd-1', 'ps-05', NULL, 'Root canal', 1000000, 1, 10, 100000, 1000000), ('dl-2', 'd-1', NULL, 'pr-08', 'Crown', 5000000, 1, 10, 500000, 5000000);`)
    expect(upgrade(VAT)).toMatchObject({ status: 0 })
    expect(db.prepare("SELECT subtotal, vat_total, total, vat_included FROM invoice WHERE id = 'd-1'").get()).toEqual({ subtotal: 6_000_000, vat_total: 545_454, total: 6_000_000, vat_included: 1 })
    expect(db.prepare("SELECT vat_amount FROM invoice_line WHERE invoice_id = 'd-1' ORDER BY id").pluck().all()).toEqual([90_909, 454_545])
    expect(db.prepare("SELECT billable_amount FROM procedure_session WHERE id IN ('ps-05', 's-1', 's-2') ORDER BY id").pluck().all()).toEqual([909_091, 2_272_727, 2_272_728])
  })

  it('changes nothing when money was taken on a draft, or when it has already run', () => {
    before()
    db.exec(`INSERT INTO invoice (id, treatment_plan_id, patient_id) VALUES ('d-1', 'tp-03', 'pp-03');
      INSERT INTO payment (id, invoice_id, amount, method, received_by) VALUES ('p-1', 'd-1', 1000, 'Cash', 'u-rec01')`)
    const was = [plainSchema(), rows()]
    expect(upgrade(VAT)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), rows()]).toEqual(was)

    db.exec("DELETE FROM payment WHERE id = 'p-1'")
    expect(upgrade(VAT).status).toBe(0)
    const done = [plainSchema(), rows()]
    expect(upgrade(VAT).status).toBe(1)
    expect([plainSchema(), rows()]).toEqual(done)
  })
})

describe(PRICE_LIST, () => {
  const rows = () => ['service_category', 'price_list'].map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all())

  it('ends as a fresh build is: every price as it was, and only Khám và tư vấn for patients', () => {
    const fresh = [plainSchema(), rows()]
    withoutPriceList()
    expect(plainSchema()).not.toEqual(fresh[0])
    const ran = upgrade(PRICE_LIST)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect([plainSchema(), rows()]).toEqual(fresh)
    expect(db.prepare('SELECT id FROM service_category WHERE shown_to_patients = 1').pluck().all()).toEqual(['sc-01'])
  })

  it('changes nothing when it has already run', () => {
    db.exec("INSERT INTO price_list (id, service_category_id, unit_price, effective_from, set_by, set_at) VALUES ('p-1', 'dv00049', 300000, '2026-12-28', 'u-mgr01', '2026-12-28T03:00:00.000Z')")
    const was = [plainSchema(), rows()]
    expect(upgrade(PRICE_LIST)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), rows()]).toEqual(was)
  })
})

describe(GROUPS, () => {
  // By name: a column that takes another's place goes last.
  const rows = () => ['service_category', 'service_group', 'service_change', 'price_list'].map((table) =>
    (db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as object[]).map((row) => Object.fromEntries(Object.entries(row).sort(([a], [b]) => a.localeCompare(b)))))

  it('ends as a fresh build is: every service in its group, the groups with their names; run again it changes nothing', () => {
    const fresh = [plainSchema(), rows()]
    withoutGroups()
    expect(plainSchema()).not.toEqual(fresh[0])
    expect(() => db.exec("UPDATE service_category SET service_group = 'Other' WHERE id = 'dv00049'")).toThrow(/CHECK/)
    const ran = upgrade(GROUPS)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect([plainSchema(), rows()]).toEqual(fresh)

    db.exec("INSERT INTO service_group (id, name, display_order) VALUES ('g-1', 'Phục hình trên Implant', 14); UPDATE service_category SET service_group = 'g-1' WHERE id = 'dv00049'")
    const was = [plainSchema(), rows()]
    expect(upgrade(GROUPS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), rows()]).toEqual(was)
  })
})

describe('2026-12-30-lab-orders', () => {
  const LABS = '2026-12-30-lab-orders'
  const NEW = ['lab_order_event', 'lab_trip_price', 'lab_trip', 'lab_order_item', 'lab_order', 'lab_product', 'lab']
  const corrections = () => db.prepare('SELECT * FROM attribution_correction ORDER BY rowid').all()
  const ledger = () => db.prepare('SELECT * FROM v_ledger ORDER BY kind, entry_id').all()
  const correct = (id: string, nowBy: string) => db.prepare(`INSERT INTO attribution_correction (id, entry_kind, entry_id, was_by, now_by, corrected_by, corrected_at)
    VALUES (?, 'CheckIn', 'v-01', 'u-rec01', ?, 'u-mgr01', '2026-12-29T03:00:00.000Z')`).run(id, nowBy)
  /** As it was: no labo tables, and none of their lines in the ledger. */
  const before = () => {
    const sqlOf = (name: string) => db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').pluck().get(name) as string
    const [table, view, index] = ['attribution_correction', 'v_ledger', 'idx_attribution_entry'].map(sqlOf) as [string, string, string]
    db.exec(`DROP VIEW v_ledger; DROP TABLE attribution_correction; ${table.replace(",'Lab')", ')')}; ${index}; ${view.slice(0, view.lastIndexOf('UNION ALL'))};
      ${NEW.map((name) => `DROP TABLE ${name}`).join(';')}`)
  }

  it('ends with the schema a fresh build has, and every correction and ledger line as it was', () => {
    const fresh = plainSchema()
    before()
    expect(plainSchema()).not.toEqual(fresh)
    // Two of the same moment: the one written last still says who it was.
    correct('z-first', 'u-ast01')
    correct('a-last', 'u-mgr01')
    const was = [corrections(), ledger()]

    const ran = upgrade(LABS)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect(plainSchema()).toEqual(fresh)
    expect([corrections(), ledger()]).toEqual(was)
    expect(db.prepare("SELECT now_by FROM v_attribution WHERE entry_id = 'v-01'").pluck().get()).toBe('u-mgr01')
  })

  it('changes nothing when it has already run', () => {
    db.exec("INSERT INTO lab (id, name, added_by, added_at) VALUES ('lab-1', 'Labo An Phú', 'u-mgr01', '2026-12-30T03:00:00.000Z')")
    const was = [plainSchema(), corrections(), ledger()]
    expect(upgrade(LABS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), corrections(), ledger()]).toEqual(was)
    expect(db.prepare('SELECT name FROM lab').pluck().all()).toEqual(['Labo An Phú'])
  })
})

describe('2027-01-02-labo-price-lists', () => {
  const LISTS = '2027-01-02-labo-price-lists'
  const TABLES_OF_LABS = ['lab', 'lab_order', 'lab_order_item', 'lab_trip', 'lab_trip_price', 'lab_order_event']
  const rows = () => TABLES_OF_LABS.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Array<Record<string, unknown>>)
  const ledger = () => db.prepare('SELECT * FROM v_ledger ORDER BY kind, entry_id').all()
  /** As it was: one price for each service of a trip, no list, and a labo that could not go. */
  const before = () => {
    const view = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'v_ledger'").pluck().get() as string
    db.exec(`DROP VIEW v_ledger; DROP TABLE lab_product; DROP TABLE lab_trip_price; DROP TABLE lab_order_event; ALTER TABLE lab DROP COLUMN removed_at;
    CREATE TABLE lab_trip_price (lab_trip_id TEXT NOT NULL REFERENCES lab_trip(id) ON DELETE CASCADE, procedure_id TEXT NOT NULL REFERENCES treatment_procedure(id) ON DELETE CASCADE,
      price_vnd INTEGER CHECK (price_vnd IS NULL OR price_vnd >= 0), units INTEGER NOT NULL CHECK (units > 0), PRIMARY KEY (lab_trip_id, procedure_id));
    CREATE TABLE lab_order_event (id TEXT PRIMARY KEY, lab_order_id TEXT NOT NULL REFERENCES lab_order(id) ON DELETE CASCADE,
      event TEXT NOT NULL CHECK (event IN ('Sent','Returned','Fitted','LabChanged','ShadeChanged','DueChanged','CostChanged','Cancelled')), trip_number INTEGER NOT NULL,
      lab_id TEXT NOT NULL REFERENCES lab(id), was TEXT, now TEXT, done_by TEXT NOT NULL REFERENCES app_user(id), recorded_by TEXT NOT NULL REFERENCES app_user(id), recorded_at TEXT NOT NULL,
      procedure_id TEXT REFERENCES treatment_procedure(id));
    CREATE INDEX idx_lab_event_order ON lab_order_event(lab_order_id, recorded_at);
    ${view.replace(",'ItemsChanged'", '')};`)
  }
  /** Two orders, the first sent twice; two lines of one moment, written in the other order than their names. */
  const work = (position = '') => db.exec(`INSERT INTO lab (id, name, phone, added_by, added_at) VALUES ('lab-2', 'Labo An Phú', NULL, 'u-mgr01', '2026-12-30T03:00:00.000Z'), ('lab-1', 'Labo Hoa Sen', '028 5550 0103', 'u-mgr01', '2026-12-30T03:00:00.000Z');
    INSERT INTO lab_order (id, treatment_plan_id, lab_id, shade) VALUES ('o-2', 'tp-03', 'lab-2', 'A2'), ('o-1', 'tp-01', 'lab-1', NULL);
    INSERT INTO lab_order_item VALUES ('o-2', 'pr-08'), ('o-2', 'pr-07'), ('o-1', 'pr-04');
    INSERT INTO lab_trip VALUES ('t-1', 'o-2', 1, 'First', 'Nhẹ', '2026-12-30', '2026-12-31', '2026-12-31'), ('t-2', 'o-2', 2, 'LabFault', 'Sai màu', '2026-12-31', '2027-01-04', NULL), ('t-3', 'o-1', 1, 'First', NULL, '2026-12-31', '2027-01-05', NULL);
    INSERT INTO lab_trip_price (lab_trip_id, procedure_id, price_vnd, units${position && ', position'}) SELECT *${position} FROM (VALUES ('t-1', 'pr-08', 800000, 3), ('t-1', 'pr-07', NULL, 1), ('t-2', 'pr-08', 0, 1), ('t-2', 'pr-07', 0, 1), ('t-3', 'pr-04', 450000, 1));
    INSERT INTO lab_order_event (id, lab_order_id, event, trip_number, lab_id, was, now, done_by, recorded_by, recorded_at, procedure_id) VALUES
      ('z', 'o-2', 'Sent', 1, 'lab-2', NULL, NULL, 'u-ast01', 'u-mgr01', '2026-12-30T04:00:00.000Z', NULL), ('a', 'o-2', 'CostChanged', 1, 'lab-2', NULL, '2400000', 'u-ast01', 'u-mgr01', '2026-12-30T04:00:00.000Z', 'pr-08')`)

  it('ends with the schema a fresh build has, and every labo, order, trip, price and ledger line as it was', () => {
    const fresh = plainSchema()
    before()
    expect(plainSchema()).not.toEqual(fresh)
    work()
    const [labs, orders, items, trips, prices, events] = rows()
    const was = ledger()

    const ran = upgrade(LISTS)
    expect([ran.status, ran.stderr]).toEqual([0, ''])
    expect(plainSchema()).toEqual(fresh)
    expect(rows()).toEqual([
      labs?.map((l) => ({ ...l, removed_at: null })), orders, items, trips, prices?.map((p) => ({ ...p, position: 1, item: null, unit: null })), events,
    ])
    expect(was.length).toBeGreaterThan(2)
    expect(ledger()).toEqual(was)
    expect(db.prepare('SELECT count(*) FROM lab_product').pluck().get()).toBe(0)
  })

  it('changes nothing when it has already run', () => {
    work(', 1')
    db.exec("UPDATE lab_trip_price SET item = 'Răng sứ Titan', unit = 'răng' WHERE lab_trip_id = 't-1'")
    const was = [plainSchema(), rows(), ledger()]
    expect(upgrade(LISTS)).toMatchObject({ status: 1, stderr: expect.stringContaining('nothing was changed') as string })
    expect([plainSchema(), rows(), ledger()]).toEqual(was)
  })
})
