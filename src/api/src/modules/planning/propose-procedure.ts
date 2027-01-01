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
 * A service done on a jaw or a sextant says which one, and only a service counted
 * in pieces has a quantity (`domain/item-place.ts`: `PROC_AREA_REQUIRED`,
 * `PROC_AREA_INVALID`, `PROC_QUANTITY_INVALID`).
 *
 * A closed plan takes no new work (`PLAN_CLOSED`), nor does one made in an older
 * clinical record (`RECORD_NOT_IN_USE`): what it holds is done, or not, as
 * planned. A service the clinic has stopped is not given to anyone any more
 * (`SERVICE_STOPPED`, `serviceCategoryId`). A special service
 * goes on file as it is added, so it needs the doctor's justification
 * (`PLAN_SPECIAL_JUSTIFICATION_REQUIRED`) unless the plan already carries one.
 *
 * One `write()`: the procedure row, its teeth, and its first decision
 * (`NULL → Proposed`). The log is authoritative from the very first row, so
 * a procedure never exists without the decision that created it — that pair
 * is the atomicity invariant the rollback test pins (`conventions.md` §11).
 *
 * Several at once (`proposeProcedures`), one per tooth chosen on the chart, are
 * one `write()` too: all of them are added or none is.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { linkToothWithin } from '../clinical/link-procedure-tooth.js'
import { placeRefusal, type Area } from './domain/item-place.js'
import { isPlanClosed } from './domain/plan-chain.js'
import {
  getMaterial,
  getPlan,
  getService,
  insertDecision,
  insertProcedure,
  lastJustificationOf,
  nextSequence,
  proceduresOf,
  type ServiceRow,
} from './planning.repository.js'
import { fileSpecialServices } from './special-services.js'

export interface ProposeProcedureInput {
  planId: string
  serviceCategoryId: string
  materialOptionId: string | null
  plannedSessions: number
  doctorNote: string | null
  /** The teeth worked on, with surfaces where the service is priced by surface, the findings each is for, and its part in a bridge. */
  teeth?: ReadonlyArray<{ toothCode: string; surfaces: string | null; addressesConditionIds?: readonly string[]; role?: 'Abutment' | 'Pontic' | null }>
  /** The jaw or sextant, for a service done on one. */
  area?: Area | null
  /** How many, for a service counted in pieces. */
  quantity?: number
  clinicalJustification?: string | null
}

export interface ProposeProcedureDeps {
  input: ProposeProcedureInput
  tx: Transactor
  clock: Clock
  ids: Ids
  /** `app_user.id` of whoever recommends it — `decided_by`. */
  actingUserId: string
  /** The login, on file as having recorded a special service. Defaults to `actingUserId`. */
  recordedBy?: string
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
  area: Area | null
  quantity: number
  decisionId: string
  proposedAt: string
}

export function proposeProcedure({ input, tx, clock, ids, actingUserId, recordedBy = actingUserId }: ProposeProcedureDeps): ProposedProcedure {
  return tx.write((t) => {
    takesNewItems(t, input.planId)
    return proposeWithin(t, { input, proposedAt: clock.now(), ids, actingUserId, recordedBy })
  })
}

export function proposeProcedures({ inputs, tx, clock, ids, actingUserId, recordedBy = actingUserId }: Omit<ProposeProcedureDeps, 'input'> & {
  inputs: readonly ProposeProcedureInput[]
}): ProposedProcedure[] {
  return tx.write((t) => {
    const proposedAt = clock.now()
    for (const planId of new Set(inputs.map((input) => input.planId))) takesNewItems(t, planId)
    return inputs.map((input) => proposeWithin(t, { input, proposedAt, ids, actingUserId, recordedBy }))
  })
}

/** Not asked of an item that takes the place of another (`move-procedure.ts`): that is the plan's own work, put right. */
function takesNewItems(t: Tx, planId: string): void {
  if (getPlan(t, planId)?.record_in_use === 0) throw conflict('RECORD_NOT_IN_USE')
}

/** By the clinic. KPX's own old examples are off the list too, in no group and added by nobody: the plans made with them go on. */
const isStopped = (s: ServiceRow): boolean => s.is_active === 0 && (s.service_group !== null || s.added_by !== null)

/** One item, inside the caller's write. */
export function proposeWithin(t: Tx, { input, proposedAt, ids, actingUserId, recordedBy, replaces = false }: {
  input: ProposeProcedureInput
  proposedAt: Instant
  ids: Ids
  actingUserId: string
  recordedBy: string
  /** Takes the place of an item the patient has (`move-procedure.ts`): what the clinic has since decided about the service does not stop it. */
  replaces?: boolean
}): ProposedProcedure {
  const plan = getPlan(t, input.planId)
  if (plan === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'planId')
  if (isPlanClosed(plan.status)) throw conflict('PLAN_CLOSED')
  const service = getService(t, input.serviceCategoryId)
  if (service === undefined) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'serviceCategoryId')
  }
  if (!replaces && isStopped(service)) throw conflict('SERVICE_STOPPED', undefined, 'serviceCategoryId')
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

  const area = input.area ?? null
  const quantity = input.quantity ?? 1
  const misplaced = placeRefusal(service.tooth_scope, { area, quantity })
  if (misplaced !== null) throw unprocessable(misplaced.code, undefined, misplaced.field)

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
    area,
    quantity,
  })

  for (const tooth of input.teeth ?? []) {
    linkToothWithin(t, {
      input: { procedureId: id, toothCode: tooth.toothCode, surfaces: tooth.surfaces, addressesConditionIds: tooth.addressesConditionIds ?? [], role: tooth.role ?? null, note: null },
      ids,
    })
  }

  // Special only since the patient got it, a replaced item has no justification: the patient's yes asks for it (`special-services.ts`).
  if (service.is_special === 1 && !(replaces && lastJustificationOf(t, plan.id) === undefined)) {
    fileSpecialServices(t, {
      plan, procedures: proceduresOf(t, plan.id), justification: input.clinicalJustification ?? null, ids,
      recorded: { by: recordedBy, at: proposedAt },
    })
  }

  const decisionId = ids.next()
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
    area,
    quantity,
    decisionId,
    proposedAt,
  }
}
