/**
 * Zod pieces the clinical `.http.ts` files share. HTTP boundary only — no use
 * case imports this (`conventions.md` §2).
 */

import { z } from 'zod'

/** An empty string or an explicit null means "not supplied". */
const blankToUndefined = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

export const id = z.string().trim().min(1).max(100)
export const optionalId = z.preprocess(blankToUndefined, id.optional())
export const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional())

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

export const idParam = z.object({ id })
