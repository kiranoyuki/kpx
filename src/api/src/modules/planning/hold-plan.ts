/**
 * Park a Draft for a second look ("Để chờ duyệt"): Draft → PendingApproval.
 * Optional; `start-plan.ts` takes a Draft straight to Active.
 *
 * Refusals are `start-plan.ts`'s, for the same reasons. Special services are
 * filed as Pending so the patient's portal shows what is being considered.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { assertMayMove, movePlan, type MovedPlan } from './move-plan.js'
import { getPlan } from './planning.repository.js'
import { fileSpecialServices, itemsOf } from './special-services.js'

export interface HoldPlanDeps {
  input: { planId: string; clinicalJustification: string | null; note: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export function holdPlan({ input, tx, clock, ids, actingUserId }: HoldPlanDeps): MovedPlan {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    assertMayMove(plan, 'PendingApproval')
    const procedures = itemsOf(t, plan)
    fileSpecialServices(t, { plan, procedures, justification: input.clinicalJustification, ids, approved: null })
    return movePlan(t, { plan, to: 'PendingApproval', by: actingUserId, at: clock.now(), reason: input.note, ids })
  })
}
