import { describe, expect, it } from 'vitest'

import { discountGranted, spreadDiscount, steepest, type DiscountSource } from './discount.js'

const source = (kind: DiscountSource['kind'], discountVnd: number): DiscountSource => ({
  kind,
  id: `${kind}-${String(discountVnd)}`,
  code: kind === 'voucher' ? 'CODE' : null,
  terms: { type: 'FixedAmount', amountVnd: discountVnd },
  discountVnd,
})

describe('22 — what a voucher or an approved discount takes off', () => {
  it('a percentage takes its share of the subtotal', () => {
    expect(discountGranted({ type: 'Percentage', rate: 1000 }, 6_000_000)).toBe(600_000)
  })

  it('a percentage rounds half away from zero, as the old trigger did', () => {
    // 15% of 3,333,330 is 499,999.5
    expect(discountGranted({ type: 'Percentage', rate: 1500 }, 3_333_330)).toBe(500_000)
  })

  it('a fixed amount takes its value, but never more than the subtotal', () => {
    expect(discountGranted({ type: 'FixedAmount', amountVnd: 500_000 }, 3_850_000)).toBe(500_000)
    expect(discountGranted({ type: 'FixedAmount', amountVnd: 500_000 }, 200_000)).toBe(200_000)
  })
})

describe('the steeper valid discount wins (ruling 2026-12-17)', () => {
  it('the one that takes more đồng off', () => {
    expect(steepest([source('approved', 600_000), source('voucher', 900_000)])?.kind).toBe('voucher')
    expect(steepest([source('voucher', 500_000), source('approved', 600_000)])?.kind).toBe('approved')
  })

  it('on a tie the approved discount is used, so the voucher is not spent', () => {
    expect(steepest([source('voucher', 600_000), source('approved', 600_000)])?.kind).toBe('approved')
    expect(steepest([source('approved', 600_000), source('voucher', 600_000)])?.kind).toBe('approved')
  })

  it('nothing valid, nothing chosen', () => {
    expect(steepest([])).toBeUndefined()
  })
})

describe('the discount spread over the lines', () => {
  it('by each line’s total', () => {
    expect(spreadDiscount([3_500_000, 2_500_000], 600_000)).toEqual([350_000, 250_000])
  })

  it('the leftover đồng goes on the last line', () => {
    expect(spreadDiscount([100, 100, 100], 100)).toEqual([33, 33, 34])
  })

  it('no line is discounted past its own total; the excess moves to earlier lines', () => {
    // An even share rounds every line down to 0, which leaves 2 for the last line.
    const shares = spreadDiscount([1, 1, 1], 2)
    expect(shares).toEqual([0, 1, 1])
    expect(shares.reduce((a, b) => a + b, 0)).toBe(2)
  })

  it('refuses a discount larger than the lines', () => {
    expect(() => spreadDiscount([100], 101)).toThrow(RangeError)
  })
})
