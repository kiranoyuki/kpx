/**
 * The end-of-shift sweep (slice S12, TT08: "Cuối ca rà hàng chờ, thanh toán
 * chưa xác nhận, việc chờ labo và các cuộc gọi còn mở"). Pure.
 *
 * Four piles, and every open item lands in exactly one, so nothing is
 * counted twice and nothing falls between them:
 *
 * | Pile       | Open waits with reason | Open follow-up tasks of type |
 * |------------|------------------------|------------------------------|
 * | `payments` | PaymentPending         | PaymentFollowUp, UnconfirmedTransfer |
 * | `lab`      | LabNotBack             | LabFollowUp |
 * | `waits`    | every other reason     | — |
 * | `calls`    | —                      | every other type |
 *
 * Each row names its owner and the next time something is due: a wait's
 * expected-ready time; a task's next attempt, or its due time when no attempt
 * is scheduled. Overdue rows come first, then the soonest; a row with no time
 * at all goes last and is flagged for the owner to set one.
 */

import { compare } from '../../../shared/time.js'

export const SWEEPS = ['waits', 'payments', 'lab', 'calls'] as const
export type Sweep = (typeof SWEEPS)[number]

export function sweepOfWait(reason: string): Sweep {
  return reason === 'PaymentPending' ? 'payments' : reason === 'LabNotBack' ? 'lab' : 'waits'
}

export function sweepOfTask(taskType: string): Sweep {
  if (taskType === 'PaymentFollowUp' || taskType === 'UnconfirmedTransfer') return 'payments'
  return taskType === 'LabFollowUp' ? 'lab' : 'calls'
}

/** Overdue first, then the soonest next-due instant; no time last. */
export function bySweepOrder(a: { nextDueAt: string | null; id: string }, b: { nextDueAt: string | null; id: string }): number {
  if (a.nextDueAt === null || b.nextDueAt === null) return Number(a.nextDueAt === null) - Number(b.nextDueAt === null) || compare(a.id, b.id)
  return compare(a.nextDueAt, b.nextDueAt) || compare(a.id, b.id)
}
