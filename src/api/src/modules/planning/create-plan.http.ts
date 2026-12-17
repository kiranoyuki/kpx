/** The HTTP boundary for opening a plan: Zod in, plain values out. */

import { z } from 'zod'

import type { CreatePlanInput } from './create-plan.js'
import { id, optionalText } from '../../platform/http/fields.js'
import { optionalDate } from './fields.http.js'

export const createPlanBody = z.object({
  personId: id,
  doctorId: id,
  title: z.string().trim().min(1).max(200),
  paymentMode: z.enum(['Upfront', 'PerSession']).default('PerSession'),
  startDate: optionalDate,
  notes: optionalText(2000),
})

export function toCreatePlanInput(body: z.infer<typeof createPlanBody>): CreatePlanInput {
  return {
    personId: body.personId,
    doctorId: body.doctorId,
    title: body.title,
    paymentMode: body.paymentMode,
    startDate: body.startDate ?? null,
    notes: body.notes ?? null,
  }
}
