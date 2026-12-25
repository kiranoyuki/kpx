/**
 * The patient agrees to several items at once ("BN đồng ý cả N"). Each item
 * gets its own decision, under the same rules as one at a time, and either all
 * of them are recorded or none are.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { getPlan, proceduresOf } from './planning.repository.js'
import { decideWithin, type RecordedDecision } from './record-decision.js'

export interface AcceptProceduresDeps {
  input: { planId: string; procedureIds: readonly string[]; note: string | null; clinicalJustification?: string | null }
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
  /** The login typing it in. Defaults to `actingUserId`. */
  recordedBy?: string
}

export function acceptProcedures({ input, tx, clock, ids, actingUserId, recordedBy = actingUserId }: AcceptProceduresDeps): RecordedDecision[] {
  return tx.write((t) => {
    if (getPlan(t, input.planId) === undefined) throw notFound('NOT_FOUND')
    const onPlan = new Set(proceduresOf(t, input.planId).map((p) => p.id))
    const at = clock.now()
    return input.procedureIds.map((procedureId) => {
      if (!onPlan.has(procedureId)) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'procedureIds')
      return decideWithin(t, {
        input: { procedureId, fromStatus: 'Proposed', toStatus: 'Accepted', reason: null, riskExplained: null, note: input.note, clinicalJustification: input.clinicalJustification ?? null },
        at, ids, actingUserId, recordedBy,
      })
    })
  })
}
