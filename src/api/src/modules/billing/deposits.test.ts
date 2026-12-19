/**
 * Deposits on their own (slice S10): no HTTP, a fresh seeded database. Codes
 * only (`conventions.md` §8).
 *
 * Seed (`1209:262–286`): Phạm Thị Ngọc (`u-pat03`, `pp-03`) paid `dep-01`,
 * 1,000,000 against `tp-03`; 500,000 of it went to the filling line `il-08`
 * and 200,000 came back as the refund `dep-02` — so 300,000 remains. `il-08`
 * (on `inv-05`) is owed 2,160,000 and has 1,000,000 cash + 500,000 deposit
 * against it: 660,000 to go. `dep-03` is Hoàng Văn Tuấn's (`pp-01`).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { applyDeposit, refundDeposit, takeDeposit, type ApplyDepositInput, type RefundDepositInput } from './deposits.js'
import { getPatientDeposits } from './get-deposits.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)
let ids: Ids = SeqIds('new')
let keys = 0

function database(): TestDatabase {
  ids = SeqIds('new')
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

const deps = (db: TestDatabase) => ({ tx: db.tx, clock, ids, actingUserId: 'u-rec01' })
const key = () => `k-${String(++keys)}`

const take = (db: TestDatabase, personId: string, amountVnd: number, planId: string | null = null) =>
  takeDeposit({ ...deps(db), input: { personId, planId, amountVnd, method: 'Cash', referenceNumber: null, notes: null, idempotencyKey: key() } })

const refund = (db: TestDatabase, input: Partial<RefundDepositInput>) =>
  refundDeposit({
    ...deps(db),
    input: { depositId: 'dep-01', amountVnd: 100_000, method: 'Cash', reason: 'Plan reduced', referenceNumber: null, idempotencyKey: key(), ...input },
  })

const apply = (db: TestDatabase, input: Partial<ApplyDepositInput>) =>
  applyDeposit({ ...deps(db), input: { depositId: 'dep-01', invoiceLineId: 'il-08', amountVnd: 100_000, note: null, idempotencyKey: key(), ...input } })

const dep01 = (db: TestDatabase) => getPatientDeposits(db.tx, 'u-pat03').deposits.find((d) => d.id === 'dep-01')
const row = (db: TestDatabase, sql: string) => db.sqlite.prepare(sql).get()

describe('the deposits panel', () => {
  it('golden — the seed\'s part-refund shape: held 1,000,000, applied 500,000, refunded 200,000, 300,000 left', () => {
    const db = database()

    expect(dep01(db)).toMatchObject({
      amountVnd: 1_000_000, allocatedVnd: 500_000, refundedVnd: 200_000, remainingVnd: 300_000, plan: 'Root canal and crown — #36',
      allocations: [expect.objectContaining({ amountVnd: 500_000, line: 'Composite filling — tooth 37, three surfaces' })],
      refunds: [expect.objectContaining({ amountVnd: 200_000, reason: expect.stringContaining('one surface') })],
    })
  })
})

describe('takeDeposit', () => {
  it('holds money for the patient, against their own plan or none', () => {
    const db = database()

    take(db, 'u-pat03', 2_000_000, 'tp-03')

    expect(getPatientDeposits(db.tx, 'u-pat03').deposits[0]).toMatchObject({ id: 'new-1', amountVnd: 2_000_000, remainingVnd: 2_000_000 })
  })

  it('112 — not against another patient\'s plan', () => {
    const db = database()

    expect(refusal(() => take(db, 'u-pat03', 1_000, 'tp-01'))).toMatchObject({ code: 'DEPOSIT_PLAN_OTHER_PATIENT', status: 422, field: 'planId' })
  })

  it('runs once per Idempotency-Key', () => {
    const db = database()
    const input = { personId: 'u-pat03', planId: null, amountVnd: 50_000, method: 'Cash' as const, referenceNumber: null, notes: null, idempotencyKey: 'same' }

    takeDeposit({ ...deps(db), input })
    takeDeposit({ ...deps(db), input })

    expect(row(db, "SELECT count(*) AS n FROM deposit WHERE amount_vnd = 50000")).toEqual({ n: 1 })
  })
})

describe('refundDeposit', () => {
  it('a partial refund is a new Out row pointing at the original; the balance drops by it', () => {
    const db = database()

    refund(db, { amountVnd: 300_000 })

    expect(dep01(db)).toMatchObject({ refundedVnd: 500_000, remainingVnd: 0 })
    expect(row(db, "SELECT direction, refund_of_deposit_id AS of FROM deposit WHERE id = 'new-1'")).toEqual({ direction: 'Out', of: 'dep-01' })
  })

  it('110 — never more than the deposit still holds', () => {
    const db = database()

    expect(refusal(() => refund(db, { amountVnd: 300_001 }))).toMatchObject({ code: 'DEPOSIT_REFUND_EXCEEDS_BALANCE', status: 422, field: 'amountVnd' })
  })

  it('113 — a refund of a refund is refused', () => {
    const db = database()

    expect(refusal(() => refund(db, { depositId: 'dep-02' }))).toMatchObject({ code: 'DEPOSIT_REFUND_NOT_ORIGINAL', field: 'depositId' })
  })

  it('rollback — a failure storing the key leaves no refund and the balance as it was', () => {
    const db = database()
    db.sqlite.exec(`CREATE TRIGGER fail_key BEFORE INSERT ON idempotency_key BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => refund(db, { amountVnd: 100_000 })).toThrow(/forced failure/)

    expect(dep01(db)).toMatchObject({ refundedVnd: 200_000, remainingVnd: 300_000 })
  })
})

describe('applyDeposit', () => {
  it('applies what is left to the filling line; the invoice moves with it', () => {
    const db = database()

    expect(apply(db, { amountVnd: 300_000 })).toMatchObject({ amountVnd: 300_000, invoiceStatus: 'PartiallyPaid' })

    expect(dep01(db)).toMatchObject({ allocatedVnd: 800_000, remainingVnd: 0 })
  })

  it('a deposit that covers the rest settles the invoice', () => {
    const db = database()
    take(db, 'u-pat03', 1_000_000)

    expect(apply(db, { depositId: 'new-1', amountVnd: 660_000 }).invoiceStatus).toBe('Paid')
  })

  it('109 — never more than the deposit still holds', () => {
    const db = database()

    expect(refusal(() => apply(db, { amountVnd: 300_001 }))).toMatchObject({ code: 'DEPOSIT_ALLOCATION_EXCEEDS_BALANCE', status: 422, field: 'amountVnd' })
  })

  it('111 — only the deposit\'s own patient\'s lines', () => {
    const db = database()

    expect(refusal(() => apply(db, { depositId: 'dep-03' }))).toMatchObject({ code: 'DEPOSIT_LINE_OTHER_PATIENT', field: 'invoiceLineId' })
  })

  it('114 — never beyond what the line is still owed', () => {
    const db = database()
    take(db, 'u-pat03', 1_000_000)

    expect(refusal(() => apply(db, { depositId: 'new-1', amountVnd: 660_001 }))).toMatchObject({ code: 'DEPOSIT_ALLOCATION_EXCEEDS_LINE', field: 'amountVnd' })
  })

  it('rollback — a failure storing the key leaves no allocation and the invoice status as it was', () => {
    const db = database()
    take(db, 'u-pat03', 1_000_000)
    db.sqlite.exec(`CREATE TRIGGER fail_key BEFORE INSERT ON idempotency_key BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => apply(db, { depositId: 'new-1', amountVnd: 660_000 })).toThrow(/forced failure/)

    expect(row(db, "SELECT count(*) AS n FROM deposit_allocation WHERE deposit_id = 'new-1'")).toEqual({ n: 0 })
    expect(row(db, "SELECT status FROM invoice WHERE id = 'inv-05'")).toEqual({ status: 'PartiallyPaid' })
  })
})
