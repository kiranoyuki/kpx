/**
 * Wait tickets on their own (slice S7.3): no HTTP, a fresh seeded database.
 * Codes only (`conventions.md` §8).
 *
 * Seed facts relied on (`1209`): `v-08` (Lý Văn Hùng, walk-in) waits on the
 * lab, `vw-07`, owned by Phạm Thu Hà and expected at 10:40 clinic time — the
 * golden scenario. `vw-01` is long resolved. `v-01` is Closed. `u-pat01` is a
 * patient with no staff portal; `u-ast01` is the assistant.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { addVisitWait, type AddVisitWaitInput } from './add-visit-wait.js'
import { getQueue } from './get-queue.js'
import { getVisitOptions } from './get-visit-options.js'
import { resolveVisitWait } from './resolve-visit-wait.js'

const open: TestDatabase[] = []
const clock = FixedClock(TEST_NOW)

function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

const CHAIR_WAIT: AddVisitWaitInput = {
  visitId: 'v-06', reason: 'ChairNotReady', detail: 'Chair 3 being turned over',
  ownerId: 'u-ast01', expectedTime: toLocalTime('17:40'), blocksChair: true,
}

const add = (db: TestDatabase, input: Partial<AddVisitWaitInput> = {}) =>
  addVisitWait({ input: { ...CHAIR_WAIT, ...input }, tx: db.tx, clock, ids: SeqIds('vw-new') })

const resolve = (db: TestDatabase, waitId: string, note = 'Lab item back and checked') =>
  resolveVisitWait({ input: { waitId, note }, tx: db.tx, clock, staffId: 'u-rec01' })

const entry = (db: TestDatabase, visitId: string) => getQueue(db.tx, clock).queue.find((e) => e.visitId === visitId)

describe('addVisitWait', () => {
  it('records the reason, owner and expected time; the board shows it as the blocker', () => {
    const db = database()

    const wait = add(db)

    // 17:40 at the clinic on the clinic's today (4 Sep), stored as UTC.
    expect(wait).toMatchObject({ startedAt: '2026-09-04T10:00:00.000Z', expectedReadyAt: '2026-09-04T10:40:00.000Z' })
    expect(entry(db, 'v-06')?.blocking).toEqual({
      reason: 'ChairNotReady', owner: 'Đỗ Văn Nam',
      expectedReady: { at: '2026-09-04T10:40:00.000Z', date: '2026-09-04', time: '17:40' },
    })
  })

  it('a wait that does not block the chair is listed but is not the blocker', () => {
    const db = database()

    add(db, { reason: 'PaymentPending', detail: null, ownerId: 'u-rec01', expectedTime: null, blocksChair: false })

    const row = entry(db, 'v-06')
    expect(row?.blocking).toBeNull()
    expect(row?.waits).toEqual([expect.objectContaining({ reason: 'PaymentPending', blocksChair: false, expectedReady: null })])
  })

  it('the oldest open blocking wait stays the blocker when another is added', () => {
    const db = database()

    add(db, { visitId: 'v-08', reason: 'DoctorBusy', detail: null })

    const row = entry(db, 'v-08')
    expect(row?.blocking?.reason).toBe('LabNotBack')
    expect(row?.waits.map((w) => w.reason)).toEqual(['LabNotBack', 'DoctorBusy'])
  })

  it('refuses a closed visit', () => {
    const db = database()

    expect(refusal(() => add(db, { visitId: 'v-01' }))).toMatchObject({ code: 'VISIT_NOT_OPEN', status: 409 })
  })

  it('refuses an owner who does not reach the staff portal', () => {
    const db = database()

    expect(refusal(() => add(db, { ownerId: 'u-pat01' }))).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'ownerId' })
  })

  it('refuses "Other" without saying what it is', () => {
    const db = database()

    expect(refusal(() => add(db, { reason: 'Other', detail: ' ' }))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'detail' })
  })
})

describe('resolveVisitWait', () => {
  it('golden v-08 — the lab item comes back: the wait is cleared and the row is no longer held up', () => {
    const db = database()
    expect(entry(db, 'v-08')?.blocking?.reason).toBe('LabNotBack')

    const done = resolve(db, 'vw-07')

    expect(done).toEqual({ id: 'vw-07', visitId: 'v-08', resolvedAt: '2026-09-04T10:00:00.000Z' })
    expect(entry(db, 'v-08')).toMatchObject({ blocking: null, waits: [] })
    const row = db.sqlite.prepare("SELECT resolved_by, resolution_note FROM visit_wait WHERE id = 'vw-07'").get()
    expect(row).toEqual({ resolved_by: 'u-rec01', resolution_note: 'Lab item back and checked' })
  })

  it('the next open blocking wait takes over when the first is cleared', () => {
    const db = database()
    add(db, { visitId: 'v-08', reason: 'DoctorBusy', detail: null })

    resolve(db, 'vw-07')

    expect(entry(db, 'v-08')?.blocking?.reason).toBe('DoctorBusy')
  })

  it('refuses a wait that is already resolved; the first answer stands', () => {
    const db = database()

    expect(refusal(() => resolve(db, 'vw-01'))).toMatchObject({ code: 'VISIT_WAIT_ALREADY_RESOLVED', status: 409 })
  })

  it('needs a note', () => {
    const db = database()

    expect(refusal(() => resolve(db, 'vw-07', '  '))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'note' })
  })
})

describe('getVisitOptions', () => {
  it('offers only staff who reach the portal as owners', () => {
    const db = database()

    const ids = getVisitOptions(db.tx).owners.map((o) => o.id)

    expect(ids).toContain('u-ast01')
    expect(ids).not.toContain('u-pat01')
  })
})
