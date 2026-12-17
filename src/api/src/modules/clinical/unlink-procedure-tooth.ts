/**
 * Take a tooth off planned work: the way to correct a link made on the wrong
 * tooth, or against the wrong finding. `procedure_tooth` is planning data, not
 * history, so the row is removed (`domain/tooth-links.ts` says when):
 *
 * | Refusal                       | When                                               | Status |
 * |-------------------------------|----------------------------------------------------|--------|
 * | `PROC_TOOTH_PROCEDURE_CLOSED` | the procedure is Completed, Declined or Skipped    | 422    |
 * | `PROC_TOOTH_PLAN_CLOSED`      | its plan is Completed or Cancelled                 | 422    |
 * | `PROC_TOOTH_WORK_STARTED`     | it is InProgress, or a session on it was completed | 422    |
 *
 * The link is addressed under its procedure; a link of another procedure is
 * 404, as if it did not exist.
 *
 * One delete, so no rollback test.
 */

import type { Transactor } from '@kpx/db'

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import {
  completedSessionCount,
  deleteProcedureTooth,
  getProcedureTooth,
  procedureContext,
} from './clinical.repository.js'
import { toothUnlinkRefusal } from './domain/tooth-links.js'

export interface UnlinkProcedureToothInput {
  procedureId: string
  linkId: string
}

export interface UnlinkProcedureToothDeps {
  input: UnlinkProcedureToothInput
  tx: Transactor
}

export interface UnlinkedProcedureTooth {
  id: string
  procedureId: string
  toothCode: string
}

export function unlinkProcedureTooth({ input, tx }: UnlinkProcedureToothDeps): UnlinkedProcedureTooth {
  return tx.write((t) => {
    const procedure = procedureContext(t, input.procedureId)
    if (procedure === undefined) throw notFound('NOT_FOUND')

    const link = getProcedureTooth(t, input.linkId)
    if (link === undefined || link.procedure_id !== procedure.id) throw notFound('NOT_FOUND')

    const refused = toothUnlinkRefusal(procedure.status, procedure.plan_status, completedSessionCount(t, procedure.id))
    if (refused !== null) throw unprocessable(refused, undefined, 'procedureId')

    deleteProcedureTooth(t, link.id)
    return { id: link.id, procedureId: link.procedure_id, toothCode: link.tooth_code }
  })
}
