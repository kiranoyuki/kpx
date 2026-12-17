/**
 * When a procedure's teeth may still change.
 *
 * A `procedure_tooth` row says where planned work will happen. While the work
 * is still planned (Proposed through InProgress) on a plan that is still open,
 * a tooth can be linked or unlinked. Once the procedure is Completed, Declined
 * or Skipped, or its plan is Completed or Cancelled, the links are part of the
 * record. The chart would draw a new link there as "not planned", so a
 * mistake would be easy to miss; refusing it is clearer.
 *
 * The chart's planned overlay (`v_tooth_chart`'s layer 3) is the same set of
 * procedure statuses, taken from here so the two cannot drift.
 */

export const OPEN_PROCEDURE_STATUSES = ['Proposed', 'Accepted', 'Scheduled', 'InProgress'] as const
export const OPEN_PLAN_STATUSES = ['Draft', 'PendingApproval', 'Active'] as const

export type ToothLinkRefusal = 'PROC_TOOTH_PROCEDURE_CLOSED' | 'PROC_TOOTH_PLAN_CLOSED'

export function isOpenProcedure(status: string): boolean {
  return (OPEN_PROCEDURE_STATUSES as readonly string[]).includes(status)
}

/** Why this procedure's teeth cannot change, or `null` if they can. The procedure is checked first. */
export function toothLinkRefusal(procedureStatus: string, planStatus: string): ToothLinkRefusal | null {
  if (!isOpenProcedure(procedureStatus)) return 'PROC_TOOTH_PROCEDURE_CLOSED'
  if (!(OPEN_PLAN_STATUSES as readonly string[]).includes(planStatus)) return 'PROC_TOOTH_PLAN_CLOSED'
  return null
}
