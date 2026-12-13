/**
 * The coverage gate for the clinical record's codes (`conventions.md` §8):
 * every code rules 15–20 name exists in `CATALOGUE` with non-empty English and
 * its rule number. Rule 15 is enforced by route absence (`clinical.api.test.ts`);
 * its code names the rule, the same way S3's 134 and S4's 11/12 do.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const CLINICAL_CODES = {
  FINDING_APPEND_ONLY_NO_DELETE: 15,
  FINDING_SURFACES_INVALID: 16,
  FINDING_OTHER_PATIENT: 17,
  FINDING_OTHER_TOOTH: 18,
  PROC_TOOTH_SURFACES_INVALID: 19,
  SESSION_NEEDS_ACCEPTED: 20,
} as const

describe('clinical catalogue coverage', () => {
  it.each(Object.entries(CLINICAL_CODES))('%s is catalogued under rule %i', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CLINICAL_CODES]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
  })

  it('carries exactly rules 15-20 in the clinical range, once each', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 15 && entry.rule <= 20 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual([15, 16, 17, 18, 19, 20])
  })

  it.each(['FINDING_ENTERED_IN_ERROR', 'SESSION_NOT_OPEN', 'SESSION_ALREADY_OPEN', 'WHOLE_TOOTH_CONDITION_HAS_SURFACES'])(
    'the non-rule refusal %s is catalogued',
    (code) => {
      expect(isCatalogued(code)).toBe(true)
    },
  )
})
