import { describe, expect, it } from 'vitest'

import { balanceDue, owedToPatient, paidSoFar, settledStatus } from './settlement.js'

const paid = (receivedVnd: number, refundedVnd = 0, depositAppliedVnd = 0) => ({ receivedVnd, refundedVnd, depositAppliedVnd })

describe('what has been paid and what is owed', () => {
  it('money received, less refunds, plus deposits applied', () => {
    // inv-05 in the seed: 1,000,000 cash and a 500,000 deposit against 2,160,000.
    expect(paidSoFar(paid(1_000_000, 0, 500_000))).toBe(1_500_000)
    expect(balanceDue(2_160_000, paid(1_000_000, 0, 500_000))).toBe(660_000)
  })

  it('a refund puts the amount back on the balance', () => {
    expect(balanceDue(1_400_000, paid(1_400_000, 1_200_000))).toBe(1_200_000)
  })
})

describe('33 — the status follows from what has been paid', () => {
  it('nothing paid: Issued', () => {
    expect(settledStatus(3_465_000, paid(0))).toBe('Issued')
  })

  it('some paid: PartiallyPaid', () => {
    expect(settledStatus(3_465_000, paid(1_000_000))).toBe('PartiallyPaid')
  })

  it('all paid, with or without a deposit: Paid', () => {
    expect(settledStatus(3_465_000, paid(3_465_000))).toBe('Paid')
    expect(settledStatus(2_160_000, paid(1_660_000, 0, 500_000))).toBe('Paid')
  })

  it('a refund after paying in full: PartiallyPaid again', () => {
    expect(settledStatus(1_400_000, paid(1_400_000, 1_200_000))).toBe('PartiallyPaid')
  })
})

describe('what the patient is owed back', () => {
  it('what they paid beyond the total, once a credit lowered it', () => {
    expect(owedToPatient(0, paid(3_465_000))).toBe(3_465_000)
    expect(owedToPatient(3_465_000, paid(1_000_000))).toBe(0)
  })
})
