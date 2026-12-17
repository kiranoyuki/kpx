/** The HTTP boundary for proposing a procedure into a plan. */

import { z } from 'zod'

import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import type { ProposeProcedureInput } from './propose-procedure.js'

export const proposeProcedureBody = z.object({
  serviceCategoryId: id,
  materialOptionId: optionalId,
  plannedSessions: z.number().int().min(1).max(60).default(1),
  doctorNote: optionalText(2000),
})

export function toProposeProcedureInput(
  planId: string,
  body: z.infer<typeof proposeProcedureBody>,
): ProposeProcedureInput {
  return {
    planId,
    serviceCategoryId: body.serviceCategoryId,
    materialOptionId: body.materialOptionId ?? null,
    plannedSessions: body.plannedSessions,
    doctorNote: body.doctorNote ?? null,
  }
}
