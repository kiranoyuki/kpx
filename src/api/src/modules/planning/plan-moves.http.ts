/** The HTTP boundary for a plan's moves: start, hold, return, complete, cancel, discount, accept several. */

import { z } from 'zod'

import { id, isCalendarDate, optionalText } from '../../platform/http/fields.js'

export const startBody = z.object({ clinicalJustification: optionalText(2000), note: optionalText(2000) })
export const reasonBody = z.object({ reason: optionalText(2000) })
export const noteBody = z.object({ note: optionalText(2000) })
export const acceptBody = z.object({ procedureIds: z.array(id).min(1).max(100), note: optionalText(1000) })
export const discountBody = z.object({
  /** A percentage with at most two decimals, so it is a whole number of basis points. */
  percent: z.number().positive().max(100).refine((p) => Math.abs(p * 100 - Math.round(p * 100)) < 1e-9),
  expiresOn: z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)'),
  reason: z.string().trim().min(1).max(1000),
})
