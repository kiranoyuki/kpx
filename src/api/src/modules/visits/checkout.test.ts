/**
 * The end of the visit (slice S11): the chair hands the patient back, the desk
 * accepts, collects what is left after the chair, and closes. No HTTP; a fresh
 * seeded database. Codes only (`conventions.md` §8).
 *
 * Seed facts relied on (`1209`, `0609`): Phạm Thị Ngọc's walk-in `v-06` is at
 * Checkout; the chair's ticket `h-08` (from `u-ast01` to the desk) is still
 * Pending. Her filling `il-08` on `inv-05` is 2,160,000 after discount, with
 * 1,000,000 paid and a 500,000 deposit applied: 660,000 left. Her only task,
 * `ft-02`, is the crown quote — not a payment follow-up. `v-05` is InChair,
 * `v-08` Waiting, `v-01` Closed. `u-rec01` is the desk.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { recordPayment } from '../billing/record-payment.js'
import { acceptHandover } from './accept-handover.js'
import { addVisitWait } from './add-visit-wait.js'
import { closeVisit } from './close-visit.js'
import { declineHandover } from './decline-handover.js'
import { getCheckout } from './get-checkout.js'
import { openFollowUpTask, type TaskType } from './open-follow-up-task.js'
import { sendToDesk } from './send-to-desk.js'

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

const close = (db: TestDatabase, visitId = 'v-06') => closeVisit({ visitId, tx: db.tx, clock, ids: SeqIds('rpl-close'), staffId: 'u-rec01' })
const accept = (db: TestDatabase, handoverId = 'h-08') => acceptHandover({ handoverId, tx: db.tx, clock, staffId: 'u-rec01' })
const blockers = (db: TestDatabase, visitId = 'v-06') => getCheckout(db.tx, visitId).blockers

const toDesk = (db: TestDatabase, visitId: string, actualWorkNote = 'Scale and polish; gums healthy.', prefix = 'h-new') =>
  sendToDesk({
    input: {
      visitId, toUserId: null, actualWorkNote, deferredNote: null, extraWorkNote: 'Fluoride varnish added.',
      nextVisitNote: 'Recall in six months.', followUpNote: null,
    },
    tx: db.tx, clock, ids: SeqIds(prefix), staffId: 'u-ast01',
  })

const task = (db: TestDatabase, taskType: TaskType, visitId = 'v-06') =>
  openFollowUpTask({
    input: {
      visitId, personId: null, source: 'VisitClose', taskType, title: 'Collect the rest of the filling', instructions: null, ownerId: 'u-rec01',
      dueDate: toLocalDate('2026-09-07'), dueTime: toLocalTime('09:00'),
    },
    tx: db.tx, clock, ids: SeqIds('ft-new'), staffId: 'u-rec01',
  })

const collectTheRest = (db: TestDatabase) =>
  recordPayment({
    input: {
      invoiceId: 'inv-05', amountVnd: 660_000, method: 'Cash', referenceNumber: null, notes: null,
      timing: 'PostChair', visitId: 'v-06', allocations: [{ invoiceLineId: 'il-08', amountVnd: 660_000 }],
      idempotencyKey: 'k-close',
    },
    tx: db.tx, clock, ids: SeqIds('pay-new'), actingUserId: 'u-rec01',
  })

const visit = (db: TestDatabase, id: string) =>
  db.sqlite.prepare('SELECT status, left_chair_at, closed_at, closed_by FROM visit WHERE id = ?').get(id)

describe('golden — TT07 "Khi đã dặn dò, số dư bằng 0 và không còn việc trực tiếp, cho khách về từ ghế"', () => {
  it('the desk reads the ticket, accepts it, collects the 660,000 after the chair, and closes', () => {
    const db = database()
    const before = getCheckout(db.tx, 'v-06')
    expect(before.handover).toMatchObject({
      id: 'h-08', status: 'Pending', actualWorkNote: 'MOD composite on 37 placed. Patient tolerated well.',
      followUpNote: 'Patient is still considering the crown quote.', openTaskOwner: 'Phạm Thu Hà',
    })
    expect(before.balance).toEqual({ chargedVnd: 2_160_000, paidVnd: 1_000_000, depositAppliedVnd: 500_000, balanceVnd: 660_000 })
    expect(before.blockers).toEqual(['VISIT_CLOSE_BLOCKED', 'VISIT_CLOSE_BALANCE'])
    expect(refusal(() => close(db))).toMatchObject({ code: 'VISIT_CLOSE_BLOCKED', status: 409 })

    accept(db)
    expect(blockers(db)).toEqual(['VISIT_CLOSE_BALANCE'])
    expect(refusal(() => close(db))).toMatchObject({ code: 'VISIT_CLOSE_BALANCE', status: 409 })

    collectTheRest(db)
    expect(getCheckout(db.tx, 'v-06').balance.balanceVnd).toBe(0)
    expect(blockers(db)).toEqual([])

    expect(close(db)).toEqual({ id: 'v-06', status: 'Closed', closedAt: '2026-09-04T10:00:00.000Z' })
    expect(visit(db, 'v-06')).toMatchObject({ status: 'Closed', closed_by: 'u-rec01', left_chair_at: '2026-09-03 03:30:00' })
    expect(blockers(db)).toEqual(['VISIT_NOT_OPEN'])
  })
})

describe('closeVisit — rule 96, money still owed', () => {
  it('closes with a balance once someone owns collecting it (a payment follow-up)', () => {
    const db = database()
    accept(db)
    expect(task(db, 'PaymentFollowUp')).toMatchObject({ id: 'ft-new-1', status: 'Open', dueAt: '2026-09-07T02:00:00.000Z' })
    expect(getCheckout(db.tx, 'v-06').tasks.map((t) => [t.taskType, t.owner])).toEqual([
      ['NewTreatmentQuote', 'Phạm Thu Hà'],
      ['PaymentFollowUp', 'Phạm Thu Hà'],
    ])

    expect(close(db).status).toBe('Closed')
  })

  it('an aftercare call is not a payment follow-up; the crown-quote task (ft-02) is not either', () => {
    const db = database()
    accept(db)
    task(db, 'AfterCareCall')

    expect(refusal(() => close(db))).toMatchObject({ code: 'VISIT_CLOSE_BALANCE' })
  })

  it('a follow-up is opened only on an open visit, owned by a staff member', () => {
    const db = database()
    expect(refusal(() => task(db, 'PaymentFollowUp', 'v-01'))).toMatchObject({ code: 'VISIT_NOT_OPEN', field: 'visitId' })
    expect(
      refusal(() =>
        openFollowUpTask({
          input: { visitId: 'v-06', personId: null, source: 'VisitClose', taskType: 'Other', title: 'x', instructions: null, ownerId: 'u-pat01', dueDate: toLocalDate('2026-09-07'), dueTime: toLocalTime('09:00') },
          tx: db.tx, clock, ids: SeqIds('ft-new'), staffId: 'u-rec01',
        }),
      ),
    ).toMatchObject({ code: 'FOLLOW_UP_OWNER_NOT_ACTIVE', field: 'ownerId' })
  })
})

describe('closeVisit — gate order', () => {
  it('a closed visit, then one still in the chair, then 95 before 96', () => {
    const db = database()
    expect(refusal(() => close(db, 'v-01'))).toMatchObject({ code: 'VISIT_NOT_OPEN' })
    expect(refusal(() => close(db, 'v-05'))).toMatchObject({ code: 'VISIT_NOT_AT_CHECKOUT' })
    expect(blockers(db, 'v-05')).toEqual(['VISIT_NOT_AT_CHECKOUT', 'VISIT_CLOSE_BLOCKED'])
  })

  it('rule 95 — an open wait blocks closing even with the ticket accepted and nothing owed', () => {
    const db = database()
    accept(db)
    collectTheRest(db)
    addVisitWait({
      input: { visitId: 'v-06', reason: 'PaymentPending', detail: 'Transfer not yet seen', ownerId: 'u-acc01', expectedTime: null, blocksChair: false },
      tx: db.tx, clock, ids: SeqIds('vw-new'),
    })

    expect(refusal(() => close(db))).toMatchObject({ code: 'VISIT_CLOSE_BLOCKED' })
  })

  it('rule 95 — a declined ticket is not an accepted one', () => {
    const db = database()
    collectTheRest(db)
    declineHandover({ input: { handoverId: 'h-08', reason: 'Notes do not mention the crown quote' }, tx: db.tx, staffId: 'u-rec01' })

    expect(refusal(() => close(db))).toMatchObject({ code: 'VISIT_CLOSE_BLOCKED' })
  })
})

describe('sendToDesk — the patient leaves the chair', () => {
  it('v-05 goes to Checkout with left_chair_at now; the ticket waits for whoever is on the desk', () => {
    const db = database()
    expect(toDesk(db, 'v-05')).toEqual({
      id: 'h-new-1', visitId: 'v-05', kind: 'ToDesk', status: 'Pending', sentAt: '2026-09-04T10:00:00.000Z', visitStatus: 'Checkout',
    })
    expect(visit(db, 'v-05')).toMatchObject({ status: 'Checkout', left_chair_at: '2026-09-04T10:00:00.000Z' })
    expect(getCheckout(db.tx, 'v-05').handover).toMatchObject({
      status: 'Pending', to: null, from: 'Đỗ Văn Nam', extraWorkNote: 'Fluoride varnish added.', deferredNote: null,
    })
    expect(refusal(() => toDesk(db, 'v-05'))).toMatchObject({ code: 'HANDOVER_ALREADY_PENDING' })
  })

  it('refuses without a note of the work done, and for a patient not in the chair', () => {
    const db = database()
    expect(refusal(() => toDesk(db, 'v-05', '   '))).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'actualWorkNote', status: 422 })
    expect(refusal(() => toDesk(db, 'v-08'))).toMatchObject({ code: 'VISIT_NOT_IN_CHAIR' })
    expect(refusal(() => toDesk(db, 'v-01'))).toMatchObject({ code: 'VISIT_NOT_OPEN' })
  })

  it('after the desk declines, the chair sends a new ticket; the first leave-the-chair time stays', () => {
    const db = database()
    declineHandover({ input: { handoverId: 'h-08', reason: 'Notes do not mention the crown quote' }, tx: db.tx, staffId: 'u-rec01' })
    toDesk(db, 'v-06', 'MOD composite on 37; crown quote 36 given, patient considering.')

    expect(getCheckout(db.tx, 'v-06').handover).toMatchObject({ id: 'h-new-1', status: 'Pending' })
    expect(visit(db, 'v-06')).toMatchObject({ left_chair_at: '2026-09-03 03:30:00' })
    accept(db, 'h-new-1')
    expect(refusal(() => toDesk(db, 'v-06', 'again', 'h-again'))).toMatchObject({ code: 'VISIT_NOT_IN_CHAIR' })
  })

  it('rollback — a failure moving the visit to Checkout leaves no ticket and the patient in the chair', () => {
    const db = database()
    db.sqlite.exec(`CREATE TRIGGER fail_leave BEFORE UPDATE OF status ON visit BEGIN SELECT RAISE(ABORT, 'forced failure'); END`)

    expect(() => toDesk(db, 'v-05')).toThrow('forced failure')
    expect(visit(db, 'v-05')).toMatchObject({ status: 'InChair', left_chair_at: null })
    expect(db.sqlite.prepare("SELECT count(*) AS n FROM visit_handover WHERE visit_id = 'v-05' AND kind = 'ToDesk'").get()).toEqual({ n: 0 })
  })

  it('a named receptionist must be someone who can sign in', () => {
    const db = database()
    const sent = () =>
      sendToDesk({
        input: { visitId: 'v-05', toUserId: 'u-pat01', actualWorkNote: 'Done', deferredNote: null, extraWorkNote: null, nextVisitNote: null, followUpNote: null },
        tx: db.tx, clock, ids: SeqIds('h-new'), staffId: 'u-ast01',
      })

    expect(refusal(sent)).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'toUserId' })
  })
})
