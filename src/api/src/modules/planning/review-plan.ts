import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import {
  getPlan,
  pendingSpecialProposalsOf,
  reviewPendingSpecialProposals,
  setPlanStatus,
} from './planning.repository.js'

export interface ReviewPlanInput {
  planId: string
  decision: 'Approved' | 'Rejected'
  reviewNote: string | null
}

export function reviewPlan({ input, tx, clock, actingUserId }: {
  input: ReviewPlanInput
  tx: Transactor
  clock: Clock
  actingUserId: string
}) {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'planId')
    if (plan.status !== 'PendingApproval') throw conflict('PLAN_NOT_PENDING_APPROVAL')
    const reviewNote = input.reviewNote?.trim() || null
    if (input.decision === 'Rejected' && reviewNote === null) {
      throw unprocessable('PLAN_REVIEW_NOTE_REQUIRED', undefined, 'reviewNote')
    }

    const pending = pendingSpecialProposalsOf(t, plan.id)
    if (pending.length === 0) throw unprocessable('PLAN_SPECIAL_APPROVAL_MISSING')

    const reviewedAt = clock.now()
    reviewPendingSpecialProposals(t, {
      planId: plan.id,
      decision: input.decision,
      reviewedBy: actingUserId,
      reviewedAt,
      reviewNote,
    })
    // Rejection returns the plan to Draft for correction and a fresh submission;
    // every rejected proposal remains visible as history.
    const status = input.decision === 'Approved' ? 'Active' : 'Draft'
    setPlanStatus(t, plan.id, status, true, reviewedAt)

    return {
      id: plan.id,
      status,
      decision: input.decision,
      reviewedProposalIds: pending.map((proposal) => proposal.id),
      reviewedBy: actingUserId,
      reviewedAt,
      reviewNote,
    }
  })
}
