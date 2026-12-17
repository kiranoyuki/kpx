/**
 * The coverage gate for the clinical record's codes (`conventions.md` §8):
 * every code the landed rules name exists in `CATALOGUE` with non-empty
 * English and its rule number, and no other code claims a rule in the
 * clinical range (15–20). Rule 15 is enforced by route absence
 * (`clinical.api.test.ts`); its code names the rule, the same way S3's 134 and
 * S4's 11/12 do.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const CLINICAL_CODES: Record<string, number> = {
  FINDING_APPEND_ONLY_NO_DELETE: 15,
  FINDING_SURFACES_INVALID: 16,
  FINDING_OTHER_PATIENT: 17,
  FINDING_OTHER_TOOTH: 18,
  PROC_TOOTH_SURFACES_INVALID: 19,
  SESSION_NEEDS_ACCEPTED: 20,
}

const NON_RULE_CODES = [
  'FINDING_ENTERED_IN_ERROR',
  'WHOLE_TOOTH_CONDITION_HAS_SURFACES',
  'SESSION_NOT_OPEN',
  'SESSION_ALREADY_OPEN',
  'PROC_TOOTH_PROCEDURE_CLOSED',
  'PROC_TOOTH_PLAN_CLOSED',
  'PROC_TOOTH_WORK_STARTED',
]

describe('clinical catalogue coverage', () => {
  it.each(Object.entries(CLINICAL_CODES))('%s is catalogued under rule %i', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
  })

  it('carries each landed clinical rule exactly once, and no other in 15-20', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 15 && entry.rule <= 20 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual(Object.values(CLINICAL_CODES).sort((a, b) => a - b))
  })

  it.each(NON_RULE_CODES)('the non-rule refusal %s is catalogued', (code) => {
    expect(isCatalogued(code)).toBe(true)
  })
})
