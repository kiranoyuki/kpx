/**
 * Issuing a draft, with no HTTP and a fresh seeded database: rules 21–24 by
 * their **codes**, which discount wins, the legal number, the key that stops a
 * repeat from issuing twice, and a rollback test.
 *
 * The draft is on `tp-03` (Phạm Thị Ngọc): the root canal on 36 (3,500,000)
 * and the first session of the PFM crown (2,500,000), so 6,000,000 with the VAT in it.
 * The plan has `dp-01`, a 10% discount approved until 2026-12-31. Vouchers in
 * the seed: XASH 10% and ISHD 15% (both in date), WELCOME 500,000 off, and
 * TET2026, which ended in February. The test clock is 2026-09-04. The seed has
 * already issued 1C26TAA-0000001 to -0000005.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { completeExisting, sessionAtChair } from '../../../test/helpers/work.js'
import { addLine } from './add-line.js'
import { issueInvoice, type IssueInvoiceInput } from './issue-invoice.js'
import { openInvoice } from './open-invoice.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

/** A fresh database with the 6,000,000 draft on tp-03. */
function withDraft(): { db: TestDatabase; invoiceId: string } {
  const db = createTestDatabase()
  open.push(db)
  completeExisting(db, 'ps-05')
  const crown = sessionAtChair(db, 'pr-08')
  const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-new') })
  for (const sessionId of ['ps-05', crown]) {
    addLine({ input: { invoiceId: id, sessionId, procedureId: null }, tx: db.tx, clock, ids: SeqIds(`il-${sessionId}`) })
  }
  return { db, invoiceId: id }
}

let keys = 0
const issue = (db: TestDatabase, input: Partial<IssueInvoiceInput> & { invoiceId: string }) =>
  issueInvoice({
    input: { voucherCode: null, discountVnd: 0, idempotencyKey: `key-${String((keys += 1))}`, ...input },
    tx: db.tx,
    clock,
    ids: SeqIds('ce-issue'),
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

describe('issueInvoice — the discount', () => {
  it('takes the approved 10% and numbers the invoice next in the year’s serial', () => {
    const { db, invoiceId } = withDraft()

    const issued = issue(db, { invoiceId, discountVnd: 600_000 })

    expect(issued).toMatchObject({
      status: 'Issued',
      legalNumber: '1C26TAA-0000006',
      issuedAt: clock.now(),
      approvedDiscountId: 'dp-01',
      voucherCode: null,
      subtotalVnd: 6_000_000,
      discountVnd: 600_000,
      vatVnd: 490_909,
      totalVnd: 5_400_000,
    })
    // Spread by line total, and VAT is the part of what is left of each line.
    expect(issued.lines.map((l) => [l.lineTotalVnd, l.discountVnd, l.vatVnd, l.amountVnd])).toEqual([
      [3_500_000, 350_000, 286_364, 3_150_000],
      [2_500_000, 250_000, 204_545, 2_250_000],
    ])
  })

  it('a steeper voucher beats the approved discount; the code matches in any case', () => {
    const { db, invoiceId } = withDraft()
    const issued = issue(db, { invoiceId, voucherCode: 'ishd', discountVnd: 900_000 })
    expect(issued).toMatchObject({ voucherCode: 'ISHD', approvedDiscountId: null, discountVnd: 900_000 })
  })

  it('on a tie the approved discount is used and the voucher is not spent', () => {
    const { db, invoiceId } = withDraft()
    const issued = issue(db, { invoiceId, voucherCode: 'XASH', discountVnd: 600_000 })
    expect(issued).toMatchObject({ voucherCode: null, approvedDiscountId: 'dp-01' })
  })

  it('an approved discount past its expiry no longer applies', () => {
    const { db, invoiceId } = withDraft()
    db.sqlite.exec("UPDATE discount_proposal SET expires_on = '2026-09-03' WHERE id = 'dp-01'")
    expect(issue(db, { invoiceId, discountVnd: 0 })).toMatchObject({ discountVnd: 0, totalVnd: 6_000_000 })
  })

  it('the lines keep the order they were added in', () => {
    const db = createTestDatabase()
    open.push(db)
    completeExisting(db, 'ps-05')
    const crown = sessionAtChair(db, 'pr-08')
    const ticking = FixedClock(TEST_NOW)
    const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-order') })
    // Ids that sort the other way round from the order the lines were added.
    for (const [sessionId, prefix] of [['ps-05', 'il-z'], [crown, 'il-a']] as const) {
      addLine({ input: { invoiceId: id, sessionId, procedureId: null }, tx: db.tx, clock: ticking, ids: SeqIds(prefix) })
      ticking.advance(60_000)
    }

    const input = { invoiceId: id, voucherCode: null, discountVnd: 600_000, idempotencyKey: 'order' }
    const issued = issueInvoice({ input, tx: db.tx, clock: ticking, ids: SeqIds('ce-order') })

    expect(issued.lines.map((l) => l.sessionId)).toEqual(['ps-05', crown])
  })
})

describe('issueInvoice — refusals', () => {
  it('21 — INVOICE_NO_LINES: an empty draft is not an invoice', () => {
    const db = createTestDatabase()
    open.push(db)
    const { id } = openInvoice({ input: { planId: 'tp-03' }, tx: db.tx, ids: SeqIds('inv-empty') })
    expect(refusal(() => issue(db, { invoiceId: id })).code).toBe('INVOICE_NO_LINES')
  })

  it('22 — DISCOUNT_MISMATCH: the figure shown must be the figure granted', () => {
    const { db, invoiceId } = withDraft()
    for (const discountVnd of [0, 500_000]) {
      expect(refusal(() => issue(db, { invoiceId, discountVnd }))).toMatchObject({ code: 'DISCOUNT_MISMATCH', field: 'discountVnd' })
    }
  })

  it('23 — PROMOTION_NOT_REDEEMABLE: out of its dates, switched off, or used up', () => {
    const { db, invoiceId } = withDraft()
    const tried = (voucherCode: string) => refusal(() => issue(db, { invoiceId, voucherCode, discountVnd: 600_000 }))

    expect(tried('TET2026')).toMatchObject({ code: 'PROMOTION_NOT_REDEEMABLE', field: 'voucherCode' })
    db.sqlite.exec("UPDATE promotion SET is_active = 0 WHERE code = 'XASH'")
    expect(tried('XASH').code).toBe('PROMOTION_NOT_REDEEMABLE')
    // WELCOME's one redemption goes to the issued inv-05.
    db.sqlite.exec(`UPDATE promotion SET max_redemptions = 1 WHERE code = 'WELCOME';
                    UPDATE invoice SET discount_proposal_id = NULL, promotion_id = 'pr-04', promotion_code = 'WELCOME' WHERE id = 'inv-05'`)
    expect(tried('WELCOME').code).toBe('PROMOTION_NOT_REDEEMABLE')
  })

  it('24 — DISCOUNT_NEEDS_SOURCE: a discount with no voucher or approved discount behind it', () => {
    const { db, invoiceId } = withDraft()
    db.sqlite.exec("UPDATE discount_proposal SET expires_on = '2026-09-03' WHERE id = 'dp-01'")
    expect(refusal(() => issue(db, { invoiceId, discountVnd: 600_000 }))).toMatchObject({
      code: 'DISCOUNT_NEEDS_SOURCE',
      field: 'discountVnd',
    })
  })

  it('PROMOTION_NOT_FOUND: a code no voucher has', () => {
    const { db, invoiceId } = withDraft()
    expect(refusal(() => issue(db, { invoiceId, voucherCode: 'NOPE', discountVnd: 600_000 }))).toMatchObject({
      code: 'PROMOTION_NOT_FOUND',
      field: 'voucherCode',
    })
  })

  it('INVOICE_NOT_DRAFT: an issued invoice is not issued again', () => {
    const { db } = withDraft()
    expect(refusal(() => issue(db, { invoiceId: 'inv-05' })).code).toBe('INVOICE_NOT_DRAFT')
  })
})

describe('issueInvoice — once per key', () => {
  it('a repeat with the same key returns the first answer and takes no second number', () => {
    const { db, invoiceId } = withDraft()
    const input = { invoiceId, discountVnd: 600_000, idempotencyKey: 'double-click' }

    const first = issue(db, input)
    const again = issue(db, input)

    expect(again).toEqual(first)
    // The seed's five, and this one.
    expect(row(db, "SELECT count(*) AS n FROM invoice WHERE invoice_serial = '1C26TAA'")).toEqual({ n: 6 })
  })

  it('IDEMPOTENCY_KEY_REUSED: the same key for a different request', () => {
    const { db, invoiceId } = withDraft()
    issue(db, { invoiceId, discountVnd: 600_000, idempotencyKey: 'k' })
    expect(refusal(() => issue(db, { invoiceId, discountVnd: 0, idempotencyKey: 'k' })).code).toBe('IDEMPOTENCY_KEY_REUSED')
  })

  it('a refused request leaves no key behind, so it can be corrected and retried', () => {
    const { db, invoiceId } = withDraft()
    expect(refusal(() => issue(db, { invoiceId, discountVnd: 0, idempotencyKey: 'retry' })).code).toBe('DISCOUNT_MISMATCH')
    expect(issue(db, { invoiceId, discountVnd: 600_000, idempotencyKey: 'retry' }).status).toBe('Issued')
  })
})

it('rollback — a failure storing the key leaves the draft as it was: no number, no discount', () => {
  const { db, invoiceId } = withDraft()
  // Test-only: make the last write of the command (remembering the key) fail.
  db.sqlite.exec(`CREATE TRIGGER fail_key BEFORE INSERT ON idempotency_key
                  BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

  expect(() => issue(db, { invoiceId, discountVnd: 600_000 })).toThrow(/forced failure/)

  expect(row(db, 'SELECT status, invoice_number, discount_amount, total FROM invoice WHERE id = ?', invoiceId)).toEqual({
    status: 'Draft',
    invoice_number: null,
    discount_amount: 0,
    total: 6_000_000,
  })
  expect(row(db, 'SELECT sum(discount_amount) AS d FROM invoice_line WHERE invoice_id = ?', invoiceId)).toEqual({ d: 0 })
})
