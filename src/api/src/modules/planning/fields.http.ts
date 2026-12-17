/**
 * Zod pieces only the planning `.http.ts` files need. The ones every module
 * shares live in `platform/http/fields.ts`. HTTP boundary only — no use case
 * imports this (`conventions.md` §2).
 */

import { z } from 'zod'

import { blankToUndefined, isCalendarDate } from '../../platform/http/fields.js'
import { PROCEDURE_STATUSES } from './domain/decision-chain.js'

export const status = z.enum(PROCEDURE_STATUSES)

export const optionalDate = z.preprocess(
  blankToUndefined,
  z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').optional(),
)
