/** Rule 108's decision on its own (slice S9). */

import { describe, expect, it } from 'vitest'

import { toLocalDate } from '../../../shared/time.js'
import { deferredToday } from './deferred-work.js'

const TODAY = toLocalDate('2026-09-04')

describe('deferredToday', () => {
  it.each([
    ['deferred today', [{ choice: 'AnotherDay', decidedAt: '2026-09-04T03:00:00.000Z' }], true],
    ['deferred today in the stored wall-clock shape', [{ choice: 'AnotherDay', decidedAt: '2026-09-04 03:00:00' }], true],
    ['deferred, then added after all', [
      { choice: 'AnotherDay', decidedAt: '2026-09-04T03:00:00.000Z' },
      { choice: 'AddNow', decidedAt: '2026-09-04T03:20:00.000Z' },
    ], false],
    ['added, then deferred', [
      { choice: 'AnotherDay', decidedAt: '2026-09-04T03:20:00.000Z' },
      { choice: 'AddNow', decidedAt: '2026-09-04T03:00:00.000Z' },
    ], true],
    ['deferred on an earlier day', [{ choice: 'AnotherDay', decidedAt: '2026-08-25T02:45:00.000Z' }], false],
    // 23:30 clinic time on the 3rd is 16:30 UTC — yesterday in the clinic.
    ['deferred late yesterday, clinic time', [{ choice: 'AnotherDay', decidedAt: '2026-09-03T16:30:00.000Z' }], false],
    ['no decision', [], false],
  ] as const)('%s → %s', (_name, choices, deferred) => {
    expect(deferredToday(choices, TODAY)).toBe(deferred)
  })
})
