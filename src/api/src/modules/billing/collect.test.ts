/**
 * Collecting per item (slice S10.2): payments that say before or after the
 * chair, settle named lines, and the due list the desk reads. No HTTP; a
 * fresh seeded database. Codes only (`conventions.md` §8).
 *
 * The golden case is the flow capture's arithmetic (§practice cases): "Phim
 * 300.000đ + đợt điều trị 3.000.000đ − cọc áp dụng 1.000.000đ → thu
 * 2.300.000đ trước ghế". It is built on Nguyễn Thị Lan Anh (`pp-02`), whose
 * plan `tp-02` is billed up front and whose visit `v-05` is open: an issued
 * invoice with the film and the first installment, and a 1,000,000 deposit.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { allocatePayment, type AllocationRequest } from './allocate-payment.js'
import { applyDeposit } from './deposits.js'
import { getDueToday } from './get-due-today.js'
import { recordPayment, type RecordPaymentInput } from './record-payment.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)
let ids: Ids = SeqIds('new')
let keys = 0
const key = () => `k-${String(++keys)}`

function database(): TestDatabase {
  ids = SeqIds('new')
  const db = createTestDatabase()
  db.sqlite.exec(`
    INSERT INTO invoice (id, treatment_plan_id, patient_id, status, subtotal, total, invoice_serial, invoice_number, issued_at)
      VALUES ('inv-g', 'tp-02', 'pp-02', 'Issued', 3300000, 3300000, '1C26TAA', '0000090', '2026-09-04 02:00:00');
    INSERT INTO invoice_line (id, invoice_id, procedure_id, description, unit_price, quantity, line_total, issued_at, visit_id) VALUES
      ('il-film', 'inv-g', 'pr-05', 'Panoramic film', 300000, 1, 300000, '2026-09-04 02:00:00', 'v-05'),
      ('il-inst', 'inv-g', 'pr-06', 'Orthodontic course — first installment', 3000000, 1, 3000000, '2026-09-04 02:00:00', 'v-05');
    INSERT INTO deposit (id, patient_id, treatment_plan_id, direction, amount_vnd, method, received_at, received_by)
      VALUES ('dep-g', 'pp-02', 'tp-02', 'In', 1000000, 'Cash', '2026-09-01 02:00:00', 'u-rec01');
  `)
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

const deps = (db: TestDatabase) => ({ tx: db.tx, clock, ids, actingUserId: 'u-rec01' })

const collect = (db: TestDatabase, input: Partial<RecordPaymentInput> & { amountVnd: number; allocations: AllocationRequest[] }) =>
  recordPayment({
    ...deps(db),
    input: {
      invoiceId: 'inv-g', method: 'Cash', referenceNumber: null, notes: null, timing: 'PreChair', visitId: 'v-05',
      idempotencyKey: key(), ...input,
    },
  })

const applyTheDeposit = (db: TestDatabase) =>
  applyDeposit({ ...deps(db), input: { depositId: 'dep-g', invoiceLineId: 'il-inst', amountVnd: 1_000_000, note: null, idempotencyKey: key() } })

const count = (db: TestDatabase, sql: string) => (db.sqlite.prepare(sql).get() as { n: number }).n

describe('collect before the chair', () => {
  it('golden — film 300,000 + installment 3,000,000 − deposit 1,000,000 → 2,300,000 collected; the visit balance drops by exactly that', () => {
    const db = database()
    applyTheDeposit(db)

    const due = getDueToday(db.tx, 'v-05')
    expect(due.totalDueVnd).toBe(2_300_000)
    expect(due.invoices[0]?.lines).toEqual([
      expect.objectContaining({ id: 'il-film', chargeVnd: 300_000, depositVnd: 0, outstandingVnd: 300_000, onThisVisit: true, workDone: null }),
      expect.objectContaining({ id: 'il-inst', chargeVnd: 3_000_000, depositVnd: 1_000_000, outstandingVnd: 2_000_000 }),
    ])
    const before = due.visitBalanceVnd

    const paid = collect(db, {
      amountVnd: 2_300_000,
      allocations: [{ invoiceLineId: 'il-film', amountVnd: 300_000 }, { invoiceLineId: 'il-inst', amountVnd: 2_000_000 }],
    })

    expect(paid.status).toBe('Paid')
    const after = getDueToday(db.tx, 'v-05')
    expect(before - after.visitBalanceVnd).toBe(2_300_000)
    expect(after.totalDueVnd).toBe(0)
    expect(db.sqlite.prepare("SELECT timing, visit_id AS visit FROM payment WHERE invoice_id = 'inv-g'").get()).toEqual({ timing: 'PreChair', visit: 'v-05' })
  })

  it('121 — money in says before or after the chair', () => {
    const db = database()

    expect(refusal(() => collect(db, { amountVnd: 1_000, timing: null, allocations: [] }))).toMatchObject({ code: 'PAYMENT_TIMING_REQUIRED', status: 422, field: 'timing' })
  })

  it('115 — allocations never add up to more than the payment', () => {
    const db = database()

    expect(refusal(() => collect(db, { amountVnd: 300_000, allocations: [{ invoiceLineId: 'il-film', amountVnd: 300_001 }] })))
      .toMatchObject({ code: 'PAYMENT_ALLOCATION_EXCEEDS_PAYMENT', field: 'allocations' })
  })

  it('116 — never beyond what the line still owes, counting a line named twice', () => {
    const db = database()
    const twice = [{ invoiceLineId: 'il-film', amountVnd: 200_000 }, { invoiceLineId: 'il-film', amountVnd: 100_001 }]

    expect(refusal(() => collect(db, { amountVnd: 300_001, allocations: twice }))).toMatchObject({ code: 'PAYMENT_ALLOCATION_EXCEEDS_LINE' })
  })

  it('117 — only lines on the payment\'s own invoice', () => {
    const db = database()

    expect(refusal(() => collect(db, { amountVnd: 1_000, allocations: [{ invoiceLineId: 'il-08', amountVnd: 1_000 }] })))
      .toMatchObject({ code: 'PAYMENT_LINE_OTHER_INVOICE' })
  })

  it('118 — a refund settles no line', () => {
    const db = database()

    expect(refusal(() => allocatePayment({ ...deps(db), input: { paymentId: 'pay-06', allocations: [{ invoiceLineId: 'il-01', amountVnd: 1 }], idempotencyKey: key() } })))
      .toMatchObject({ code: 'REFUND_NOT_ALLOCATABLE' })
  })

  it('119 — a payment for one visit does not settle another visit\'s charges', () => {
    const db = database()

    expect(refusal(() => collect(db, { amountVnd: 1_000, visitId: 'v-08', allocations: [{ invoiceLineId: 'il-film', amountVnd: 1_000 }] })))
      .toMatchObject({ code: 'PAYMENT_VISIT_MISMATCH' })
  })

  it('120 — "before the chair" cannot pay for a session already done; "after the chair" can', () => {
    const db = database()
    const filling = { invoiceId: 'inv-05', visitId: 'v-06', amountVnd: 10_000, allocations: [{ invoiceLineId: 'il-08', amountVnd: 10_000 }] }

    expect(refusal(() => collect(db, filling))).toMatchObject({ code: 'PAYMENT_TIMING_MISMATCH', field: 'timing' })
    expect(collect(db, { ...filling, timing: 'PostChair' }).status).toBe('PartiallyPaid')
  })

  it('rollback — a refused line leaves no payment, no allocation, and the status as it was', () => {
    const db = database()

    expect(refusal(() => collect(db, {
      amountVnd: 301_000,
      allocations: [{ invoiceLineId: 'il-film', amountVnd: 300_000 }, { invoiceLineId: 'il-08', amountVnd: 1_000 }],
    }))).toMatchObject({ code: 'PAYMENT_LINE_OTHER_INVOICE' })

    expect(count(db, "SELECT count(*) AS n FROM payment WHERE invoice_id = 'inv-g'")).toBe(0)
    expect(count(db, "SELECT count(*) AS n FROM payment_allocation WHERE invoice_line_id = 'il-film'")).toBe(0)
    expect(db.sqlite.prepare("SELECT status FROM invoice WHERE id = 'inv-g'").get()).toEqual({ status: 'Issued' })
  })
})

describe('allocating a lump payment afterwards', () => {
  it('a payment taken without items can be placed on them later, once per key', () => {
    const db = database()
    collect(db, { amountVnd: 300_000, allocations: [] })
    const input = { paymentId: 'new-1', allocations: [{ invoiceLineId: 'il-film', amountVnd: 300_000 }], idempotencyKey: 'place-1' }

    expect(allocatePayment({ ...deps(db), input })).toEqual({ paymentId: 'new-1', allocatedVnd: 300_000 })
    allocatePayment({ ...deps(db), input })

    expect(count(db, "SELECT count(*) AS n FROM payment_allocation WHERE payment_id = 'new-1'")).toBe(1)
    expect(getDueToday(db.tx, 'v-05').invoices[0]?.lines.map((l) => l.id)).toEqual(['il-inst'])
  })
})

describe('the due list', () => {
  it('shows what the filling still owes and the deposit left to apply', () => {
    const db = database()

    const due = getDueToday(db.tx, 'v-06')

    expect(due.invoices).toEqual([expect.objectContaining({ id: 'inv-05', legalNumber: '1C26TAA-0000005', balanceDueVnd: 660_000 })])
    expect(due.invoices[0]?.lines).toEqual([
      expect.objectContaining({ id: 'il-08', chargeVnd: 2_160_000, paidVnd: 1_000_000, depositVnd: 500_000, outstandingVnd: 660_000, workDone: true }),
    ])
    expect(due.deposits).toEqual([{ id: 'dep-01', plan: 'Root canal and crown — #36', remainingVnd: 300_000 }])
  })
})
