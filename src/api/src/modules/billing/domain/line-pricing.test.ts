import { describe, expect, it } from 'vitest'

import {
  creditOf,
  invoiceTotals,
  isBillableProcedure,
  isBillableSession,
  isFreeRework,
  lineCharge,
  lineVat,
  sessionCharge,
  spreadOverSessions,
  workValue,
} from './line-pricing.js'

describe('what may be billed', () => {
  it('26 — only a Completed session', () => {
    expect(isBillableSession('Completed')).toBe(true)
    expect(isBillableSession('Scheduled')).toBe(false)
    expect(isBillableSession('Cancelled')).toBe(false)
  })

  it('27 — a procedure the patient agreed to, never one only offered or refused', () => {
    for (const status of ['Accepted', 'Scheduled', 'InProgress', 'Completed']) expect(isBillableProcedure(status)).toBe(true)
    for (const status of ['Proposed', 'Declined', 'Skipped']) expect(isBillableProcedure(status)).toBe(false)
  })

  it('28 — free rework is never billed', () => {
    expect(isFreeRework('tf-01')).toBe(true)
    expect(isFreeRework(null)).toBe(false)
  })
})

describe('sessionCharge', () => {
  it('E1 — a one-session procedure keeps its unit price and quantity (3 surfaces at 800,000)', () => {
    expect(sessionCharge(800_000, 3, 1, 1)).toEqual({ unitPriceVnd: 800_000, quantity: 3 })
  })

  it('E2 — a two-session crown charges each session half, as one unit', () => {
    expect(sessionCharge(6_000_000, 1, 2, 1)).toEqual({ unitPriceVnd: 3_000_000, quantity: 1 })
    expect(sessionCharge(6_000_000, 1, 2, 2)).toEqual({ unitPriceVnd: 3_000_000, quantity: 1 })
  })

  it('E3 — an uneven split puts the remainder on the last session, and the shares add up', () => {
    const shares = [1, 2, 3].map((n) => sessionCharge(1_000_000, 1, 3, n)?.unitPriceVnd)
    expect(shares).toEqual([333_333, 333_333, 333_334])
  })

  it('E4 — a session past the planned count has no price', () => {
    expect(sessionCharge(800_000, 1, 1, 2)).toBeUndefined()
  })
})

describe('29 — Upfront billing spreads the charge across the sessions', () => {
  it('E5 — 45,000,000 over 4 sessions', () => {
    expect(spreadOverSessions(45_000_000, 4)).toEqual([11_250_000, 11_250_000, 11_250_000, 11_250_000])
  })

  it('E6 — 1,000,000 over 3 sessions sums to the charge', () => {
    expect(spreadOverSessions(1_000_000, 3)).toEqual([333_333, 333_333, 333_334])
  })
})

describe('lineVat', () => {
  it('E7 — inside the price after its discount, not the gross: one eleventh at 10%', () => {
    expect(lineVat(3_600_000, 300_000, 1000, true)).toBe(300_000)
    expect(lineVat(500_000, 0, 1000, true)).toBe(45_455)
    expect(lineVat(500_000, 0, 0, true)).toBe(0)
  })

  it('E7 — on top of it on an invoice from before prices included VAT', () => {
    expect(lineVat(3_000_000, 300_000, 1000, false)).toBe(270_000)
  })
})

describe('what the patient pays for a line', () => {
  it('is the price less its discount, whatever that price is', () => {
    // 50,000 is a price no whole amount before VAT adds up to.
    for (const price of [50_000, 350_000, 500_000, 1_234_567]) {
      expect(lineCharge({ lineTotalVnd: price, discountVnd: 0, vatVnd: lineVat(price, 0, 1000, true), vatIncluded: true })).toBe(price)
    }
    expect(lineCharge({ lineTotalVnd: 500_000, discountVnd: 50_000, vatVnd: 40_909, vatIncluded: true })).toBe(450_000)
  })

  it('has VAT on top on an old invoice', () => {
    expect(lineCharge({ lineTotalVnd: 3_000_000, discountVnd: 300_000, vatVnd: 270_000, vatIncluded: false })).toBe(2_970_000)
  })
})

describe('32 — what the work was worth', () => {
  it('its price without the VAT in it', () => {
    expect(workValue(500_000, 1000)).toBe(454_545)
    expect(workValue(500_000, 0)).toBe(500_000)
  })
})

describe('25 — invoice totals are derived from the lines', () => {
  it('E8 — subtotal, discount, VAT and total', () => {
    expect(
      invoiceTotals([
        { lineTotalVnd: 3_500_000, discountVnd: 0, vatVnd: 318_182, vatIncluded: true },
        { lineTotalVnd: 200_000, discountVnd: 20_000, vatVnd: 16_364, vatIncluded: true },
      ]),
    ).toEqual({ subtotalVnd: 3_700_000, discountVnd: 20_000, vatVnd: 334_546, totalVnd: 3_680_000 })
  })

  it('E8 — VAT is added on an old invoice', () => {
    expect(invoiceTotals([{ lineTotalVnd: 3_500_000, discountVnd: 0, vatVnd: 350_000, vatIncluded: false }]))
      .toEqual({ subtotalVnd: 3_500_000, discountVnd: 0, vatVnd: 350_000, totalVnd: 3_850_000 })
  })

  it('E9 — an empty draft adds up to nothing', () => {
    expect(invoiceTotals([])).toEqual({ subtotalVnd: 0, discountVnd: 0, vatVnd: 0, totalVnd: 0 })
  })
})

describe('a credit reverses what a line charged', () => {
  it('its net at quantity 1, negated, with the VAT negated too', () => {
    // The root canal issued with the approved 10%: 3,500,000 less 350,000.
    const credit = creditOf(3_500_000, 350_000, 1000, true)
    expect(credit).toEqual({ unitPriceVnd: 3_150_000, lineTotalVnd: -3_150_000, discountVnd: 0, vatVnd: -286_364, vatIncluded: true })
    expect(lineCharge(credit)).toBe(-3_150_000)
  })

  it('and gives back the VAT that was on top of an old line', () => {
    expect(lineCharge(creditOf(3_500_000, 350_000, 1000, false))).toBe(-3_465_000)
  })

  it('VAT that rounded up on the charge rounds the same way on the credit', () => {
    // 10% of 12,345 is 1,234.5: the charge took 1,235, so the credit gives back 1,235.
    expect(lineVat(12_345, 0, 1000, false)).toBe(1_235)
    expect(creditOf(12_345, 0, 1000, false).vatVnd).toBe(-1_235)
    // A price of 12,345 holds 1,122.27 of VAT, and one of 500,000 holds 45,454.5…
    expect(creditOf(500_000, 0, 1000, true).vatVnd).toBe(-lineVat(500_000, 0, 1000, true))
  })
})
