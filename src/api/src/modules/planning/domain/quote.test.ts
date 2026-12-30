/**
 * The desk quote's arithmetic, with no database. Worked examples use the
 * seed's own prices so a reader can check them against `0209`.
 */

import { describe, expect, it } from 'vitest'

import {
  computeQuote,
  percentToBasisPoints,
  quantityFor,
  resolveUnitPrice,
  type PriceRow,
  type QuoteItemInput,
} from './quote.js'

/** Porcelain crown (`sc-06`): base and zirconia both superseded on 2026-01-01. */
const CROWN: PriceRow[] = [
  { materialOptionId: null, unitPriceVnd: 5_500_000, effectiveFrom: '2025-01-01' },
  { materialOptionId: null, unitPriceVnd: 6_000_000, effectiveFrom: '2026-01-01' },
  { materialOptionId: 'mo-crown-pfm', unitPriceVnd: 5_000_000, effectiveFrom: '2025-01-01' },
  { materialOptionId: 'mo-crown-zir', unitPriceVnd: 8_000_000, effectiveFrom: '2025-01-01' },
  { materialOptionId: 'mo-crown-zir', unitPriceVnd: 8_500_000, effectiveFrom: '2026-01-01' },
]

describe('resolveUnitPrice', () => {
  it("prefers the material's own price, latest in force", () => {
    expect(resolveUnitPrice(CROWN, 'mo-crown-zir', '2026-09-04')).toBe(8_500_000)
  })

  it('reads the price in force on the day asked, not the newest row', () => {
    expect(resolveUnitPrice(CROWN, 'mo-crown-zir', '2025-06-01')).toBe(8_000_000)
  })

  it('falls back to the base price for a material with no row (E-max)', () => {
    expect(resolveUnitPrice(CROWN, 'mo-crown-emax', '2026-09-04')).toBe(6_000_000)
  })

  it('ignores another material’s row', () => {
    expect(resolveUnitPrice(CROWN, null, '2026-09-04')).toBe(6_000_000)
  })

  it('is undefined before anything was priced', () => {
    expect(resolveUnitPrice(CROWN, null, '2024-12-31')).toBeUndefined()
  })
})

describe('quantityFor', () => {
  const teeth = [
    { toothCode: '36', surfaces: 'MOD' },
    { toothCode: '37', surfaces: 'O' },
    { toothCode: '46', surfaces: null },
  ]

  it('counts by the pricing basis', () => {
    expect(quantityFor('PerProcedure', teeth)).toEqual({ quantity: 1, assumed: false })
    expect(quantityFor('PerTooth', teeth)).toEqual({ quantity: 3, assumed: false })
    expect(quantityFor('PerSurface', teeth)).toEqual({ quantity: 4, assumed: false })
    expect(quantityFor('PerQuadrant', teeth)).toEqual({ quantity: 2, assumed: false })
    expect(quantityFor('PerUnit', [], 3)).toEqual({ quantity: 3, assumed: false })
  })

  it('assumes one unit until teeth are charted', () => {
    expect(quantityFor('PerTooth', [])).toEqual({ quantity: 1, assumed: true })
    expect(quantityFor('PerProcedure', [])).toEqual({ quantity: 1, assumed: false })
  })
})

describe('percentToBasisPoints', () => {
  it('converts the stored percentage', () => {
    expect(percentToBasisPoints(0)).toBe(0)
    expect(percentToBasisPoints(10)).toBe(1000)
    expect(percentToBasisPoints(8.5)).toBe(850)
  })

  it('refuses a rate finer than a basis point', () => {
    expect(() => percentToBasisPoints(8.125)).toThrow(RangeError)
  })
})

const item = (overrides: Partial<QuoteItemInput>): QuoteItemInput => ({
  procedureId: 'pr-x',
  unitPriceVnd: 1_000_000,
  quantity: 1,
  vatBasisPoints: 0,
  plannedSessions: 1,
  today: false,
  ...overrides,
})

describe('computeQuote', () => {
  it('E1 — PerSession: today pays session 1 of today’s items; the rest is future', () => {
    // A 2-session zirconia crown done today, and an RCT left for later.
    const quote = computeQuote(
      [
        item({ procedureId: 'crown', unitPriceVnd: 8_500_000, plannedSessions: 2, today: true }),
        item({ procedureId: 'rct', unitPriceVnd: 3_500_000 }),
      ],
      'PerSession',
    )

    expect(quote.totalVnd).toBe(12_000_000)
    expect(quote.dueTodayVnd).toBe(4_250_000)
    expect(quote.futureVnd).toBe(7_750_000)
    expect(quote.futureInstallments).toEqual([
      { procedureId: 'crown', index: 2, of: 2, amountVnd: 4_250_000 },
      { procedureId: 'rct', index: 1, of: 1, amountVnd: 3_500_000 },
    ])
  })

  it('E2 — Upfront: a today item is due in full', () => {
    const quote = computeQuote(
      [item({ procedureId: 'crown', unitPriceVnd: 8_500_000, plannedSessions: 2, today: true })],
      'Upfront',
    )

    expect(quote.dueTodayVnd).toBe(8_500_000)
    expect(quote.futureVnd).toBe(0)
  })

  it('E3 — an odd split puts the remainder on the last session', () => {
    const quote = computeQuote(
      [item({ unitPriceVnd: 1_000_000, plannedSessions: 3, today: true })],
      'PerSession',
    )

    expect(quote.lines[0]?.installments.map((i) => i.amountVnd)).toEqual([333_333, 333_333, 333_334])
    expect(quote.dueTodayVnd + quote.futureVnd).toBe(quote.totalVnd)
  })

  it('E4 — VAT is inside the price, so the patient pays the price (whitening, 10%)', () => {
    const quote = computeQuote(
      [item({ unitPriceVnd: 2_500_000, vatBasisPoints: 1000, today: true })],
      'PerSession',
    )

    expect(quote.lines[0]).toMatchObject({ lineTotalVnd: 2_500_000, vatVnd: 227_273, amountVnd: 2_500_000 })
    expect(quote.dueTodayVnd).toBe(2_500_000)
  })

  it('E5 — quantity multiplies before VAT (3 surfaces of composite)', () => {
    const quote = computeQuote([item({ unitPriceVnd: 800_000, quantity: 3 })], 'PerSession')

    expect(quote.lines[0]?.lineTotalVnd).toBe(2_400_000)
  })

  it('E6 — an unpriced line is shown but never totalled', () => {
    const quote = computeQuote(
      [item({ procedureId: 'a', unitPriceVnd: null, today: true }), item({ procedureId: 'b' })],
      'PerSession',
    )

    expect(quote.lines[0]).toMatchObject({ unitPriceVnd: null, amountVnd: 0, installments: [] })
    expect(quote.totalVnd).toBe(1_000_000)
    expect(quote.dueTodayVnd).toBe(0)
  })
})
