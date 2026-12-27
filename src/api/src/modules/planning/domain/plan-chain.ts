/**
 * Where a treatment plan may go next, and what its status allows — the plan's
 * half of what `decision-chain.ts` does for a procedure. Pure.
 *
 * ```
 * Draft ──► Active ──► Completed        any open status ──► Cancelled
 * ```
 *
 * Draft is a plan the patient has not agreed to any part of yet; their first
 * yes makes it Active (`start-plan.ts`). `PendingApproval` is from the approval
 * step dropped on 2026-12-23: nothing moves a plan there, old history rows name
 * it, and a plan still in it behaves as a Draft.
 */

export const PLAN_STATUSES = ['Draft', 'PendingApproval', 'Active', 'Completed', 'Cancelled'] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

const NEXT: Readonly<Record<PlanStatus, readonly PlanStatus[]>> = {
  Draft: ['Active', 'Cancelled'],
  PendingApproval: ['Active', 'Cancelled'],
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

/** The plan new work goes into: the one under way, else the newest the patient has yet to agree to. They come newest first. */
export function openPlanOf<P extends { status: string }>(plans: readonly P[]): P | undefined {
  return plans.find((p) => p.status === 'Active') ?? plans.find((p) => !isPlanClosed(p.status))
}

/** Items the patient or the doctor still has to finish with, one way or another. */
export function isOpenWork(procedureStatus: string): boolean {
  return !['Completed', 'Declined', 'Skipped'].includes(procedureStatus)
}
