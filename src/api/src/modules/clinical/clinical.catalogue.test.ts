/**
 * The coverage gate for the clinical record's codes (`conventions.md` §8):
 * every code the landed rules name exists in `CATALOGUE` with non-empty
 * English and its rule number, and no other code claims a rule in the
 * clinical range (15–20). Rule 15 is enforced by route absence
 * (`clinical.api.test.ts`); its code names the rule, the same way S3's 134 and
 * S4's 11/12 do.
 *
 * The audit trail (127–130, slice S13) is gated the same way. 127 and 129 are
 * kept by structure — every write path logs, no route edits the trail — and
 * their codes name the rules `clinical-trail.api.test.ts` proves.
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

const TRAIL_CODES: Record<string, number> = {
  CLINICAL_ENTRY_LOG_REQUIRED: 127,
  CLINICAL_LOG_ENTITY_OTHER_PATIENT: 128,
  CLINICAL_LOG_APPEND_ONLY: 129,
  CLINICAL_PERFORMER_IMMUTABLE: 130,
}

const NON_RULE_CODES = [
  'CLINICAL_CORRECTION_NEEDS_REASON',
  'CLINICAL_CORRECTION_EMPTY',
  'SESSION_NOT_COMPLETED',
  'FINDING_ENTERED_IN_ERROR',
  'FINDING_NOT_CURRENT',
  'FINDING_ALREADY_ON_TOOTH',
  'FINDING_UNCHANGED',
  'PICTURE_NOT_A_PICTURE',
  'PICTURE_TOO_LARGE',
  'PICTURE_TAKEN_LATER',
  'PICTURE_NOT_CURRENT',
  'PICTURE_UNCHANGED',
  'PROC_TOOTH_UP_TO_DATE',
  'WHOLE_TOOTH_CONDITION_HAS_SURFACES',
  'DECAY_LEVEL_NOT_DECAY',
  'SESSION_NOT_OPEN',
  'SESSION_ALREADY_OPEN',
  'SESSION_ALREADY_RECORDED',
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

  it.each(Object.entries(TRAIL_CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
    expect(entry.vi.trim()).not.toBe('')
  })

  it('carries each trail rule exactly once, and no other in 127-130', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 127 && entry.rule <= 130 ? [entry.rule] : []))
      .sort((a, b) => a - b)
    expect(inRange).toEqual([127, 128, 129, 130])
  })

  it.each(NON_RULE_CODES)('the non-rule refusal %s is catalogued', (code) => {
    expect(isCatalogued(code)).toBe(true)
  })
})
