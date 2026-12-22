/**
 * Moves a plan along its chain inside the caller's transaction: the status
 * column and the `plan_decision` row that explains it, always together. The
 * log is the plan's history; the column is a cache of its head, the way
 * rule 7 has it for a procedure. The cache is written first and the log second,
 * so a rollback test can make the second fail.
 */

import type { Tx } from '@kpx/db'

import { conflict } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { mayMovePlan, type PlanStatus } from './domain/plan-chain.js'
import { insertPlanDecision, setPlanStatus, type PlanRow } from './planning.repository.js'

export interface MovePlanArgs {
  plan: PlanRow
  to: PlanStatus
  /** `app_user.id` — whose decision it was. */
  by: string
  at: Instant
  reason: string | null
  ids: Ids
}

export interface MovedPlan {
  id: string
  status: PlanStatus
  decidedBy: string
  decidedAt: string
}

export function assertMayMove(plan: PlanRow, to: PlanStatus): void {
  if (!mayMovePlan(plan.status as PlanStatus, to)) throw conflict('PLAN_ILLEGAL_TRANSITION', undefined, 'status')
}

export function movePlan(t: Tx, { plan, to, by, at, reason, ids }: MovePlanArgs): MovedPlan {
  assertMayMove(plan, to)
  setPlanStatus(t, plan.id, to, at)
  insertPlanDecision(t, { id: ids.next(), planId: plan.id, fromStatus: plan.status, toStatus: to, decidedBy: by, decidedAt: at, reason })
  return { id: plan.id, status: to, decidedBy: by, decidedAt: at }
}
