import type { PlanEntry } from '../../shared/desk/api'

/** The plan a patient's record opens in: the one under way, else the newest the patient has yet to agree to. */
export function openPlanOf(plans: readonly PlanEntry[]): PlanEntry | undefined {
  return plans.find((p) => p.status === 'Active') ?? plans.find((p) => ['PendingApproval', 'Draft'].includes(p.status))
}
