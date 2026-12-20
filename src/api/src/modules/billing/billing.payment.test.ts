/**
 * Recording a payment, with no HTTP and a fresh seeded database: the status it
 * moves the invoice to (rule 33), the refusals by **code**, once per key, and
 * a rollback test for the payment, the status and the key together.
 *
 * Seed: `inv-05` (1C26TAA-0000005) totals 2,160,000. It has 1,000,000 in cash
 * and a 500,000 deposit applied, so 660,000 is due and it is PartiallyPaid.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { completeExisting } from '../../../test/helpers/work.js'
import { addLine } from './add-line.js'
import { issueInvoice } from './issue-invoice.js'
import { openInvoice } from './open-invoice.js'
import { recordPayment, type RecordPaymentInput } from './record-payment.js'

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

let keys = 0
const paymentIds = SeqIds('pay-new')
const pay = (db: TestDatabase, input: Partial<RecordPaymentInput> & { invoiceId: string; amountVnd: number }) =>
  recordPayment({
    input: {
      method: 'Cash', referenceNumber: null, notes: null, timing: 'PostChair', visitId: null, allocations: [],
      idempotencyKey: `pay-${String((keys += 1))}`, ...input,
    },
    tx: db.tx,
    clock,
    ids: paymentIds,
    actingUserId: 'u-rec01',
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

const row = <T>(db: TestDatabase, sql: string, ...args: unknown[]): T => db.sqlite.prepare(sql).get(...args) as T

/** The root canal on 36, issued with the approved 10%: 3,465,000, nothing paid yet. */
function issuedRootCanal(db: TestDatabase): string {
  completeExisting(db, 'ps-05')
  const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-rc') })
  addLine({ input: { invoiceId: id, sessionId: 'ps-05', procedureId: null }, tx: db.tx, clock, ids: SeqIds('il-rc') })
  issueInvoice({ input: { invoiceId: id, voucherCode: null, discountVnd: 350_000, idempotencyKey: 'issue-rc' }, tx: db.tx, clock, ids: SeqIds('ce-rc') })
  return id
}

describe('recordPayment', () => {
  it('33 — paying the balance of inv-05 settles it: Paid, nothing due', () => {
    const db = database()

    const invoice = pay(db, { invoiceId: 'inv-05', amountVnd: 660_000, method: 'BankTransfer', referenceNumber: 'VCB-0417' })

    expect(invoice).toMatchObject({ status: 'Paid', paidVnd: 2_160_000, depositAppliedVnd: 500_000, balanceDueVnd: 0 })
    expect(invoice.payments.at(-1)).toMatchObject({
      direction: 'In',
      amountVnd: 660_000,
      method: 'BankTransfer',
      referenceNumber: 'VCB-0417',
      receivedBy: 'Phạm Thu Hà',
    })
  })

  it('33 — a newly issued invoice moves to PartiallyPaid, then Paid', () => {
    const db = database()
    const id = issuedRootCanal(db)

    expect(pay(db, { invoiceId: id, amountVnd: 1_000_000 })).toMatchObject({ status: 'PartiallyPaid', balanceDueVnd: 2_465_000 })
    expect(pay(db, { invoiceId: id, amountVnd: 2_465_000 })).toMatchObject({ status: 'Paid', balanceDueVnd: 0 })
  })

  it('PAYMENT_EXCEEDS_BALANCE: never more than is due', () => {
    const db = database()
    expect(refusal(() => pay(db, { invoiceId: 'inv-05', amountVnd: 660_001 }))).toMatchObject({
      code: 'PAYMENT_EXCEEDS_BALANCE',
      field: 'amountVnd',
    })
    pay(db, { invoiceId: 'inv-05', amountVnd: 660_000 })
    expect(refusal(() => pay(db, { invoiceId: 'inv-05', amountVnd: 1 })).code).toBe('PAYMENT_EXCEEDS_BALANCE')
  })

  it('INVOICE_NOT_PAYABLE: a draft takes no payment', () => {
    const db = database()
    const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-draft') })
    expect(refusal(() => pay(db, { invoiceId: id, amountVnd: 100_000 })).code).toBe('INVOICE_NOT_PAYABLE')
  })

  it('a double-clicked payment is recorded once', () => {
    const db = database()
    const input = { invoiceId: 'inv-05', amountVnd: 100_000, idempotencyKey: 'double-click' }

    const first = pay(db, input)
    expect(pay(db, input)).toEqual(first)
    expect(row(db, "SELECT count(*) AS n FROM payment WHERE invoice_id = 'inv-05'")).toEqual({ n: 2 })
  })

  it('rollback — a failure storing the key leaves no payment and the status as it was', () => {
    const db = database()
    // Test-only: make the last write of the command (remembering the key) fail.
    db.sqlite.exec(`CREATE TRIGGER fail_key BEFORE INSERT ON idempotency_key
                    BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => pay(db, { invoiceId: 'inv-05', amountVnd: 660_000 })).toThrow(/forced failure/)

    expect(row(db, "SELECT count(*) AS n FROM payment WHERE invoice_id = 'inv-05'")).toEqual({ n: 1 })
    expect(row(db, "SELECT status FROM invoice WHERE id = 'inv-05'")).toEqual({ status: 'PartiallyPaid' })
  })
})
