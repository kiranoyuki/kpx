import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, forbidden, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import {
  getPlan,
  insertSpecialProposal,
  proceduresOf,
  setPlanStatus,
  staffIdOfUser,
} from './planning.repository.js'

export interface SubmitPlanInput {
  planId: string
  clinicalJustification: string | null
}

export interface SubmitPlanDeps {
  input: SubmitPlanInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
  /** Route-granted capability: a manager may submit another doctor's plan. */
  mayActForOthers: boolean
}

export function submitPlan({ input, tx, clock, ids, actingUserId, mayActForOthers }: SubmitPlanDeps) {
  return tx.write((t) => {
    const plan = getPlan(t, input.planId)
    if (plan === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'planId')
    if (plan.status !== 'Draft') throw conflict('PLAN_NOT_DRAFT')

    const staffId = staffIdOfUser(t, actingUserId)
    if (staffId === undefined || (!mayActForOthers && staffId !== plan.doctor_id)) {
      throw forbidden('PLAN_NOT_LEAD_DOCTOR')
    }

    const procedures = proceduresOf(t, plan.id)
    if (procedures.length === 0) throw unprocessable('PLAN_EMPTY')
    const special = procedures.filter((procedure) => procedure.is_special === 1)
    const justification = input.clinicalJustification?.trim() || null
    if (special.length > 0 && justification === null) {
      throw unprocessable('PLAN_SPECIAL_JUSTIFICATION_REQUIRED', undefined, 'clinicalJustification')
    }

    const proposalIds: string[] = []
    for (const procedure of special) {
      const proposalId = ids.next()
      insertSpecialProposal(t, {
        id: proposalId,
        planId: plan.id,
        proposedBy: actingUserId,
        serviceCategoryId: procedure.service_category_id,
        clinicalJustification: justification as string,
      })
      proposalIds.push(proposalId)
    }

    const status = special.length > 0 ? 'PendingApproval' : 'Active'
    setPlanStatus(t, plan.id, status, special.length > 0, clock.now())
    return { id: plan.id, status, isSpecial: special.length > 0, proposalIds }
  })
}
