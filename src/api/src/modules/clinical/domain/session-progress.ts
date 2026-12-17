/**
 * How work at the chair moves a procedure along its decision chain — rule 20
 * and the forward walk sessions make, as pure functions.
 *
 * - **Rule 20** — work cannot happen on a procedure the patient has not agreed
 *   to: a session opens only on a procedure that is at least `Accepted`
 *   (`Accepted`, `Scheduled`, `InProgress` or `Completed`, exactly the
 *   removed trigger's list).
 * - **The walk.** Starting a session puts the procedure `InProgress`; the
 *   session that brings the completed count to `planned_sessions` puts it
 *   `Completed`. Rule 10 allows only single steps along
 *   `Accepted → Scheduled → InProgress → Completed`, so the walk names every
 *   step it takes and the caller records each one as a decision — the log
 *   stays one coherent chain (rule 8) rather than jumping.
 *
 * Statuses are plain strings here: a domain file may not import planning's
 * (`conventions.md` §2). The use case checks each step against rule 10.
 */

/** Rule 20's list, verbatim from `trg_session_needs_accepted`. */
const AT_LEAST_ACCEPTED: ReadonlySet<string> = new Set(['Accepted', 'Scheduled', 'InProgress', 'Completed'])

/** Rule 20 — whether a session may open (or still be worked) on this procedure. */
export function isAtLeastAccepted(status: string): boolean {
  return AT_LEAST_ACCEPTED.has(status)
}

const FORWARD = ['Accepted', 'Scheduled', 'InProgress', 'Completed'] as const
export type ForwardStatus = (typeof FORWARD)[number]

export interface Step {
  from: string
  to: ForwardStatus
}

/**
 * The single steps from `from` up to `target`, in order. Empty when the
 * procedure is already there or past it, or is not on the forward path at
 * all (the caller has refused that case under rule 20 already).
 */
export function stepsToward(from: string, target: ForwardStatus): Step[] {
  const start = FORWARD.indexOf(from as ForwardStatus)
  const end = FORWARD.indexOf(target)
  if (start < 0 || start >= end) return []
  return FORWARD.slice(start + 1, end + 1).map((to, i) => ({ from: FORWARD[start + i] as string, to }))
}

/** Whether completing this session finishes the procedure's planned work. */
export function finishesProcedure(completedIncludingThis: number, plannedSessions: number): boolean {
  return completedIncludingThis >= plannedSessions
}
