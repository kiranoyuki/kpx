/**
 * Start treatment ("Duyệt và bắt đầu"): Draft or PendingApproval → Active in
 * one step. The manager is the approver and the only login, so approving and
 * starting are the same act (`decisions.md`, 2026-12-22).
 *
 * | Code                                  | Field                   | Status |
 * |---------------------------------------|-------------------------|--------|
 * | `PLAN_ILLEGAL_TRANSITION`             | `status`                | 409    |
 * | `PLAN_EMPTY`                          | —                       | 422    |
 * | `PLAN_SPECIAL_JUSTIFICATION_REQUIRED` | `clinicalJustification` | 422    |
 *
 * Proposals already waiting are approved; a special item added since then is
 * filed as approved. Those writes, the status and the plan's history row share
 * one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { assertMayMove, movePlan, type MovedPlan } from './move-plan.js'
import { getPlan, reviewPendingSpecialProposals } from './planning.repository.js'
import { fileSpecialServices, itemsOf } from './special-services.js'

export interface StartPlanDeps {
  input: { planId: string; clinicalJustification: string | null; note: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  /** The login: the approver on record for the special services. */
  approverId: string
  /** Whose decision starting was — the approver unless someone else is named. */
  actingUserId: string
}

export function startPlan({ input, tx, clock, ids, approverId, actingUserId }: StartPlanDeps): MovedPlan {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    assertMayMove(plan, 'Active')
    const procedures = itemsOf(t, plan)

    const at = clock.now()
    reviewPendingSpecialProposals(t, {
      planId: plan.id, decision: 'Approved', reviewedBy: approverId, reviewedAt: at, reviewNote: input.note,
    })
    fileSpecialServices(t, {
      plan, procedures, justification: input.clinicalJustification, ids, approved: { by: approverId, at },
    })
    return movePlan(t, { plan, to: 'Active', by: actingUserId, at, reason: input.note, ids })
  })
}
