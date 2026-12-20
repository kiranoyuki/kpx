/**
 * The coverage gate for notification codes (`conventions.md` §8): rules
 * 73–87 each carried exactly once, in English and Vietnamese — one code per
 * target type for 75–78 and 80–87. 73 and 79 are kept by structure, proved
 * in `notifications.test.ts`.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const NOTIFICATION_CODES: Record<string, number> = {
  NOTIF_CONTENT_IMMUTABLE: 73,
  NOTIF_TO_DEPARTED: 74,
  NOTIF_APPOINTMENT_OTHER_PATIENT: 75,
  NOTIF_INVOICE_OTHER_PATIENT: 76,
  NOTIF_PLAN_OTHER_PATIENT: 77,
  NOTIF_PROCEDURE_OTHER_PATIENT: 78,
  NOTIF_READ_ONE_WAY: 79,
  NOTIF_TARGET_MISSING_APPOINTMENT: 80,
  NOTIF_TARGET_MISSING_PLAN: 81,
  NOTIF_TARGET_MISSING_PROCEDURE: 82,
  NOTIF_TARGET_MISSING_INVOICE: 83,
  NOTIF_TARGET_MISSING_FAILURE: 84,
  NOTIF_TARGET_MISSING_INVENTORY_ITEM: 85,
  NOTIF_TARGET_MISSING_EQUIPMENT: 86,
  NOTIF_TARGET_MISSING_PAYROLL_RECORD: 87,
}

describe('notification catalogue coverage', () => {
  it.each(Object.entries(NOTIFICATION_CODES))('%s is catalogued under rule %i, in both languages', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect([entry.rule, entry.en.trim() !== '', entry.vi.trim() !== '']).toEqual([rule, true, true])
  })

  it('carries each rule 73–87 once, and no other code claims one', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 73 && entry.rule <= 87 ? [entry.rule] : []))
      .sort((a, b) => a - b)
    expect(inRange).toEqual(Object.values(NOTIFICATION_CODES).sort((a, b) => a - b))
  })
})
