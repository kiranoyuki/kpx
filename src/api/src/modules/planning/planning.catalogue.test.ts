/**
 * The coverage gate for planning's codes (`conventions.md` §8): every code
 * rules 8–14 name exists in `CATALOGUE` with non-empty English and its rule
 * number. Rule 7 is a derived value with nothing to refuse, so it has no code.
 * Rules 11/12 are enforced by route absence (`planning.api.test.ts`); their
 * codes name the rule, the same way S3's rule 134 does.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const PLANNING_CODES = {
  DECISION_FROM_STATUS_MISMATCH: 8,
  DECISION_BEFORE_PREVIOUS: 9,
  DECISION_ILLEGAL_TRANSITION: 10,
  DECISION_APPEND_ONLY_NO_DELETE: 11,
  DECISION_APPEND_ONLY_NO_UPDATE: 12,
  PROC_MATERIAL_REQUIRED: 13,
  PROC_MATERIAL_WRONG_CATEGORY: 14,
} as const

describe('planning catalogue coverage', () => {
  it.each(Object.entries(PLANNING_CODES))('%s is catalogued under rule %i', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof PLANNING_CODES]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
  })

  it('carries exactly rules 8-14 in the planning range (7 is derived)', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 7 && entry.rule <= 14 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual([8, 9, 10, 11, 12, 13, 14])
  })

  it.each(['PLAN_ILLEGAL_TRANSITION', 'PLAN_CLOSED', 'PLAN_NOT_STARTED', 'PLAN_HAS_OPEN_WORK', 'PLAN_REASON_REQUIRED', 'BOOKING_NEEDS_ACCEPTED', 'DISCOUNT_ALREADY_EXPIRED'] as const)(
    '%s (the plan chain, 2026-12-22) is worded in both languages', (code) => {
      expect(isCatalogued(code)).toBe(true)
      expect([CATALOGUE[code].en.trim(), CATALOGUE[code].vi.trim()]).not.toContain('')
    },
  )

  it('the reason refusal reuses the schema constraint code', () => {
    expect(isCatalogued('DECISION_NEEDS_REASON')).toBe(true)
  })
})
