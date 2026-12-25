/**
 * Record a decision on a procedure — the patient accepts, declines, the
 * doctor re-proposes, the work is scheduled or skipped (TT04: "ghi từng phần
 * khách đồng ý, hoãn hoặc cần hỏi thêm").
 *
 * Rules 7–10, the ported `trg_decision_chain` and `trg_decision_applies`, in
 * numeric order:
 *
 * | Rule | Code                            | Field        | Status |
 * |------|---------------------------------|--------------|--------|
 * | 7    | — derives `treatment_procedure.status` (and `completed_date`) |
 * | 8    | `DECISION_FROM_STATUS_MISMATCH` | `fromStatus` | 409    |
 * | 9    | `DECISION_BEFORE_PREVIOUS`      | —            | 409    |
 * | 10   | `DECISION_ILLEGAL_TRANSITION`   | `toStatus`   | 422    |
 *
 * Rules 11 and 12 (append-only — `DECISION_APPEND_ONLY_NO_DELETE` /
 * `_NO_UPDATE`) are kept by the API exposing **no** update or delete route for
 * a decision; `planning.api.test.ts` proves the absence.
 *
 * `fromStatus` is what the client saw. If someone else moved the procedure in
 * the meantime, rule 8 refuses rather than writing a decision against a state
 * that no longer exists. `decided_at` is the server's clock, never the
 * client's (`conventions.md` §4).
 *
 * The patient's yes also starts the plan if it has not started (`start-plan.ts`).
 *
 * A closed plan's items are history (`PLAN_CLOSED`). Leaving the calendar has
 * consequences there, in the same `write()`: skipping an item releases its
 * future bookings and drops an unfinished session, and takes work that was
 * billed up front off its invoice (`credit-removed-work.ts`); taking it back from
 * Scheduled to Accepted releases its bookings.
 *
 * Two writes in one `write()` — the decision and the cached status — so the
 * cache can never disagree with the log's head. The status is written first
 * and the decision second, so the rollback test can make the second fail.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, type Instant } from '../../shared/time.js'
import { creditRemovedWork } from '../billing/credit-removed-work.js'
import { appendClinicalEntry } from '../clinical/append-clinical-entry.js'
import { releaseBookingsOf } from '../scheduling/change-appointment.js'
import {
  chainHead,
  isEarlier,
  isLegalTransition,
  needsReason,
  type ProcedureStatus,
} from './domain/decision-chain.js'
import { isPlanClosed } from './domain/plan-chain.js'
import {
  cancelSession,
  openSessionIdsOf,
  decisionStamps,
  getProcedure,
  insertDecision,
  setProcedureStatus,
} from './planning.repository.js'
import { patientAgreed } from './start-plan.js'

export interface RecordDecisionInput {
  procedureId: string
  /** The status the client saw; null only for a procedure with no decision yet. */
  fromStatus: ProcedureStatus | null
  toStatus: ProcedureStatus
  reason: string | null
  /** On a refusal: whether the consequence was explained to the patient. */
  riskExplained: boolean | null
  note: string | null
  /** Only for a special item with none on file yet. */
  clinicalJustification?: string | null
}

export interface RecordDecisionDeps {
  input: RecordDecisionInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of the staff member recording it — `decided_by`. */
  actingUserId: string
  /** The login typing it in. Defaults to `actingUserId`. */
  recordedBy?: string
}

export interface RecordedDecision {
  id: string
  procedureId: string
  fromStatus: ProcedureStatus | null
  toStatus: ProcedureStatus
  decidedBy: string
  decidedAt: string
  reason: string | null
  riskExplained: boolean | null
  note: string | null
  /** The procedure's status after this decision — rule 7. */
  procedureStatus: ProcedureStatus
  completedDate: string | null
}

export function recordDecision({
  input,
  tx,
  clock,
  ids,
  actingUserId,
  recordedBy = actingUserId,
}: RecordDecisionDeps): RecordedDecision {
  return tx.write((t) => decideWithin(t, { input, at: clock.now(), ids, actingUserId, recordedBy }))
}

/** One decision inside the caller's write; cancelling a plan or accepting several items makes many. */
export function decideWithin(t: Tx, { input, at: decidedAt, ids, actingUserId, recordedBy = actingUserId }: {
  input: RecordDecisionInput
  at: Instant
  ids: Ids
  actingUserId: string
  recordedBy?: string
}): RecordedDecision {
  const procedure = getProcedure(t, input.procedureId)
  if (procedure === undefined) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'procedureId')
  }
  if (isPlanClosed(procedure.plan_status)) throw conflict('PLAN_CLOSED')
  const stamps = decisionStamps(t, procedure.id)

  // Rule 8 — the decision must start where the procedure actually is.
  const head = chainHead(procedure.status as ProcedureStatus, stamps.length > 0)
  if (input.fromStatus !== head) {
    throw conflict('DECISION_FROM_STATUS_MISMATCH', undefined, 'fromStatus')
  }

  // Rule 9 — no decision may predate the one before it.
  if (stamps.some((previous) => isEarlier(decidedAt, previous))) {
    throw conflict('DECISION_BEFORE_PREVIOUS')
  }

  // Rule 10 — only clinically meaningful transitions.
  if (!isLegalTransition(head, input.toStatus)) {
    throw unprocessable('DECISION_ILLEGAL_TRANSITION', undefined, 'toStatus')
  }

  // ck_decision_reason_required, checked here so the refusal names its field.
  const reason = input.reason?.trim() ? input.reason.trim() : null
  if (needsReason(input.toStatus) && reason === null) {
    throw unprocessable('DECISION_NEEDS_REASON', undefined, 'reason')
  }

  // Rule 7 — the status column is the cache of the log's head; a
  // completion date belongs to Completed and only to it.
  const completedDate = input.toStatus === 'Completed' ? clinicDateOf(decidedAt) : null
  setProcedureStatus(t, procedure.id, input.toStatus, completedDate)

  if (input.toStatus === 'Skipped' || (head === 'Scheduled' && input.toStatus === 'Accepted')) {
    releaseBookingsOf(t, procedure.id, { reason: reason ?? input.note ?? 'Released from the treatment plan.', by: actingUserId, at: decidedAt, ids })
  }
  // An unfinished session on work that will not go ahead is called off with it.
  if (input.toStatus === 'Skipped') {
    for (const session of openSessionIdsOf(t, procedure.id)) {
      cancelSession(t, session.id)
      appendClinicalEntry(t, {
        patientId: procedure.patient_id, entityType: 'ProcedureSession', entityId: session.id, action: 'Updated', recordedBy: actingUserId, at: decidedAt,
        summary: `Cancelled session ${String(session.session_number)}: the item was skipped.`, reason, ids,
      })
    }
    creditRemovedWork(t, { procedureId: procedure.id, reason: reason ?? '', at: decidedAt, ids })
  }

  const id = ids.next()
  insertDecision(t, {
    id,
    procedureId: procedure.id,
    fromStatus: head,
    toStatus: input.toStatus,
    decidedBy: actingUserId,
    decidedAt,
    reason,
    riskExplained: input.riskExplained,
    note: input.note,
  })

  if (head === 'Proposed' && input.toStatus === 'Accepted') {
    patientAgreed(t, {
      planId: procedure.treatment_plan_id, isSpecial: procedure.is_special === 1, clinicalJustification: input.clinicalJustification ?? null,
      by: actingUserId, recordedBy, at: decidedAt, ids,
    })
  }

  return {
    id,
    procedureId: procedure.id,
    fromStatus: head,
    toStatus: input.toStatus,
    decidedBy: actingUserId,
    decidedAt,
    reason,
    riskExplained: input.riskExplained,
    note: input.note,
    procedureStatus: input.toStatus,
    completedDate,
  }
}
