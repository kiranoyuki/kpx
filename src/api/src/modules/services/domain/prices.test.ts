/** Which price counts, with no database. The crown is the seed's own (`0209`). */

import { describe, expect, it } from 'vitest'

import { priceHistory, priceStarting, resolveUnitPrice, type Price } from './prices.js'

const price = (unitPriceVnd: number, effectiveFrom: string, setAt: string | null = null, materialOptionId: string | null = null): Price =>
  ({ materialOptionId, unitPriceVnd, effectiveFrom, setAt, takenBack: false })
const takenBack = (of: Price, setAt: string): Price => ({ ...of, setAt, takenBack: true })

/** Porcelain crown (`sc-06`): base and zirconia both superseded on 2026-01-01. */
const CROWN: Price[] = [
  price(5_500_000, '2025-01-01'),
  price(6_000_000, '2026-01-01'),
  price(5_000_000, '2025-01-01', null, 'mo-crown-pfm'),
  price(8_000_000, '2025-01-01', null, 'mo-crown-zir'),
  price(8_500_000, '2026-01-01', null, 'mo-crown-zir'),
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

  it('takes the one typed last of two for the same day, whichever comes first in the list', () => {
    const slip = price(35_000, '2026-09-04', '2026-09-04T02:00:00.000Z')
    const right = price(350_000, '2026-09-04', '2026-09-04T02:01:00.000Z')
    expect(resolveUnitPrice([slip, right], null, '2026-09-04')).toBe(350_000)
    expect(resolveUnitPrice([right, slip], null, '2026-09-04')).toBe(350_000)
    // The opening list has no time: anything typed for that day comes after it.
    expect(resolveUnitPrice([right, price(300_000, '2026-09-04')], null, '2026-09-04')).toBe(350_000)
  })

  it('a price taken back leaves its day to the one before, also when that one changes afterwards', () => {
    const coming = price(350_000, '2027-01-01', '2026-09-04T02:00:00.000Z')
    const back = takenBack(coming, '2026-09-04T02:01:00.000Z')
    const rows = [price(300_000, '2026-01-01'), coming, back]
    expect(resolveUnitPrice(rows, null, '2027-01-01')).toBe(300_000)
    expect(resolveUnitPrice([...rows, price(320_000, '2026-12-01', '2026-12-01T02:00:00.000Z')], null, '2027-01-01')).toBe(320_000)
    expect(priceStarting(rows, '2027-01-01')).toBeUndefined()
    // Typed again for that day, it counts after all.
    expect(resolveUnitPrice([...rows, price(360_000, '2027-01-01', '2026-09-04T02:02:00.000Z')], null, '2027-01-01')).toBe(360_000)
    expect(resolveUnitPrice([coming, back], null, '2027-01-01')).toBeUndefined()
  })
})

describe('priceHistory', () => {
  const states = (rows: Price[], today: string) => priceHistory(rows, today).map((p) => [p.effectiveFrom, p.unitPriceVnd, p.state])

  it('newest first: what is coming, what counts today, what was put right, and what was before', () => {
    const rows = [
      price(300_000, '2026-01-01'),
      price(35_000, '2026-09-01', '2026-09-01T02:00:00.000Z'),
      price(350_000, '2026-09-01', '2026-09-01T02:01:00.000Z'),
      price(400_000, '2027-01-01', '2026-09-02T02:00:00.000Z'),
    ]
    expect(states(rows, '2026-09-04')).toEqual([
      ['2027-01-01', 400_000, 'Upcoming'],
      ['2026-09-01', 350_000, 'Current'],
      ['2026-09-01', 35_000, 'Corrected'],
      ['2026-01-01', 300_000, 'Past'],
    ])
    // On the day it starts, the coming price is the current one.
    expect(states(rows, '2027-01-01')[0]).toEqual(['2027-01-01', 400_000, 'Current'])
  })

  it('a price that was taken back says so, before its day and after', () => {
    const slip = price(40_000, '2027-01-01', '2026-09-02T02:00:00.000Z')
    const coming = price(400_000, '2027-01-01', '2026-09-02T02:01:00.000Z')
    const rows = [price(300_000, '2026-01-01'), slip, coming, takenBack(coming, '2026-09-03T02:00:00.000Z')]
    for (const today of ['2026-09-04', '2027-02-01']) {
      expect(states(rows, today)).toEqual([
        ['2027-01-01', 400_000, 'TakenBack'],
        ['2027-01-01', 40_000, 'Corrected'],
        ['2026-01-01', 300_000, 'Current'],
      ])
    }
  })

  it('a first price that starts later is coming, and materials are not in it', () => {
    expect(states([price(400_000, '2027-01-01', '2026-09-02T02:00:00.000Z')], '2026-09-04')).toEqual([['2027-01-01', 400_000, 'Upcoming']])
    expect(states(CROWN, '2026-09-04')).toEqual([['2026-01-01', 6_000_000, 'Current'], ['2025-01-01', 5_500_000, 'Past']])
  })
})
