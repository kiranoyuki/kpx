/**
 * Move a follow-up task on (slice S12): start it, complete it with an
 * outcome, or cancel it with a reason. A task is never re-opened; new work is
 * a new task. Refusals in `domain/follow-up.ts`: 122 (already closed), the
 * outcome or reason a close needs, then 123 — a task does not close while its
 * last attempt still schedules another; record that attempt first.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { transitionRefusal, type Target } from './domain/follow-up.js'
import { getTask, listAttempts, setTaskStatus } from './follow-ups.repository.js'

export interface TransitionTaskInput {
  taskId: string
  status: Target
  outcome: string | null
  reason: string | null
}

export interface TransitionTaskDeps {
  input: TransitionTaskInput
  tx: Transactor
  clock: Clock
}

const text = (s: string | null): string | null => (s?.trim() ? s.trim() : null)

export function transitionTask({ input, tx, clock }: TransitionTaskDeps): { id: string; status: Target } {
  const outcome = text(input.outcome)
  const reason = text(input.reason)
  return tx.write((t) => {
    const task = getTask(t, input.taskId)
    if (task === undefined) throw notFound('NOT_FOUND')
    const refusal = transitionRefusal({
      status: task.status,
      target: input.status,
      pendingNextAttempt: listAttempts(t, task.id)[0]?.next_attempt_at ?? null,
      outcome,
      reason,
    })
    if (refusal !== null) {
      throw refusal.code === 'REQUIRED_FIELD_MISSING'
        ? unprocessable(refusal.code, undefined, refusal.field)
        : conflict(refusal.code, undefined, refusal.field)
    }

    setTaskStatus(t, task.id,
      input.status === 'Done' ? { status: 'Done', completedAt: clock.now(), outcome: outcome as string }
        : input.status === 'Cancelled' ? { status: 'Cancelled', reason: reason as string }
          : { status: 'InProgress' })
    return { id: task.id, status: input.status }
  })
}
