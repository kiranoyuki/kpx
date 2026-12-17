/**
 * Take a tooth off planned work: the way to correct a link made on the wrong
 * tooth, or against the wrong finding.
 *
 * `procedure_tooth` is not history, since it says where planned work will
 * happen. So a wrong link is removed, unlike a finding, which is marked
 * EnteredInError and kept. Once the links are part of the record, they stay:
 *
 * | Refusal                       | When                                          | Status |
 * |-------------------------------|-----------------------------------------------|--------|
 * | `PROC_TOOTH_PROCEDURE_CLOSED` | the procedure is Completed, Declined, Skipped | 409    |
 * | `PROC_TOOTH_PLAN_CLOSED`      | its plan is Completed or Cancelled            | 409    |
 * | `PROC_TOOTH_WORK_RECORDED`    | a session on it has been completed            | 409    |
 *
 * The last one covers InProgress work: once the chair has recorded work done,
 * the teeth it was done on are part of that record.
 *
 * One delete, so no rollback test.
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import {
  completedSessionCount,
  deleteProcedureTooth,
  getProcedureTooth,
  procedureContext,
} from './clinical.repository.js'
import { toothLinkRefusal } from './domain/tooth-links.js'

export interface UnlinkProcedureToothInput {
  procedureToothId: string
}

export interface UnlinkedProcedureTooth {
  id: string
  procedureId: string
  toothCode: string
}

export interface UnlinkProcedureToothDeps {
  input: UnlinkProcedureToothInput
  tx: Transactor
}

export function unlinkProcedureTooth({ input, tx }: UnlinkProcedureToothDeps): UnlinkedProcedureTooth {
  return tx.write((t) => {
    const link = getProcedureTooth(t, input.procedureToothId)
    if (link === undefined) throw notFound('NOT_FOUND')

    const procedure = procedureContext(t, link.procedure_id)
    if (procedure === undefined) throw notFound('NOT_FOUND')

    const closed = toothLinkRefusal(procedure.status, procedure.plan_status)
    if (closed !== null) throw conflict(closed)

    if (completedSessionCount(t, procedure.id) > 0) throw conflict('PROC_TOOTH_WORK_RECORDED')

    deleteProcedureTooth(t, link.id)
    return { id: link.id, procedureId: link.procedure_id, toothCode: link.tooth_code }
  })
}
