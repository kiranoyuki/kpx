/**
 * Parses an untrusted request value with Zod and refuses the request as a 400
 * carrying the offending field.
 *
 * `error-handler.ts` already maps Fastify's own schema errors to
 * `VALIDATION_FAILED`; this is the same outcome for validation that lives in
 * the `.http.ts` layer, with one addition the handler cannot supply: the field
 * path, so the form can point at the right input (`conventions.md` §8).
 *
 * The code is the contract. The catalogue supplies the wording, so the Zod
 * message is only a log-level detail and never survives into the response.
 */

import type { ZodType } from 'zod'

import { badRequest } from '../../shared/errors/AppError.js'
import { VALIDATION_FAILED_CODE } from './error-handler.js'

export function parseRequest<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data

  const issue = parsed.error.issues[0]
  const field =
    issue !== undefined && issue.path.length > 0 ? issue.path.map(String).join('.') : undefined

  throw badRequest(VALIDATION_FAILED_CODE, issue?.message, field)
}
