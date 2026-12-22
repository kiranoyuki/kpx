/**
 * Appointment changes as history (slice S3, TT01: "Nếu khách đổi hoặc hủy,
 * cập nhật lịch và giải phóng ghế; nếu trễ, kiểm tra khả năng tiếp nhận
 * trước khi hứa giờ mới").
 *
 * Every command is one synchronous `write()`: the `appointment_change` row
 * and the `appointment` update commit together or not at all — rescheduling
 * is history, not an edit to the slot (module 12 header).
 *
 * | Rule | Code                                | Where |
 * |------|-------------------------------------|-------|
 * | 3    | `CHAIR_DOUBLE_BOOKED_ON_RESCHEDULE` | overlap re-check against the new chair slot |
 * | 131  | `APPOINTMENT_CHAIR_NOT_RELEASED`    | `chair_released=1` written with every move/kill that had a chair |
 * | 132  | `APPOINTMENT_CHANGE_STALE`          | expected previous state no longer matches, refused 409 |
 * | 133  | `APPOINTMENT_CLOSED_VISIT_OPEN`     | cancel / no-show while the patient's visit is still open (slice S7) |
 * | 134  | `APPOINTMENT_CHANGE_APPEND_ONLY`    | no update/delete route exists for `appointment_change` |
 *
 * Rule 133: a patient who is in the clinic on this appointment cannot have it
 * cancelled or marked a no-show under them. Close the visit (or record that
 * they left) first; the appointment's history then tells the truth.
 *
 * Late arrival (open question 14, assumption A6): capacity is a recorded
 * human judgment, never a computed predicate. Promising a new time without
 * `capacity_checked` + `capacity_checked_by` is refused.
 *
 * No Zod/Fastify here (`conventions.md` §2). Clinic-local times are stored
 * as written (§4); only `changed_at` is an event instant, from the clock.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { advanceProcedure } from '../planning/advance-procedure.js'
import { intervalFromScheduledAt, intervalsOverlap } from './domain/chair-overlap.js'
import {
  getAppointment,
  getChair,
  hasStaffPortalAccess,
  openVisitOfAppointment,
  insertAppointmentChange,
  listAppointmentChanges,
  occupyingForChairExcept,
  occupyingForDoctorExcept,
  procedureOfAppointment,
  upcomingAppointmentsOf,
  updateAppointment,
  type AppointmentRow,
} from './scheduling.repository.js'

export interface ChangeDeps {
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface ChangedAppointment {
  id: string
  status: string
  scheduledAt: string
  chairId: string | null
  changeType: string
}

interface ExpectedState {
  expectedScheduledAt: string
  expectedChairId: string | null
}

const TERMINAL = new Set(['Cancelled', 'NoShow', 'Completed'])

function load(tx: Tx, id: string, expected: ExpectedState): AppointmentRow {
  const appt = getAppointment(tx, id)
  if (appt === undefined) throw notFound('NOT_FOUND')
  // Rule 132 — the appointment moved since this change was prepared.
  const staleTime = expected.expectedScheduledAt !== appt.scheduled_at
  const staleChair = expected.expectedChairId !== appt.chair_id
  if (staleTime || staleChair || TERMINAL.has(appt.status)) {
    throw conflict('APPOINTMENT_CHANGE_STALE', undefined, staleChair && !staleTime ? 'chairId' : 'scheduledAt')
  }
  return appt
}

function chairFor(tx: Tx, chairId: string | null): { id: string; status: string } | undefined {
  if (chairId === null) return undefined
  const chair = getChair(tx, chairId)
  if (chair === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'chairId')
  return chair
}

/** Rule 3 chair overlap + the S2 doctor-overlap twin, excluding the mover itself. */
function assertNoOverlap(
  tx: Tx, appt: AppointmentRow, chairId: string | null, scheduledAt: string,
): void {
  const wanted = intervalFromScheduledAt(scheduledAt, appt.duration_minutes)
  const clash = (rows: Array<{ scheduled_at: string; duration_minutes: number }>) =>
    rows.some((r) => intervalsOverlap(wanted, intervalFromScheduledAt(r.scheduled_at, r.duration_minutes)))
  if (chairId !== null && clash(occupyingForChairExcept(tx, chairId, appt.id))) {
    throw conflict('CHAIR_DOUBLE_BOOKED_ON_RESCHEDULE', undefined, 'time')
  }
  if (clash(occupyingForDoctorExcept(tx, appt.doctor_id, appt.id))) {
    throw conflict('DOCTOR_DOUBLE_BOOKED', undefined, 'time')
  }
}

function record(
  deps: ChangeDeps, tx: Tx, appt: AppointmentRow,
  change: Omit<Parameters<typeof insertAppointmentChange>[1], 'id' | 'appointmentId' | 'changedBy' | 'changedAt'>,
  patch: Parameters<typeof updateAppointment>[2],
): ChangedAppointment {
  insertAppointmentChange(tx, {
    ...change, id: deps.ids.next(), appointmentId: appt.id,
    changedBy: deps.staffId, changedAt: deps.clock.now(),
  })
  updateAppointment(tx, appt.id, patch)
  return {
    id: appt.id, changeType: change.changeType,
    status: patch.status ?? appt.status,
    scheduledAt: patch.scheduledAt ?? appt.scheduled_at,
    chairId: patch.chairId !== undefined ? patch.chairId : appt.chair_id,
  }
}

/**
 * A booking made for a plan item did not happen: with no other visit booked,
 * the item goes back to Accepted, so the plan asks for a new time instead of
 * claiming one.
 */
function returnToPlan(deps: ChangeDeps, tx: Tx, appointmentId: string, note: string): void {
  const booked = procedureOfAppointment(tx, appointmentId)
  if (booked?.status !== 'Scheduled' || upcomingAppointmentsOf(tx, booked.procedure_id).length > 0) return
  advanceProcedure(tx, {
    procedureId: booked.procedure_id, currentStatus: booked.status, steps: [{ from: 'Scheduled', to: 'Accepted' }],
    at: deps.clock.now(), by: deps.staffId, ids: deps.ids, note,
  })
}

/**
 * The plan lets go of an item's bookings (it was skipped, or taken off the
 * calendar), inside the plan's own write. The plan records its own decision,
 * so nothing is returned to it here.
 */
export function releaseBookingsOf(
  tx: Tx, procedureId: string, { reason, by, at, ids }: { reason: string; by: string; at: Instant; ids: Ids },
): void {
  for (const appt of upcomingAppointmentsOf(tx, procedureId)) {
    insertAppointmentChange(tx, {
      id: ids.next(), appointmentId: appt.id, changeType: 'Cancelled', previousScheduledAt: appt.scheduled_at, newScheduledAt: null,
      previousChairId: appt.chair_id, newChairId: null, reason, chairReleased: released(appt),
      capacityChecked: null, capacityCheckedBy: null, note: null, changedBy: by, changedAt: at,
    })
    updateAppointment(tx, appt.id, { status: 'Cancelled' })
  }
}

/** Rule 133: closing an appointment while its visit is open is refused. */
function assertNoOpenVisit(tx: Tx, appt: AppointmentRow): void {
  if (openVisitOfAppointment(tx, appt.id) !== undefined) {
    throw conflict('APPOINTMENT_CLOSED_VISIT_OPEN')
  }
}

/** Rule 131: a move/kill that had a chair always records its release. */
const released = (appt: AppointmentRow): number => (appt.chair_id === null ? 0 : 1)

export interface RescheduleInput extends ExpectedState {
  appointmentId: string
  date: string
  time: string
  chairId?: string | null
  reason?: string | null
}

export function rescheduleAppointment(deps: ChangeDeps, input: RescheduleInput): ChangedAppointment {
  const newAt = `${input.date} ${input.time}:00`
  return deps.tx.write((tx) => {
    const appt = load(tx, input.appointmentId, input)
    const newChairId = input.chairId === undefined ? appt.chair_id : input.chairId
    const chair = chairFor(tx, newChairId)
    if (chair !== undefined && chair.status !== 'Available') {
      throw conflict('CHAIR_NOT_AVAILABLE', undefined, 'chairId')
    }
    assertNoOverlap(tx, appt, newChairId, newAt)
    return record(deps, tx, appt, {
      changeType: 'Rescheduled', previousScheduledAt: appt.scheduled_at, newScheduledAt: newAt,
      previousChairId: appt.chair_id, newChairId, reason: input.reason ?? null,
      chairReleased: released(appt), capacityChecked: null, capacityCheckedBy: null, note: null,
    }, { scheduledAt: newAt, chairId: newChairId })
  })
}

export interface CancelInput extends ExpectedState {
  appointmentId: string
  reason: string
}

export function cancelAppointment(deps: ChangeDeps, input: CancelInput): ChangedAppointment {
  if (input.reason.trim() === '') {
    throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'reason')
  }
  return deps.tx.write((tx) => {
    const appt = load(tx, input.appointmentId, input)
    assertNoOpenVisit(tx, appt)
    const changed = record(deps, tx, appt, {
      changeType: 'Cancelled', previousScheduledAt: appt.scheduled_at, newScheduledAt: null,
      previousChairId: appt.chair_id, newChairId: null, reason: input.reason,
      chairReleased: released(appt), capacityChecked: null, capacityCheckedBy: null, note: null,
    }, { status: 'Cancelled' })
    returnToPlan(deps, tx, appt.id, 'The booked visit was cancelled.')
    return changed
  })
}

export interface NoShowInput extends ExpectedState {
  appointmentId: string
  reason?: string | null
}

export function markNoShow(deps: ChangeDeps, input: NoShowInput): ChangedAppointment {
  return deps.tx.write((tx) => {
    const appt = load(tx, input.appointmentId, input)
    assertNoOpenVisit(tx, appt)
    const changed = record(deps, tx, appt, {
      changeType: 'NoShow', previousScheduledAt: appt.scheduled_at, newScheduledAt: null,
      previousChairId: appt.chair_id, newChairId: null, reason: input.reason ?? null,
      chairReleased: released(appt), capacityChecked: null, capacityCheckedBy: null, note: null,
    }, { status: 'NoShow' })
    returnToPlan(deps, tx, appt.id, 'The patient did not come to the booked visit.')
    return changed
  })
}

export interface LateArrivalInput extends ExpectedState {
  appointmentId: string
  /** The new time being promised, if any. */
  date?: string | null
  time?: string | null
  capacityChecked: boolean
  capacityCheckedBy?: string | null
  reason?: string | null
}

export function recordLateArrival(deps: ChangeDeps, input: LateArrivalInput): ChangedAppointment {
  return deps.tx.write((tx) => {
    const appt = load(tx, input.appointmentId, input)
    const promising = input.date != null && input.time != null
    const checker = input.capacityCheckedBy ?? null
    // A promised new time needs the recorded human check (who checked).
    if ((promising || input.capacityChecked) && !(input.capacityChecked && checker !== null)) {
      throw conflict('APPOINTMENT_CAPACITY_NOT_CHECKED', undefined, 'capacityChecked')
    }
    if (checker !== null && !hasStaffPortalAccess(tx, checker)) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'capacityCheckedBy')
    }
    const newAt = promising ? `${input.date} ${input.time}:00` : null
    if (newAt !== null) assertNoOverlap(tx, appt, appt.chair_id, newAt)
    return record(deps, tx, appt, {
      changeType: 'LateArrival', previousScheduledAt: appt.scheduled_at, newScheduledAt: newAt,
      previousChairId: appt.chair_id, newChairId: appt.chair_id, reason: input.reason ?? null,
      chairReleased: 0,
      capacityChecked: input.capacityChecked ? 1 : null,
      capacityCheckedBy: input.capacityChecked ? checker : null, note: null,
    }, newAt === null ? {} : { scheduledAt: newAt })
  })
}

export interface ChairChangeInput extends ExpectedState {
  appointmentId: string
  newChairId: string
  reason?: string | null
}

export function changeChair(deps: ChangeDeps, input: ChairChangeInput): ChangedAppointment {
  return deps.tx.write((tx) => {
    const appt = load(tx, input.appointmentId, input)
    const chair = chairFor(tx, input.newChairId)
    if (chair !== undefined && chair.status !== 'Available') {
      throw conflict('CHAIR_NOT_AVAILABLE', undefined, 'chairId')
    }
    assertNoOverlap(tx, appt, input.newChairId, appt.scheduled_at)
    return record(deps, tx, appt, {
      changeType: 'ChairChanged', previousScheduledAt: null, newScheduledAt: null,
      previousChairId: appt.chair_id, newChairId: input.newChairId, reason: input.reason ?? null,
      chairReleased: released(appt), capacityChecked: null, capacityCheckedBy: null, note: null,
    }, { chairId: input.newChairId })
  })
}

export interface AppointmentChangeEntry {
  id: string
  changeType: string
  previousScheduledAt: string | null
  newScheduledAt: string | null
  previousChairCode: string | null
  newChairCode: string | null
  reason: string | null
  chairReleased: boolean
  capacityChecked: boolean | null
  capacityCheckedByName: string | null
  changedByName: string
  changedAt: string
  note: string | null
}

/** `GET /appointments/:id/changes` — newest first (rule 134: read-only). */
export function getAppointmentChanges(tx: Transactor, appointmentId: string): AppointmentChangeEntry[] {
  return tx.read((t) => {
    if (getAppointment(t, appointmentId) === undefined) throw notFound('NOT_FOUND')
    return listAppointmentChanges(t, appointmentId).map((r) => ({
      id: r.id, changeType: r.change_type,
      previousScheduledAt: r.previous_scheduled_at, newScheduledAt: r.new_scheduled_at,
      previousChairCode: r.previous_chair_code, newChairCode: r.new_chair_code,
      reason: r.reason, chairReleased: r.chair_released === 1,
      capacityChecked: r.capacity_checked === null ? null : r.capacity_checked === 1,
      capacityCheckedByName: r.capacity_checked_by_name,
      changedByName: r.changed_by_name, changedAt: r.changed_at, note: r.note,
    }))
  })
}
