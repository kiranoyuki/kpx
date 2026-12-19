/** Per-item money arithmetic on its own (slice S10). */

import { describe, expect, it } from 'vitest'

import { toInstant } from '../../../shared/time.js'
import { depositRemaining, lineCharge, lineOutstanding, timingAgrees } from './funding.js'

describe('funding', () => {
  it('a line is owed its gross, less its discount, plus its VAT', () => {
    expect(lineCharge({ lineTotalVnd: 3_000_000, discountVnd: 300_000, vatVnd: 270_000 })).toBe(2_970_000)
  })

  it.each([
    ['nothing paid', { chargeVnd: 3_000_000, paidVnd: 0, depositVnd: 0 }, 10_000_000, 3_000_000],
    ['deposit applied', { chargeVnd: 3_000_000, paidVnd: 0, depositVnd: 1_000_000 }, 10_000_000, 2_000_000],
    ['fully funded', { chargeVnd: 300_000, paidVnd: 200_000, depositVnd: 100_000 }, 10_000_000, 0],
    ['capped by what the invoice still owes', { chargeVnd: 2_160_000, paidVnd: 0, depositVnd: 500_000 }, 660_000, 660_000],
    ['a credit line is owed nothing', { chargeVnd: -1_200_000, paidVnd: 0, depositVnd: 0 }, 10_000_000, 0],
  ])('%s', (_name, funding, invoiceBalance, outstanding) => {
    expect(lineOutstanding(funding, invoiceBalance)).toBe(outstanding)
  })

  it('a deposit holds its amount less what was applied and refunded', () => {
    expect(depositRemaining({ amountVnd: 1_000_000, allocatedVnd: 500_000, refundedVnd: 200_000 })).toBe(300_000)
  })
})

describe('timingAgrees — rule 120', () => {
  const PAID = toInstant('2026-09-04T03:00:00.000Z')
  const done = { hasSession: true, completedAt: toInstant('2026-09-04T02:00:00.000Z') }
  const later = { hasSession: true, completedAt: toInstant('2026-09-04T04:00:00.000Z') }
  const notYet = { hasSession: true, completedAt: null }
  const upfront = { hasSession: false, completedAt: null }

  it.each([
    ['PreChair', notYet, true],
    ['PreChair', later, true],
    ['PreChair', done, false],
    ['PostChair', done, true],
    ['PostChair', notYet, false],
    ['PreChair', upfront, true],
    ['PostChair', upfront, true],
    ['Other', done, true],
  ] as const)('%s for %o → %s', (timing, work, agrees) => {
    expect(timingAgrees(timing, work, PAID)).toBe(agrees)
  })
})
