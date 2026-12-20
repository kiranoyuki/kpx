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
import {
  listOpenWaits,
  listPendingHandovers,
  listPendingStaffChanges,
  listQueue,
  listQueueReadiness,
  type OpenWaitRow,
  type QueueReadinessRow,
  type QueueRow,
} from './visits.repository.js'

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
  /** Who checked the patient in: the actor badge on the queue row (slice S14). */
  checkedInBy: string
  appointmentId: string | null
  /** The appointment's clinic wall time, as booked: `2026-09-03 09:45:00`. */
  scheduledAt: string | null
  chair: string | null
  /** The oldest open wait that blocks the chair, or null when nothing does. */
  blocking: { reason: string; owner: string; expectedReady: ClinicMoment | null } | null
  /** Every unresolved wait on the visit, oldest first, so each can be cleared. */
  waits: OpenWait[]
  /** A booked visit's chair check (S8.1): the desk sees a Blocked chair as a wait. */
  chairReadiness: QueueReadiness | null
  /** The ToChair ticket waiting for an assistant (S8.3), if one was sent. */
  toChair: { id: string; to: string | null; toRole: string | null; sent: ClinicMoment } | null
  /** A new issue was reported and still waits on a doctor's assessment (rule 94). */
  newIssuePending: boolean
  /** Doctor or assistant changes waiting for the incoming person (S8.5). */
  staffChanges: PendingStaffChange[]
}

export interface PendingStaffChange {
  id: string
  role: string
  from: string
  to: string
  /** The incoming person's user id: only they can answer. */
  toUserId: string
  reason: string
  pendingNote: string | null
  requested: ClinicMoment
}

export interface QueueReadiness {
  status: string
  blockerReason: string | null
  blockerOwner: string | null
  expectedReady: ClinicMoment | null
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

function toReadiness(row: QueueReadinessRow): QueueReadiness {
  return {
    status: row.status,
    blockerReason: row.blocker_reason,
    blockerOwner: row.blocker_owner,
    expectedReady: row.expected_ready_at === null ? null : moment(row.expected_ready_at),
  }
}

function toEntry(
  row: QueueRow,
  waits: OpenWait[],
  readiness: QueueReadiness | null,
  toChair: QueueEntry['toChair'],
  staffChanges: PendingStaffChange[],
): QueueEntry {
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
    checkedInBy: row.checked_in_by,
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
    chairReadiness: readiness,
    toChair,
    newIssuePending: waits.some((w) => w.reason === 'NewIssueAssessment'),
    staffChanges,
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
    const readiness = new Map(listQueueReadiness(t).map((r) => [r.visit_id, toReadiness(r)]))
    const toChair = new Map(
      listPendingHandovers(t)
        .filter((h) => h.kind === 'ToChair')
        .map((h) => [h.visit_id, { id: h.id, to: h.to_name, toRole: h.to_role, sent: moment(h.sent_at) }]),
    )
    const changes = new Map<string, PendingStaffChange[]>()
    for (const c of listPendingStaffChanges(t)) {
      changes.set(c.visit_id, [...(changes.get(c.visit_id) ?? []), {
        id: c.id, role: c.role, from: c.from_name, to: c.to_name, toUserId: c.to_user_id,
        reason: c.reason, pendingNote: c.pending_note, requested: moment(c.requested_at),
      }])
    }
    return listQueue(t).map((row) =>
      toEntry(
        row, waits.get(row.visit_id) ?? [], readiness.get(row.visit_id) ?? null,
        toChair.get(row.visit_id) ?? null, changes.get(row.visit_id) ?? [],
      ),
    )
  })
  return { today: clinicDateOf(clock.now()), queue }
}
