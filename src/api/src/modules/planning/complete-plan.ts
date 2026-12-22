/**
 * Finish a plan ("Hoàn tất kế hoạch"): Active → Completed, once every item is
 * done, declined or skipped. An item still open refuses it
 * (`PLAN_HAS_OPEN_WORK`, 409): finishing the plan would strand it, because a
 * closed plan takes no more work.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { isOpenWork } from './domain/plan-chain.js'
import { assertMayMove, movePlan, type MovedPlan } from './move-plan.js'
import { getPlan, proceduresOf } from './planning.repository.js'

export interface CompletePlanDeps {
  input: { planId: string; note: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export function completePlan({ input, tx, clock, ids, actingUserId }: CompletePlanDeps): MovedPlan {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    assertMayMove(plan, 'Completed')
    if (proceduresOf(t, plan.id).some((p) => isOpenWork(p.status))) throw conflict('PLAN_HAS_OPEN_WORK')
    return movePlan(t, { plan, to: 'Completed', by: actingUserId, at: clock.now(), reason: input.note, ids })
  })
}
