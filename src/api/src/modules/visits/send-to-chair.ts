/**
 * Reception hands the patient over to the chair (slice S8.3, AT01: "Báo tiếp
 * tân 'Ghế sẵn sàng'"): a ToChair ticket, Pending until the assistant accepts.
 * The visit turns ReadyForChair while the ticket waits.
 *
 * The ticket goes to a named person, or to whichever assistant takes it
 * (`to_role = 'Assistant'`). Rules 92 and 94 are checked here too, so the desk
 * hears "the chair is not ready" before walking the patient over; they are
 * checked again when the assistant accepts, because the answer can change.
 *
 * | Rule | Code                           | When |
 * |------|--------------------------------|------|
 * | 92   | `VISIT_CHAIR_NOT_READY`        | the booked chair's check is not Ready |
 * | 94   | `VISIT_NEW_ISSUE_NOT_ASSESSED` | a new issue still waits on a doctor |
 * | —    | `VISIT_NOT_WAITING`            | the visit is already in the chair or past it |
 * | —    | `HANDOVER_ALREADY_PENDING`     | a ToChair ticket is already waiting (`uq_handover_pending`) |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { chairEntryRefusal } from './domain/chair-entry.js'
import {
  chairEntryFactsOf,
  CLOSED_VISIT_STATUSES,
  getVisit,
  insertHandover,
  isOwnerEligible,
  pendingHandover,
  setVisitStatus,
} from './visits.repository.js'

/** A visit still waiting for the chair; anything later has already been handed over. */
export const BEFORE_CHAIR = new Set(['Waiting', 'InConsult', 'ReadyForChair'])

export interface SendToChairInput {
  visitId: string
  /** A named assistant, or null for whichever assistant takes it. */
  toUserId: string | null
}

export interface SendToChairDeps {
  input: SendToChairInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface SentHandover {
  id: string
  visitId: string
  kind: 'ToChair'
  status: 'Pending'
  sentAt: string
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

export function sendToChair({ input, tx, clock, ids, staffId }: SendToChairDeps): SentHandover {
  return tx.write((t) => {
    const visit = getVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    if (CLOSED.has(visit.status)) throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')
    if (!BEFORE_CHAIR.has(visit.status)) throw conflict('VISIT_NOT_WAITING', undefined, 'visitId')
    if (input.toUserId !== null && !isOwnerEligible(t, input.toUserId)) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'toUserId')
    }

    // The acceptance is what this ticket is for, so only 92 and 94 can refuse now.
    const refusal = chairEntryRefusal({ ...chairEntryFactsOf(t, visit.id), toChairAccepted: true })
    if (refusal !== null) throw conflict(refusal, undefined, 'visitId')
    if (pendingHandover(t, visit.id, 'ToChair') !== undefined) {
      throw conflict('HANDOVER_ALREADY_PENDING', undefined, 'visitId')
    }

    const sent: SentHandover = { id: ids.next(), visitId: visit.id, kind: 'ToChair', status: 'Pending', sentAt: clock.now() }
    insertHandover(t, {
      ...sent,
      fromUserId: staffId,
      toUserId: input.toUserId,
      toRole: input.toUserId === null ? 'Assistant' : null,
    })
    setVisitStatus(t, visit.id, 'ReadyForChair')
    return sent
  })
}
