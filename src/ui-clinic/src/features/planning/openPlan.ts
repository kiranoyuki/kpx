import type { PlanEntry } from '../../shared/desk/api'

/** Nothing more goes into a plan that is completed or cancelled. */
export const isLive = (plan: { status: string }): boolean => !['Completed', 'Cancelled'].includes(plan.status)

/** The plan a patient's record opens in: the one under way, else the newest the patient has yet to agree to. */
export function openPlanOf(plans: readonly PlanEntry[]): PlanEntry | undefined {
  return plans.find((p) => p.status === 'Active') ?? plans.find((p) => ['PendingApproval', 'Draft'].includes(p.status))
}
