/**
 * The coverage gate for booking-request codes (`conventions.md` §8): rules 88,
 * 89 and 135–139 each carried exactly once, in English and Vietnamese; and
 * one negative test per module-10 constraint (checklist step P1).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'

const CODES: Record<string, number> = {
  BOOKING_REQUEST_ALREADY_HANDLED: 88,
  BOOKING_REQUEST_BOOKED_TOGETHER: 89,
  WAITLIST_NOT_APPOINTMENT: 135,
  WAITLIST_NO_CAPACITY_HOLD: 136,
  WAITLIST_NOTIFY_STAFF: 137,
  WAITLIST_NO_PAYMENT: 138,
  WAITLIST_DUPLICATE: 139,
}

describe('booking-request catalogue coverage', () => {
  it.each(Object.entries(CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries rules 88, 89 and 135–139 once each, and no other code claims one', () => {
    const claimed = Object.values(CATALOGUE)
      .flatMap((e) => (e.rule !== null && (e.rule === 88 || e.rule === 89 || (e.rule >= 135 && e.rule <= 139)) ? [e.rule] : []))
      .sort((a, b) => a - b)
    expect(claimed).toEqual(Object.values(CODES).sort((a, b) => a - b))
  })
})

describe('module 10 constraints, one refusal each', () => {
  let db: TestDatabase
  afterEach(() => db.close())
  const change = (sql: string) => () => db.sqlite.prepare(sql).run()

  it.each([
    ["UPDATE booking_request SET status = 'Booked', handled_by = 'u-rec01', handled_at = '2026-09-04 10:00:00' WHERE id = 'breq-01'", 'ck_breq_booked_has_appointment'],
    ["UPDATE booking_request SET status = 'Declined', handled_by = 'u-rec01', handled_at = '2026-09-04 10:00:00' WHERE id = 'breq-01'", 'ck_breq_declined_has_reason'],
    ["UPDATE booking_request SET handled_by = 'u-rec01' WHERE id = 'breq-01'", 'ck_breq_handled_together'],
  ])('%s → %s', (sql, constraint) => {
    db = createTestDatabase()
    expect(change(sql)).toThrow(constraint)
  })
})
