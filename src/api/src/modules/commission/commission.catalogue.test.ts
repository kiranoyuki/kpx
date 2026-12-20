/** The coverage gate for commission-entry codes (`conventions.md` §8): rules 53–61, once each, in both languages. */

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
}

describe('commission catalogue coverage', () => {
  it.each(Object.entries(CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries rules 53–61 once each, and no other code claims one', () => {
    const claimed = Object.values(CATALOGUE).flatMap((e) => (e.rule !== null && e.rule >= 53 && e.rule <= 61 ? [e.rule] : [])).sort((a, b) => a - b)
    expect(claimed).toEqual([53, 54, 55, 56, 57, 58, 59, 60, 61])
  })
})
