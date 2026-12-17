/**
 * Moves a procedure forward along its decision chain from inside another
 * module's transaction — the chair's work (slice S5) advancing what the desk
 * agreed (slice S4).
 *
 * The decision log is planning's, so its rules stay here: every step is
 * checked against rule 8 (it starts at the head), rule 9 (time moves forward)
 * and rule 10 (a legal single step), and is written as its own
 * `procedure_decision` row. Rule 7's cache — the status column and
 * `completed_date` — is written once, for where the walk ends.
 *
 * Takes a `Tx`, not a `Transactor`: the caller owns the `write()`, so the
 * decisions commit or roll back with whatever else the caller wrote.
 */

import type { Tx } from '@kpx/db'

import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, type Instant } from '../../shared/time.js'
import { chainHead, isEarlier, isLegalTransition, type ProcedureStatus } from './domain/decision-chain.js'
import { decisionStamps, insertDecision, setProcedureStatus } from './planning.repository.js'

export interface AdvanceStep {
  from: string
  to: string
}

export interface AdvanceProcedureArgs {
  procedureId: string
  /** The status column as the caller read it in this transaction. */
  currentStatus: string
  steps: readonly AdvanceStep[]
  at: Instant
  /** `app_user.id` — `decided_by`. */
  by: string
  ids: Ids
  note: string | null
}

/** Returns the status the procedure ends at (unchanged when `steps` is empty). */
export function advanceProcedure(t: Tx, args: AdvanceProcedureArgs): string {
  if (args.steps.length === 0) return args.currentStatus

  const stamps = decisionStamps(t, args.procedureId)
  let head: ProcedureStatus | null = chainHead(args.currentStatus as ProcedureStatus, stamps.length > 0)

  // Rule 9 — the walk is stamped now; nothing on record may be later.
  if (stamps.some((previous) => isEarlier(args.at, previous))) {
    throw conflict('DECISION_BEFORE_PREVIOUS')
  }

  for (const step of args.steps) {
    // Rule 8 — each step starts where the chain actually is.
    if (step.from !== head) throw conflict('DECISION_FROM_STATUS_MISMATCH', undefined, 'fromStatus')
    const to = step.to as ProcedureStatus
    // Rule 10 — single legal steps only.
    if (!isLegalTransition(head, to)) {
      throw unprocessable('DECISION_ILLEGAL_TRANSITION', undefined, 'toStatus')
    }
    insertDecision(t, {
      id: args.ids.next(),
      procedureId: args.procedureId,
      fromStatus: head,
      toStatus: to,
      decidedBy: args.by,
      decidedAt: args.at,
      reason: null,
      riskExplained: null,
      note: args.note,
    })
    head = to
  }

  // Rule 7 — the cache follows the log's new head.
  const end = head as ProcedureStatus
  setProcedureStatus(t, args.procedureId, end, end === 'Completed' ? clinicDateOf(args.at) : null)
  return end
}
