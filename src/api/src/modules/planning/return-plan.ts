/**
 * Send a parked plan back to be changed ("Trả về bản nháp"):
 * PendingApproval → Draft. A reason is required (`PLAN_REASON_REQUIRED`):
 * it is what tells the doctor what to fix. The waiting proposals are closed as
 * Rejected with that reason and stay as history.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { movePlan, type MovedPlan } from './move-plan.js'
import { getPlan, reviewPendingSpecialProposals } from './planning.repository.js'

export interface ReturnPlanDeps {
  input: { planId: string; reason: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  /** The login: the reviewer on record for the special services. */
  approverId: string
  actingUserId: string
}

export function returnPlan({ input, tx, clock, ids, approverId, actingUserId }: ReturnPlanDeps): MovedPlan {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    const reason = input.reason?.trim() || null
    if (reason === null) throw unprocessable('PLAN_REASON_REQUIRED', undefined, 'reason')

    const at = clock.now()
    const moved = movePlan(t, { plan, to: 'Draft', by: actingUserId, at, reason, ids })
    reviewPendingSpecialProposals(t, {
      planId: plan.id, decision: 'Rejected', reviewedBy: approverId, reviewedAt: at, reviewNote: reason,
    })
    return moved
  })
}
