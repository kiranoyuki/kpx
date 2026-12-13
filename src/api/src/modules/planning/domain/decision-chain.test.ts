/**
 * Rules 8–10 as pure predicates: no database, no clock.
 */

import { describe, expect, it } from 'vitest'

import {
  canonicalStamp,
  chainHead,
  isEarlier,
  isLegalTransition,
  needsReason,
  PROCEDURE_STATUSES,
  type ProcedureStatus,
} from './decision-chain.js'

/** The trigger's table, written out as the pairs it allows. */
const ALLOWED: ReadonlyArray<[ProcedureStatus | null, ProcedureStatus]> = [
  [null, 'Proposed'],
  ['Proposed', 'Accepted'],
  ['Proposed', 'Declined'],
  ['Proposed', 'Skipped'],
  ['Declined', 'Proposed'],
  ['Accepted', 'Scheduled'],
  ['Accepted', 'Skipped'],
  ['Scheduled', 'InProgress'],
  ['Scheduled', 'Accepted'],
  ['Scheduled', 'Skipped'],
  ['InProgress', 'Completed'],
  ['InProgress', 'Skipped'],
]

describe('10 — legal transitions', () => {
  const froms: Array<ProcedureStatus | null> = [null, ...PROCEDURE_STATUSES]

  it.each(froms.flatMap((from) => PROCEDURE_STATUSES.map((to) => [from, to] as const)))(
    '%s → %s',
    (from, to) => {
      const expected = ALLOWED.some(([f, t]) => f === from && t === to)
      expect(isLegalTransition(from, to)).toBe(expected)
    },
  )

  it('refuses Proposed → Completed: it skips consent', () => {
    expect(isLegalTransition('Proposed', 'Completed')).toBe(false)
  })

  it('treats Completed and Skipped as terminal', () => {
    for (const to of PROCEDURE_STATUSES) {
      expect(isLegalTransition('Completed', to)).toBe(false)
      expect(isLegalTransition('Skipped', to)).toBe(false)
    }
  })
})

describe('8 — the chain head', () => {
  it('is null before the first decision, whatever the status column says', () => {
    expect(chainHead('Proposed', false)).toBeNull()
  })

  it('is the cached status once the log has a head', () => {
    expect(chainHead('Accepted', true)).toBe('Accepted')
  })
})

describe('9 — decisions move forward in time', () => {
  it('compares the seed spelling and an ISO instant on the same day correctly', () => {
    // Raw strings would say ' ' < 'T', i.e. the 09:00 seed row is earlier
    // than an 08:00 ISO instant. Canonicalised, 08:00 is earlier.
    expect(isEarlier('2026-08-28T08:00:00.000Z', '2026-08-28 09:00:00')).toBe(true)
    expect(isEarlier('2026-08-28T10:00:00.000Z', '2026-08-28 09:00:00')).toBe(false)
  })

  it('allows the same instant (equal is not earlier)', () => {
    expect(isEarlier('2026-08-28T09:00:00.000Z', '2026-08-28 09:00:00')).toBe(false)
  })

  it('canonicalises both spellings to one', () => {
    expect(canonicalStamp('2026-08-28 09:00:00')).toBe('2026-08-28T09:00:00.000Z')
    expect(canonicalStamp('2026-08-28T09:00:00Z')).toBe('2026-08-28T09:00:00.000Z')
    expect(canonicalStamp('2026-08-28T09:00:00.5Z')).toBe('2026-08-28T09:00:00.500Z')
  })

  it('refuses something that is not a timestamp', () => {
    expect(() => canonicalStamp('yesterday')).toThrow(RangeError)
  })
})

describe('reason required (ck_decision_reason_required)', () => {
  it.each(PROCEDURE_STATUSES)('%s', (to) => {
    expect(needsReason(to)).toBe(to === 'Declined' || to === 'Skipped')
  })
})
