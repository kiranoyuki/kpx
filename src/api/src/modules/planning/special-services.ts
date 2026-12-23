/**
 * The paperwork a special service carries: one `special_procedure_proposal`
 * per special item, with the doctor's clinical justification. It exists for
 * the medical record, so it is asked for once and then carried forward: an
 * empty justification falls back to the last one written for the plan.
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import {
  insertSpecialProposal,
  lastJustificationOf,
  proposedSpecialServicesOf,
  type PlanRow,
  type ProcedureRow,
} from './planning.repository.js'

function justificationFor(t: Tx, planId: string, given: string | null): string {
  const justification = given?.trim() || lastJustificationOf(t, planId)
  if (justification === undefined || justification === '') {
    throw unprocessable('PLAN_SPECIAL_JUSTIFICATION_REQUIRED', undefined, 'clinicalJustification')
  }
  return justification
}

export interface FileSpecialsArgs {
  plan: PlanRow
  procedures: readonly ProcedureRow[]
  justification: string | null
  ids: Ids
  /** Who put them on file, and when: the row's `reviewed_by` and `reviewed_at`. */
  recorded: { by: string; at: string }
}

/** Files a proposal for each special service that has no live one yet. */
export function fileSpecialServices(t: Tx, { plan, procedures, justification, ids, recorded }: FileSpecialsArgs): void {
  const special = procedures.filter((p) => p.is_special === 1)
  if (special.length === 0) return
  const text = justificationFor(t, plan.id, justification)
  const onFile = proposedSpecialServicesOf(t, plan.id)
  for (const procedure of special) {
    const seen = onFile.indexOf(procedure.service_category_id)
    if (seen >= 0) {
      onFile.splice(seen, 1)
      continue
    }
    insertSpecialProposal(t, {
      id: ids.next(),
      planId: plan.id,
      // The plan's doctor recommends it, whoever is typing.
      proposedBy: plan.doctor_user_id,
      serviceCategoryId: procedure.service_category_id,
      clinicalJustification: text,
      recorded,
    })
  }
}
