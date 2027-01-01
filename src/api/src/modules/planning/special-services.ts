/**
 * The paperwork a special service carries: one `special_procedure_proposal`
 * per special item, with the doctor's clinical justification, if they wrote
 * one. It is never asked for (ruling of 2027-01-01). Once written it is carried
 * forward: an empty one falls back to the last one written for the plan.
 */

import type { Tx } from '@kpx/db'

import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import {
  getPlan,
  insertSpecialProposal,
  lastJustificationOf,
  proposedSpecialServicesOf,
  proceduresOf,
  type PlanRow,
  type ProcedureRow,
} from './planning.repository.js'

export interface FileSpecialsArgs {
  plan: PlanRow
  procedures: readonly ProcedureRow[]
  justification: string | null
  ids: Ids
  /** Who put them on file, and when: the row's `reviewed_by` and `reviewed_at`. */
  recorded: { by: string; at: string }
}

/** Files a proposal for each special service that has no live one yet. Nothing, while the doctor has written no reason. */
export function fileSpecialServices(t: Tx, { plan, procedures, justification, ids, recorded }: FileSpecialsArgs): void {
  const special = procedures.filter((p) => p.is_special === 1)
  if (special.length === 0) return
  const text = justification?.trim() || lastJustificationOf(t, plan.id)
  if (!text) return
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

export interface JustifySpecialsArgs {
  planId: string
  justification: string | null
  /** The login, on file as having recorded it. */
  recordedBy: string
  at: Instant
  ids: Ids
}

/** The same for every special service of a plan, before one of them moves on. */
export function justifySpecials(t: Tx, { planId, justification, recordedBy, at, ids }: JustifySpecialsArgs): void {
  const plan = getPlan(t, planId)
  if (plan === undefined) return
  fileSpecialServices(t, { plan, procedures: proceduresOf(t, plan.id), justification, ids, recorded: { by: recordedBy, at } })
}
