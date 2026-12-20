/**
 * The follow-up queue and one task's story (slice S12): `v_follow_up_queue`'s
 * shape — overdue first, then by due time; owner, last attempt, next attempt —
 * worked out against the API's clock, not SQLite's `datetime('now')`, so a
 * test's "now" is the queue's "now" too (`conventions.md` §5).
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import { compare, instantOfStored } from '../../shared/time.js'
import { getTask, listAttempts, listTasks, type TaskRow } from './follow-ups.repository.js'
import { moment, type ClinicMoment } from './get-queue.js'

export interface FollowUp {
  id: string
  personId: string
  patient: string
  visitId: string | null
  source: string
  taskType: string
  title: string
  instructions: string | null
  ownerId: string
  owner: string
  /** Who opened the task, and when: the actor badge (slice S14). */
  openedBy: string
  opened: ClinicMoment
  due: ClinicMoment
  status: string
  overdue: boolean
  lastAttempt: ClinicMoment | null
  nextAttempt: ClinicMoment | null
  outcome: string | null
  cancelledReason: string | null
}

export interface Attempt {
  id: string
  at: ClinicMoment
  by: string
  channel: string
  outcome: string
  note: string | null
  nextAttempt: ClinicMoment | null
}

const OPEN: ReadonlySet<string> = new Set(['Open', 'InProgress'])
const at = (stored: string | null): ClinicMoment | null => (stored === null ? null : moment(stored))

function toFollowUp(t: Tx, row: TaskRow, now: string): FollowUp {
  const latest = listAttempts(t, row.id)[0]
  return {
    id: row.id,
    personId: row.person_id,
    patient: row.patient,
    visitId: row.visit_id,
    source: row.source,
    taskType: row.task_type,
    title: row.title,
    instructions: row.instructions,
    ownerId: row.owner_id,
    owner: row.owner,
    openedBy: row.created_by,
    opened: moment(row.created_at),
    due: moment(row.due_at),
    status: row.status,
    overdue: OPEN.has(row.status) && compare(instantOfStored(row.due_at), now) < 0,
    lastAttempt: at(latest?.attempted_at ?? null),
    nextAttempt: at(latest?.next_attempt_at ?? null),
    outcome: row.outcome,
    cancelledReason: row.cancelled_reason,
  }
}

export function getFollowUpQueue(tx: Transactor, clock: Clock, includeClosed: boolean): { tasks: FollowUp[] } {
  const now = clock.now()
  return tx.read((t) => ({
    tasks: listTasks(t, !includeClosed)
      .map((row) => toFollowUp(t, row, now))
      .sort((a, b) => Number(b.overdue) - Number(a.overdue) || compare(a.due.at, b.due.at) || compare(a.id, b.id)),
  }))
}

export function getFollowUp(tx: Transactor, clock: Clock, taskId: string): FollowUp & { attempts: Attempt[] } {
  const now = clock.now()
  return tx.read((t) => {
    const row = getTask(t, taskId)
    if (row === undefined) throw notFound('NOT_FOUND')
    return {
      ...toFollowUp(t, row, now),
      attempts: listAttempts(t, taskId).map((a) => ({
        id: a.id, at: moment(a.attempted_at), by: a.attempted_by_name, channel: a.channel, outcome: a.outcome,
        note: a.note, nextAttempt: at(a.next_attempt_at),
      })),
    }
  })
}
