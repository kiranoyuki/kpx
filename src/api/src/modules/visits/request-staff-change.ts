/**
 * Ask another doctor or assistant to take over mid-visit (slice S8.5): "Dr
 * Quỳnh is called to an emergency; Dr Minh, please take the filling". The
 * request is Pending, and the outgoing person stays responsible until the
 * incoming person accepts it.
 *
 * Who is handing over is named, not guessed: a walk-in has no booked doctor,
 * and a booked one may already have changed hands.
 *
 * | Rule | Code                                 | When |
 * |------|--------------------------------------|------|
 * | 102  | `STAFF_CHANGE_ROLE_MISMATCH`         | the outgoing or incoming person does not hold the role being handed over |
 * | 103  | `STAFF_CHANGE_INCOMING_NOT_BOOKABLE` | the incoming person is not working now (OnLeave, Departed) |
 * | —    | `STAFF_CHANGE_SAME_PERSON`           | handing over to oneself |
 * | —    | `STAFF_CHANGE_ALREADY_PENDING`       | a change for this role is already waiting (`uq_staff_change_pending`) |
 * | —    | `VISIT_NOT_OPEN`                     | the visit is closed |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import {
  CLOSED_VISIT_STATUSES,
  getStaffMember,
  getVisit,
  insertStaffChange,
  pendingStaffChange,
} from './visits.repository.js'

export const HANDOVER_ROLES = ['Doctor', 'Assistant'] as const
export type HandoverRole = (typeof HANDOVER_ROLES)[number]

export interface RequestStaffChangeInput {
  visitId: string
  role: HandoverRole
  fromStaffId: string
  toStaffId: string
  reason: string
  workInProgressNote: string | null
  pendingNote: string | null
}

export interface RequestStaffChangeDeps {
  input: RequestStaffChangeInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface RequestedStaffChange {
  id: string
  visitId: string
  role: HandoverRole
  status: 'Pending'
  requestedAt: string
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)
const BOOKABLE = new Set(['Active', 'Intern'])

export function requestStaffChange({ input, tx, clock, ids, staffId }: RequestStaffChangeDeps): RequestedStaffChange {
  const reason = input.reason.trim()
  if (reason === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'reason')
  if (input.fromStaffId === input.toStaffId) throw unprocessable('STAFF_CHANGE_SAME_PERSON', undefined, 'toStaffId')

  return tx.write((t) => {
    const visit = getVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    if (CLOSED.has(visit.status)) throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')

    const from = getStaffMember(t, input.fromStaffId)
    const to = getStaffMember(t, input.toStaffId)
    if (from === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'fromStaffId')
    if (to === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'toStaffId')
    if (from.role !== input.role) throw unprocessable('STAFF_CHANGE_ROLE_MISMATCH', undefined, 'fromStaffId')
    if (to.role !== input.role) throw unprocessable('STAFF_CHANGE_ROLE_MISMATCH', undefined, 'toStaffId')
    if (!BOOKABLE.has(to.employment_status)) {
      throw unprocessable('STAFF_CHANGE_INCOMING_NOT_BOOKABLE', undefined, 'toStaffId')
    }
    if (pendingStaffChange(t, visit.id, input.role) !== undefined) {
      throw conflict('STAFF_CHANGE_ALREADY_PENDING', undefined, 'role')
    }

    const change: RequestedStaffChange = {
      id: ids.next(), visitId: visit.id, role: input.role, status: 'Pending', requestedAt: clock.now(),
    }
    insertStaffChange(t, {
      ...change,
      fromStaffId: input.fromStaffId,
      toStaffId: input.toStaffId,
      reason,
      workInProgressNote: input.workInProgressNote,
      pendingNote: input.pendingNote,
      requestedBy: staffId,
    })
    return change
  })
}
