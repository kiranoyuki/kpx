/**
 * A mid-visit staff change on its own (slice S8.5): no HTTP, a fresh seeded
 * database. Codes only (`conventions.md` §8).
 *
 * Seed facts relied on (`0109`, `1209`): `v-05` is InChair, open. `v-01` is
 * Closed. Doctors `st-doc01` (Trần Văn Minh, `u-doc01`) and `st-doc04` (Lâm
 * Thị Quỳnh, `u-doc04`) are Active; `st-doc02` is OnLeave. `st-ast01` is the
 * assistant; `st-rec01` reception.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { acceptStaffChange, declineStaffChange } from './answer-staff-change.js'
import { getQueue } from './get-queue.js'
import { getVisitOptions } from './get-visit-options.js'
import { requestStaffChange, type RequestStaffChangeInput } from './request-staff-change.js'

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

const MINH_TO_QUYNH: RequestStaffChangeInput = {
  visitId: 'v-05', role: 'Doctor', fromStaffId: 'st-doc01', toStaffId: 'st-doc04',
  reason: 'Dr Minh called to an emergency extraction', workInProgressNote: 'Consultation half done', pendingNote: 'Agree the plan',
}

const request = (db: TestDatabase, input: Partial<RequestStaffChangeInput> = {}) =>
  requestStaffChange({ input: { ...MINH_TO_QUYNH, ...input }, tx: db.tx, clock, ids: SeqIds('sc-new'), staffId: 'u-rec01' })

const row = (db: TestDatabase, id: string) =>
  db.sqlite.prepare('SELECT status, accepted_at, declined_reason FROM visit_staff_change WHERE id = ?').get(id)

describe('requestStaffChange', () => {
  it('a Pending change shows on the queue row until the incoming doctor accepts it', () => {
    const db = database()

    const change = request(db)

    expect(change).toEqual({ id: 'sc-new-1', visitId: 'v-05', role: 'Doctor', status: 'Pending', requestedAt: '2026-09-04T10:00:00.000Z' })
    expect(getQueue(db.tx, clock).queue.find((e) => e.visitId === 'v-05')?.staffChanges).toEqual([
      expect.objectContaining({ id: 'sc-new-1', role: 'Doctor', from: 'Trần Văn Minh', to: 'Lâm Thị Quỳnh', toUserId: 'u-doc04' }),
    ])

    expect(acceptStaffChange({ id: 'sc-new-1', tx: db.tx, clock, staffId: 'u-doc04' })).toMatchObject({ status: 'Accepted' })
    expect(row(db, 'sc-new-1')).toEqual({ status: 'Accepted', accepted_at: '2026-09-04T10:00:00.000Z', declined_reason: null })
    expect(getQueue(db.tx, clock).queue.find((e) => e.visitId === 'v-05')?.staffChanges).toEqual([])
  })

  it('102 — both people must hold the role being handed over', () => {
    const db = database()

    expect(refusal(() => request(db, { toStaffId: 'st-ast01' }))).toMatchObject({ code: 'STAFF_CHANGE_ROLE_MISMATCH', status: 422, field: 'toStaffId' })
    expect(refusal(() => request(db, { fromStaffId: 'st-rec01' }))).toMatchObject({ code: 'STAFF_CHANGE_ROLE_MISMATCH', field: 'fromStaffId' })
  })

  it('103 — the incoming doctor must be working now', () => {
    const db = database()

    expect(refusal(() => request(db, { toStaffId: 'st-doc02' }))).toMatchObject({ code: 'STAFF_CHANGE_INCOMING_NOT_BOOKABLE', field: 'toStaffId' })
  })

  it('one pending change per role; never to oneself; never on a closed visit', () => {
    const db = database()
    request(db)

    expect(refusal(() => request(db))).toMatchObject({ code: 'STAFF_CHANGE_ALREADY_PENDING', status: 409 })
    expect(refusal(() => request(db, { toStaffId: 'st-doc01' }))).toMatchObject({ code: 'STAFF_CHANGE_SAME_PERSON' })
    expect(refusal(() => request(db, { visitId: 'v-01' }))).toMatchObject({ code: 'VISIT_NOT_OPEN' })
  })
})

describe('answering a staff change', () => {
  it('only the incoming person answers', () => {
    const db = database()
    request(db)

    expect(refusal(() => acceptStaffChange({ id: 'sc-new-1', tx: db.tx, clock, staffId: 'u-doc01' })))
      .toMatchObject({ code: 'STAFF_CHANGE_NOT_INCOMING', status: 409 })
  })

  it('a decline keeps the row with its reason; it cannot be answered again', () => {
    const db = database()
    request(db)

    declineStaffChange({ id: 'sc-new-1', reason: 'Still with the ortho patient', tx: db.tx, staffId: 'u-doc04' })

    expect(row(db, 'sc-new-1')).toEqual({ status: 'Declined', accepted_at: null, declined_reason: 'Still with the ortho patient' })
    expect(refusal(() => acceptStaffChange({ id: 'sc-new-1', tx: db.tx, clock, staffId: 'u-doc04' })))
      .toMatchObject({ code: 'STAFF_CHANGE_NOT_PENDING' })
  })

  it('104 — the visit closed while the change waited: neither accept nor decline', () => {
    const db = database()
    request(db)
    db.sqlite
      .prepare(`UPDATE visit SET status = 'Closed', left_chair_at = '2026-09-04 09:50:00',
                closed_at = '2026-09-04 09:55:00', closed_by = 'u-rec01' WHERE id = 'v-05'`)
      .run()

    expect(refusal(() => acceptStaffChange({ id: 'sc-new-1', tx: db.tx, clock, staffId: 'u-doc04' })))
      .toMatchObject({ code: 'STAFF_CHANGE_VISIT_CLOSED', status: 409 })
    expect(refusal(() => declineStaffChange({ id: 'sc-new-1', reason: 'x', tx: db.tx, staffId: 'u-doc04' })))
      .toMatchObject({ code: 'STAFF_CHANGE_VISIT_CLOSED' })
  })
})

describe('getVisitOptions — who can take over', () => {
  it('offers working doctors and assistants, not the doctor on leave', () => {
    const db = database()

    const ids = getVisitOptions(db.tx).handoverStaff.map((s) => s.staffId)

    expect(ids).toEqual(expect.arrayContaining(['st-doc01', 'st-doc04', 'st-ast01']))
    expect(ids).not.toContain('st-doc02')
    expect(ids).not.toContain('st-rec01')
  })
})
