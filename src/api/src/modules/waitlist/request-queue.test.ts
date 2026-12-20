/**
 * Reception handles online requests (slice S17): book one through the normal
 * booking path in one write, or decline it with a reason. Fresh seeded
 * database, the test clock (2026-09-04). Codes only (§8).
 *
 * Seed (`1009`, `0309`): breq-01 and breq-04 are Pending; breq-04's phone is
 * u-pat02's. breq-02 is Booked (ap-04), breq-03 Declined. ap-04 holds ch-01
 * on 2026-09-05 16:00–16:45. st-doc02 is on leave. `nt-01` is a seed
 * notification id, used to make the booking's reminder fail.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { bookFromRequest, type BookFromRequestInput } from './book-from-request.js'
import { declineRequest } from './decline-request.js'
import { getRequestQueue } from './get-request-queue.js'

const open: TestDatabase[] = []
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
  throw new Error('expected a refusal, but it went through')
}

const SLOT: BookFromRequestInput = { personId: null, doctorId: 'st-doc01', chairId: 'ch-02', date: '2026-09-08', time: '09:00', durationMinutes: 30, type: 'Consultation' }
const book = (db: TestDatabase, requestId: string, input: Partial<BookFromRequestInput> = {}, ids: Ids = SeqIds('b')) =>
  bookFromRequest({ requestId, input: { ...SLOT, ...input }, tx: db.tx, clock: FixedClock(TEST_NOW), ids, staffId: 'u-rec01' })
const decline = (db: TestDatabase, requestId: string, reason: string) =>
  declineRequest({ requestId, reason, tx: db.tx, clock: FixedClock(TEST_NOW), staffId: 'u-rec01' })
const row = (db: TestDatabase, sql: string, ...args: string[]) => db.sqlite.prepare(sql).get(...args)
const count = (db: TestDatabase, table: string) => (db.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n

describe('golden scenario — reception books a request; it becomes a real appointment', () => {
  it('a stranger: a Provisional person from the request, an Online appointment, the request Booked — one write', () => {
    const db = database()
    const done = book(db, 'breq-01')

    expect(done).toEqual({ requestId: 'breq-01', appointmentId: 'b-2', personId: 'b-1', scheduledAt: '2026-09-08 09:00:00' })
    expect(row(db, 'SELECT full_name, phone, email, status, verified_by FROM app_user WHERE id = ?', 'b-1'))
      .toEqual({ full_name: 'Đặng Thu Trang', phone: '0987000111', email: 'trang.dang@gmail.com', status: 'Provisional', verified_by: null })
    expect(row(db, 'SELECT person_id, booking_channel, created_by, notes FROM appointment WHERE id = ?', 'b-2'))
      .toEqual({ person_id: 'b-1', booking_channel: 'Online', created_by: 'u-rec01', notes: 'First visit, would like a cleaning.' })
    expect(row(db, "SELECT status, appointment_id, handled_by FROM booking_request WHERE id = 'breq-01'"))
      .toEqual({ status: 'Booked', appointment_id: 'b-2', handled_by: 'u-rec01' })
    // The booking's reminder is owed to the new person, as any booking's is (S16).
    expect(row(db, "SELECT recipient_id FROM notification WHERE id = 'b-3'")).toEqual({ recipient_id: 'b-1' })
  })

  it('the phone match: reception chooses the patient on file, and no new person is made', () => {
    const db = database()
    const people = count(db, 'app_user')
    expect(book(db, 'breq-04', { personId: 'u-pat02' }).personId).toBe('u-pat02')
    expect(count(db, 'app_user')).toBe(people)
  })

  it('an email already on file is not copied to the new person (email is unique)', () => {
    const db = database()
    db.sqlite.prepare("UPDATE booking_request SET email = 'tuan.hoang@gmail.com' WHERE id = 'breq-01'").run()
    const { personId } = book(db, 'breq-01')
    expect(row(db, 'SELECT email FROM app_user WHERE id = ?', personId)).toEqual({ email: null })
  })
})

describe('89 — the booking and the request move together, or neither does', () => {
  it.each([
    [{ chairId: 'ch-01', date: '2026-09-05', time: '16:15' }, 'CHAIR_DOUBLE_BOOKED'],
    [{ doctorId: 'st-doc02' }, 'DOCTOR_NOT_BOOKABLE'],
    [{ personId: 'u-nope' }, 'REFERENCED_ROW_MISSING'],
  ])('a booking refused by its own rules (%j → %s) leaves the request Pending and makes no one', (input, code) => {
    const db = database()
    const before = { people: count(db, 'app_user'), appointments: count(db, 'appointment') }
    expect(refusal(() => book(db, 'breq-01', input)).code).toBe(code)
    expect(row(db, "SELECT status FROM booking_request WHERE id = 'breq-01'")).toEqual({ status: 'Pending' })
    expect({ people: count(db, 'app_user'), appointments: count(db, 'appointment') }).toEqual(before)
  })

  it('rollback: a failure after the appointment insert undoes the person, the appointment and Booked', () => {
    const db = database()
    const queued = ['b-1', 'b-2', 'nt-01']
    expect(() => book(db, 'breq-01', {}, { next: () => queued.shift() ?? 'exhausted' })).toThrow()
    expect(row(db, "SELECT id FROM appointment WHERE id = 'b-2'")).toBeUndefined()
    expect(row(db, "SELECT id FROM app_user WHERE id = 'b-1'")).toBeUndefined()
    expect(row(db, "SELECT status FROM booking_request WHERE id = 'breq-01'")).toEqual({ status: 'Pending' })
  })
})

describe('88 — a request is handled once', () => {
  it.each([['breq-02', 'Booked'], ['breq-03', 'Declined']])('booking %s (already %s) is refused', (id) => {
    expect(refusal(() => book(database(), id)).code).toBe('BOOKING_REQUEST_ALREADY_HANDLED')
  })

  it('booked twice: the second is refused, and there is one appointment', () => {
    const db = database()
    book(db, 'breq-01')
    expect(refusal(() => book(db, 'breq-01', { time: '10:00' }, SeqIds('c'))).code).toBe('BOOKING_REQUEST_ALREADY_HANDLED')
    expect(count(db, "appointment WHERE notes = 'First visit, would like a cleaning.'")).toBe(1)
  })

  it('declining a booked request is refused too', () => {
    expect(refusal(() => decline(database(), 'breq-02', 'Changed our mind')).code).toBe('BOOKING_REQUEST_ALREADY_HANDLED')
  })
})

describe('declining', () => {
  it('says why, and is recorded with who and when', () => {
    const db = database()
    expect(decline(db, 'breq-01', '  No cleaning slots that week; will call back.  ')).toEqual({ requestId: 'breq-01', status: 'Declined' })
    expect(row(db, "SELECT status, decline_reason, handled_by FROM booking_request WHERE id = 'breq-01'"))
      .toEqual({ status: 'Declined', decline_reason: 'No cleaning slots that week; will call back.', handled_by: 'u-rec01' })
  })

  it('without a reason is refused', () => {
    const e = refusal(() => decline(database(), 'breq-01', '   '))
    expect([e.code, e.field]).toEqual(['BOOKING_REQUEST_DECLINE_NEEDS_REASON', 'reason'])
  })
})

describe('the queue', () => {
  it('Pending requests, oldest first, each with the patient on file who shares its phone', () => {
    const { requests } = getRequestQueue(database().tx, 'Pending')
    expect(requests.map((r) => [r.id, r.reference, r.phoneMatch])).toEqual([
      ['breq-01', 'H7Q2-M4KX', null],
      ['breq-04', 'M6D2-YH9A', { personId: 'u-pat02', name: 'Nguyễn Thị Lan Anh' }],
    ])
  })

  it('handled requests say who handled them, and how', () => {
    const { requests } = getRequestQueue(database().tx, 'Declined')
    expect(requests[0]?.handled).toMatchObject({ by: 'Phạm Thu Hà', appointmentId: null, declineReason: expect.stringContaining('19:00') })
  })
})
