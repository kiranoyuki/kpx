/**
 * Where a treatment plan may go next, and what its status allows — the plan's
 * half of what `decision-chain.ts` does for a procedure. Pure.
 *
 * ```
 * Draft ─┬──────────────► Active ──► Completed
 *        └► PendingApproval ─┘  │
 *              └► Draft         │        any open status ──► Cancelled
 * ```
 *
 * `PendingApproval` is a place to park a plan that still needs a second look,
 * not a gate: the manager starts a Draft directly (`decisions.md`, 2026-12-22).
 */

export const PLAN_STATUSES = ['Draft', 'PendingApproval', 'Active', 'Completed', 'Cancelled'] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

const NEXT: Readonly<Record<PlanStatus, readonly PlanStatus[]>> = {
  Draft: ['Active', 'PendingApproval', 'Cancelled'],
  PendingApproval: ['Active', 'Draft', 'Cancelled'],
  Active: ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
}

export function nextPlanStatuses(from: PlanStatus): readonly PlanStatus[] {
  return NEXT[from]
}

export function mayMovePlan(from: PlanStatus, to: PlanStatus): boolean {
  return NEXT[from].includes(to)
}

/** A finished or cancelled plan is a record: nothing on it changes any more. */
export function isPlanClosed(status: string): boolean {
  return status === 'Completed' || status === 'Cancelled'
}

/**
 * Whether work on an item may be booked or done under its plan. An ordinary
 * item needs only an open plan and the patient's agreement (rule 20); a
 * special one also needs the plan started, because starting it is what puts
 * the doctor's clinical justification on record.
 */
export function workRefusal(plan: { status: string }, item: { isSpecial: boolean }): 'PLAN_CLOSED' | 'PLAN_NOT_STARTED' | null {
  if (isPlanClosed(plan.status)) return 'PLAN_CLOSED'
  if (item.isSpecial && plan.status !== 'Active') return 'PLAN_NOT_STARTED'
  return null
}

/** Items the patient or the doctor still has to finish with, one way or another. */
export function isOpenWork(procedureStatus: string): boolean {
  return !['Completed', 'Declined', 'Skipped'].includes(procedureStatus)
}
