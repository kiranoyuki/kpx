/**
 * The coverage gate for inventory's codes (`conventions.md` §8): rules 35–42
 * each have exactly one catalogued code, in English and Vietnamese. 35 and
 * 42 are kept by structure — one batch writer that opens batches empty, and
 * no code that updates a movement — proved in `inventory.test.ts` and
 * `consume.test.ts`. 36 is a derived value (no refusal) and has no code.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const INVENTORY_CODES: Record<string, number> = {
  BATCH_STARTS_EMPTY: 35,
  LOG_BATCH_WRONG_ITEM: 37,
  LOG_QUANTITY_CHAIN: 38,
  FEFO_OLDER_LOT_OPEN: 39,
  LOT_EXPIRED: 40,
  PROCEDURE_NOT_STARTED: 41,
  LOG_PROCEDURE_LINK_FIXED: 42,
}

const NON_RULE_CODES = ['STOCK_INSUFFICIENT', 'BATCH_LOT_DUPLICATE', 'ITEM_NAME_TAKEN', 'NO_USABLE_LOT', 'LOT_NOT_EXPIRED', 'LOT_EMPTY', 'BATCH_ALREADY_EXPIRED']

describe('inventory catalogue coverage', () => {
  it.each(Object.entries(INVENTORY_CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries each inventory rule once, and no other code claims 35–42', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 35 && entry.rule <= 42 ? [entry.rule] : []))
      .sort((a, b) => a - b)
    expect(inRange).toEqual(Object.values(INVENTORY_CODES).sort((a, b) => a - b))
  })

  it.each(NON_RULE_CODES)('%s is catalogued with no rule number', (code) => {
    expect(isCatalogued(code)).toBe(true)
    expect(CATALOGUE[code as keyof typeof CATALOGUE].rule).toBeNull()
  })
})
