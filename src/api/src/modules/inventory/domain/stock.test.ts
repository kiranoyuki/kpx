/** The FEFO, expiry and low-stock predicates, pure (slice S15 test gate). */

import { describe, expect, it } from 'vitest'

import { fefoBlocker, isExpired, lotState, pickOrder, stockState } from './stock.js'

const lot = (id: string, expiryDate: string, remaining = 5, receivedAt = '2026-05-01T00:00:00.000Z') => ({ id, expiryDate, remaining, receivedAt })

describe('lotState and rule 40', () => {
  it.each([
    ['2026-09-03', 'Expired'],
    ['2026-09-04', 'ExpiringSoon'],
    ['2026-10-04', 'ExpiringSoon'],
    ['2026-10-05', 'Ok'],
  ] as const)('expiring %s, seen on 2026-09-04 → %s', (expiry, state) => {
    expect(lotState(expiry, '2026-09-04')).toBe(state)
  })

  it('a lot is usable through its expiry date and expired the day after', () => {
    expect(isExpired({ expiryDate: '2026-09-04' }, '2026-09-04')).toBe(false)
    expect(isExpired({ expiryDate: '2026-09-04' }, '2026-09-05')).toBe(true)
  })
})

describe('pickOrder', () => {
  it('earliest expiry first; empty and expired lots are not picked; a tie goes to the earlier delivery', () => {
    const order = pickOrder([
      lot('late', '2027-06-30'),
      lot('empty', '2026-10-01', 0),
      lot('gone', '2026-08-31'),
      lot('tie-b', '2026-11-30', 5, '2026-06-01T00:00:00.000Z'),
      lot('tie-a', '2026-11-30', 5, '2026-05-01T00:00:00.000Z'),
    ], '2026-09-04')
    expect(order.map((l) => l.id)).toEqual(['tie-a', 'tie-b', 'late'])
  })
})

describe('fefoBlocker and rule 39', () => {
  const old = lot('b-a2-old', '2026-11-30', 8)
  const fresh = lot('b-a2-new', '2027-06-30', 20)

  it('the newer lot is blocked by the older one that still has stock', () => {
    expect(fefoBlocker(fresh, [old, fresh], '2026-09-04')?.id).toBe('b-a2-old')
  })
  it('the older lot itself is never blocked', () => {
    expect(fefoBlocker(old, [old, fresh], '2026-09-04')).toBeUndefined()
  })
  it('an older lot that is empty or expired does not block', () => {
    expect(fefoBlocker(fresh, [{ ...old, remaining: 0 }, fresh], '2026-09-04')).toBeUndefined()
    expect(fefoBlocker(fresh, [old, fresh], '2026-12-01')).toBeUndefined()
  })
  it('a lot expiring the same day does not block', () => {
    expect(fefoBlocker(fresh, [lot('twin', '2027-06-30'), fresh], '2026-09-04')).toBeUndefined()
  })
})

describe('stockState (v_low_stock)', () => {
  it.each([[0, 5, 'Out'], [5, 5, 'Low'], [1, 2, 'Low'], [6, 5, 'Ok']] as const)('%s on hand, reorder at %s → %s', (onHand, at, state) => {
    expect(stockState(onHand, at)).toBe(state)
  })
})
