/**
 * Plan work against a tooth — and, where there is one, against the finding it
 * treats. The junction is many-to-many both ways: a root canal and a crown can
 * address the same caries; one scaling can address six teeth.
 *
 * The ported `trg_ptooth_condition_same_patient` and `trg_ptooth_surfaces_valid`:
 *
 * | Rule | Code                          | Field                  | Status |
 * |------|-------------------------------|------------------------|--------|
 * | 17   | `FINDING_OTHER_PATIENT`       | `addressesConditionId` | 422    |
 * | 18   | `FINDING_OTHER_TOOTH`         | `addressesConditionId` | 422    |
 * | 19   | `PROC_TOOTH_SURFACES_INVALID` | `surfaces`             | 422    |
 *
 * Before any of those, the work must still be planned (`domain/tooth-links.ts`):
 * a procedure that is Completed, Declined or Skipped is
 * `PROC_TOOTH_PROCEDURE_CLOSED`, and one on a Completed or Cancelled plan is
 * `PROC_TOOTH_PLAN_CLOSED`. Both are 422 on `procedureId`, like rule 20's
 * `SESSION_NEEDS_ACCEPTED`.
 *
 * A Resolved finding can still be treated: resolving it does not take it off
 * the record, and later work may address it again.
 *
 * Also refused, with no rule number: a finding on another clinical record than the
 * one the plan was made in (`FINDING_OTHER_RECORD`); a finding marked `EnteredInError`
 * (`FINDING_ENTERED_IN_ERROR`) — it is no longer on the record, so nothing
 * can treat it — and a second row for the same procedure and tooth
 * (`DUPLICATE_VALUE`, the schema's UNIQUE, named on `toothCode`).
 *
 * One insert, so no rollback test.
 */

import type { Transactor, Tx } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import {
  latestVersionOf,
  getTooth,
  insertProcedureTooth,
  procedureContext,
  procedureToothExists,
} from './clinical.repository.js'
import { isCanonicalSurfaceSet, type ValidSurfaces } from './domain/surfaces.js'
import { toothLinkRefusal } from './domain/tooth-links.js'

export interface LinkProcedureToothInput {
  procedureId: string
  toothCode: string
  surfaces: string | null
  addressesConditionId: string | null
  role: 'Primary' | 'Abutment' | 'Pontic' | null
  note: string | null
}

export interface LinkProcedureToothDeps {
  input: LinkProcedureToothInput
  tx: Transactor
  ids: Ids
}

export interface ProcedureToothLink extends LinkProcedureToothInput {
  id: string
}

export function linkProcedureTooth({ input, tx, ids }: LinkProcedureToothDeps): ProcedureToothLink {
  return tx.write((t) => linkToothWithin(t, { input, ids }))
}

/** The link itself, inside the caller's write: a new plan item is proposed together with its teeth. */
export function linkToothWithin(t: Tx, { input, ids }: { input: LinkProcedureToothInput; ids: Ids }): ProcedureToothLink {
  const procedure = procedureContext(t, input.procedureId)
  if (procedure === undefined) throw notFound('NOT_FOUND')

  const closed = toothLinkRefusal(procedure.status, procedure.plan_status)
  if (closed !== null) throw unprocessable(closed, undefined, 'procedureId')

  const tooth = getTooth(t, input.toothCode)
  if (tooth === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'toothCode')

  let addressesConditionId: string | null = null
  if (input.addressesConditionId !== null) {
    // What was chosen may have been added to since: the work is for how it stands now.
    const finding = latestVersionOf(t, input.addressesConditionId)
    if (finding === undefined) {
      throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'addressesConditionId')
    }
    // Rule 17 — work treats this patient's findings, never another's.
    if (finding.patient_id !== procedure.patient_id) {
      throw unprocessable('FINDING_OTHER_PATIENT', undefined, 'addressesConditionId')
    }
    // Rule 18 — and on the tooth the finding is on.
    if (finding.tooth_code !== input.toothCode) {
      throw unprocessable('FINDING_OTHER_TOOTH', undefined, 'addressesConditionId')
    }
    if (finding.clinical_record_id !== procedure.clinical_record_id) {
      throw unprocessable('FINDING_OTHER_RECORD', undefined, 'addressesConditionId')
    }
    if (finding.status === 'EnteredInError') {
      throw unprocessable('FINDING_ENTERED_IN_ERROR', undefined, 'addressesConditionId')
    }
    addressesConditionId = finding.id
  }

  // Rule 19 — canonical, and on this tooth's own surfaces.
  if (input.surfaces !== null && !isCanonicalSurfaceSet(tooth.valid_surfaces as ValidSurfaces, input.surfaces)) {
    throw unprocessable('PROC_TOOTH_SURFACES_INVALID', undefined, 'surfaces')
  }

  if (procedureToothExists(t, procedure.id, input.toothCode)) {
    throw conflict('DUPLICATE_VALUE', undefined, 'toothCode')
  }

  const id = ids.next()
  const link = { ...input, id, addressesConditionId }
  insertProcedureTooth(t, link)
  return link
}
