/**
 * What the desk checks before going home (slice S12): every open wait and
 * every open follow-up task, sorted into the four piles of
 * `domain/end-of-shift.ts`, each row with its owner and next due time. A
 * projection over the visit queue's waits and the follow-up queue; it changes
 * nothing.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { compare, instantOfStored } from '../../shared/time.js'
import { bySweepOrder, SWEEPS, sweepOfTask, sweepOfWait, type Sweep } from './domain/end-of-shift.js'
import { listSweepWaits } from './follow-ups.repository.js'
import { getFollowUpQueue } from './get-follow-ups.js'
import { moment, type ClinicMoment } from './get-queue.js'

export interface SweepRow {
  kind: 'wait' | 'task'
  id: string
  visitId: string | null
  patient: string
  /** A wait's reason or a task's type — a schema value the screen words. */
  what: string
  detail: string | null
  owner: string
  nextDue: ClinicMoment | null
  overdue: boolean
}

export interface EndOfShift {
  now: ClinicMoment
  sweeps: Record<Sweep, SweepRow[]>
}

export function getEndOfShift(tx: Transactor, clock: Clock): EndOfShift {
  const now = clock.now()
  const rows: Array<SweepRow & { sweep: Sweep; nextDueAt: string | null }> = []
  const push = (sweep: Sweep, row: Omit<SweepRow, 'nextDue' | 'overdue'>, nextDueAt: string | null) =>
    rows.push({
      ...row, sweep, nextDueAt,
      nextDue: nextDueAt === null ? null : moment(nextDueAt),
      overdue: nextDueAt !== null && compare(nextDueAt, now) < 0,
    })

  for (const w of tx.read((t) => listSweepWaits(t))) {
    push(sweepOfWait(w.reason), { kind: 'wait', id: w.id, visitId: w.visit_id, patient: w.patient, what: w.reason, detail: w.detail, owner: w.owner },
      w.expected_ready_at === null ? null : instantOfStored(w.expected_ready_at))
  }
  for (const f of getFollowUpQueue(tx, clock, false).tasks) {
    push(sweepOfTask(f.taskType), { kind: 'task', id: f.id, visitId: f.visitId, patient: f.patient, what: f.taskType, detail: f.title, owner: f.owner },
      (f.nextAttempt ?? f.due).at)
  }

  rows.sort(bySweepOrder)
  const sweeps = Object.fromEntries(SWEEPS.map((s) => [s, [] as SweepRow[]])) as Record<Sweep, SweepRow[]>
  for (const r of rows) {
    sweeps[r.sweep].push({
      kind: r.kind, id: r.id, visitId: r.visitId, patient: r.patient, what: r.what, detail: r.detail,
      owner: r.owner, nextDue: r.nextDue, overdue: r.overdue,
    })
  }
  return { now: moment(now), sweeps }
}
