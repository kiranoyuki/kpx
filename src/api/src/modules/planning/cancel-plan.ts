/**
 * Cancel a plan ("Huỷ kế hoạch") from any open status, with a reason
 * (`PLAN_REASON_REQUIRED`) and whoever decided it.
 *
 * Every open item is closed with the same reason and the same person: one the
 * patient never agreed to is Declined, the rest are Skipped, each as its own
 * decision (rules 8–10), and its future bookings are released. Work already
 * done stays charged and money already taken stays recorded; what was billed up
 * front for the rest is credited (`credit-removed-work.ts`). All of it is one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { isOpenWork } from './domain/plan-chain.js'
import { assertMayMove, movePlan, type MovedPlan } from './move-plan.js'
import { getPlan, proceduresOf, reviewPendingSpecialProposals } from './planning.repository.js'
import { decideWithin } from './record-decision.js'
import type { ProcedureStatus } from './domain/decision-chain.js'

export interface CancelPlanDeps {
  input: { planId: string; reason: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  recordedBy: string
  actingUserId: string
}

export function cancelPlan({ input, tx, clock, ids, recordedBy, actingUserId }: CancelPlanDeps): MovedPlan & { closedProcedureIds: string[] } {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    assertMayMove(plan, 'Cancelled')
    const reason = input.reason?.trim() || null
    if (reason === null) throw unprocessable('PLAN_REASON_REQUIRED', undefined, 'reason')

    const at = clock.now()
    const open = proceduresOf(t, plan.id).filter((p) => isOpenWork(p.status))
    for (const procedure of open) {
      const from = procedure.status as ProcedureStatus
      decideWithin(t, {
        input: {
          procedureId: procedure.id, fromStatus: from, toStatus: from === 'Proposed' ? 'Declined' : 'Skipped',
          reason, riskExplained: null, note: null,
        },
        at, ids, actingUserId,
      })
    }
    reviewPendingSpecialProposals(t, {
      planId: plan.id, decision: 'Rejected', reviewedBy: recordedBy, reviewedAt: at, reviewNote: reason,
    })
    const moved = movePlan(t, { plan, to: 'Cancelled', by: actingUserId, at, reason, ids })
    return { ...moved, closedProcedureIds: open.map((p) => p.id) }
  })
}
