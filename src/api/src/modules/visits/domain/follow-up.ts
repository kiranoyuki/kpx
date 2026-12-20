/**
 * Follow-up tasks and the attempts to reach the patient (slice S12, TT08:
 * "Nếu chưa liên hệ được, ghi lần thử và thời điểm thử tiếp"). Pure.
 *
 * An attempt carries what its outcome needs — the `contact_attempt` CHECKs
 * (`1201:339–346`) said once, so the API refuses with a field first:
 *
 * | Outcome                                    | Must carry |
 * |--------------------------------------------|------------|
 * | `Reached`                                  | a note saying what was agreed |
 * | `NoAnswer`, `WrongNumber`, `CallbackRequested` | the next attempt time, after now |
 * | `Declined`, `Other`                        | nothing more |
 *
 * A task moves Open → InProgress → Done or Cancelled, and never back:
 *
 * | Rule | Code                             | Refused when |
 * |------|----------------------------------|--------------|
 * | 122  | `FOLLOW_UP_TASK_CLOSED`          | the task is already Done or Cancelled |
 * | 123  | `FOLLOW_UP_NEXT_ATTEMPT_PENDING` | closing it while the last attempt still schedules a next one |
 * | —    | `REQUIRED_FIELD_MISSING`         | Done without an outcome, Cancelled without a reason |
 */

import { compare } from '../../../shared/time.js'

export const CHANNELS = ['Phone', 'SMS', 'Zalo', 'Email', 'InPerson', 'Other'] as const
export const OUTCOMES = ['Reached', 'NoAnswer', 'WrongNumber', 'CallbackRequested', 'Declined', 'Other'] as const
export const SOURCES = ['VisitClose', 'Handover', 'StillConsidering', 'Manual'] as const
export const TARGETS = ['InProgress', 'Done', 'Cancelled'] as const

export type Outcome = (typeof OUTCOMES)[number]
export type Target = (typeof TARGETS)[number]

const NEEDS_NEXT: ReadonlySet<Outcome> = new Set(['NoAnswer', 'WrongNumber', 'CallbackRequested'])
const CLOSED: ReadonlySet<string> = new Set(['Done', 'Cancelled'])

export const isTaskClosed = (status: string): boolean => CLOSED.has(status)

export type FieldRefusal = { code: 'REQUIRED_FIELD_MISSING' | 'FOLLOW_UP_NEXT_ATTEMPT_PAST'; field: string }

export function attemptRefusal(a: { outcome: Outcome; note: string | null; nextAttemptAt: string | null; now: string }): FieldRefusal | null {
  if (a.outcome === 'Reached' && a.note === null) return { code: 'REQUIRED_FIELD_MISSING', field: 'note' }
  if (NEEDS_NEXT.has(a.outcome) && a.nextAttemptAt === null) return { code: 'REQUIRED_FIELD_MISSING', field: 'nextAttemptAt' }
  if (a.nextAttemptAt !== null && compare(a.nextAttemptAt, a.now) <= 0) return { code: 'FOLLOW_UP_NEXT_ATTEMPT_PAST', field: 'nextAttemptAt' }
  return null
}

export type TransitionRefusal =
  | { code: 'FOLLOW_UP_TASK_CLOSED' | 'FOLLOW_UP_NEXT_ATTEMPT_PENDING' | 'FOLLOW_UP_ALREADY_IN_PROGRESS'; field: 'status' }
  | { code: 'REQUIRED_FIELD_MISSING'; field: 'outcome' | 'reason' }

export function transitionRefusal(t: {
  status: string
  target: Target
  /** The last attempt's next-attempt time, if it scheduled one. */
  pendingNextAttempt: string | null
  outcome: string | null
  reason: string | null
}): TransitionRefusal | null {
  if (CLOSED.has(t.status)) return { code: 'FOLLOW_UP_TASK_CLOSED', field: 'status' }
  if (t.target === 'InProgress') return t.status === 'InProgress' ? { code: 'FOLLOW_UP_ALREADY_IN_PROGRESS', field: 'status' } : null
  if (t.target === 'Done' && t.outcome === null) return { code: 'REQUIRED_FIELD_MISSING', field: 'outcome' }
  if (t.target === 'Cancelled' && t.reason === null) return { code: 'REQUIRED_FIELD_MISSING', field: 'reason' }
  if (t.pendingNextAttempt !== null) return { code: 'FOLLOW_UP_NEXT_ATTEMPT_PENDING', field: 'status' }
  return null
}
