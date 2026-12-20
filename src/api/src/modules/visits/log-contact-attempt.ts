/**
 * Record one attempt to reach the patient (slice S12, TT08: "Nếu chưa liên hệ
 * được, ghi lần thử và thời điểm thử tiếp"). Append-only: a failed call is
 * evidence, and its next-attempt time is how the queue knows when to try
 * again. The first attempt on an Open task starts it (InProgress), in the
 * same write.
 *
 * | Rule | Code                          | Field           | When |
 * |------|-------------------------------|-----------------|------|
 * | —    | `REQUIRED_FIELD_MISSING`      | `note` / `nextAttemptAt` | what the outcome must carry (`domain/follow-up.ts`) |
 * | —    | `FOLLOW_UP_NEXT_ATTEMPT_PAST` | `nextAttemptAt` | the next attempt is not after now |
 * | 122  | `FOLLOW_UP_TASK_CLOSED`       | `taskId`        | the task is already Done or Cancelled |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { instantOfSlot, type LocalDate, type LocalTime } from '../../shared/time.js'
import { attemptRefusal, isTaskClosed, type CHANNELS, type Outcome } from './domain/follow-up.js'
import { getTask, insertAttempt, setTaskStatus } from './follow-ups.repository.js'

export interface LogContactAttemptInput {
  taskId: string
  channel: (typeof CHANNELS)[number]
  outcome: Outcome
  note: string | null
  /** Clinic wall time of the next attempt, or null when none is planned. */
  next: { date: LocalDate; time: LocalTime } | null
}

export interface LogContactAttemptDeps {
  input: LogContactAttemptInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface LoggedAttempt {
  id: string
  taskId: string
  outcome: Outcome
  attemptedAt: string
  nextAttemptAt: string | null
  taskStatus: string
}

export function logContactAttempt({ input, tx, clock, ids, staffId }: LogContactAttemptDeps): LoggedAttempt {
  const now = clock.now()
  const note = input.note?.trim() ? input.note.trim() : null
  const nextAttemptAt = input.next === null ? null : instantOfSlot(input.next.date, input.next.time)
  const refusal = attemptRefusal({ outcome: input.outcome, note, nextAttemptAt, now })
  if (refusal !== null) throw unprocessable(refusal.code, undefined, refusal.field)

  return tx.write((t) => {
    const task = getTask(t, input.taskId)
    if (task === undefined) throw notFound('NOT_FOUND')
    // Rule 122.
    if (isTaskClosed(task.status)) throw conflict('FOLLOW_UP_TASK_CLOSED', undefined, 'taskId')

    const id = ids.next()
    insertAttempt(t, { id, taskId: task.id, attemptedAt: now, attemptedBy: staffId, channel: input.channel, outcome: input.outcome, note, nextAttemptAt })
    if (task.status === 'Open') setTaskStatus(t, task.id, { status: 'InProgress' })
    return { id, taskId: task.id, outcome: input.outcome, attemptedAt: now, nextAttemptAt, taskStatus: 'InProgress' }
  })
}
