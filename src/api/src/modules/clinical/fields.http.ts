/**
 * Zod pieces only the clinical `.http.ts` files need. The ones every module
 * shares live in `platform/http/fields.ts`. HTTP boundary only — no use case
 * imports this (`conventions.md` §2).
 */

import { z } from 'zod'

import { blankToUndefined, id, optionalId, optionalText } from '../../platform/http/fields.js'

/** `/procedures/:id/teeth/:linkId`: a procedure and one of its tooth links. */
export const procedureToothParams = z.object({ id, linkId: id })

/** The findings on a tooth that the doctor chose a service for; none when it is for none in particular. */
export const addressesConditionIds = z.array(id).max(30).default([])

/** Which of them has been corrected, and still suits the service. */
export const confirmProcedureToothBody = z.object({ findingId: id })

/** Which clinical record to look at; the one in use when it is not said. */
export const chartQuery = z.object({ record: optionalId })

/** Marking a finding as a mistake may say what was wrong. */
export const markFindingBody = z.object({ reason: optionalText(500) })

/** A tooth code as charted: FDI, two digits. Whether it exists is the use case's question. */
export const toothCode = z.string().trim().regex(/^[1-8][1-8]$/, 'an FDI tooth code, e.g. 37')

/**
 * Surfaces as typed: trimmed and upper-cased, nothing more. Order is **not**
 * fixed here — `DOM` stays `DOM`, so rules 16 and 19 refuse it rather than the
 * boundary silently rewriting what the clinician wrote.
 */
export const optionalSurfaces = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .max(5)
    .transform((value) => value.toUpperCase())
    .optional(),
)
