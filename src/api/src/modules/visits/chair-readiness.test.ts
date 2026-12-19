/**
 * Chair readiness on its own (slice S8.1): no HTTP, a fresh seeded database.
 * Codes only (`conventions.md` §8).
 *
 * Seed facts relied on (`0309`, `1209`): `ap-04` (Ghế 1, 5 Sep 16:00, Scheduled)
 * is Blocked by `cr-01` — the implant tray is at sterilisation. `ap-05` (the
 * surgical room, 3 Sep) is Ready since 09:20 UTC on 2 Sep. `ap-03` is a NoShow.
 * `ap-07` is v-05's appointment, in chair now. `u-doc02` is the OnLeave doctor:
 * a real person who does not reach the staff portal today.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { getQueue } from './get-queue.js'
import { getReadinessBoard } from './get-readiness-board.js'
import { setChairReadiness, type SetChairReadinessInput } from './set-chair-readiness.js'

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

const READY_AP04: SetChairReadinessInput = {
  appointmentId: 'ap-04', chairId: 'ch-01', status: 'Ready',
  blockerReason: null, blockerOwnerId: null, expectedTime: null, note: 'Tray back and checked',
}

const set = (db: TestDatabase, input: Partial<SetChairReadinessInput> = {}) =>
  setChairReadiness({ input: { ...READY_AP04, ...input }, tx: db.tx, clock, ids: SeqIds('cr-new'), staffId: 'u-ast01' })

const row = (db: TestDatabase, appointmentId: string) =>
  db.sqlite.prepare('SELECT * FROM chair_readiness WHERE appointment_id = ?').get(appointmentId) as Record<string, unknown>

describe('setChairReadiness', () => {
  it('the blocked implant chair becomes Ready: the one row is updated, the blocker is cleared', () => {
    const db = database()

    const done = set(db)

    expect(done).toEqual({
      id: 'cr-01', appointmentId: 'ap-04', status: 'Ready',
      checkedAt: '2026-09-04T10:00:00.000Z', readyAt: '2026-09-04T10:00:00.000Z', expectedReadyAt: null,
    })
    expect(row(db, 'ap-04')).toMatchObject({
      status: 'Ready', checked_by: 'u-ast01', blocker_reason: null, blocker_owner_id: null, expected_ready_at: null,
    })
    expect(db.sqlite.prepare("SELECT COUNT(*) AS n FROM chair_readiness WHERE appointment_id = 'ap-04'").get()).toEqual({ n: 1 })
  })

  it('a first check inserts the row; a Blocked check keeps reason, owner and the expected time on the appointment’s day', () => {
    const db = database()
    db.sqlite.prepare("DELETE FROM chair_readiness WHERE appointment_id = 'ap-04'").run()

    const done = set(db, {
      status: 'Blocked', blockerReason: 'Implant tray at sterilisation', blockerOwnerId: 'u-ast01',
      expectedTime: toLocalTime('15:30'), note: null,
    })

    // 15:30 at the clinic on 5 Sep — the appointment's day, not today.
    expect(done).toMatchObject({ id: 'cr-new-1', status: 'Blocked', readyAt: null, expectedReadyAt: '2026-09-05T08:30:00.000Z' })
    expect(row(db, 'ap-04')).toMatchObject({ blocker_reason: 'Implant tray at sterilisation', blocker_owner_id: 'u-ast01' })
  })

  it('re-confirming a Ready chair keeps when it first became ready', () => {
    const db = database()

    expect(set(db, { appointmentId: 'ap-05', chairId: 'ch-03' }).readyAt).toBe('2026-09-02T09:20:00.000Z')
  })

  it('97 — a check for another chair is refused on chairId', () => {
    const db = database()

    expect(refusal(() => set(db, { chairId: 'ch-02' }))).toMatchObject({ code: 'READINESS_CHAIR_MISMATCH', status: 422, field: 'chairId' })
    expect(row(db, 'ap-04')).toMatchObject({ status: 'Blocked' })
  })

  it('98 — a no-show appointment has no chair to prepare', () => {
    const db = database()

    expect(refusal(() => set(db, { appointmentId: 'ap-03' }))).toMatchObject({ code: 'READINESS_APPOINTMENT_CLOSED', status: 409 })
  })

  it('99 — a blocker owned by someone who is not working is refused on blockerOwnerId', () => {
    const db = database()

    expect(
      refusal(() => set(db, { status: 'Blocked', blockerReason: 'Waiting on the doctor', blockerOwnerId: 'u-doc02' })),
    ).toMatchObject({ code: 'READINESS_OWNER_NOT_ACTIVE', status: 422, field: 'blockerOwnerId' })
  })

  it('a Blocked check needs a reason and an owner', () => {
    const db = database()

    expect(refusal(() => set(db, { status: 'Blocked', blockerOwnerId: 'u-ast01' }))).toMatchObject({ field: 'blockerReason' })
    expect(refusal(() => set(db, { status: 'Blocked', blockerReason: 'x' }))).toMatchObject({ field: 'blockerOwnerId' })
  })

  it('an unknown appointment is 404', () => {
    const db = database()

    expect(refusal(() => set(db, { appointmentId: 'ap-nope' }))).toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })
})

describe('getReadinessBoard', () => {
  it('lists the day’s appointments with their check, blocker owner and expected time in clinic time', () => {
    const db = database()

    const board = getReadinessBoard(db.tx, clock, '2026-09-05')

    expect(board.today).toBe('2026-09-04')
    expect(board.appointments).toEqual([
      expect.objectContaining({
        appointmentId: 'ap-04', time: '16:00', chair: 'Ghế 1', patient: expect.any(String),
        readiness: expect.objectContaining({
          status: 'Blocked', blockerOwner: 'Đỗ Văn Nam',
          expectedReady: { at: '2026-09-04T02:00:00.000Z', date: '2026-09-04', time: '09:00' },
        }),
      }),
    ])
    expect(board.chairs.map((c) => c.id)).toContain('ch-03')
  })

  it('defaults to the clinic’s today', () => {
    const db = database()

    expect(getReadinessBoard(db.tx, clock, null).date).toBe('2026-09-04')
  })
})

describe('the queue shows a booked visit’s chair check', () => {
  it('a Blocked chair is on the patient’s queue row with its reason and owner; Ready replaces it', () => {
    const db = database()
    // u-prv01 arrives for ap-04, whose chair is blocked.
    db.sqlite
      .prepare(`INSERT INTO visit (id, person_id, appointment_id, chair_id, source, arrived_at, reason, opened_by)
                VALUES ('v-new', 'u-prv01', 'ap-04', 'ch-01', 'Booked', '2026-09-04T09:55:00.000Z', 'Implant consult', 'u-rec01')`)
      .run()
    const entry = () => getQueue(db.tx, clock).queue.find((e) => e.visitId === 'v-new')

    expect(entry()?.chairReadiness).toMatchObject({ status: 'Blocked', blockerOwner: 'Đỗ Văn Nam', blockerReason: expect.stringContaining('sterilisation') })

    set(db)

    expect(entry()?.chairReadiness).toEqual({ status: 'Ready', blockerReason: null, blockerOwner: null, expectedReady: null })
  })

  it('a walk-in has no appointment, so no chair check', () => {
    const db = database()

    expect(getQueue(db.tx, clock).queue.find((e) => e.visitId === 'v-08')?.chairReadiness).toBeNull()
  })
})
