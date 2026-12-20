/** The coverage gate for attendance codes (`conventions.md` §8): rules 48–52, once each, in both languages. */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const CODES: Record<string, number> = {
  ATT_HOURLY_ONLY: 48,
  ATT_LOCKED_ONCE_SETTLED: 49,
  ATT_MINUTES_MATCH: 50,
  ATT_MINUTES_MATCH_ON_CORRECTION: 51,
  ATT_NO_OVERLAP: 52,
}

describe('attendance catalogue coverage', () => {
  it.each(Object.entries(CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries rules 48–52 once each, and no other code claims one', () => {
    const claimed = Object.values(CATALOGUE).flatMap((e) => (e.rule !== null && e.rule >= 48 && e.rule <= 52 ? [e.rule] : [])).sort((a, b) => a - b)
    expect(claimed).toEqual([48, 49, 50, 51, 52])
  })
})
