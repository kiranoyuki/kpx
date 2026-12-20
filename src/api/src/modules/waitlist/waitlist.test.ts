/**
 * The public waitlist (slice S17) on the use case: a fresh seeded database,
 * the test clock (2026-09-04, clinic time). Codes only (§8).
 *
 * Golden scenario: `decisions.md` ruling 3 — "a public booking is a waitlist
 * request, not a confirmed booking. It holds no chair and takes no money; the
 * assistant and manager are notified."
 *
 * Seed (`1009`): breq-01 is Pending for 0987000111 on 2026-09-08, Morning.
 * `nt-01` is a seed notification id, used to make the staff alert fail.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { normalisePhone, readReference, showReference } from './domain/request.js'
import { referenceFor } from './reference.js'
import { submitRequest, type SubmitRequestInput } from './submit-request.js'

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
  throw new Error('expected a refusal, but the request was kept')
}

const ASK: SubmitRequestInput = {
  fullName: 'Trương Gia Hân', phone: '0903 555 123', email: null,
  preferredDate: '2026-09-09', preferredPeriod: 'Afternoon', serviceCategoryId: 'sc-01', note: 'Tooth ache, lower left.',
}
const submit = (db: TestDatabase, input: Partial<SubmitRequestInput> = {}, ids: Ids = SeqIds('r')) =>
  submitRequest({ input: { ...ASK, ...input }, tx: db.tx, clock: FixedClock(TEST_NOW), ids })
const count = (db: TestDatabase, sql: string) => (db.sqlite.prepare(`SELECT count(*) AS n FROM ${sql}`).get() as { n: number }).n

describe('golden scenario — a request is a waitlist entry, and the staff are told', () => {
  it('is kept Pending under a reference; nothing is booked, no chair held, no money taken', () => {
    const db = database()
    const before = { appointments: count(db, 'appointment'), deposits: count(db, 'deposit'), payments: count(db, 'payment') }

    const made = submit(db)

    expect(made).toEqual({ reference: showReference(referenceFor('r-1')), status: 'Pending' })
    expect(db.sqlite.prepare("SELECT status, phone, preferred_period FROM booking_request WHERE id = 'r-1'").get())
      .toEqual({ status: 'Pending', phone: '0903555123', preferred_period: 'Afternoon' })
    // 135, 138: no appointment and no money written.
    expect({ appointments: count(db, 'appointment'), deposits: count(db, 'deposit'), payments: count(db, 'payment') }).toEqual(before)
    // 136: there is nowhere to put a chair.
    const columns = (db.sqlite.prepare('PRAGMA table_info(booking_request)').all() as { name: string }[]).map((c) => c.name)
    expect(columns.some((c) => c.includes('chair'))).toBe(false)
  })

  it('137: the assistant and the manager are alerted in the same write', () => {
    const db = database()
    const { reference } = submit(db)
    expect(db.sqlite.prepare("SELECT recipient_role, type, title, sender_id FROM notification WHERE id IN ('r-2', 'r-3') ORDER BY id").all()).toEqual([
      { recipient_role: 'Assistant', type: 'Alert', title: `New booking request ${reference}`, sender_id: null },
      { recipient_role: 'Manager', type: 'Alert', title: `New booking request ${reference}`, sender_id: null },
    ])
  })

  it('137 rollback: if the staff cannot be told, the request is not kept either', () => {
    const db = database()
    const queued = ['r-1', 'nt-01']
    const e = refusal(() => submit(db, {}, { next: () => queued.shift() ?? 'exhausted' }))
    expect(e.code).toBe('WAITLIST_NOTIFY_STAFF')
    expect(count(db, "booking_request WHERE id = 'r-1'")).toBe(0)
  })
})

describe('139 — one open request per phone and window', () => {
  it('the same phone, written differently, for the seed\'s open morning is a duplicate', () => {
    const e = refusal(() => submit(database(), { phone: '+84 987 000 111', preferredDate: '2026-09-08', preferredPeriod: 'Morning' }))
    expect([e.code, e.field]).toEqual(['WAITLIST_DUPLICATE', 'phone'])
  })

  it('another part of the same day is a different window', () => {
    expect(submit(database(), { phone: '0987000111', preferredDate: '2026-09-08', preferredPeriod: 'Evening' }).status).toBe('Pending')
  })

  it('a declined request does not block asking again (breq-03)', () => {
    expect(submit(database(), { phone: '0938000222', preferredDate: '2026-09-10', preferredPeriod: 'Evening' }).status).toBe('Pending')
  })
})

describe('what a request may ask for', () => {
  it.each([
    [{ preferredDate: '2026-09-03' }, 'WAITLIST_DATE_OUT_OF_RANGE', 'preferredDate'],
    [{ preferredDate: '2026-12-04' }, 'WAITLIST_DATE_OUT_OF_RANGE', 'preferredDate'],
    [{ serviceCategoryId: 'sc-nope' }, 'REFERENCED_ROW_MISSING', 'serviceCategoryId'],
    [{ phone: '12 34' }, 'VALIDATION_FAILED', 'phone'],
  ])('%j → %s', (input, code, field) => {
    const db = database()
    const e = refusal(() => submit(db, input))
    expect([e.code, e.field]).toEqual([code, field])
    expect(count(db, 'booking_request')).toBe(4)
  })

  it('today and 90 days ahead are both in range', () => {
    const db = database()
    expect(submit(db, { preferredDate: '2026-09-04' }).status).toBe('Pending')
    expect(submit(db, { preferredDate: '2026-12-03', phone: '0903555124' }, SeqIds('s')).status).toBe('Pending')
  })
})

describe('domain', () => {
  it.each([['+84 912 000 201', '0912000201'], ['0912.000.201', '0912000201'], ['(091) 2000-201', '0912000201']])('normalisePhone(%s) = %s', (raw, phone) => {
    expect(normalisePhone(raw)).toBe(phone)
  })

  it('a reference is 8 unambiguous characters, read back however it is typed', () => {
    const code = referenceFor('anything')
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/)
    expect(readReference(` ${showReference(code).toLowerCase()} `)).toBe(code)
  })
})
