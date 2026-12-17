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
import { listOpenWaits, listQueue, type OpenWaitRow, type QueueRow } from './visits.repository.js'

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
  /** Every unresolved wait on the visit, oldest first, so each can be cleared. */
  waits: OpenWait[]
}

export interface OpenWait {
  id: string
  reason: string
  detail: string | null
  owner: string
  started: ClinicMoment
  expectedReady: ClinicMoment | null
  blocksChair: boolean
}

export function moment(stored: string): ClinicMoment {
  const at = instantOfStored(stored)
  return { at, date: clinicDateOf(at), time: clinicTimeOf(at) }
}

function toWait(row: OpenWaitRow): OpenWait {
  return {
    id: row.id,
    reason: row.reason,
    detail: row.detail,
    owner: row.owner,
    started: moment(row.started_at),
    expectedReady: row.expected_ready_at === null ? null : moment(row.expected_ready_at),
    blocksChair: row.blocks_chair === 1,
  }
}

function toEntry(row: QueueRow, waits: OpenWait[]): QueueEntry {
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
    waits,
  }
}

export interface QueueBoard {
  /** The clinic's today, so the board can tell an old open visit from today's. */
  today: string
  queue: QueueEntry[]
}

export function getQueue(tx: Transactor, clock: Clock): QueueBoard {
  const queue = tx.read((t) => {
    const waits = new Map<string, OpenWait[]>()
    for (const w of listOpenWaits(t)) waits.set(w.visit_id, [...(waits.get(w.visit_id) ?? []), toWait(w)])
    return listQueue(t).map((row) => toEntry(row, waits.get(row.visit_id) ?? []))
  })
  return { today: clinicDateOf(clock.now()), queue }
}
