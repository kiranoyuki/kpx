/**
 * Zod pieces the planning `.http.ts` files share. HTTP boundary only — no use
 * case imports this (`conventions.md` §2).
 */

import { z } from 'zod'

import { PROCEDURE_STATUSES } from './domain/decision-chain.js'

/** An empty string or an explicit null means "not supplied". */
const blankToUndefined = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

export const id = z.string().trim().min(1).max(100)
export const optionalId = z.preprocess(blankToUndefined, id.optional())
export const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional())

export const status = z.enum(PROCEDURE_STATUSES)

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return false
  const [, y, m, d] = match.map(Number) as [string, number, number, number]
  if (m < 1 || m > 12 || d < 1) return false
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export const optionalDate = z.preprocess(
  blankToUndefined,
  z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').optional(),
)

export const idParam = z.object({ id })
