/**
 * Follow-up tasks and contact attempts (slice S12). No HTTP; a fresh seeded
 * database. Codes only (`conventions.md` §8). "Now" is 2026-09-06 10:00 in
 * the clinic, after the seed's last attempts.
 *
 * Seed facts relied on (`1209`): `ft-02` is Phạm Thị Ngọc's crown quote
 * (StillConsidering, from `v-06`, owner Phạm Thu Hà, due 09-07 09:00), tried
 * twice — `ca-02` NoAnswer, then `ca-03` Zalo CallbackRequested with a next
 * attempt 09-06 09:00. `ft-03` (InProgress) was due 09-04 — overdue. `ft-04`
 * (Open) last scheduled a callback for 09-03. `ft-01` is Done. `cc-04` is
 * Ngọc's still-considering choice with consent to be contacted; v-05 has no
 * such choice. `u-doc02` is on leave, `u-doc03` has left.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds, type Ids } from '../../shared/ids.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import type { Outcome } from './domain/follow-up.js'
import { getFollowUp, getFollowUpQueue } from './get-follow-ups.js'
import { logContactAttempt } from './log-contact-attempt.js'
import { openFollowUpTask, type OpenFollowUpTaskInput } from './open-follow-up-task.js'
import { recordChairChoice } from './record-chair-choice.js'
import { transitionTask } from './transition-task.js'

const open: TestDatabase[] = []
const clock = FixedClock('2026-09-06T03:00:00Z')
let ids: Ids = SeqIds('new')

function database(): TestDatabase {
  ids = SeqIds('new')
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

const attempt = (db: TestDatabase, taskId: string, outcome: Outcome, extra: { note?: string; next?: string } = {}) =>
  logContactAttempt({
    input: {
      taskId, channel: 'Phone', outcome, note: extra.note ?? null,
      next: extra.next === undefined ? null : { date: toLocalDate(extra.next.slice(0, 10)), time: toLocalTime(extra.next.slice(11)) },
    },
    tx: db.tx, clock, ids, staffId: 'u-rec01',
  })

const move = (db: TestDatabase, taskId: string, status: 'InProgress' | 'Done' | 'Cancelled', words: { outcome?: string; reason?: string } = {}) =>
  transitionTask({ input: { taskId, status, outcome: words.outcome ?? null, reason: words.reason ?? null }, tx: db.tx, clock })

const task = (db: TestDatabase, over: Partial<OpenFollowUpTaskInput>) =>
  openFollowUpTask({
    input: {
      personId: 'u-pat01', visitId: null, source: 'Manual', taskType: 'AfterCareCall', title: 'Check the extraction site',
      instructions: null, ownerId: 'u-rec01', dueDate: toLocalDate('2026-09-08'), dueTime: toLocalTime('09:00'), ...over,
    },
    tx: db.tx, clock, ids, staffId: 'u-rec01',
  })

const queueRow = (db: TestDatabase, id: string) => getFollowUpQueue(db.tx, clock, false).tasks.find((t) => t.id === id)

describe('golden — TT08 "Nếu chưa liên hệ được, ghi lần thử và thời điểm thử tiếp"', () => {
  it('ft-02: no answer → try again tomorrow → reached → done with an outcome; 123 holds it open until then', () => {
    const db = database()
    expect(queueRow(db, 'ft-02')).toMatchObject({
      status: 'Open', owner: 'Phạm Thu Hà', overdue: false,
      lastAttempt: { date: '2026-09-05', time: '09:00' }, nextAttempt: { date: '2026-09-06', time: '09:00' },
    })
    expect(refusal(() => move(db, 'ft-02', 'Done', { outcome: 'Booked' }))).toMatchObject({ code: 'FOLLOW_UP_NEXT_ATTEMPT_PENDING', status: 409 })

    expect(attempt(db, 'ft-02', 'NoAnswer', { next: '2026-09-07T09:00' })).toMatchObject({ taskStatus: 'InProgress', nextAttemptAt: '2026-09-07T02:00:00.000Z' })
    expect(queueRow(db, 'ft-02')).toMatchObject({ status: 'InProgress', lastAttempt: { time: '10:00' }, nextAttempt: { date: '2026-09-07', time: '09:00' } })
    expect(refusal(() => move(db, 'ft-02', 'Done'))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'outcome' })
    expect(refusal(() => move(db, 'ft-02', 'Done', { outcome: 'Booked' }))).toMatchObject({ code: 'FOLLOW_UP_NEXT_ATTEMPT_PENDING' })

    attempt(db, 'ft-02', 'Reached', { note: 'Wants the crown; booked for 12 Sep.' })
    expect(move(db, 'ft-02', 'Done', { outcome: 'Crown booked for 12 Sep.' })).toEqual({ id: 'ft-02', status: 'Done' })
    expect(queueRow(db, 'ft-02')).toBeUndefined()
    expect(getFollowUp(db.tx, clock, 'ft-02')).toMatchObject({ status: 'Done', outcome: 'Crown booked for 12 Sep.', attempts: { length: 4 } })
    expect(refusal(() => attempt(db, 'ft-02', 'Other'))).toMatchObject({ code: 'FOLLOW_UP_TASK_CLOSED', status: 409 })
  })

  it('the queue puts overdue work first, then by due time', () => {
    const db = database()
    const ids = getFollowUpQueue(db.tx, clock, false).tasks.map((t) => [t.id, t.overdue])
    expect(ids).toEqual([['ft-03', true], ['ft-04', true], ['ft-02', false]])
    expect(getFollowUpQueue(db.tx, clock, true).tasks.map((t) => t.id)).toContain('ft-01')
  })
})

describe('logContactAttempt — what each outcome must carry', () => {
  it.each([
    ['Reached', {}, 'note'],
    ['NoAnswer', {}, 'nextAttemptAt'],
    ['WrongNumber', { note: 'Number belongs to someone else' }, 'nextAttemptAt'],
    ['CallbackRequested', {}, 'nextAttemptAt'],
  ] as const)('%s without what it must carry is refused on that field', (outcome, extra, field) => {
    expect(refusal(() => attempt(database(), 'ft-04', outcome, extra))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field, status: 422 })
  })

  it('the next attempt must be after now; Declined needs nothing more', () => {
    const db = database()
    expect(refusal(() => attempt(db, 'ft-04', 'NoAnswer', { next: '2026-09-06T10:00' }))).toMatchObject({ code: 'FOLLOW_UP_NEXT_ATTEMPT_PAST', field: 'nextAttemptAt' })
    expect(attempt(db, 'ft-04', 'Declined')).toMatchObject({ outcome: 'Declined', nextAttemptAt: null, taskStatus: 'InProgress' })
  })

  it('rollback — a failure starting the task leaves no attempt behind', () => {
    const db = database()
    db.sqlite.exec(`CREATE TRIGGER fail_start BEFORE UPDATE OF status ON follow_up_task BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => attempt(db, 'ft-04', 'Declined')).toThrow('forced failure')
    expect(db.sqlite.prepare("SELECT count(*) AS n FROM contact_attempt WHERE task_id = 'ft-04'").get()).toEqual({ n: 1 })
    expect(db.sqlite.prepare("SELECT status FROM follow_up_task WHERE id = 'ft-04'").get()).toEqual({ status: 'Open' })
  })
})

describe('transitionTask — 122 and 123', () => {
  it('a closed task stays closed; cancelling needs a reason; a scheduled callback blocks the cancel', () => {
    const db = database()
    expect(refusal(() => move(db, 'ft-01', 'InProgress'))).toMatchObject({ code: 'FOLLOW_UP_TASK_CLOSED' })
    expect(refusal(() => move(db, 'ft-03', 'InProgress'))).toMatchObject({ code: 'FOLLOW_UP_ALREADY_IN_PROGRESS' })
    expect(refusal(() => move(db, 'ft-04', 'Cancelled'))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'reason' })
    expect(refusal(() => move(db, 'ft-04', 'Cancelled', { reason: 'Course not approved' }))).toMatchObject({ code: 'FOLLOW_UP_NEXT_ATTEMPT_PENDING' })
    expect(move(db, 'ft-04', 'InProgress').status).toBe('InProgress')
  })
})

describe('openFollowUpTask — 124, 125, 126', () => {
  it('a manual task for a person; the queue shows it with its owner', () => {
    const db = database()
    expect(task(db, {})).toMatchObject({ id: 'new-1', status: 'Open', dueAt: '2026-09-08T02:00:00.000Z' })
    expect(queueRow(db, 'new-1')).toMatchObject({ patient: 'Hoàng Văn Tuấn', owner: 'Phạm Thu Hà', taskType: 'AfterCareCall' })
  })

  it('124 — a task on Ngọc’s visit cannot name Tuấn', () => {
    expect(refusal(() => task(database(), { visitId: 'v-06' }))).toMatchObject({ code: 'FOLLOW_UP_PATIENT_MISMATCH', field: 'personId', status: 422 })
  })

  it('125 — an owner on leave, or one who has left, is refused', () => {
    const db = database()
    expect(refusal(() => task(db, { ownerId: 'u-doc02' }))).toMatchObject({ code: 'FOLLOW_UP_OWNER_NOT_ACTIVE', field: 'ownerId' })
    expect(refusal(() => task(db, { ownerId: 'u-doc03' }))).toMatchObject({ code: 'FOLLOW_UP_OWNER_NOT_ACTIVE', field: 'ownerId' })
  })

  it('126 — a still-considering task needs the choice, with consent to be contacted', () => {
    const db = database()
    const considering = (visitId: string) =>
      task(db, { personId: null, visitId, source: 'StillConsidering', taskType: 'NewTreatmentQuote', title: 'Appliance quote' })
    const choose = (contactAgreed: boolean) =>
      recordChairChoice({
        input: { visitId: 'v-05', choice: 'Considering', procedureId: null, patientConsent: false, contactAgreed, quotedAmountVnd: null, followUpTaskId: null, note: 'Thinking about the appliance' },
        tx: db.tx, clock, ids, staffId: 'u-doc04',
      })

    expect(refusal(() => task(db, { visitId: null, source: 'StillConsidering' }))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'visitId' })
    expect(refusal(() => considering('v-05'))).toMatchObject({ code: 'FOLLOW_UP_CONSIDERING_NO_CHOICE', field: 'visitId' })
    choose(false)
    expect(refusal(() => considering('v-05'))).toMatchObject({ code: 'FOLLOW_UP_CONSIDERING_NO_CHOICE' })
    choose(true)
    expect(considering('v-05').status).toBe('Open')
    expect(considering('v-06').visitId).toBe('v-06')
  })
})
