/**
 * `bookAppointment` on its own: no HTTP, a fresh seeded database.
 *
 * One test per rule (1, 2, 4, 5, 6), each asserting its **code** only —
 * wording is presentation (`conventions.md` §8). Seed facts these rely on:
 * `st-doc01`/`st-doc04` Active doctors, `st-doc02` OnLeave, `st-doc03`
 * Departed, `st-ast01` an Intern assistant, `ch-04` a Maintenance chair, and
 * `ap-08` a Cancelled appointment that must have released its slot.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { AppError } from '../../shared/errors/AppError.js'
import { FixedClock } from '../../shared/clock.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { bookAppointment, type BookAppointmentInput } from './book-appointment.js'

const open: TestDatabase[] = []

function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

afterEach(() => {
  for (const db of open.splice(0)) db.close()
})

const INPUT: BookAppointmentInput = {
  personId: 'u-pat01',
  doctorId: 'st-doc01',
  chairId: 'ch-01',
  date: '2026-09-10',
  time: '09:00',
  durationMinutes: 30,
  type: 'Consultation',
}

const idsByDatabase = new WeakMap<TestDatabase, Ids>()

function book(db: TestDatabase, input: BookAppointmentInput = INPUT) {
  // One sequence per database, so a second booking in a test gets appt-2.
  let ids = idsByDatabase.get(db)
  if (ids === undefined) {
    ids = SeqIds('appt')
    idsByDatabase.set(db, ids)
  }
  return bookAppointment({
    input,
    tx: db.tx,
    clock: FixedClock(TEST_NOW),
    ids,
    staffId: 'u-rec01',
  })
}

/** The refusal, as the rule tests talk about it: the code, and nothing else. */
function refusal(fn: () => unknown): AppError {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error
    throw error
  }
  throw new Error('expected a refusal, but the booking succeeded')
}

function appointmentCount(db: TestDatabase, id: string): number {
  return (
    db.sqlite.prepare('SELECT count(*) AS n FROM appointment WHERE id = ?').get(id) as {
      n: number
    }
  ).n
}

describe('bookAppointment', () => {
  it('books a consult into a free chair and writes the row', () => {
    const db = database()

    const booked = book(db)

    expect(booked).toEqual({
      id: 'appt-1',
      personId: 'u-pat01',
      doctorId: 'st-doc01',
      chairId: 'ch-01',
      assistantId: null,
      scheduledAt: '2026-09-10 09:00:00',
      date: '2026-09-10',
      time: '09:00',
      durationMinutes: 30,
      type: 'Consultation',
      status: 'Scheduled',
      bookingChannel: 'FrontDesk',
      notes: null,
      createdBy: 'u-rec01',
      createdAt: '2026-09-04T10:00:00.000Z',
    })

    expect(
      db.sqlite
        .prepare(
          `SELECT person_id, doctor_id, chair_id, scheduled_at, duration_minutes, type,
                  status, booking_channel, created_by FROM appointment WHERE id = 'appt-1'`,
        )
        .get(),
    ).toEqual({
      person_id: 'u-pat01',
      doctor_id: 'st-doc01',
      chair_id: 'ch-01',
      scheduled_at: '2026-09-10 09:00:00',
      duration_minutes: 30,
      type: 'Consultation',
      status: 'Scheduled',
      booking_channel: 'FrontDesk',
      created_by: 'u-rec01',
    })
  })

  it('1 — CHAIR_NOT_AVAILABLE for a chair under Maintenance', () => {
    const db = database()

    const error = refusal(() => book(db, { ...INPUT, chairId: 'ch-04' }))

    expect(error.code).toBe('CHAIR_NOT_AVAILABLE')
    expect(error.field).toBe('chairId')
    expect(appointmentCount(db, 'appt-1')).toBe(0)
  })

  it('2 — CHAIR_DOUBLE_BOOKED when the chair slot overlaps, on the time field', () => {
    const db = database()
    book(db)

    const error = refusal(() =>
      book(db, { ...INPUT, personId: 'u-pat02', doctorId: 'st-doc04', time: '09:15' }),
    )

    expect(error.code).toBe('CHAIR_DOUBLE_BOOKED')
    expect(error.field).toBe('time')
  })

  it('2 — touching ends are free: the next booking starts when this one ends', () => {
    const db = database()
    book(db)

    const booked = book(db, {
      ...INPUT,
      personId: 'u-pat02',
      doctorId: 'st-doc04',
      time: '09:30',
    })

    expect(booked.time).toBe('09:30')
  })

  it('2 — a Cancelled appointment released its slot', () => {
    const db = database()
    // Seed ap-08: 2026-08-28 11:00, 60 min, ch-02 with st-doc04, Cancelled.
    const booked = book(db, {
      ...INPUT,
      doctorId: 'st-doc04',
      chairId: 'ch-02',
      date: '2026-08-28',
      time: '11:00',
      durationMinutes: 60,
    })

    expect(booked.scheduledAt).toBe('2026-08-28 11:00:00')
  })

  it('4 — DOCTOR_NOT_BOOKABLE for a Departed doctor', () => {
    const db = database()

    const error = refusal(() => book(db, { ...INPUT, doctorId: 'st-doc03' }))

    expect(error.code).toBe('DOCTOR_NOT_BOOKABLE')
    expect(error.field).toBe('doctorId')
    expect(appointmentCount(db, 'appt-1')).toBe(0)
  })

  it('4 — DOCTOR_NOT_BOOKABLE for an OnLeave doctor', () => {
    const db = database()

    const error = refusal(() => book(db, { ...INPUT, doctorId: 'st-doc02' }))

    expect(error.code).toBe('DOCTOR_NOT_BOOKABLE')
  })

  it('5 — ASSISTANT_NOT_BOOKABLE for an assistant who is not working', () => {
    const db = database()

    const error = refusal(() => book(db, { ...INPUT, assistantId: 'st-doc02' }))

    expect(error.code).toBe('ASSISTANT_NOT_BOOKABLE')
    expect(error.field).toBe('assistantId')
  })

  it('5 — an Intern assistant may be booked', () => {
    const db = database()

    const booked = book(db, { ...INPUT, assistantId: 'st-ast01' })

    expect(booked.assistantId).toBe('st-ast01')
  })

  it('6 — DOCTOR_DOUBLE_BOOKED when the doctor overlaps in another chair', () => {
    const db = database()
    book(db)

    const error = refusal(() =>
      book(db, { ...INPUT, personId: 'u-pat02', chairId: 'ch-02', time: '09:15' }),
    )

    expect(error.code).toBe('DOCTOR_DOUBLE_BOOKED')
    expect(error.field).toBe('time')
  })

  it('a missing doctor is REFERENCED_ROW_MISSING on doctorId, not a rule code', () => {
    const db = database()

    const error = refusal(() => book(db, { ...INPUT, doctorId: 'st-nope' }))

    expect(error.code).toBe('REFERENCED_ROW_MISSING')
    expect(error.field).toBe('doctorId')
  })

  it('a missing chair is REFERENCED_ROW_MISSING on chairId', () => {
    const db = database()

    const error = refusal(() => book(db, { ...INPUT, chairId: 'ch-nope' }))

    expect(error.code).toBe('REFERENCED_ROW_MISSING')
    expect(error.field).toBe('chairId')
  })
})
