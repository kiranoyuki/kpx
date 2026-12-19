/**
 * The assistant's preparation check for a booked appointment (slice S8.1;
 * module 12's `chair_readiness`): is the chair Preparing, Ready, or Blocked —
 * and if blocked, why, who owns the fix, and when it should clear.
 *
 * One row per appointment. The first check inserts it; every later check
 * updates it, so the board always shows the current answer and who gave it.
 * A Blocked check needs a reason and an owner; any other status clears them.
 * `readyAt` is when the chair first became Ready and survives a re-confirm.
 *
 * The expected time is clinic wall time on the appointment's own day ("tray
 * back from sterilisation by 15:30"), stored as the instant it names
 * (`conventions.md` §4). Who checked and when are the server's answer.
 *
 * | Rule | Code                           | Where |
 * |------|--------------------------------|-------|
 * | 97   | `READINESS_CHAIR_MISMATCH`     | the chair checked is not the appointment's chair |
 * | 98   | `READINESS_APPOINTMENT_CLOSED` | the appointment was Cancelled or NoShow |
 * | 99   | `READINESS_OWNER_NOT_ACTIVE`   | the blocker's owner is not working (no staff portal) |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { instantOfSlot, instantOfStored, toLocalDate, type LocalTime } from '../../shared/time.js'
import {
  getAppointmentForReadiness,
  getReadinessOfAppointment,
  insertReadiness,
  isOwnerEligible,
  updateReadiness,
  type ReadinessWrite,
} from './visits.repository.js'

export const READINESS_STATUSES = ['Preparing', 'Ready', 'Blocked'] as const
export type ReadinessStatus = (typeof READINESS_STATUSES)[number]

export interface SetChairReadinessInput {
  appointmentId: string
  chairId: string
  status: ReadinessStatus
  blockerReason: string | null
  blockerOwnerId: string | null
  /** Clinic wall time on the appointment's day, or null when nobody can say. */
  expectedTime: LocalTime | null
  note: string | null
}

export interface SetChairReadinessDeps {
  input: SetChairReadinessInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface ChairReadiness {
  id: string
  appointmentId: string
  status: ReadinessStatus
  checkedAt: string
  readyAt: string | null
  expectedReadyAt: string | null
}

/** Rule 98: these appointments will not happen, so there is no chair to prepare. */
const CLOSED_APPOINTMENT = new Set(['Cancelled', 'NoShow'])

export function setChairReadiness({ input, tx, clock, ids, staffId }: SetChairReadinessDeps): ChairReadiness {
  const blocked = input.status === 'Blocked'
  const reason = input.blockerReason?.trim() ?? ''
  if (blocked && reason === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'blockerReason')
  if (blocked && input.blockerOwnerId === null) {
    throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'blockerOwnerId')
  }

  return tx.write((t) => {
    const appt = getAppointmentForReadiness(t, input.appointmentId)
    if (appt === undefined) throw notFound('NOT_FOUND')
    if (appt.chair_id !== input.chairId) throw unprocessable('READINESS_CHAIR_MISMATCH', undefined, 'chairId')
    if (CLOSED_APPOINTMENT.has(appt.status)) {
      throw conflict('READINESS_APPOINTMENT_CLOSED', undefined, 'appointmentId')
    }
    if (blocked && !isOwnerEligible(t, input.blockerOwnerId as string)) {
      throw unprocessable('READINESS_OWNER_NOT_ACTIVE', undefined, 'blockerOwnerId')
    }

    const now = clock.now()
    const existing = getReadinessOfAppointment(t, appt.id)
    const ready = input.status === 'Ready'
    const row: ReadinessWrite = {
      appointmentId: appt.id,
      chairId: input.chairId,
      status: input.status,
      checkedBy: staffId,
      checkedAt: now,
      blockerReason: blocked ? reason : null,
      blockerOwnerId: blocked ? input.blockerOwnerId : null,
      // A Ready chair has nothing left to wait for.
      expectedReadyAt:
        ready || input.expectedTime === null
          ? null
          : instantOfSlot(toLocalDate(appt.scheduled_at.slice(0, 10)), input.expectedTime),
      readyAt: ready ? (existing?.status === 'Ready' ? existing.ready_at : now) : null,
      note: input.note,
    }

    const id = existing?.id ?? ids.next()
    if (existing === undefined) insertReadiness(t, id, row)
    else updateReadiness(t, id, row)

    return {
      id,
      appointmentId: appt.id,
      status: input.status,
      checkedAt: now,
      readyAt: row.readyAt === null ? null : instantOfStored(row.readyAt),
      expectedReadyAt: row.expectedReadyAt,
    }
  })
}
