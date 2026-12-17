/**
 * The coverage gate for scheduling's codes (`conventions.md` §8): every code
 * rules 1, 2, 3, 4, 5, 6, 131, 132, 133 and 134 can emit exists in `CATALOGUE` with non-empty English
 * and its rule number. It counts entries; it never asserts wording.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const SCHEDULING_CODES = {
  CHAIR_NOT_AVAILABLE: 1,
  CHAIR_DOUBLE_BOOKED: 2,
  CHAIR_DOUBLE_BOOKED_ON_RESCHEDULE: 3,
  DOCTOR_NOT_BOOKABLE: 4,
  ASSISTANT_NOT_BOOKABLE: 5,
  DOCTOR_DOUBLE_BOOKED: 6,
  APPOINTMENT_CHAIR_NOT_RELEASED: 131,
  APPOINTMENT_CHANGE_STALE: 132,
  APPOINTMENT_CLOSED_VISIT_OPEN: 133,
  APPOINTMENT_CHANGE_APPEND_ONLY: 134,
} as const

describe('scheduling catalogue coverage', () => {
  it.each(Object.entries(SCHEDULING_CODES))('%s is catalogued under rule %i', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof SCHEDULING_CODES]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
  })

  it('carries exactly rules 1, 2, 3, 4, 5 and 6 in the scheduling range', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 1 && entry.rule <= 6 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('carries exactly rules 131, 132, 133 and 134 in the appointment-change range', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 131 && entry.rule <= 134 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual([131, 132, 133, 134])
    expect(isCatalogued('APPOINTMENT_CAPACITY_NOT_CHECKED')).toBe(true)
  })
})
