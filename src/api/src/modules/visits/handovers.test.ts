/**
 * The handover to the chair on its own (slice S8.3): no HTTP, a fresh seeded
 * database. Codes only (`conventions.md` §8).
 *
 * Seed facts relied on (`0309`, `1209`): `ap-04` is Bùi Thị Hạnh's booking in
 * Ghế 1, whose chair check `cr-01` is Blocked. `v-08` is a walk-in (Lý Văn
 * Hùng) waiting on the lab. `v-05` is already InChair. `u-rec01` is reception,
 * `u-ast01` the assistant, `u-doc01` a doctor.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { acceptHandover } from './accept-handover.js'
import { declineHandover } from './decline-handover.js'
import { getPendingHandovers } from './get-pending-handovers.js'
import { getQueue } from './get-queue.js'
import { openVisit } from './open-visit.js'
import { reportNewIssue } from './report-new-issue.js'
import { resolveVisitWait } from './resolve-visit-wait.js'
import { sendToChair } from './send-to-chair.js'
import { setChairReadiness } from './set-chair-readiness.js'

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

/** Bùi Thị Hạnh arrives for ap-04; returns the new visit id. */
const arriveBooked = (db: TestDatabase): string =>
  openVisit({
    input: { personId: 'u-prv01', appointmentId: 'ap-04', reason: 'Follow-up, already paid', path: 'Followup', waitingArea: null, notes: null },
    tx: db.tx, clock, ids: SeqIds('v-new'), staffId: 'u-rec01',
  }).id

const chair = (db: TestDatabase, status: 'Ready' | 'Blocked') =>
  setChairReadiness({
    input: {
      appointmentId: 'ap-04', chairId: 'ch-01', status, expectedTime: null, note: null,
      blockerReason: status === 'Blocked' ? 'Previous patient still in the chair' : null,
      blockerOwnerId: status === 'Blocked' ? 'u-ast01' : null,
    },
    tx: db.tx, clock, ids: SeqIds('cr-new'), staffId: 'u-ast01',
  })

const send = (db: TestDatabase, visitId: string, toUserId: string | null = null, prefix = 'h-new') =>
  sendToChair({ input: { visitId, toUserId }, tx: db.tx, clock, ids: SeqIds(prefix), staffId: 'u-rec01' })

const accept = (db: TestDatabase, handoverId: string, staffId = 'u-ast01') =>
  acceptHandover({ handoverId, tx: db.tx, clock, staffId })

const visitStatus = (db: TestDatabase, id: string) =>
  (db.sqlite.prepare('SELECT status FROM visit WHERE id = ?').get(id) as { status: string }).status

const ticketStatus = (db: TestDatabase, id: string) =>
  (db.sqlite.prepare('SELECT status FROM visit_handover WHERE id = ?').get(id) as { status: string }).status

describe('golden — "Tái khám đã trả đủ, ghế còn bận"', () => {
  it('the desk cannot send her while the chair is busy; Ready → handed over → accepted → InChair', () => {
    const db = database()
    const visitId = arriveBooked(db)

    expect(refusal(() => send(db, visitId))).toMatchObject({ code: 'VISIT_CHAIR_NOT_READY', status: 409 })
    expect(getQueue(db.tx, clock).queue.find((e) => e.visitId === visitId)?.chairReadiness?.status).toBe('Blocked')

    chair(db, 'Ready')
    const sent = send(db, visitId)
    expect(sent).toMatchObject({ id: 'h-new-1', kind: 'ToChair', status: 'Pending' })
    expect(visitStatus(db, visitId)).toBe('ReadyForChair')
    expect(getQueue(db.tx, clock).queue.find((e) => e.visitId === visitId)?.toChair).toMatchObject({ id: 'h-new-1', to: null, toRole: 'Assistant' })

    const done = accept(db, sent.id)

    expect(done).toMatchObject({ kind: 'ToChair', visitStatus: 'InChair', acceptedAt: '2026-09-04T10:00:00.000Z' })
    expect(visitStatus(db, visitId)).toBe('InChair')
    expect(db.sqlite.prepare("SELECT status, accepted_by FROM visit_handover WHERE id = 'h-new-1'").get())
      .toEqual({ status: 'Accepted', accepted_by: 'u-ast01' })
  })
})

describe('sendToChair', () => {
  it('a walk-in has no booked chair to check; a ticket can go to a named assistant', () => {
    const db = database()

    const sent = send(db, 'v-08', 'u-ast01')

    expect(getPendingHandovers(db.tx)).toContainEqual(expect.objectContaining({ id: sent.id, patient: 'Lý Văn Hùng', to: 'Đỗ Văn Nam', toRole: null }))
  })

  it('one ticket at a time per visit', () => {
    const db = database()
    send(db, 'v-08')

    expect(refusal(() => send(db, 'v-08', null, 'h-again'))).toMatchObject({ code: 'HANDOVER_ALREADY_PENDING', status: 409 })
  })

  it('a patient already in the chair is not sent again', () => {
    const db = database()

    expect(refusal(() => send(db, 'v-05'))).toMatchObject({ code: 'VISIT_NOT_WAITING', status: 409 })
  })
})

describe('acceptHandover and declineHandover', () => {
  it('100 — a doctor cannot take a ticket sent to the assistants; nothing changes', () => {
    const db = database()
    const sent = send(db, 'v-08')

    expect(refusal(() => accept(db, sent.id, 'u-doc01'))).toMatchObject({ code: 'HANDOVER_ROLE_MISMATCH', status: 409 })
    expect([ticketStatus(db, sent.id), visitStatus(db, 'v-08')]).toEqual(['Pending', 'ReadyForChair'])
  })

  it('the sender cannot accept their own ticket', () => {
    const db = database()
    const sent = send(db, 'v-08', 'u-rec01')

    expect(refusal(() => accept(db, sent.id, 'u-rec01'))).toMatchObject({ code: 'HANDOVER_SELF_ACCEPT' })
  })

  it('101 — a declined ticket is kept and final; the visit waits again and a new ticket can be raised', () => {
    const db = database()
    const sent = send(db, 'v-08')

    const declined = declineHandover({ input: { handoverId: sent.id, reason: 'Chair 3 still being cleaned' }, tx: db.tx, staffId: 'u-ast01' })

    expect(declined).toMatchObject({ visitStatus: 'Waiting' })
    expect(refusal(() => accept(db, sent.id))).toMatchObject({ code: 'HANDOVER_DECLINED_FINAL', status: 409 })
    expect(send(db, 'v-08', null, 'h-second').id).toBe('h-second-1')
    expect(db.sqlite.prepare("SELECT declined_reason FROM visit_handover WHERE id = ?").get(sent.id))
      .toEqual({ declined_reason: 'Chair 3 still being cleaned' })
  })

  it('rollback — the chair went Blocked after sending: 92 refuses, and the acceptance is undone', () => {
    const db = database()
    const visitId = arriveBooked(db)
    chair(db, 'Ready')
    const sent = send(db, visitId)
    chair(db, 'Blocked')

    expect(refusal(() => accept(db, sent.id))).toMatchObject({ code: 'VISIT_CHAIR_NOT_READY' })
    expect([ticketStatus(db, sent.id), visitStatus(db, visitId)]).toEqual(['Pending', 'ReadyForChair'])
  })

  it('rollback — a new issue reported after sending: 94 refuses, and the acceptance is undone', () => {
    const db = database()
    const sent = send(db, 'v-08')
    reportNewIssue({ input: { visitId: 'v-08', detail: 'New pain upper right', doctorUserId: 'u-doc01' }, tx: db.tx, clock, ids: SeqIds('vw-new') })

    expect(refusal(() => accept(db, sent.id))).toMatchObject({ code: 'VISIT_NEW_ISSUE_NOT_ASSESSED' })
    expect([ticketStatus(db, sent.id), visitStatus(db, 'v-08')]).toEqual(['Pending', 'ReadyForChair'])
  })
})

describe('reportNewIssue — rule 94', () => {
  it('opens an assessment owned by the doctor; the chair waits until it is resolved', () => {
    const db = database()

    const reported = reportNewIssue({
      input: { visitId: 'v-08', detail: 'Says the lower left is sensitive too', doctorUserId: 'u-doc01' },
      tx: db.tx, clock, ids: SeqIds('vw-new'),
    })

    expect(reported).toEqual({ visitId: 'v-08', waitId: 'vw-new-1', assessmentRequestedAt: '2026-09-04T10:00:00.000Z' })
    expect(getQueue(db.tx, clock).queue.find((e) => e.visitId === 'v-08')?.newIssuePending).toBe(true)
    expect(refusal(() => send(db, 'v-08'))).toMatchObject({ code: 'VISIT_NEW_ISSUE_NOT_ASSESSED', status: 409 })

    resolveVisitWait({ input: { waitId: 'vw-new-1', note: 'No new caries; existing lesion.' }, tx: db.tx, clock, staffId: 'u-doc01' })

    expect(send(db, 'v-08').status).toBe('Pending')
  })

  it('the assessment belongs to a working doctor', () => {
    const db = database()
    const report = (doctorUserId: string) =>
      reportNewIssue({ input: { visitId: 'v-08', detail: 'x', doctorUserId }, tx: db.tx, clock, ids: SeqIds('vw-new') })

    expect(refusal(() => report('u-ast01'))).toMatchObject({ code: 'ASSESSOR_NOT_DOCTOR', field: 'doctorUserId' })
    expect(refusal(() => report('u-doc02'))).toMatchObject({ code: 'ASSESSOR_NOT_DOCTOR' })
  })
})
