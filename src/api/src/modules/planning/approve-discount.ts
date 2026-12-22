/**
 * Give a plan a percentage off ("Giảm giá"): the doctor who asked for it, the
 * manager who approved it, in one entry. It applies to invoices issued from
 * now until `expiresOn` (`billing/issue-terms.ts`); issued ones keep their
 * snapshot.
 *
 * A plan has one live approval at a time. Issuing picks the *steepest* valid
 * discount, so a smaller replacement would never win unless the one before it
 * stops applying: its last day becomes yesterday.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { addDays, clinicDateOf } from '../../shared/time.js'
import { isPlanClosed } from './domain/plan-chain.js'
import { endApprovedDiscounts, getPlan, insertApprovedDiscount } from './planning.repository.js'

export interface ApproveDiscountDeps {
  input: { planId: string; percent: number; expiresOn: string; reason: string }
  tx: Transactor
  clock: Clock
  ids: Ids
  approverId: string
  /** Who asked for it. */
  actingUserId: string
}

export function approveDiscount({ input, tx, clock, ids, approverId, actingUserId }: ApproveDiscountDeps) {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw notFound('NOT_FOUND')
    if (isPlanClosed(plan.status)) throw conflict('PLAN_CLOSED')
    const at = clock.now()
    const today = clinicDateOf(at)
    if (input.expiresOn < today) throw unprocessable('DISCOUNT_ALREADY_EXPIRED', undefined, 'expiresOn')

    endApprovedDiscounts(t, plan.id, today, addDays(today, -1))
    const id = ids.next()
    insertApprovedDiscount(t, {
      id, planId: plan.id, proposedBy: actingUserId, percent: input.percent, reason: input.reason,
      reviewedBy: approverId, reviewedAt: at, expiresOn: input.expiresOn,
    })
    return { id, planId: plan.id, percent: input.percent, expiresOn: input.expiresOn, reason: input.reason }
  })
}
