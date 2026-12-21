/**
 * Book an appointment into a chair with a doctor (TT01: "Chọn giờ Việt Nam,
 * bác sĩ, ghế/phòng và thời lượng phù hợp… đọc lại ngày, giờ, địa điểm").
 *
 * Rules 1, 2, 4, 5 and 6 from `Design/rule-catalogue.md` — the ported module-03
 * triggers, each landing with its stable code:
 *
 * | Rule | Code                      | Field        |
 * |------|---------------------------|--------------|
 * | 1    | `CHAIR_NOT_AVAILABLE`     | `chairId`    |
 * | 2    | `CHAIR_DOUBLE_BOOKED`     | `time`         |
 * | 4    | `DOCTOR_NOT_BOOKABLE`     | `doctorId`   |
 * | 5    | `ASSISTANT_NOT_BOOKABLE`  | `assistantId`  |
 * | 6    | `DOCTOR_DOUBLE_BOOKED`    | `time`         |
 *
 * Rule 3 (the UPDATE twin of rule 2) belongs to rescheduling — slice S3.
 *
 * All checks and the insert run inside one synchronous `write()`: the
 * check-then-write is atomic in this process (`conventions.md` §3), which is
 * what replaces the triggers. Cancelled and NoShow appointments release
 * their slot, so the overlap reads exclude them in the repository.
 *
 * Scheduling time is clinic business time: `date` + `time` are stored exactly
 * as written, never converted (`conventions.md` §4). `createdAt` is the one
 * event instant, from the injected clock.
 *
 * No Zod and no Fastify types cross this boundary (`conventions.md` §2).
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { recordAppointmentReminder } from '../notifications/appointment-reminder.js'
import { intervalFor, intervalFromScheduledAt, intervalsOverlap } from './domain/chair-overlap.js'
import {
  getChair,
  getStaffProfile,
  insertAppointment,
  occupyingForChair,
  occupyingForDoctor,
  personExists,
} from './scheduling.repository.js'

export type AppointmentType = 'Consultation' | 'Procedure' | 'Followup'

export interface BookAppointmentInput {
  personId: string
  doctorId: string
  /** Null assigns the chair on the day; rules 1–2 then do not apply. */
  chairId?: string | null
  assistantId?: string | null
  /** Clinic-local calendar day, `YYYY-MM-DD`, as written. */
  date: string
  /** Clinic-local wall time, `HH:MM`, as written. */
  time: string
  durationMinutes: number
  type: AppointmentType
  notes?: string | null
  /** The booking came from the desk's follow-up contact: the booker is credited when the patient comes back (slice S20.3). */
  fromFollowUp?: boolean
}

export interface BookAppointmentDeps {
  input: BookAppointmentInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** The staff member taking the booking — recorded as creator. */
  staffId: string
}

export interface BookedAppointment {
  id: string
  personId: string
  doctorId: string
  chairId: string | null
  assistantId: string | null
  /** Stored slot, clinic-local: `YYYY-MM-DD HH:MM:00`, as written. */
  scheduledAt: string
  date: string
  time: string
  durationMinutes: number
  type: AppointmentType
  status: string
  bookingChannel: string
  notes: string | null
  createdBy: string
  createdAt: string
}

/** Only Intern or Active staff may take new work (rule 4/5's old trigger). */
function isBookable(employmentStatus: string): boolean {
  return employmentStatus === 'Intern' || employmentStatus === 'Active'
}

export function bookAppointment({
  input,
  tx,
  clock,
  ids,
  staffId,
}: BookAppointmentDeps): BookedAppointment {
  const createdAt = clock.now()
  return tx.write((t) => bookWithin(t, { input, ids, staffId, createdAt }))
}

/**
 * The booking itself, inside the caller's write: every check, the insert, and
 * the reminder it owes. `bookAppointment` runs it alone; booking from an online
 * request (slice S17) runs it in the same write as the request's change to
 * Booked (rule 89), so every booking rule applies there too.
 */
export function bookWithin(t: Tx, { input, ids, staffId, createdAt, channel = 'FrontDesk' }: {
  input: BookAppointmentInput
  ids: Ids
  staffId: string
  createdAt: Instant
  channel?: 'FrontDesk' | 'Online'
}): BookedAppointment {
  const chairId = input.chairId ?? null
  const assistantId = input.assistantId ?? null
  const scheduledAt = `${input.date} ${input.time}:00`
  // Existence first, so a rule refusal never masks a missing reference --
  // and so the field named is the field that is wrong.
  const chair = chairId === null ? undefined : getChair(t, chairId)
  if (chairId !== null && chair === undefined) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'chairId')
  }
  const doctor = getStaffProfile(t, input.doctorId)
  if (doctor === undefined) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'doctorId')
  }
  const assistant =
    assistantId === null ? undefined : getStaffProfile(t, assistantId)
  if (assistantId !== null && assistant === undefined) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'assistantId')
  }
  if (!personExists(t, input.personId)) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'personId')
  }

  const wanted = intervalFor(input.date, input.time, input.durationMinutes)

  // Rule 1 — a chair under Maintenance or Retired cannot be booked.
  if (chair !== undefined && chair.status !== 'Available') {
    throw conflict('CHAIR_NOT_AVAILABLE', undefined, 'chairId')
  }

  // Rule 2 — one chair, one patient at a time.
  if (chairId !== null) {
    const clash = occupyingForChair(t, chairId).some((row) =>
      intervalsOverlap(
        wanted,
        intervalFromScheduledAt(row.scheduled_at, row.duration_minutes),
      ),
    )
    if (clash) throw conflict('CHAIR_DOUBLE_BOOKED', undefined, 'time')
  }

  // Rule 4 — doctor is not currently bookable (OnLeave or Departed).
  if (!isBookable(doctor.employment_status)) {
    throw conflict('DOCTOR_NOT_BOOKABLE', undefined, 'doctorId')
  }

  // Rule 5 — assistant is not currently bookable (OnLeave or Departed).
  if (assistant !== undefined && !isBookable(assistant.employment_status)) {
    throw conflict('ASSISTANT_NOT_BOOKABLE', undefined, 'assistantId')
  }

  // Rule 6 — a doctor cannot be in two chairs at once.
  const doctorClash = occupyingForDoctor(t, input.doctorId).some((row) =>
    intervalsOverlap(
      wanted,
      intervalFromScheduledAt(row.scheduled_at, row.duration_minutes),
    ),
  )
  if (doctorClash) throw conflict('DOCTOR_DOUBLE_BOOKED', undefined, 'time')

  const id = ids.next()
  const notes = input.notes ?? null

  insertAppointment(t, {
    id,
    personId: input.personId,
    doctorId: input.doctorId,
    chairId,
    assistantId,
    scheduledAt,
    durationMinutes: input.durationMinutes,
    type: input.type,
    notes,
    createdBy: staffId,
    createdAt,
    bookingChannel: channel,
    followedUpBy: input.fromFollowUp === true ? staffId : null,
  })
  // The reminder is owed from the moment the booking exists: same write (slice S16).
  recordAppointmentReminder(t, {
    id: ids.next(), appointmentId: id, personId: input.personId, doctorUserId: doctor.user_id, date: input.date, time: input.time, at: createdAt,
  })

  return {
    id,
    personId: input.personId,
    doctorId: input.doctorId,
    chairId,
    assistantId,
    scheduledAt,
    date: input.date,
    time: input.time,
    durationMinutes: input.durationMinutes,
    type: input.type,
    status: 'Scheduled',
    bookingChannel: channel,
    notes,
    createdBy: staffId,
    createdAt,
  }
}
