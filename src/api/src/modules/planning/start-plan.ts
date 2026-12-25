/**
 * The patient's first yes starts the plan: Draft → Active, inside the write
 * that records it. Nobody approves a plan; the only decision on it is the
 * patient's (`decisions.md`, 2026-12-23).
 */

import type { Tx } from '@kpx/db'

import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { movePlan } from './move-plan.js'
import { getPlan, reviewPendingSpecialProposals } from './planning.repository.js'
import { justifySpecials } from './special-services.js'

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
  if (isSpecial) justifySpecials(t, { planId, justification: clinicalJustification, recordedBy, at, ids })
  if (plan.status === 'Active') return
  // A proposal left waiting by the old approval step waits for nobody now.
  reviewPendingSpecialProposals(t, { planId: plan.id, decision: 'Approved', reviewedBy: recordedBy, reviewedAt: at, reviewNote: null })
  movePlan(t, { plan, to: 'Active', by, at, reason: null, ids })
}
