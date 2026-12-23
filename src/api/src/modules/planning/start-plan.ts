/**
 * The patient's first yes starts the plan: Draft → Active, inside the write
 * that records it. Nobody approves a plan; the only decision on it is the
 * patient's (`decisions.md`, 2026-12-23).
 *
 * | Code                                  | Field                   | Status |
 * |---------------------------------------|-------------------------|--------|
 * | `PLAN_SPECIAL_JUSTIFICATION_REQUIRED` | `clinicalJustification` | 422    |
 *
 * A special service is justified when it is added (`propose-procedure.ts`).
 * One added before that ruling may have no justification yet, so agreeing to
 * it asks for one.
 */

import type { Tx } from '@kpx/db'

import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { movePlan } from './move-plan.js'
import { getPlan, proceduresOf, reviewPendingSpecialProposals } from './planning.repository.js'
import { fileSpecialServices } from './special-services.js'

export interface PatientAgreedArgs {
  planId: string
  isSpecial: boolean
  clinicalJustification: string | null
  /** Whose yes it was. */
  by: string
  /** The login, on file as having recorded the justification. */
  recordedBy: string
  at: Instant
  ids: Ids
}

export function patientAgreed(t: Tx, { planId, isSpecial, clinicalJustification, by, recordedBy, at, ids }: PatientAgreedArgs): void {
  const plan = getPlan(t, planId)
  if (plan === undefined) return
  if (isSpecial) {
    fileSpecialServices(t, { plan, procedures: proceduresOf(t, plan.id), justification: clinicalJustification, ids, recorded: { by: recordedBy, at } })
  }
  if (plan.status === 'Active') return
  // A proposal left waiting by the old approval step waits for nobody now.
  reviewPendingSpecialProposals(t, { planId: plan.id, decision: 'Approved', reviewedBy: recordedBy, reviewedAt: at, reviewNote: null })
  movePlan(t, { plan, to: 'Active', by, at, reason: null, ids })
}
