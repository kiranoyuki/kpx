/**
 * Record why a visit is waiting, who owns the fix, and when it should clear
 * (slice S7.3; module 12's `visit_wait`). The queue shows the oldest open wait
 * that blocks the chair, so the desk can answer "why am I still waiting?"
 * with a reason, a person and a time.
 *
 * The expected time is clinic wall time on the clinic's today, as the desk
 * would say it ("the lab promised 10:40"); it is stored as the instant that
 * names (`conventions.md` §4). When the wait started is the server's clock.
 *
 * | Code                  | When |
 * |-----------------------|------|
 * | `VISIT_NOT_OPEN`      | the visit is Closed or the patient left; nobody is waiting |
 * | `REFERENCED_ROW_MISSING` on `ownerId` | the owner does not reach the staff portal |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, instantOfSlot, type LocalTime } from '../../shared/time.js'
import { CLOSED_VISIT_STATUSES, getVisit, insertWait, isOwnerEligible } from './visits.repository.js'

export const WAIT_REASONS = [
  'ChairNotReady', 'MissingSupplies', 'LabNotBack', 'PaymentPending',
  'DoctorBusy', 'NewIssueAssessment', 'Other',
] as const
export type WaitReason = (typeof WAIT_REASONS)[number]

export interface AddVisitWaitInput {
  visitId: string
  reason: WaitReason
  detail: string | null
  ownerId: string
  /** Clinic wall time today, `HH:MM`, or null when nobody can say. */
  expectedTime: LocalTime | null
  blocksChair: boolean
}

export interface AddVisitWaitDeps {
  input: AddVisitWaitInput
  tx: Transactor
  clock: Clock
  ids: Ids
}

export interface AddedWait {
  id: string
  visitId: string
  reason: WaitReason
  startedAt: string
  expectedReadyAt: string | null
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

export function addVisitWait({ input, tx, clock, ids }: AddVisitWaitDeps): AddedWait {
  // Other says nothing by itself; the desk has to say what it is.
  if (input.reason === 'Other' && (input.detail ?? '').trim() === '') {
    throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'detail')
  }

  return tx.write((t) => {
    const visit = getVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    if (CLOSED.has(visit.status)) throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')
    if (!isOwnerEligible(t, input.ownerId)) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'ownerId')
    }

    const now = clock.now()
    const wait: AddedWait = {
      id: ids.next(),
      visitId: visit.id,
      reason: input.reason,
      startedAt: now,
      expectedReadyAt: input.expectedTime === null ? null : instantOfSlot(clinicDateOf(now), input.expectedTime),
    }
    insertWait(t, { ...wait, detail: input.detail, ownerId: input.ownerId, blocksChair: input.blocksChair })
    return wait
  })
}
