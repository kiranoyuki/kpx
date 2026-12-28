/**
 * Correcting an issued invoice with a credit, and refunding: rule 31 (totals
 * and status follow a credit), rule 34 (a refund needs a credit), the
 * refusals by **code**, and rollback tests for both commands.
 *
 * The invoice used: the root canal on 36, issued with the approved 10%
 * (3,500,000 less 350,000, VAT 315,000: 3,465,000). Seed: `inv-01`'s
 * extraction line `il-02` was already credited by `il-07` (tf-01); `inv-05`
 * has no credit.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { completeExisting } from '../../../test/helpers/work.js'
import { addLine } from './add-line.js'
import { creditLine } from './credit-line.js'
import { issueInvoice } from './issue-invoice.js'
import { openInvoice } from './open-invoice.js'
import { recordPayment } from './record-payment.js'
import { refundPayment } from './refund-payment.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)
const ids = SeqIds('new')

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

let keys = 0
const money = (invoiceId: string, amountVnd: number) => ({
  invoiceId,
  amountVnd,
  method: 'Cash' as const,
  referenceNumber: null,
  notes: null,
  idempotencyKey: `k-${String((keys += 1))}`,
})
const pay = (db: TestDatabase, invoiceId: string, amountVnd: number) =>
  recordPayment({ input: { ...money(invoiceId, amountVnd), timing: 'PostChair', visitId: null, allocations: [] }, tx: db.tx, clock, ids, actingUserId: 'u-rec01' })
const refund = (db: TestDatabase, invoiceId: string, amountVnd: number) =>
  refundPayment({ input: money(invoiceId, amountVnd), tx: db.tx, clock, ids, actingUserId: 'u-rec01' })
const credit = (db: TestDatabase, invoiceId: string, lineId: string) =>
  creditLine({ input: { invoiceId, lineId, reason: 'Root canal redone elsewhere' }, tx: db.tx, clock, ids })

function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

const row = <T>(db: TestDatabase, sql: string, ...args: unknown[]): T => db.sqlite.prepare(sql).get(...args) as T

/** A fresh database with the root canal issued at 3,150,000; returns its invoice and line. */
function issuedRootCanal(): { db: TestDatabase; invoiceId: string; lineId: string } {
  const db = createTestDatabase()
  open.push(db)
  completeExisting(db, 'ps-05')
  const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-rc') })
  const added = addLine({ input: { invoiceId: id, sessionId: 'ps-05', procedureId: null }, tx: db.tx, clock, ids: SeqIds('il-rc') })
  issueInvoice({ input: { invoiceId: id, voucherCode: null, discountVnd: 350_000, idempotencyKey: 'issue' }, tx: db.tx, clock, ids: SeqIds('ce-credit') })
  return { db, invoiceId: id, lineId: added.addedLineId }
}

describe('creditLine', () => {
  it('reverses exactly what the line charged; 31 — the paid invoice now owes the patient', () => {
    const { db, invoiceId, lineId } = issuedRootCanal()
    pay(db, invoiceId, 3_150_000)

    const after = credit(db, invoiceId, lineId)

    expect(after.lines[1]).toMatchObject({
      kind: 'credit',
      creditsLineId: lineId,
      procedureId: 'pr-07',
      description: 'Credit — Root Canal Therapy, tooth 36 MOD: Root canal redone elsewhere',
      lineTotalVnd: -3_150_000,
      discountVnd: 0,
      vatVnd: -286_364,
      amountVnd: -3_150_000,
    })
    expect(after).toMatchObject({ totalVnd: 0, status: 'Paid', paidVnd: 3_150_000, owedToPatientVnd: 3_150_000 })
  })

  it('gives back the VAT that was added on top of a line from before prices included it', () => {
    const db = createTestDatabase()
    open.push(db)

    // inv-04: whitening at 3,000,000 less 300,000, and 270,000 of VAT on top.
    const after = credit(db, 'inv-04', 'il-05')

    expect(after.vatIncluded).toBe(false)
    expect(after.lines.at(-1)).toMatchObject({ creditsLineId: 'il-05', lineTotalVnd: -2_700_000, vatVnd: -270_000, amountVnd: -2_970_000 })
    expect(after).toMatchObject({ totalVnd: 450_000, vatVnd: 0, owedToPatientVnd: 2_970_000 })
  })

  it('31 — credited before any payment: nothing is due', () => {
    const { db, invoiceId, lineId } = issuedRootCanal()
    expect(credit(db, invoiceId, lineId)).toMatchObject({ totalVnd: 0, balanceDueVnd: 0, owedToPatientVnd: 0 })
  })

  it('LINE_ALREADY_CREDITED: the seed already credited the extraction on inv-01', () => {
    const db = createTestDatabase()
    open.push(db)
    expect(refusal(() => credit(db, 'inv-01', 'il-02'))).toMatchObject({ code: 'LINE_ALREADY_CREDITED', field: 'lineId' })
  })

  it('LINE_NOT_CREDITABLE: a credit is not credited again', () => {
    const db = createTestDatabase()
    open.push(db)
    expect(refusal(() => credit(db, 'inv-01', 'il-07'))).toMatchObject({ code: 'LINE_NOT_CREDITABLE', field: 'lineId' })
  })

  it('INVOICE_NOT_ISSUED: a draft line is taken off, not credited', () => {
    const db = createTestDatabase()
    open.push(db)
    completeExisting(db, 'ps-05')
    const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-d') })
    const added = addLine({ input: { invoiceId: id, sessionId: 'ps-05', procedureId: null }, tx: db.tx, clock, ids: SeqIds('il-d') })
    expect(refusal(() => credit(db, id, added.addedLineId)).code).toBe('INVOICE_NOT_ISSUED')
  })

  it('rollback — a failure setting the status leaves no credit and the totals as they were', () => {
    const { db, invoiceId, lineId } = issuedRootCanal()
    pay(db, invoiceId, 1_000_000)
    // Test-only: make the last write of the command (the invoice status) fail.
    db.sqlite.exec(`CREATE TRIGGER fail_status BEFORE UPDATE OF status ON invoice
                    BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => credit(db, invoiceId, lineId)).toThrow(/forced failure/)

    expect(row(db, 'SELECT count(*) AS n FROM invoice_line WHERE invoice_id = ?', invoiceId)).toEqual({ n: 1 })
    expect(row(db, 'SELECT total, status FROM invoice WHERE id = ?', invoiceId)).toEqual({ total: 3_150_000, status: 'PartiallyPaid' })
  })
})

describe('refundPayment', () => {
  it('pays back what the credit freed; the refund is listed and nothing more is owed', () => {
    const { db, invoiceId, lineId } = issuedRootCanal()
    pay(db, invoiceId, 3_150_000)
    credit(db, invoiceId, lineId)

    const after = refund(db, invoiceId, 3_150_000)

    expect(after).toMatchObject({ refundedVnd: 3_150_000, paidVnd: 0, owedToPatientVnd: 0, status: 'Paid' })
    expect(after.payments.at(-1)).toMatchObject({ direction: 'Out', amountVnd: 3_150_000 })
  })

  it('34 — REFUND_NEEDS_CREDIT: no refund on an invoice with no credit', () => {
    const db = createTestDatabase()
    open.push(db)
    expect(refusal(() => refund(db, 'inv-05', 100_000)).code).toBe('REFUND_NEEDS_CREDIT')
  })

  it('REFUND_EXCEEDS_OWED: never more than was paid beyond the total', () => {
    const { db, invoiceId, lineId } = issuedRootCanal()
    pay(db, invoiceId, 1_000_000)
    credit(db, invoiceId, lineId)
    expect(refusal(() => refund(db, invoiceId, 1_000_001))).toMatchObject({ code: 'REFUND_EXCEEDS_OWED', field: 'amountVnd' })
  })

  it('rollback — a failure storing the key leaves no refund', () => {
    const { db, invoiceId, lineId } = issuedRootCanal()
    pay(db, invoiceId, 3_150_000)
    credit(db, invoiceId, lineId)
    db.sqlite.exec(`CREATE TRIGGER fail_key BEFORE INSERT ON idempotency_key
                    WHEN NEW.command = 'refund-payment' BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => refund(db, invoiceId, 3_150_000)).toThrow(/forced failure/)

    expect(row(db, "SELECT count(*) AS n FROM payment WHERE invoice_id = ? AND direction = 'Out'", invoiceId)).toEqual({ n: 0 })
  })
})
