/**
 * Propose a procedure into a plan (TT04's raw material: what the doctor
 * recommends, before the patient decides).
 *
 * Rules 13 and 14 — the ported `trg_proc_material_required`:
 *
 * | Rule | Code                           | Field              |
 * |------|--------------------------------|--------------------|
 * | 13   | `PROC_MATERIAL_REQUIRED`       | `materialOptionId` |
 * | 14   | `PROC_MATERIAL_WRONG_CATEGORY` | `materialOptionId` |
 *
 * Two writes in one `write()`: the procedure row and its first decision
 * (`NULL → Proposed`). The log is authoritative from the very first row, so
 * a procedure never exists without the decision that created it — that pair
 * is the atomicity invariant the rollback test pins (`conventions.md` §11).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import {
  getMaterial,
  getPlan,
  getService,
  insertDecision,
  insertProcedure,
  nextSequence,
} from './planning.repository.js'

export interface ProposeProcedureInput {
  planId: string
  serviceCategoryId: string
  materialOptionId: string | null
  plannedSessions: number
  doctorNote: string | null
}

export interface ProposeProcedureDeps {
  input: ProposeProcedureInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of the staff member recording it — `decided_by`. */
  actingUserId: string
}

export interface ProposedProcedure {
  id: string
  planId: string
  serviceCategoryId: string
  materialOptionId: string | null
  sequence: number
  status: 'Proposed'
  plannedSessions: number
  doctorNote: string | null
  decisionId: string
  proposedAt: string
}

export function proposeProcedure({
  input,
  tx,
  clock,
  ids,
  actingUserId,
}: ProposeProcedureDeps): ProposedProcedure {
  return tx.write((t) => {
    if (getPlan(t, input.planId) === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'planId')
    }
    const service = getService(t, input.serviceCategoryId)
    if (service === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'serviceCategoryId')
    }
    const material =
      input.materialOptionId === null ? undefined : getMaterial(t, input.materialOptionId)
    if (input.materialOptionId !== null && material === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'materialOptionId')
    }

    // Rule 13 — the category says the patient must choose a material.
    if (material === undefined && service.requires_material_choice === 1) {
      throw unprocessable('PROC_MATERIAL_REQUIRED', undefined, 'materialOptionId')
    }

    // Rule 14 — a crown material cannot price an implant.
    if (material !== undefined && material.service_category_id !== service.id) {
      throw unprocessable('PROC_MATERIAL_WRONG_CATEGORY', undefined, 'materialOptionId')
    }

    const id = ids.next()
    const sequence = nextSequence(t, input.planId)
    insertProcedure(t, {
      id,
      planId: input.planId,
      serviceCategoryId: service.id,
      materialOptionId: input.materialOptionId,
      sequence,
      plannedSessions: input.plannedSessions,
      doctorNote: input.doctorNote,
    })

    const decisionId = ids.next()
    const proposedAt = clock.now()
    insertDecision(t, {
      id: decisionId,
      procedureId: id,
      fromStatus: null,
      toStatus: 'Proposed',
      decidedBy: actingUserId,
      decidedAt: proposedAt,
      reason: null,
      riskExplained: null,
      note: null,
    })

    return {
      id,
      planId: input.planId,
      serviceCategoryId: service.id,
      materialOptionId: input.materialOptionId,
      sequence,
      status: 'Proposed',
      plannedSessions: input.plannedSessions,
      doctorNote: input.doctorNote,
      decisionId,
      proposedAt,
    }
  })
}
