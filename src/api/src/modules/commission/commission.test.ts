/**
 * Commission (slice S19) on the use cases: a fresh seeded database and the
 * test clock (2026-09-04). Codes only (§8).
 *
 * Seed facts (`0809`, `0409`, `0609`): `ps-05` is Dr Minh's (`st-doc01`) root
 * canal on tp-03, with the assistant (`st-ast01`), still Scheduled and on no
 * invoice. `ps-03` is his implant fixture (category `sc-07`), where his
 * contract rate cr-04 (22%) beats the role's implant rate cr-03 (20%) and
 * the catch-all cr-01 (15%); the assistant has only cr-02 (5%). `ps-09` is a
 * completed filling worth 2,400,000 with its entries already earned.
 * `pr-13` is the free rework after failure tf-01. Dr Minh is himself the
 * patient on tp-05 (`pp-05`).
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { toInstant, toLocalDate } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { completeExisting } from '../../../test/helpers/work.js'
import { addLine } from '../billing/add-line.js'
import { issueInvoice } from '../billing/issue-invoice.js'
import { previewIssue } from '../billing/issue-terms.js'
import { openInvoice } from '../billing/open-invoice.js'
import { earnSessionCommission } from './earn-session-commission.js'
import { recordCommissionEntry, type EntryToRecord } from './record-entry.js'

const clock = FixedClock(TEST_NOW)
const open: TestDatabase[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

type Entry = { staff_id: string; commission_rule_id: string; commission_base: number; amount: number }
const entriesFor = (db: TestDatabase, sessionId: string) =>
  db.sqlite.prepare('SELECT staff_id, commission_rule_id, commission_base, amount FROM commission_entry WHERE session_id = ? ORDER BY staff_id').all(sessionId) as Entry[]
const worth = (db: TestDatabase, sessionId: string) =>
  Number((db.sqlite.prepare('SELECT billable_amount AS v FROM procedure_session WHERE id = ?').get(sessionId) as { v: number }).v)

let n = 0
function invoiceFor(db: TestDatabase, planId: string, sessionId: string): string {
  const { id } = openInvoice({ input: { planId }, tx: db.tx, ids: SeqIds(`inv-${String((n += 1))}`) })
  addLine({ input: { invoiceId: id, sessionId, procedureId: null }, tx: db.tx, clock, ids: SeqIds(`il-${String(n)}`) })
  return id
}
/** Issue with the discount the desk would have been shown (tp-03 carries an approved one). */
function issue(db: TestDatabase, invoiceId: string, ids: Ids = SeqIds(`ce-${String((n += 1))}`)) {
  const discountVnd = db.tx.read((t) => previewIssue(t, invoiceId, null, toLocalDate('2026-09-04')))?.chosen?.discountVnd ?? 0
  return issueInvoice({ input: { invoiceId, voucherCode: null, discountVnd, idempotencyKey: `k-${String((n += 1))}` }, tx: db.tx, clock, ids })
}

function refusal(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error.code
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('earning: completed work whose value an issued invoice binds', () => {
  it('completed first, then invoiced: nothing on completion or on the draft; both earn when it is issued', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    const invoiceId = invoiceFor(db, 'tp-03', 'ps-05')
    expect(entriesFor(db, 'ps-05')).toEqual([])

    issue(db, invoiceId)
    const base = worth(db, 'ps-05')
    expect(entriesFor(db, 'ps-05')).toEqual([
      { staff_id: 'st-ast01', commission_rule_id: 'cr-02', commission_base: base, amount: Math.round(base * 0.05) },
      { staff_id: 'st-doc01', commission_rule_id: 'cr-01', commission_base: base, amount: Math.round(base * 0.15) },
    ])
  })

  it('invoiced first (upfront, an issued procedure line), then completed: both earn on completion', () => {
    const db = database()
    // Upfront billing charges the procedure before the work and binds each session's share (rule 29).
    db.sqlite.prepare("INSERT INTO invoice (id, treatment_plan_id, patient_id, status, invoice_serial, invoice_number, issued_at) VALUES ('inv-up', 'tp-03', 'pp-03', 'Issued', '1C26TAA', '0000099', '2026-09-04 02:00:00')").run()
    db.sqlite.prepare("INSERT INTO invoice_line (id, invoice_id, procedure_id, description, unit_price, quantity, discount_amount, vat_rate, vat_amount, line_total) VALUES ('il-up', 'inv-up', 'pr-07', 'RCT #36', 3000000, 1, 0, 0, 0, 3000000)").run()
    db.sqlite.prepare("UPDATE procedure_session SET billable_amount = 3000000 WHERE id = 'ps-05'").run()
    expect(entriesFor(db, 'ps-05')).toEqual([])
    completeExisting(db, 'ps-05')
    expect(entriesFor(db, 'ps-05').map((e) => e.staff_id)).toEqual(['st-ast01', 'st-doc01'])
  })

  it('precedence: on the implant, Dr Minh earns his contract rate (22%) and the assistant the role catch-all (5%)', () => {
    const db = database()
    completeExisting(db, 'ps-03')
    issue(db, invoiceFor(db, 'tp-01', 'ps-03'))
    const base = worth(db, 'ps-03')
    expect(entriesFor(db, 'ps-03').map((e) => [e.staff_id, e.commission_rule_id, e.amount])).toEqual([
      ['st-ast01', 'cr-02', Math.round(base * 0.05)],
      ['st-doc01', 'cr-04', Math.round(base * 0.22)],
    ])
  })

  it('earns once: running it again over a session already paid adds nothing', () => {
    const db = database()
    expect(db.tx.write((t) => earnSessionCommission(t, { sessionId: 'ps-09', at: toInstant(TEST_NOW), ids: SeqIds('again') }))).toEqual([])
  })

  it('rollback: an entry that cannot be written undoes the whole issue — the invoice stays a draft', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    const invoiceId = invoiceFor(db, 'tp-03', 'ps-05')
    const clash: Ids = { next: () => 'ce-01' }
    expect(() => issue(db, invoiceId, clash)).toThrow()
    expect((db.sqlite.prepare('SELECT status FROM invoice WHERE id = ?').get(invoiceId) as { status: string }).status).toBe('Draft')
    expect(entriesFor(db, 'ps-05')).toEqual([])
  })
})

describe('recording an entry — one refusal per rule', () => {
  // A good entry: Dr Minh on the filling ps-09 at the catch-all 15%. Each case changes one thing.
  const good: EntryToRecord = { id: 'ce-test', staffId: 'st-doc01', sessionId: 'ps-09', ruleId: 'cr-01', baseVnd: 2_400_000, amountVnd: 360_000, earnedAt: TEST_NOW }
  const record = (db: TestDatabase, e: Partial<EntryToRecord>) => db.tx.write((t) => recordCommissionEntry(t, { ...good, ...e }))

  it.each([
    ['53 an amount the rule does not pay', {}, { amountVnd: 359_999 }, 'CE_AMOUNT_NOT_PER_RULE'],
    ['54 a rule not yet in force', { sql: "INSERT INTO commission_rule (id, role, commission_type, commission_value, effective_from, set_by) VALUES ('cr-late', 'Doctor', 'Percentage', 15, '2026-12-01', 'u-mgr01')" }, { ruleId: 'cr-late' }, 'CE_RULE_NOT_YET_IN_FORCE'],
    ['55 a base other than the session value', {}, { baseVnd: 2_000_000, amountVnd: 300_000 }, 'CE_BASE_NOT_SESSION_VALUE'],
    ['56 a rule that does not apply (the implant uplift on a filling)', {}, { ruleId: 'cr-03', amountVnd: 480_000 }, 'CE_NOT_APPLICABLE_RULE'],
    ['58 someone who did not work the session', {}, { staffId: 'st-doc04' }, 'CE_MUST_HAVE_WORKED'],
    ['59 a session not completed', { sql: "UPDATE procedure_session SET billable_amount = 1000000 WHERE id = 'ps-05'" }, { sessionId: 'ps-05', baseVnd: 1_000_000, amountVnd: 150_000 }, 'CE_MUST_HAVE_WORKED_COMPLETED'],
    ['60 free rework', { sql: "INSERT INTO procedure_session (id, procedure_id, session_number, status, performed_by, completed_at, billable_amount) VALUES ('ps-rw', 'pr-13', 1, 'Completed', 'st-doc04', '2026-09-04 03:00:00', 0)" }, { staffId: 'st-doc04', sessionId: 'ps-rw', baseVnd: 0, amountVnd: 0 }, 'CE_MUST_HAVE_WORKED_NO_FREE_REWORK'],
    ['61 their own treatment', { sql: "UPDATE procedure_session SET assistant_id = 'st-doc01' WHERE id = 'ps-07'" }, { sessionId: 'ps-07', baseVnd: 3_000_000, amountVnd: 450_000 }, 'CE_NOT_OWN_TREATMENT'],
  ])('rule %s → %s', (_name, setup: { sql?: string }, change, code) => {
    const db = database()
    if (setup.sql !== undefined) db.sqlite.prepare(setup.sql).run()
    expect(refusal(() => record(db, change))).toBe(code)
  })

  it('the free rework and the own treatment are never earned by the earner either', () => {
    const db = database()
    db.sqlite.prepare("INSERT INTO procedure_session (id, procedure_id, session_number, status, performed_by, completed_at, billable_amount) VALUES ('ps-rw', 'pr-13', 1, 'Completed', 'st-doc04', '2026-09-04 03:00:00', 0)").run()
    expect(db.tx.write((t) => earnSessionCommission(t, { sessionId: 'ps-rw', at: toInstant(TEST_NOW), ids: SeqIds('rw') }))).toEqual([])
  })

  it('the good entry itself is recorded', () => {
    const db = database()
    db.sqlite.prepare("DELETE FROM commission_entry WHERE id = 'ce-13'").run()
    record(db, {})
    expect(entriesFor(db, 'ps-09').map((e) => [e.staff_id, e.amount])).toEqual([['st-ast01', 120_000], ['st-doc01', 360_000]])
  })
})

describe('rule 57 — an entry records work done', () => {
  it('the one update to a commission entry is its settlement, which sets only the status and the record; nothing deletes one', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) walk(path)
        else if (path.endsWith('.ts') && !path.endsWith('.test.ts')) files.push(path)
      }
    }
    walk(join(import.meta.dirname, '../..'))
    const writes = files.flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/(updateTable|deleteFrom)\('commission_entry'\)(\.set\(\{([^}]*)\}\))?/g)].map((m) => [f.split('/src/').at(-1), m[1], m[3]?.trim()]),
    )
    expect(writes).toEqual([['modules/commission/commission.repository.ts', 'updateTable', "status: 'IncludedInPayroll', payroll_record_id: payrollRecordId"]])
  })
})
