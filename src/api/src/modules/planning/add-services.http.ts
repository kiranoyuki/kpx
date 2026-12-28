/** The HTTP boundary for adding services to a patient who may have no plan yet. */

import { z } from 'zod'

import type { AddServicesInput } from './add-services.js'
import { createPlanBody } from './create-plan.http.js'
import { proposeProceduresBody, toProcedure } from './propose-procedure.http.js'

export const addServicesBody = proposeProceduresBody.extend({
  another: z.boolean().default(false),
  newPlan: createPlanBody.pick({ title: true, doctorId: true, paymentMode: true }),
})

export function toAddServicesInput(personId: string, body: z.infer<typeof addServicesBody>): AddServicesInput {
  return { personId, another: body.another, newPlan: body.newPlan, procedures: body.procedures.map(toProcedure) }
}
