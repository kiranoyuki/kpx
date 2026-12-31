/**
 * "Lên ghế": the patient sits down, in one entry (`decisions.md`, 2026-12-22).
 *
 * The clinic used to need three sign-ins for this: the assistant marked the
 * chair ready, the desk sent the patient over, the assistant accepted. One
 * person types now, so one command records all three facts and who they
 * belong to. The two gates that are about the patient stay:
 *
 * | Rule | Code                           | Refused when |
 * |------|--------------------------------|--------------|
 * | —    | `VISIT_NOT_WAITING`            | the patient is already in the chair or past it |
 * | 94   | `VISIT_NEW_ISSUE_NOT_ASSESSED` | a new issue still waits for its assessment |
 * | 1    | `CHAIR_NOT_AVAILABLE`          | the chair is under repair, or removed |
 * | —    | `CHAIR_OCCUPIED`               | someone else is in that chair now |
 *
 * Rules 92 and 93 hold by construction: the chair is recorded Ready and the
 * handover Accepted in the same `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { getChair } from '../scheduling/scheduling.repository.js'
import { chairEntryRefusal } from './domain/chair-entry.js'
import { BEFORE_CHAIR } from './send-to-chair.js'
import {
  acceptHandoverRow,
  chairEntryFactsOf,
  getAppointmentForVisit,
  getReadinessOfAppointment,
  getVisit,
  insertHandover,
  insertReadiness,
  pendingHandover,
  setVisitChair,
  setVisitStatus,
  updateReadiness,
  visitInChair,
  type ReadinessWrite,
} from './visits.repository.js'

export interface SeatPatientInput {
  visitId: string
  /** Null keeps the booked chair. */
  chairId: string | null
  /** `app_user.id` of the doctor the patient sits down with, if it was said. */
  doctorUserId: string | null
  /** `app_user.id` of the assistant who seated them, if it was said. */
  assistantUserId: string | null
}

export interface SeatPatientDeps {
  input: SeatPatientInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export function seatPatient({ input, tx, clock, ids, staffId }: SeatPatientDeps): { id: string; status: 'InChair'; chairId: string } {
  return tx.write((t) => {
    const visit = getVisit(t, input.visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    if (!BEFORE_CHAIR.has(visit.status)) throw conflict('VISIT_NOT_WAITING', undefined, 'visitId')
    const refusal = chairEntryRefusal({ ...chairEntryFactsOf(t, visit.id), booked: false, toChairAccepted: true })
    if (refusal !== null) throw conflict(refusal, undefined, 'visitId')

    const chairId = input.chairId ?? visit.chair_id
    if (chairId === null) throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'chairId')
    const chair = getChair(t, chairId)
    if (chair === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'chairId')
    if (chair.status !== 'Available') throw conflict('CHAIR_NOT_AVAILABLE', undefined, 'chairId')
    if (visitInChair(t, chairId) !== undefined) throw conflict('CHAIR_OCCUPIED', undefined, 'chairId')

    const at = clock.now()
    const seatedBy = input.assistantUserId ?? staffId
    const appt = visit.appointment_id === null ? undefined : getAppointmentForVisit(t, visit.appointment_id)
    // The check belongs to the booked chair; sitting somewhere else leaves it alone.
    if (appt !== undefined && appt.chair_id === chairId) {
      const check = getReadinessOfAppointment(t, appt.id)
      const ready: ReadinessWrite = {
        appointmentId: appt.id, chairId, status: 'Ready', checkedBy: seatedBy, checkedAt: at,
        blockerReason: null, blockerOwnerId: null, expectedReadyAt: null, readyAt: at, note: null,
      }
      if (check === undefined) insertReadiness(t, ids.next(), ready)
      else if (check.status !== 'Ready') updateReadiness(t, check.id, ready)
    }

    const waiting = pendingHandover(t, visit.id, 'ToChair')
    const handoverId = waiting?.id ?? ids.next()
    if (waiting === undefined) {
      insertHandover(t, {
        id: handoverId, visitId: visit.id, kind: 'ToChair', fromUserId: staffId, sentAt: at,
        toUserId: input.doctorUserId, toRole: input.doctorUserId === null ? 'Assistant' : null,
      })
    }
    acceptHandoverRow(t, handoverId, seatedBy, at)
    setVisitChair(t, visit.id, chairId)
    setVisitStatus(t, visit.id, 'InChair')
    return { id: visit.id, status: 'InChair', chairId }
  })
}
