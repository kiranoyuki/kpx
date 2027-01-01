/**
 * "Vẫn phù hợp": a finding was corrected after work was planned for it, and the
 * work still suits. The item goes on as it is, now for the finding as it stands;
 * the others it is for are not asked about here.
 *
 * | Code                          | Field         | When                                      | Status |
 * |-------------------------------|---------------|-------------------------------------------|--------|
 * | `PROC_TOOTH_PROCEDURE_CLOSED` | `procedureId` | the item is done, declined or skipped     | 422    |
 * | `PROC_TOOTH_PLAN_CLOSED`      | `procedureId` | its plan is completed or cancelled        | 422    |
 * | `FINDING_NOT_CURRENT`         | —             | the finding was treated or was a mistake  | 409    |
 * | `FINDING_OTHER_TOOTH`         | —             | it is on another tooth now: move the item | 422    |
 *
 * The old version goes and the new one comes in one write; a rollback test covers it.
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { findingsOfLink, getProcedureTooth, latestVersionOf, pointWorkAt, procedureContext } from './clinical.repository.js'
import { isCurrentFinding } from './domain/conditions.js'
import { toothLinkRefusal } from './domain/tooth-links.js'

export interface ConfirmProcedureToothDeps {
  /** `findingId`: which of the findings it is for, as it was when it was planned. */
  input: { procedureId: string; linkId: string; findingId: string }
  tx: Transactor
}

export function confirmProcedureTooth({ input, tx }: ConfirmProcedureToothDeps): { id: string; procedureId: string; addressesConditionIds: string[] } {
  return tx.write((t) => {
    const procedure = procedureContext(t, input.procedureId)
    const link = getProcedureTooth(t, input.linkId)
    if (procedure === undefined || link === undefined || link.procedure_id !== procedure.id || !findingsOfLink(t, link.id).includes(input.findingId)) throw notFound('NOT_FOUND')
    const closed = toothLinkRefusal(procedure.status, procedure.plan_status)
    if (closed !== null) throw unprocessable(closed, undefined, 'procedureId')

    const finding = latestVersionOf(t, input.findingId)
    if (finding === undefined || !isCurrentFinding(finding.status)) throw conflict('FINDING_NOT_CURRENT')
    if (finding.tooth_code !== link.tooth_code) throw unprocessable('FINDING_OTHER_TOOTH')
    pointWorkAt(t, link.id, input.findingId, finding.id)
    return { id: link.id, procedureId: procedure.id, addressesConditionIds: findingsOfLink(t, link.id) }
  })
}
