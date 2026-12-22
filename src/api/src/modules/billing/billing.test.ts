/**
 * Billing's draft-invoice use cases on their own: no HTTP, a fresh seeded
 * database. One test per rule asserting its **code** (26–28, 30), the derived
 * values (rules 25, 29, 32), and a rollback test for `add-line`, which writes
 * the line, the price binding, the session's worth and the totals together.
 *
 * Seed facts relied on (`0409`, `0509`, `0609`): `tp-03` (Phạm Thị Ngọc,
 * pay-as-you-go) has `ps-05`, the root canal `pr-07` on 36 booked ahead, and
 * `pr-08`, a two-session PFM crown on 36, Accepted. `ps-09` is already billed
 * on the issued `inv-05`. On `tp-01`, `ps-03` is Scheduled, `pr-04` is still
 * Proposed and `pr-13` is free rework. `tp-02` is the Upfront orthodontic plan.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { acceptedProcedure, completeExisting, sessionAtChair } from '../../../test/helpers/work.js'
import { addLine } from './add-line.js'
import { getPlanBilling } from './get-plan-billing.js'
import { startPlan } from '../planning/start-plan.js'
import { openInvoice } from './open-invoice.js'
import { removeLine } from './remove-line.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)

function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

const draft = (db: TestDatabase, planId: string, ids: Ids = SeqIds(`inv-${planId}`)) =>
  openInvoice({ input: { planId }, tx: db.tx, ids })

const add = (db: TestDatabase, invoiceId: string, sessionId: string, ids: Ids = SeqIds('il-new')) =>
  addLine({ input: { invoiceId, sessionId, procedureId: null }, tx: db.tx, clock, ids })
const addWhole = (db: TestDatabase, invoiceId: string, procedureId: string) =>
  addLine({ input: { invoiceId, sessionId: null, procedureId }, tx: db.tx, clock, ids: SeqIds('il-whole') })

const row = <T>(db: TestDatabase, sql: string, ...args: unknown[]): T => db.sqlite.prepare(sql).get(...args) as T

describe('openInvoice', () => {
  it('opens a draft with no legal number and nothing on it', () => {
    const db = database()
    expect(draft(db, 'tp-03')).toMatchObject({
      id: 'inv-tp-03-1',
      status: 'Draft',
      legalNumber: null,
      totalVnd: 0,
      lines: [],
      patientName: 'Phạm Thị Ngọc',
    })
  })

  it('INVOICE_DRAFT_EXISTS: one draft per plan at a time', () => {
    const db = database()
    draft(db, 'tp-03')
    expect(refusal(() => draft(db, 'tp-03', SeqIds('inv-again')))).toMatchObject({ code: 'INVOICE_DRAFT_EXISTS', field: 'planId' })
  })
})

describe('addLine — a completed session', () => {
  it('prices the root canal on 36 at the list price, with 10% VAT, and derives the totals (25)', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    const invoice = add(db, draft(db, 'tp-03').id, 'ps-05')

    expect(invoice.lines).toEqual([
      expect.objectContaining({
        sessionId: 'ps-05',
        description: 'Root Canal Therapy, tooth 36 MOD',
        toothCodes: '36',
        unitPriceVnd: 3_500_000,
        quantity: 1,
        lineTotalVnd: 3_500_000,
        vatRate: 10,
        vatVnd: 350_000,
        amountVnd: 3_850_000,
      }),
    ])
    expect(invoice).toMatchObject({ subtotalVnd: 3_500_000, discountVnd: 0, vatVnd: 350_000, totalVnd: 3_850_000 })
  })

  it('29 — binds the procedure price; 32 — the session learns its worth', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    add(db, draft(db, 'tp-03').id, 'ps-05')

    expect(row(db, "SELECT unit_price FROM treatment_procedure WHERE id = 'pr-07'")).toEqual({ unit_price: 3_500_000 })
    expect(row(db, "SELECT billable_amount FROM procedure_session WHERE id = 'ps-05'")).toEqual({ billable_amount: 3_500_000 })
  })

  it('a two-session crown bills each session its half (PFM, 5,000,000)', () => {
    const db = database()
    const first = sessionAtChair(db, 'pr-08')
    const invoice = add(db, draft(db, 'tp-03').id, first)

    expect(invoice.lines[0]).toMatchObject({
      description: 'Porcelain Crown — Porcelain-fused-metal, tooth 36 (session 1 of 2)',
      unitPriceVnd: 2_500_000,
      quantity: 1,
      vatVnd: 250_000,
    })
    // The bound price is the whole crown's unit price, not the session's share.
    expect(row(db, "SELECT unit_price FROM treatment_procedure WHERE id = 'pr-08'")).toEqual({ unit_price: 5_000_000 })
  })

  it('26 — LINE_SESSION_NOT_COMPLETED: a session still open at the chair', () => {
    const db = database()
    const error = refusal(() => add(db, draft(db, 'tp-01').id, 'ps-03'))
    expect(error).toMatchObject({ code: 'LINE_SESSION_NOT_COMPLETED', field: 'sessionId' })
  })

  it('28 — LINE_FREE_REWORK: the session that redid the extraction for tf-01 is never billed', () => {
    const db = database()
    const rework = sessionAtChair(db, 'pr-13')
    const error = refusal(() => add(db, draft(db, 'tp-01').id, rework))
    expect(error).toMatchObject({ code: 'LINE_FREE_REWORK', field: 'sessionId' })
  })

  it('LINE_ALREADY_BILLED: the filling on 37 is already on inv-05', () => {
    const db = database()
    const error = refusal(() => add(db, draft(db, 'tp-03').id, 'ps-09'))
    expect(error).toMatchObject({ code: 'LINE_ALREADY_BILLED', field: 'sessionId', status: 409 })
  })

  it("LINE_OTHER_PLAN: another plan's session", () => {
    const db = database()
    const error = refusal(() => add(db, draft(db, 'tp-03').id, 'ps-01'))
    expect(error).toMatchObject({ code: 'LINE_OTHER_PLAN', field: 'sessionId' })
  })

  it('LINE_QUANTITY_UNKNOWN: a filling priced per surface with no tooth linked', () => {
    const db = database()
    const filling = acceptedProcedure(db, 'tp-03', { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std' })
    const done = sessionAtChair(db, filling)
    const error = refusal(() => add(db, draft(db, 'tp-03').id, done))
    expect(error).toMatchObject({ code: 'LINE_QUANTITY_UNKNOWN', field: 'sessionId' })
  })

  it('LINE_SESSION_BEYOND_PLAN: an extra session on a finished one-session procedure has no price', () => {
    const db = database()
    const extra = sessionAtChair(db, 'pr-09')
    const error = refusal(() => add(db, draft(db, 'tp-03').id, extra))
    expect(error).toMatchObject({ code: 'LINE_SESSION_BEYOND_PLAN', field: 'sessionId' })
  })

  it('INVOICE_NOT_DRAFT: nothing is added to an issued invoice', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    expect(refusal(() => add(db, 'inv-05', 'ps-05'))).toMatchObject({ code: 'INVOICE_NOT_DRAFT', status: 409 })
  })

  it('rollback — a failure while re-totalling leaves no line, no bound price and no session worth', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    const invoiceId = draft(db, 'tp-03').id
    // Test-only: make the last write of the command (the invoice totals) fail.
    db.sqlite.exec(`CREATE TRIGGER fail_totals BEFORE UPDATE OF total ON invoice
                    BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => add(db, invoiceId, 'ps-05')).toThrow(/forced failure/)

    expect(row(db, 'SELECT count(*) AS n FROM invoice_line WHERE invoice_id = ?', invoiceId)).toEqual({ n: 0 })
    expect(row(db, "SELECT unit_price FROM treatment_procedure WHERE id = 'pr-07'")).toEqual({ unit_price: null })
    expect(row(db, "SELECT billable_amount FROM procedure_session WHERE id = 'ps-05'")).toEqual({ billable_amount: null })
  })
})

describe('addLine — a whole procedure (Upfront)', () => {
  it('27 — LINE_PROCEDURE_NOT_BILLABLE: a procedure that was only proposed', () => {
    const db = database()
    const error = refusal(() => addWhole(db, draft(db, 'tp-01').id, 'pr-04'))
    expect(error).toMatchObject({ code: 'LINE_PROCEDURE_NOT_BILLABLE', field: 'procedureId' })
  })

  it('28 — LINE_FREE_REWORK: the clinic’s own remedy for tf-01 is never billed, whole either', () => {
    const db = database()
    const error = refusal(() => addWhole(db, draft(db, 'tp-01').id, 'pr-13'))
    expect(error).toMatchObject({ code: 'LINE_FREE_REWORK', field: 'procedureId' })
  })

  it('29 — bills the agreed course whole and spreads it over the planned sessions', () => {
    const db = database()
    startPlan({ input: { planId: 'tp-02', note: null, clinicalJustification: null }, tx: db.tx, clock: FixedClock(TEST_NOW), ids: SeqIds('start'), actingUserId: 'u-mgr01', approverId: 'u-mgr01' })
    const course = acceptedProcedure(db, 'tp-02', { serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer', plannedSessions: 4 })
    const first = sessionAtChair(db, course, { open: true })

    const invoice = addWhole(db, draft(db, 'tp-02').id, course)

    expect(invoice.lines[0]).toMatchObject({ procedureId: course, unitPriceVnd: 45_000_000, quantity: 1, vatVnd: 4_500_000 })
    expect(row(db, 'SELECT billable_amount FROM procedure_session WHERE id = ?', first)).toEqual({ billable_amount: 11_250_000 })
    // …and its sessions are not billed a second time, even once completed.
    completeExisting(db, first)
    expect(refusal(() => add(db, invoice.id, first)).code).toBe('LINE_ALREADY_BILLED')
  })
})

describe('removeLine', () => {
  it('takes a draft line off and undoes what adding it derived', () => {
    const db = database()
    completeExisting(db, 'ps-05')
    const added = add(db, draft(db, 'tp-03').id, 'ps-05')

    const after = removeLine({ input: { invoiceId: added.id, lineId: added.addedLineId }, tx: db.tx })

    expect(after).toMatchObject({ lines: [], subtotalVnd: 0, vatVnd: 0, totalVnd: 0 })
    expect(row(db, "SELECT unit_price FROM treatment_procedure WHERE id = 'pr-07'")).toEqual({ unit_price: null })
    expect(row(db, "SELECT billable_amount FROM procedure_session WHERE id = 'ps-05'")).toEqual({ billable_amount: null })
  })

  it('30 — LINE_IMMUTABLE_ONCE_ISSUED: a line on an issued invoice stays', () => {
    const db = database()
    const error = refusal(() => removeLine({ input: { invoiceId: 'inv-05', lineId: 'il-08' }, tx: db.tx }))
    expect(error).toMatchObject({ code: 'LINE_IMMUTABLE_ONCE_ISSUED', status: 422 })
    expect(row(db, "SELECT count(*) AS n FROM invoice_line WHERE id = 'il-08'")).toEqual({ n: 1 })
  })
})

describe('getPlanBilling', () => {
  it('offers the completed, unbilled sessions of a pay-as-you-go plan, priced', () => {
    const db = database()
    completeExisting(db, 'ps-05')

    const billing = getPlanBilling(db.tx, 'tp-03', clock)

    expect(billing?.plan).toMatchObject({ paymentMode: 'PerSession', patientName: 'Phạm Thị Ngọc' })
    expect(billing?.invoices.map((i) => [i.id, i.status, i.legalNumber])).toEqual([['inv-05', 'PartiallyPaid', '1C26TAA-0000005']])
    expect(billing?.billable).toEqual([
      expect.objectContaining({ sessionId: 'ps-05', lineTotalVnd: 3_500_000, vatVnd: 350_000, amountVnd: 3_850_000, problem: null }),
    ])
  })

  it('offers an Upfront plan’s agreed procedures whole, and says why one cannot be priced', () => {
    const db = database()
    const course = acceptedProcedure(db, 'tp-02', { serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer' })
    const filling = acceptedProcedure(db, 'tp-02', { serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std' })

    const billable = getPlanBilling(db.tx, 'tp-02', clock)?.billable

    expect(billable?.map((b) => [b.procedureId, b.sessionId, b.amountVnd, b.problem])).toEqual([
      [course, null, 49_500_000, null],
      [filling, null, null, 'LINE_QUANTITY_UNKNOWN'],
    ])
  })
})
