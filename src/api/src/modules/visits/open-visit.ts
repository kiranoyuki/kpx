/**
 * Open a visit: the patient is at the desk and goes onto the queue (slice S7,
 * TT02: "Hoàn tất khi bệnh nhân xuất hiện đúng một lần trên hàng chờ").
 *
 * A booked patient's visit points at their appointment and takes its chair; a
 * walk-in has no appointment and arrives as `source = 'WalkIn'`. Either way the
 * arrival time is the server's clock, never the client's (`conventions.md` §4).
 *
 * | Rule | Code                               | Where |
 * |------|------------------------------------|-------|
 * | 90   | `VISIT_APPOINTMENT_OTHER_PERSON`   | the appointment is someone else's |
 * | 91   | `VISIT_APPOINTMENT_NOT_ATTENDABLE` | the appointment was Cancelled or NoShow |
 * | —    | `VISIT_ALREADY_OPEN`               | the person is already on the queue (`uq_visit_open_person`) |
 * | —    | `VISIT_APPOINTMENT_ALREADY_USED`   | another visit already attended this appointment |
 *
 * The two unnumbered refusals are checked inside the same synchronous write as
 * the insert, so nothing can slip between the check and the row. The unique
 * index stays as the backstop: if it ever fires, it is still a 409.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import {
  getAppointmentForVisit,
  getPerson,
  insertVisit,
  openVisitOfPerson,
  visitOfAppointment,
} from './visits.repository.js'

export const VISIT_PATHS = ['ExamOnly', 'TreatToday', 'Followup'] as const
export type VisitPath = (typeof VISIT_PATHS)[number]

export interface OpenVisitInput {
  personId: string
  /** Absent for a walk-in. */
  appointmentId: string | null
  reason: string
  path: VisitPath | null
  waitingArea: string | null
  notes: string | null
}

export interface OpenVisitDeps {
  input: OpenVisitInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface OpenedVisit {
  id: string
  personId: string
  appointmentId: string | null
  source: 'Booked' | 'WalkIn'
  status: 'Waiting'
  arrivedAt: string
}

/** Rule 91: these appointments did not happen, so nobody can attend them. */
const NOT_ATTENDABLE = new Set(['Cancelled', 'NoShow'])

export function openVisit({ input, tx, clock, ids, staffId }: OpenVisitDeps): OpenedVisit {
  if (input.reason.trim() === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'reason')

  return tx.write((t) => {
    if (getPerson(t, input.personId) === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'personId')
    }

    let chairId: string | null = null
    if (input.appointmentId !== null) {
      const appt = getAppointmentForVisit(t, input.appointmentId)
      if (appt === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'appointmentId')
      if (appt.person_id !== input.personId) {
        throw unprocessable('VISIT_APPOINTMENT_OTHER_PERSON', undefined, 'appointmentId')
      }
      if (NOT_ATTENDABLE.has(appt.status)) {
        throw conflict('VISIT_APPOINTMENT_NOT_ATTENDABLE', undefined, 'appointmentId')
      }
      if (visitOfAppointment(t, appt.id) !== undefined) {
        throw conflict('VISIT_APPOINTMENT_ALREADY_USED', undefined, 'appointmentId')
      }
      chairId = appt.chair_id
    }

    if (openVisitOfPerson(t, input.personId) !== undefined) {
      throw conflict('VISIT_ALREADY_OPEN', undefined, 'personId')
    }

    const visit: OpenedVisit = {
      id: ids.next(),
      personId: input.personId,
      appointmentId: input.appointmentId,
      source: input.appointmentId === null ? 'WalkIn' : 'Booked',
      status: 'Waiting',
      arrivedAt: clock.now(),
    }
    insertVisit(t, {
      ...visit,
      chairId,
      reason: input.reason.trim(),
      path: input.path,
      waitingArea: input.waitingArea,
      openedBy: staffId,
      notes: input.notes,
    })
    return visit
  })
}
