/** The coverage gate for commission-entry codes (`conventions.md` §8): rules 53–65, once each, in both languages. */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const CODES: Record<string, number> = {
  CE_AMOUNT_NOT_PER_RULE: 53,
  CE_RULE_NOT_YET_IN_FORCE: 54,
  CE_BASE_NOT_SESSION_VALUE: 55,
  CE_NOT_APPLICABLE_RULE: 56,
  CE_FACTS_IMMUTABLE: 57,
  CE_MUST_HAVE_WORKED: 58,
  CE_MUST_HAVE_WORKED_COMPLETED: 59,
  CE_MUST_HAVE_WORKED_NO_FREE_REWORK: 60,
  CE_NOT_OWN_TREATMENT: 61,
  CE_SETTLES_INTO_OWN_RECORD: 62,
  CE_SETTLES_WITHIN_PERIOD: 63,
  CE_SETTLES_INTO_OWN_RECORD_ON_UPDATE: 64,
  CE_SETTLES_WITHIN_PERIOD_ON_UPDATE: 65,
  PAYROLL_NO_OVERLAP: 71,
}

describe('commission catalogue coverage', () => {
  it.each(Object.entries(CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries rules 53–65 and 71 once each, and no other code claims one', () => {
    const claimed = Object.values(CATALOGUE).flatMap((e) => (e.rule !== null && ((e.rule >= 53 && e.rule <= 65) || e.rule === 71) ? [e.rule] : [])).sort((a, b) => a - b)
    expect(claimed).toEqual([53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 71])
  })
})
