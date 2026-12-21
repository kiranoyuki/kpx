/** The coverage gate for commission-entry codes (`conventions.md` §8): rules 43–47 and 53–72, once each, in both languages. */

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
  ADJ_LOCKED_ONCE_SETTLED: 43,
  ADJ_SETTLES_INTO_OWN_RECORD: 44,
  ADJ_SETTLES_NOT_BEFORE_RAISED: 45,
  ADJ_SETTLES_INTO_OWN_RECORD_ON_UPDATE: 46,
  ADJ_SETTLES_NOT_BEFORE_RAISED_ON_UPDATE: 47,
  PAYROLL_LOCKED_ONCE_APPROVED: 70,
  PAYROLL_BASE_PAY_MISMATCH: 66,
  PAYROLL_HOURS_MISMATCH: 67,
  PAYROLL_COMMISSION_MISMATCH: 68,
  PAYROLL_ADJUSTMENTS_MISMATCH: 69,
  RPL_NOT_A_RECEPTIONIST: 72,
}

describe('commission catalogue coverage', () => {
  it.each(Object.entries(CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries the payroll rules 43–47 and 53–72 once each, and no other code claims one', () => {
    const ours = (r: number) => (r >= 43 && r <= 47) || (r >= 53 && r <= 72)
    const claimed = Object.values(CATALOGUE).flatMap((e) => (e.rule !== null && ours(e.rule) ? [e.rule] : [])).sort((a, b) => a - b)
    expect(claimed).toEqual([43, 44, 45, 46, 47, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72])
  })
})
