import { describe, expect, it } from 'vitest'

import {
  creditOf,
  invoiceTotals,
  isBillableProcedure,
  isBillableSession,
  isFreeRework,
  lineVat,
  sessionCharge,
  spreadOverSessions,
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
  it('E7 — 10% on the line after its discount, not on the gross', () => {
    expect(lineVat(3_000_000, 300_000, 1000)).toBe(270_000)
  })
})

describe('25 — invoice totals are derived from the lines', () => {
  it('E8 — subtotal, discount, VAT and total', () => {
    expect(
      invoiceTotals([
        { lineTotalVnd: 3_500_000, discountVnd: 0, vatVnd: 350_000 },
        { lineTotalVnd: 200_000, discountVnd: 0, vatVnd: 20_000 },
      ]),
    ).toEqual({ subtotalVnd: 3_700_000, discountVnd: 0, vatVnd: 370_000, totalVnd: 4_070_000 })
  })

  it('E9 — an empty draft adds up to nothing', () => {
    expect(invoiceTotals([])).toEqual({ subtotalVnd: 0, discountVnd: 0, vatVnd: 0, totalVnd: 0 })
  })
})

describe('a credit reverses what a line charged', () => {
  it('its net at quantity 1, negated, with the VAT negated too', () => {
    // The root canal issued with the approved 10%: 3,500,000 less 350,000, VAT 315,000.
    expect(creditOf(3_500_000, 350_000, 1000)).toEqual({ unitPriceVnd: 3_150_000, lineTotalVnd: -3_150_000, vatVnd: -315_000 })
  })

  it('VAT that rounded up on the charge rounds the same way on the credit', () => {
    // 10% of 12,345 is 1,234.5: the charge took 1,235, so the credit gives back 1,235.
    expect(lineVat(12_345, 0, 1000)).toBe(1_235)
    expect(creditOf(12_345, 0, 1000).vatVnd).toBe(-1_235)
  })
})
