/**
 * The coverage gate for billing's codes (`conventions.md` §8): every code the
 * landed rules name exists in `CATALOGUE` with non-empty English and its rule
 * number, and no other code claims a rule in the billing range (21–34).
 * Rules 25, 29, 31, 32 and 33 are derived values with no refusal, so they have no code.
 */

import { describe, expect, it } from 'vitest'

import { CATALOGUE, isCatalogued } from '../../shared/errors/catalogue.js'

const BILLING_CODES: Record<string, number> = {
  INVOICE_NO_LINES: 21,
  DISCOUNT_MISMATCH: 22,
  PROMOTION_NOT_REDEEMABLE: 23,
  DISCOUNT_NEEDS_SOURCE: 24,
  LINE_SESSION_NOT_COMPLETED: 26,
  LINE_PROCEDURE_NOT_BILLABLE: 27,
  LINE_FREE_REWORK: 28,
  LINE_IMMUTABLE_ONCE_ISSUED: 30,
  REFUND_NEEDS_CREDIT: 34,
}

const NON_RULE_CODES = [
  'INVOICE_DRAFT_EXISTS',
  'INVOICE_NOT_DRAFT',
  'LINE_OTHER_PLAN',
  'LINE_ALREADY_BILLED',
  'LINE_PRICE_NOT_SET',
  'LINE_QUANTITY_UNKNOWN',
  'LINE_SESSION_BEYOND_PLAN',
  'PROMOTION_NOT_FOUND',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_REUSED',
  'INVOICE_NOT_PAYABLE',
  'PAYMENT_EXCEEDS_BALANCE',
  'BILL_TOTAL_CHANGED',
  'INVOICE_NOT_ISSUED',
  'LINE_NOT_CREDITABLE',
  'LINE_ALREADY_CREDITED',
  'REFUND_EXCEEDS_OWED',
]

describe('billing catalogue coverage', () => {
  it.each(Object.entries(BILLING_CODES))('%s is catalogued under rule %i', (code, rule) => {
    expect(isCatalogued(code)).toBe(true)
    const entry = CATALOGUE[code as keyof typeof CATALOGUE]
    expect(entry.rule).toBe(rule)
    expect(entry.en.trim()).not.toBe('')
  })

  it('carries each landed billing rule exactly once, and no other in 21-34', () => {
    const inRange = Object.values(CATALOGUE)
      .flatMap((entry) => (entry.rule !== null && entry.rule >= 21 && entry.rule <= 34 ? [entry.rule] : []))
      .sort((a, b) => a - b)

    expect(inRange).toEqual(Object.values(BILLING_CODES).sort((a, b) => a - b))
  })

  it.each(NON_RULE_CODES)('the non-rule refusal %s is catalogued', (code) => {
    expect(isCatalogued(code)).toBe(true)
  })
})
