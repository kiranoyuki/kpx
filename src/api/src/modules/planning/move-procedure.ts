/**
 * A finding was corrected after work was planned for it, and the work should
 * follow: to the tooth it is really on, or to the surfaces it really has.
 *
 * The patient agreed to work on what was written before. So the item is not
 * edited: it is skipped, with the reason, and the same service is proposed for
 * the finding as it stands. The price, the bookings and the invoice follow from
 * those two steps as they always do, and the patient is asked again. It is the
 * same work, so it moves also when the clinic has stopped the service since, or
 * made it special.
 *
 * | Code                                        | Field         | When                                     | Status |
 * |---------------------------------------------|---------------|------------------------------------------|--------|
 * | `PROC_TOOTH_PROCEDURE_CLOSED`, `_PLAN_CLOSED`, `_WORK_STARTED` | `procedureId` | `domain/tooth-links.ts` | 422 |
 * | `PROC_TOOTH_UP_TO_DATE`                     | `procedureId` | nothing it is for has been corrected     | 409    |
 * | `FINDING_NOT_CURRENT`                       | —             | the finding was treated or was a mistake | 409    |
 * | `PROC_TOOTH_SURFACES_INVALID`               | `surfaces`    | priced by surface, and it has none now   | 422    |
 *
 * All of it is one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { completedSessionCount, latestVersionOf, teethOfProcedure } from '../clinical/clinical.repository.js'
import { isCurrentFinding } from '../clinical/domain/conditions.js'
import { toothUnlinkRefusal } from '../clinical/domain/tooth-links.js'
import type { ProcedureStatus } from './domain/decision-chain.js'
import type { Area } from './domain/item-place.js'
import { getProcedure, proceduresOf } from './planning.repository.js'
import { proposeWithin, type ProposedProcedure } from './propose-procedure.js'
import { decideWithin } from './record-decision.js'

export interface MoveProcedureDeps {
  input: { procedureId: string; reason: string }
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
  /** The login typing it in. Defaults to `actingUserId`. */
  recordedBy?: string
}

const partInBridge = (role: string | null): 'Abutment' | 'Pontic' | null => (role === 'Abutment' || role === 'Pontic' ? role : null)

export function moveProcedure({ input, tx, clock, ids, actingUserId, recordedBy = actingUserId }: MoveProcedureDeps): ProposedProcedure {
  return tx.write((t) => {
    const procedure = getProcedure(t, input.procedureId)
    const item = procedure && proceduresOf(t, procedure.treatment_plan_id).find((p) => p.id === procedure.id)
    if (procedure === undefined || item === undefined) throw notFound('NOT_FOUND')
    const refused = toothUnlinkRefusal(procedure.status, procedure.plan_status, completedSessionCount(t, procedure.id))
    if (refused !== null) throw unprocessable(refused, undefined, 'procedureId')

    let corrected = false
    const teeth = teethOfProcedure(t, procedure.id).map((link) => {
      const now = link.addresses_condition_id === null ? undefined : latestVersionOf(t, link.addresses_condition_id)
      if (now === undefined || now.id === link.addresses_condition_id) {
        return { toothCode: link.tooth_code, surfaces: link.surfaces, addressesConditionId: link.addresses_condition_id, role: partInBridge(link.role) }
      }
      if (!isCurrentFinding(now.status)) throw conflict('FINDING_NOT_CURRENT')
      const bySurface = item.pricing_basis === 'PerSurface'
      if (bySurface && now.surfaces === null) throw unprocessable('PROC_TOOTH_SURFACES_INVALID', undefined, 'surfaces')
      corrected = true
      return { toothCode: now.tooth_code, surfaces: bySurface ? now.surfaces : null, addressesConditionId: now.id, role: partInBridge(link.role) }
    })
    if (!corrected) throw conflict('PROC_TOOTH_UP_TO_DATE', undefined, 'procedureId')

    const at = clock.now()
    decideWithin(t, {
      input: { procedureId: procedure.id, fromStatus: procedure.status as ProcedureStatus, toStatus: 'Skipped', reason: input.reason, riskExplained: null, note: null },
      at, ids, actingUserId, recordedBy,
    })
    return proposeWithin(t, {
      input: {
        planId: procedure.treatment_plan_id, serviceCategoryId: item.service_category_id, materialOptionId: item.material_option_id,
        plannedSessions: item.planned_sessions, doctorNote: item.doctor_note, area: item.area as Area | null, quantity: item.quantity,
        // One row for each tooth, also when two of them turn out to be the same one.
        teeth: teeth.filter((one, i) => teeth.findIndex((other) => other.toothCode === one.toothCode) === i),
      },
      proposedAt: at, ids, actingUserId, recordedBy, replaces: true,
    })
  })
}
