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
  VISIT_CHAIR_NOT_READY: 92,
  VISIT_TO_CHAIR_NOT_ACCEPTED: 93,
  VISIT_NEW_ISSUE_NOT_ASSESSED: 94,
  VISIT_NOT_WAITING: null,
  VISIT_CLOSE_BLOCKED: 95,
  VISIT_CLOSE_BALANCE: 96,
  VISIT_NOT_IN_CHAIR: null,
  VISIT_NOT_AT_CHECKOUT: null,
  ASSESSOR_NOT_DOCTOR: null,
  READINESS_CHAIR_MISMATCH: 97,
  READINESS_APPOINTMENT_CLOSED: 98,
  READINESS_OWNER_NOT_ACTIVE: 99,
  HANDOVER_ROLE_MISMATCH: 100,
  HANDOVER_DECLINED_FINAL: 101,
  HANDOVER_NOT_ADDRESSEE: null,
  HANDOVER_SELF_ACCEPT: null,
  HANDOVER_NOT_PENDING: null,
  HANDOVER_ALREADY_PENDING: null,
  STAFF_CHANGE_ROLE_MISMATCH: 102,
  STAFF_CHANGE_INCOMING_NOT_BOOKABLE: 103,
  STAFF_CHANGE_VISIT_CLOSED: 104,
  STAFF_CHANGE_SAME_PERSON: null,
  STAFF_CHANGE_ALREADY_PENDING: null,
  STAFF_CHANGE_NOT_INCOMING: null,
  STAFF_CHANGE_NOT_PENDING: null,
  CHOICE_PROCEDURE_OTHER_PATIENT: 105,
  CHOICE_TASK_OTHER_PATIENT: 106,
  CHOICE_VISIT_CLOSED: 107,
  CHOICE_FUTURE_WORK_BILLED_TODAY: 108,
  CHOICE_FIELD_NOT_ALLOWED: null,
  DEPOSIT_ALLOCATION_EXCEEDS_BALANCE: 109,
  DEPOSIT_REFUND_EXCEEDS_BALANCE: 110,
  DEPOSIT_LINE_OTHER_PATIENT: 111,
  DEPOSIT_PLAN_OTHER_PATIENT: 112,
  DEPOSIT_REFUND_NOT_ORIGINAL: 113,
  DEPOSIT_ALLOCATION_EXCEEDS_LINE: 114,
  PAYMENT_ALLOCATION_EXCEEDS_PAYMENT: 115,
  PAYMENT_ALLOCATION_EXCEEDS_LINE: 116,
  PAYMENT_LINE_OTHER_INVOICE: 117,
  REFUND_NOT_ALLOCATABLE: 118,
  PAYMENT_VISIT_MISMATCH: 119,
  PAYMENT_TIMING_MISMATCH: 120,
  PAYMENT_TIMING_REQUIRED: 121,
  FOLLOW_UP_TASK_CLOSED: 122,
  FOLLOW_UP_NEXT_ATTEMPT_PENDING: 123,
  FOLLOW_UP_PATIENT_MISMATCH: 124,
  FOLLOW_UP_OWNER_NOT_ACTIVE: 125,
  FOLLOW_UP_CONSIDERING_NO_CHOICE: 126,
  FOLLOW_UP_NEXT_ATTEMPT_PAST: null,
  FOLLOW_UP_ALREADY_IN_PROGRESS: null,
} as const

describe('visit operations catalogue coverage', () => {
  it.each(Object.entries(VISIT_CODES))('%s is catalogued under rule %s', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof VISIT_CODES]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
    expect(entry.vi.trim()).not.toBe('')
  })

  it('carries exactly the visit rules landed in 90-126', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 90 && entry.rule <= 126 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual([90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126])
  })
})
