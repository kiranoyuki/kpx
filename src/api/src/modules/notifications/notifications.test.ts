/**
 * Notifications (slice S16) on the use cases: a fresh seeded database, the
 * test clock (2026-09-04). Codes only (§8).
 *
 * Golden scenario: `decisions.md` ruling 6 and module 9's header
 * ("DELIVERY IS OUT OF SCOPE", `0901:9`) — a booking records the reminder it
 * owes inside its own write, and nothing is sent.
 *
 * Seed facts (`0109`, `0309`, `0409`, `0609`, `0909`): `u-doc03` is Departed
 * and `u-doc02` OnLeave. `ap-05` is u-pat03's appointment, `ap-01` u-pat01's;
 * `inv-05`/`tp-03`/`pr-07` are u-pat03's, `inv-01`/`tp-01`/`pr-01` u-pat01's.
 * `nt-01` is a seed notification id, used to force a collision.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { bookAppointment } from '../scheduling/book-appointment.js'
import { TARGET_MISSING, TARGET_TYPES, type TargetType } from './domain/targets.js'
import { getInbox } from './get-inbox.js'
import { markNotificationRead } from './mark-read.js'
import { sendNotification, type SendNotificationInput } from './send-notification.js'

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
  throw new Error('expected a refusal, but the command succeeded')
}

const queuedIds = (...queue: string[]): Ids => ({ next: () => queue.shift() ?? 'exhausted' })
const page: SendNotificationInput = { recipientId: 'u-doc01', recipientRole: null, type: 'Page', title: 'Chair 1', body: 'Your 15:00 is seated.', about: null }
const send = (db: TestDatabase, input: Partial<SendNotificationInput> = {}, as = 'u-rec01') =>
  sendNotification({ input: { ...page, ...input }, tx: db.tx, clock: FixedClock(TEST_NOW), ids: SeqIds('n'), actingUserId: as })
const count = (db: TestDatabase, table: string) => (db.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n

describe('golden scenario — a booking records its reminder; nothing is sent', () => {
  const book = (db: TestDatabase, ids: Ids) => bookAppointment({
    input: { personId: 'u-pat01', doctorId: 'st-doc01', chairId: 'ch-01', date: '2026-09-10', time: '09:00', durationMinutes: 30, type: 'Consultation' },
    tx: db.tx, clock: FixedClock(TEST_NOW), ids, staffId: 'u-rec01',
  })

  it('the booking and its reminder are one write: the reminder names the patient, the time and the doctor', () => {
    const db = database()
    const appt = book(db, SeqIds('b'))
    expect(db.sqlite.prepare('SELECT recipient_id, type, title, body, related_entity_type, related_entity_id, sender_id FROM notification WHERE id = ?').get('b-2')).toEqual({
      recipient_id: 'u-pat01', type: 'Reminder', title: 'Appointment on 2026-09-10 at 09:00',
      body: 'Reminder: you have an appointment on 2026-09-10 at 09:00 with Trần Văn Minh. Please arrive ten minutes early.',
      related_entity_type: 'Appointment', related_entity_id: appt.id, sender_id: null,
    })
  })

  it('rollback: a reminder that cannot be recorded takes the booking with it', () => {
    const db = database()
    expect(() => book(db, queuedIds('b-1', 'nt-01'))).toThrow()
    expect(db.sqlite.prepare("SELECT id FROM appointment WHERE id = 'b-1'").get()).toBeUndefined()
  })
})

describe('sending — the ck rules, then 74, 80–87, 75–78', () => {
  it('records a page from the acting user; it reaches the doctor\'s inbox unread', () => {
    const db = database()
    expect(send(db)).toEqual({ id: 'n-1' })
    const inbox = getInbox(db.tx, 'u-doc01')
    expect(inbox.entries[0]).toMatchObject({ id: 'n-1', type: 'Page', sender: 'Phạm Thu Hà', addressed: 'direct', isRead: false })
  })

  it.each([
    [{ title: '  ' }, 'NOTIFICATION_NEEDS_TITLE'],
    [{ body: '' }, 'NOTIFICATION_NEEDS_BODY'],
    [{ recipientRole: 'Doctor' }, 'NOTIFICATION_NEEDS_ONE_RECIPIENT'],
    [{ recipientId: null, recipientRole: 'Doctor' }, 'PAGE_NEEDS_RECIPIENT'],
    [{ type: 'Announcement' as const }, 'ANNOUNCEMENT_NEEDS_ROLE'],
    [{ recipientId: 'u-rec01' }, 'NOTIFICATION_TO_SELF'],
    [{ recipientId: 'u-nope' }, 'REFERENCED_ROW_MISSING'],
  ])('%j → %s, and nothing is recorded', (input, code) => {
    const db = database()
    expect(refusal(() => send(db, input)).code).toBe(code)
    expect(count(db, 'notification')).toBe(14)
  })

  it.each(['u-doc03', 'u-doc02'])('74: no page to %s, who is not at the clinic', (recipientId) => {
    const e = refusal(() => send(database(), { recipientId }))
    expect([e.code, e.field]).toEqual(['NOTIF_TO_DEPARTED', 'recipientId'])
  })

  it('74 is about paging: an alert to someone on leave is still recorded for their return', () => {
    expect(send(database(), { recipientId: 'u-doc02', type: 'Alert' })).toEqual({ id: 'n-1' })
  })

  it.each(TARGET_TYPES.map((type, i) => [type, 80 + i] as const))('%s that does not exist → rule %i', (type: TargetType) => {
    const e = refusal(() => send(database(), { about: { type, id: 'nope' } }))
    expect([e.code, e.field]).toEqual([TARGET_MISSING[type], 'relatedEntityId'])
  })

  it.each([
    ['Appointment', 'ap-01', 'NOTIF_APPOINTMENT_OTHER_PATIENT', 75],
    ['Invoice', 'inv-01', 'NOTIF_INVOICE_OTHER_PATIENT', 76],
    ['TreatmentPlan', 'tp-01', 'NOTIF_PLAN_OTHER_PATIENT', 77],
    ['TreatmentProcedure', 'pr-01', 'NOTIF_PROCEDURE_OTHER_PATIENT', 78],
  ] as const)('a reminder to u-pat03 about u-pat01\'s %s (%s) → %s (rule %i)', (type, id, code, rule) => {
    const e = refusal(() => send(database(), { recipientId: 'u-pat03', type: 'Reminder', about: { type, id } }))
    expect([e.code, e.field, rule]).toEqual([code, 'relatedEntityId', 75 + ['Appointment', 'Invoice', 'TreatmentPlan', 'TreatmentProcedure'].indexOf(type)])
  })

  it.each([
    ['Appointment', 'ap-05'], ['Invoice', 'inv-05'], ['TreatmentPlan', 'tp-03'], ['TreatmentProcedure', 'pr-07'],
  ] as const)('75–78: a patient may hear about their own %s', (type, id) => {
    expect(send(database(), { recipientId: 'u-pat03', type: 'Reminder', about: { type, id } })).toEqual({ id: 'n-1' })
  })

  it('75–78 guard patients only: staff are told about any patient\'s record', () => {
    expect(send(database(), { about: { type: 'Invoice', id: 'inv-01' } })).toEqual({ id: 'n-1' })
  })
})

describe('reading — 79, and 73 by structure', () => {
  const read = (db: TestDatabase, id: string, readerId: string, now = TEST_NOW) =>
    markNotificationRead({ notificationId: id, tx: db.tx, clock: FixedClock(now), readerId })

  it('79: read once; a second read changes nothing and answers with the first time', () => {
    const db = database()
    const first = read(db, 'nt-06', 'u-doc04')
    const again = read(db, 'nt-06', 'u-doc04', '2026-09-05T10:00:00Z')
    expect(again).toEqual(first)
    expect(getInbox(db.tx, 'u-doc04').entries.find((e) => e.id === 'nt-06')?.isRead).toBe(true)
  })

  it('someone else\'s notification is not found; a broadcast has no single reader', () => {
    const db = database()
    expect(refusal(() => read(db, 'nt-06', 'u-doc01')).code).toBe('NOT_FOUND')
    expect(refusal(() => read(db, 'nt-11', 'u-ast01')).code).toBe('BROADCAST_CANNOT_BE_READ')
  })

  it('the unread count is of direct notifications; announcements stay listed but never counted', () => {
    const inbox = getInbox(database().tx, 'u-ast01')
    expect(inbox.entries.map((e) => [e.id, e.addressed])).toEqual(expect.arrayContaining([['nt-10', 'direct'], ['nt-11', 'broadcast']]))
    expect(inbox.unread).toBe(inbox.entries.filter((e) => e.addressed === 'direct' && !e.isRead).length)
  })

  it('73 and 79: the only code that changes a notification sets it read, and nothing else', () => {
    const src = join(import.meta.dirname, '../..')
    const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return files(path)
      return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
    })
    const changes = files(src).flatMap((f) => {
      const text = readFileSync(f, 'utf8')
      return [...text.matchAll(/(updateTable|deleteFrom)\(\s*'notification'\s*\)([^\n]*)/g)].map((m) => `${f.slice(src.length + 1)}: ${m[1]}${m[2]}`)
    })
    expect(changes).toEqual([
      "modules/notifications/notifications.repository.ts: updateTable.set({ is_read: 1, read_at: at }).where('id', '=', id).where('is_read', '=', 0))",
    ])
  })
})
