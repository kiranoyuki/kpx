/** The HTTP boundary for a plan's moves: accept several, complete, cancel, discount. */

import { z } from 'zod'

import { id, isCalendarDate, optionalText } from '../../platform/http/fields.js'

export const reasonBody = z.object({ reason: optionalText(2000) })
/** Why the old item is dropped: the plan's history says so. */
export const moveBody = z.object({ reason: z.string().trim().min(1).max(2000) })
export const noteBody = z.object({ note: optionalText(2000) })
export const acceptBody = z.object({ procedureIds: z.array(id).min(1).max(100), note: optionalText(1000), clinicalJustification: optionalText(2000) })
export const discountBody = z.object({
  /** A percentage with at most two decimals, so it is a whole number of basis points. */
  percent: z.number().positive().max(100).refine((p) => Math.abs(p * 100 - Math.round(p * 100)) < 1e-9),
  expiresOn: z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)'),
  reason: z.string().trim().min(1).max(1000),
})
