/**
 * When a procedure's teeth may change.
 *
 * `procedure_tooth` is planning data: it says where work will happen. It is
 * not append-only history the way findings are (rule 15), so a wrong link is
 * removed rather than marked. That holds only while the work is still ahead:
 *
 * - **Link** while the procedure is planned (Proposed through InProgress) and
 *   its plan is open (Draft, PendingApproval, Active). Otherwise the chart
 *   would draw the new link as "not planned", so a mistake would be easy to
 *   miss.
 * - **Unlink** under the same conditions, and only before work has started:
 *   not once the procedure is InProgress (a session was started at the chair,
 *   S5.4) or any session on it has been completed. From then on, the teeth
 *   are part of the record of work done.
 *
 * The chart's planned overlay (`v_tooth_chart`'s layer 3) uses the same set of
 * procedure statuses, taken from here so the two cannot drift.
 */

export const OPEN_PROCEDURE_STATUSES = ['Proposed', 'Accepted', 'Scheduled', 'InProgress'] as const
export const OPEN_PLAN_STATUSES = ['Draft', 'PendingApproval', 'Active'] as const

export type ToothLinkRefusal = 'PROC_TOOTH_PROCEDURE_CLOSED' | 'PROC_TOOTH_PLAN_CLOSED'
export type ToothUnlinkRefusal = ToothLinkRefusal | 'PROC_TOOTH_WORK_STARTED'

export function isOpenProcedure(status: string): boolean {
  return (OPEN_PROCEDURE_STATUSES as readonly string[]).includes(status)
}

/** Why no tooth can be linked to this procedure, or `null` if one can. The procedure is checked first. */
export function toothLinkRefusal(procedureStatus: string, planStatus: string): ToothLinkRefusal | null {
  if (!isOpenProcedure(procedureStatus)) return 'PROC_TOOTH_PROCEDURE_CLOSED'
  if (!(OPEN_PLAN_STATUSES as readonly string[]).includes(planStatus)) return 'PROC_TOOTH_PLAN_CLOSED'
  return null
}

/** Why this procedure's links cannot be removed, or `null` if they can. */
export function toothUnlinkRefusal(
  procedureStatus: string,
  planStatus: string,
  completedSessions: number,
): ToothUnlinkRefusal | null {
  const closed = toothLinkRefusal(procedureStatus, planStatus)
  if (closed !== null) return closed
  if (procedureStatus === 'InProgress' || completedSessions > 0) return 'PROC_TOOTH_WORK_STARTED'
  return null
}
