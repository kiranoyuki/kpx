/**
 * The incoming person answers a staff change (slice S8.5). Accepting is the
 * evidence the handover happened — from now on they are responsible.
 * Declining needs a reason ("still with the ortho patient") and keeps the
 * outgoing person in charge. Either way the row stays as history.
 *
 * Accept and decline are two verbs (`conventions.md` §9) sharing one guard,
 * so they live together here.
 *
 * | Rule | Code                         | When |
 * |------|------------------------------|------|
 * | 104  | `STAFF_CHANGE_VISIT_CLOSED`  | the visit closed while the change waited |
 * | —    | `STAFF_CHANGE_NOT_INCOMING`  | only the person taking over can answer |
 * | —    | `STAFF_CHANGE_NOT_PENDING`   | it was already answered |
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { answerStaffChange, CLOSED_VISIT_STATUSES, getStaffChange, type StaffChangeRow } from './visits.repository.js'

export interface AnsweredStaffChange {
  id: string
  visitId: string
  status: 'Accepted' | 'Declined'
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

function guard(t: Tx, id: string, staffId: string): StaffChangeRow {
  const change = getStaffChange(t, id)
  if (change === undefined) throw notFound('NOT_FOUND')
  if (change.to_user_id !== staffId) throw conflict('STAFF_CHANGE_NOT_INCOMING', undefined, 'staffChangeId')
  if (change.status !== 'Pending') throw conflict('STAFF_CHANGE_NOT_PENDING', undefined, 'staffChangeId')
  if (CLOSED.has(change.visit_status)) throw conflict('STAFF_CHANGE_VISIT_CLOSED', undefined, 'visitId')
  return change
}

export function acceptStaffChange(deps: { id: string; tx: Transactor; clock: Clock; staffId: string }): AnsweredStaffChange {
  return deps.tx.write((t) => {
    const change = guard(t, deps.id, deps.staffId)
    answerStaffChange(t, change.id, { acceptedAt: deps.clock.now() })
    return { id: change.id, visitId: change.visit_id, status: 'Accepted' }
  })
}

export function declineStaffChange(deps: { id: string; reason: string; tx: Transactor; staffId: string }): AnsweredStaffChange {
  const reason = deps.reason.trim()
  if (reason === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'reason')
  return deps.tx.write((t) => {
    const change = guard(t, deps.id, deps.staffId)
    answerStaffChange(t, change.id, { declinedReason: reason })
    return { id: change.id, visitId: change.visit_id, status: 'Declined' }
  })
}
