/** The HTTP boundary for proposing a procedure into a plan. */

import { z } from 'zod'

import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import { addressesConditionIds, optionalSurfaces, toothCode } from '../clinical/fields.http.js'
import { AREAS } from './domain/item-place.js'
import type { ProposeProcedureInput } from './propose-procedure.js'

export const proposeProcedureBody = z.object({
  serviceCategoryId: id,
  materialOptionId: optionalId,
  plannedSessions: z.number().int().min(1).max(60).default(1),
  doctorNote: optionalText(2000),
  teeth: z.array(z.object({ toothCode, surfaces: optionalSurfaces, addressesConditionIds, role: z.enum(['Abutment', 'Pontic']).nullish() })).max(52).default([]),
  area: z.enum(AREAS).nullish(),
  quantity: z.number().int().min(1).max(99).default(1),
  clinicalJustification: optionalText(2000),
})

/** One item per tooth chosen on the chart: at most every tooth there is. */
export const proposeProceduresBody = z.object({ procedures: z.array(proposeProcedureBody).min(1).max(52) })

export function toProposeProcedureInput(
  planId: string,
  body: z.infer<typeof proposeProcedureBody>,
): ProposeProcedureInput {
  return { planId, ...toProcedure(body) }
}

export function toProcedure(body: z.infer<typeof proposeProcedureBody>): Omit<ProposeProcedureInput, 'planId'> {
  return {
    serviceCategoryId: body.serviceCategoryId,
    materialOptionId: body.materialOptionId ?? null,
    plannedSessions: body.plannedSessions,
    doctorNote: body.doctorNote ?? null,
    teeth: body.teeth.map((t) => ({ toothCode: t.toothCode, surfaces: t.surfaces ?? null, addressesConditionIds: t.addressesConditionIds, role: t.role ?? null })),
    area: body.area ?? null,
    quantity: body.quantity,
    clinicalJustification: body.clinicalJustification ?? null,
  }
}
