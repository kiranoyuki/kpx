/**
 * The reception queue board (slice S7). A simple projection over
 * `v_visit_queue` (`conventions.md` §2): every open visit, in arrival order,
 * with the oldest unresolved wait that blocks the chair.
 *
 * Event times are stored UTC and converted on the way out (§4): each instant is
 * sent as stored, plus its clinic wall time for the board to show as is. The
 * front end does no timezone arithmetic.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf, clinicTimeOf, instantOfStored } from '../../shared/time.js'
import { listQueue, type QueueRow } from './visits.repository.js'

/** An event instant, with the clinic day and wall time it fell on. */
export interface ClinicMoment {
  at: string
  date: string
  time: string
}

export interface QueueEntry {
  visitId: string
  position: number
  patient: string
  phone: string
  source: string
  status: string
  path: string | null
  waitingArea: string | null
  arrived: ClinicMoment
  appointmentId: string | null
  /** The appointment's clinic wall time, as booked: `2026-09-03 09:45:00`. */
  scheduledAt: string | null
  chair: string | null
  /** The oldest open wait that blocks the chair, or null when nothing does. */
  blocking: { reason: string; owner: string; expectedReady: ClinicMoment | null } | null
}

export function moment(stored: string): ClinicMoment {
  const at = instantOfStored(stored)
  return { at, date: clinicDateOf(at), time: clinicTimeOf(at) }
}

function toEntry(row: QueueRow): QueueEntry {
  return {
    visitId: row.visit_id,
    position: Number(row.queue_position),
    patient: row.patient,
    phone: row.phone,
    source: row.source,
    status: row.status,
    path: row.path,
    waitingArea: row.waiting_area,
    arrived: moment(row.arrived_at),
    appointmentId: row.appointment_id,
    scheduledAt: row.scheduled_at,
    chair: row.chair,
    blocking:
      row.blocking_reason === null
        ? null
        : {
            reason: row.blocking_reason,
            owner: row.blocking_owner ?? '',
            expectedReady: row.expected_ready_at === null ? null : moment(row.expected_ready_at),
          },
  }
}

export interface QueueBoard {
  /** The clinic's today, so the board can tell an old open visit from today's. */
  today: string
  queue: QueueEntry[]
}

export function getQueue(tx: Transactor, clock: Clock): QueueBoard {
  return { today: clinicDateOf(clock.now()), queue: tx.read((t) => listQueue(t).map(toEntry)) }
}
