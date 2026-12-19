/**
 * The coverage gate for visit operations' codes (`conventions.md` §8): every
 * code the module can emit exists in `CATALOGUE` with English, Vietnamese and
 * its rule number. It counts entries; it never asserts wording.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const VISIT_CODES = {
  VISIT_APPOINTMENT_OTHER_PERSON: 90,
  VISIT_APPOINTMENT_NOT_ATTENDABLE: 91,
  VISIT_ALREADY_OPEN: null,
  VISIT_APPOINTMENT_ALREADY_USED: null,
  VISIT_NOT_OPEN: null,
  VISIT_WAIT_ALREADY_RESOLVED: null,
  READINESS_CHAIR_MISMATCH: 97,
  READINESS_APPOINTMENT_CLOSED: 98,
  READINESS_OWNER_NOT_ACTIVE: 99,
} as const

describe('visit operations catalogue coverage', () => {
  it.each(Object.entries(VISIT_CODES))('%s is catalogued under rule %s', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof VISIT_CODES]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
    expect(entry.vi.trim()).not.toBe('')
  })

  it('carries exactly the visit rules landed so far in 90-104', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 90 && entry.rule <= 104 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual([90, 91, 97, 98, 99])
  })
})
