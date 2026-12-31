/**
 * The assistant's readiness board (slice S8.1): every appointment on a clinic
 * day, earliest first, each with its chair check — Preparing, Ready, Blocked
 * with the blocker's reason, owner and expected time — or none yet.
 *
 * A simple projection (`conventions.md` §2). The day defaults to the clinic's
 * today from the clock; event times go out as stored plus their clinic wall
 * time, so the front end converts nothing (§4).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf } from '../../shared/time.js'
import { moment, type ClinicMoment } from './get-queue.js'
import { chairsInUse } from '../scheduling/chairs.repository.js'
import { listReadinessBoard, type ReadinessBoardRow } from './visits.repository.js'

export interface ReadinessCheck {
  id: string
  chair: string | null
  status: string
  checkedBy: string
  checked: ClinicMoment
  blockerReason: string | null
  blockerOwnerId: string | null
  blockerOwner: string | null
  expectedReady: ClinicMoment | null
  ready: ClinicMoment | null
  note: string | null
}

export interface ReadinessBoardEntry {
  appointmentId: string
  /** `HH:MM`, the booked clinic wall time. */
  time: string
  durationMinutes: number
  appointmentStatus: string
  patient: string
  doctor: string
  chairId: string | null
  chair: string | null
  /** Null until the assistant has checked this chair. */
  readiness: ReadinessCheck | null
}

export interface ReadinessBoard {
  date: string
  today: string
  appointments: ReadinessBoardEntry[]
  chairs: Array<{ id: string; code: string }>
}

const maybe = (stored: string | null): ClinicMoment | null => (stored === null ? null : moment(stored))

function toEntry(row: ReadinessBoardRow): ReadinessBoardEntry {
  return {
    appointmentId: row.appointment_id,
    time: row.scheduled_at.slice(11, 16),
    durationMinutes: row.duration_minutes,
    appointmentStatus: row.appointment_status,
    patient: row.patient,
    doctor: row.doctor,
    chairId: row.appointment_chair_id,
    chair: row.appointment_chair,
    readiness:
      row.readiness_id === null
        ? null
        : {
            id: row.readiness_id,
            chair: row.readiness_chair,
            status: row.status ?? '',
            checkedBy: row.checked_by ?? '',
            checked: moment(row.checked_at ?? ''),
            blockerReason: row.blocker_reason,
            blockerOwnerId: row.blocker_owner_id,
            blockerOwner: row.blocker_owner,
            expectedReady: maybe(row.expected_ready_at),
            ready: maybe(row.ready_at),
            note: row.note,
          },
  }
}

export function getReadinessBoard(tx: Transactor, clock: Clock, date: string | null): ReadinessBoard {
  const today = clinicDateOf(clock.now())
  const day = date ?? today
  return tx.read((t) => ({
    date: day,
    today,
    appointments: listReadinessBoard(t, day).map(toEntry),
    chairs: chairsInUse(t).map(({ id, code }) => ({ id, code })),
  }))
}
