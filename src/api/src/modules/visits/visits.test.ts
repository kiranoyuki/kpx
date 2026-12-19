/**
 * Visit operations' use cases on their own: no HTTP, a fresh seeded database.
 * Rule tests assert the **code** only (`conventions.md` §8).
 *
 * Seed facts relied on (`0309`, `1209`): `ap-04` is Bùi Thị Hạnh's (`u-prv01`)
 * Scheduled appointment in chair `ch-01`, with no visit yet. `ap-03` was a
 * NoShow (`u-prv02`); `ap-08` was Cancelled (`u-pat03`). `ap-01` was attended
 * by the closed visit `v-01`. `u-pat01` has no open visit; `u-pat04` is on the
 * queue already, as `v-08`, waiting on the lab (`vw-07`).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { translateSqliteError } from '../../shared/errors/translate.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { getQueue } from './get-queue.js'
import { openVisit, type OpenVisitInput } from './open-visit.js'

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

const WALK_IN: OpenVisitInput = {
  personId: 'u-pat01', appointmentId: null, reason: 'Broken filling, lower left',
  path: null, waitingArea: 'Ghế chờ A', notes: null,
}

const openFor = (db: TestDatabase, input: Partial<OpenVisitInput> = {}) =>
  openVisit({ input: { ...WALK_IN, ...input }, tx: db.tx, clock, ids: SeqIds('v-new'), staffId: 'u-rec01' })

describe('openVisit', () => {
  it('opens a walk-in with no appointment, arrived at the server clock', () => {
    const db = database()

    const visit = openFor(db)

    expect(visit).toMatchObject({ source: 'WalkIn', appointmentId: null, status: 'Waiting', arrivedAt: TEST_NOW.replace('Z', '.000Z') })
    const row = db.sqlite.prepare('SELECT source, chair_id, opened_by FROM visit WHERE id = ?').get(visit.id)
    expect(row).toEqual({ source: 'WalkIn', chair_id: null, opened_by: 'u-rec01' })
  })

  it('opens a booked visit on its appointment and takes its chair', () => {
    const db = database()

    const visit = openFor(db, { personId: 'u-prv01', appointmentId: 'ap-04' })

    expect(visit).toMatchObject({ source: 'Booked', appointmentId: 'ap-04' })
    const row = db.sqlite.prepare('SELECT chair_id FROM visit WHERE id = ?').get(visit.id)
    expect(row).toEqual({ chair_id: 'ch-01' })
  })

  it('90 — refuses an appointment that belongs to someone else', () => {
    const db = database()

    const err = refusal(() => openFor(db, { personId: 'u-pat01', appointmentId: 'ap-04' }))

    expect(err).toMatchObject({ code: 'VISIT_APPOINTMENT_OTHER_PERSON', field: 'appointmentId' })
  })

  it('91 — refuses a no-show appointment', () => {
    const db = database()

    const err = refusal(() => openFor(db, { personId: 'u-prv02', appointmentId: 'ap-03' }))

    expect(err).toMatchObject({ code: 'VISIT_APPOINTMENT_NOT_ATTENDABLE', field: 'appointmentId' })
  })

  it('91 — refuses a cancelled appointment', () => {
    const db = database()

    const err = refusal(() => openFor(db, { personId: 'u-pat03', appointmentId: 'ap-08' }))

    expect(err.code).toBe('VISIT_APPOINTMENT_NOT_ATTENDABLE')
  })

  it('refuses an appointment another visit already attended', () => {
    const db = database()

    const err = refusal(() => openFor(db, { personId: 'u-pat01', appointmentId: 'ap-01' }))

    expect(err).toMatchObject({ code: 'VISIT_APPOINTMENT_ALREADY_USED', status: 409 })
  })

  it('refuses a second open visit for the same person, 409', () => {
    const db = database()
    openFor(db)

    const err = refusal(() => openFor(db, { reason: 'Came back to the desk' }))

    expect(err).toMatchObject({ code: 'VISIT_ALREADY_OPEN', status: 409, field: 'personId' })
  })

  it('refuses an unknown person or appointment as a missing reference', () => {
    const db = database()

    expect(refusal(() => openFor(db, { personId: 'u-nobody' })).field).toBe('personId')
    expect(refusal(() => openFor(db, { appointmentId: 'ap-nope' })).field).toBe('appointmentId')
  })

  it('uq_visit_open_person backs the check up: a raw second open row is a clean 409', () => {
    const db = database()
    let caught: unknown
    try {
      db.sqlite
        .prepare(`INSERT INTO visit (id, person_id, source, arrived_at, reason, opened_by)
                  VALUES ('v-raw', 'u-pat04', 'WalkIn', '2026-09-04T10:00:00.000Z', 'raw', 'u-rec01')`)
        .run()
    } catch (error) {
      caught = error
    }

    expect(translateSqliteError(caught)).toMatchObject({ code: 'DUPLICATE_VALUE', status: 409, field: 'personId' })
  })

  it('allows a new visit once the earlier one is closed', () => {
    const db = database()
    // v-07 was u-pat01's walk-in on 28 Aug, long closed: history, not a block.
    expect(db.sqlite.prepare("SELECT status FROM visit WHERE id = 'v-07'").get()).toEqual({ status: 'Closed' })

    expect(openFor(db).status).toBe('Waiting')
  })
})

describe('getQueue', () => {
  it('shows each open visit once, in arrival order, with its blocking wait', () => {
    const db = database()

    const { today, queue } = getQueue(db.tx, clock)

    expect(today).toBe('2026-09-04')
    expect(queue.map((e) => [e.position, e.visitId])).toEqual([[1, 'v-06'], [2, 'v-05'], [3, 'v-08']])
    const lab = queue.find((e) => e.visitId === 'v-08')
    expect(lab?.blocking).toEqual({
      reason: 'LabNotBack',
      owner: 'Phạm Thu Hà',
      expectedReady: { at: '2026-09-03T03:40:00.000Z', date: '2026-09-03', time: '10:40' },
    })
    expect(lab?.arrived).toEqual({ at: '2026-09-03T03:00:00.000Z', date: '2026-09-03', time: '10:00' })
  })

  it('TT02 — a walk-in appears on the queue exactly once, last', () => {
    const db = database()
    const visit = openFor(db)

    const { queue } = getQueue(db.tx, clock)

    expect(queue.filter((e) => e.visitId === visit.id)).toHaveLength(1)
    expect(queue.at(-1)).toMatchObject({
      visitId: visit.id, position: 4, patient: 'Hoàng Văn Tuấn', source: 'WalkIn',
      blocking: null, arrived: { date: '2026-09-04', time: '17:00' },
    })
  })
})
