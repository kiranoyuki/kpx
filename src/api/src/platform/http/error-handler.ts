/**
 * The single exit for every error leaving the API.
 *
 * One response shape, fixed by `conventions.md` §8:
 *
 * ```json
 * { "error": { "code": "CHAIR_DOUBLE_BOOKED", "message": "…", "field": "chairId" } }
 * ```
 *
 * Two rules this file exists to keep:
 *
 * 1. **A deliberate error keeps its code and status.** That is the contract the
 *    UI and the rule tests read.
 * 2. **Everything else is a 500 that says nothing.** An unexpected throw is a
 *    bug, and its message may carry a file path, a SQL fragment or a row's
 *    contents. It is logged in full and reported as `INTERNAL`.
 *
 * Step 5c inserts the catalogue between the code and the wording; the shape
 * below does not change when it does.
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

import { AppError, type ErrorResponse } from '../../shared/errors/AppError.js'
import { messageFor, type Language } from '../../shared/errors/catalogue.js'
import { CONSTRAINT_TO_CODE } from '../../shared/errors/constraint-map.js'
import { translateSqliteError } from '../../shared/errors/translate.js'
import { languageFrom } from './language.js'

/** Reported when an unexpected throw reaches the handler. */
export const INTERNAL_ERROR_CODE = 'INTERNAL'
/** Reported for a route that does not exist. */
export const NOT_FOUND_CODE = 'NOT_FOUND'
/** Reported when Fastify's own schema validation rejects the request. */
export const VALIDATION_FAILED_CODE = 'VALIDATION_FAILED'

const internalResponse = (language: Language): ErrorResponse => ({
  error: { code: INTERNAL_ERROR_CODE, message: messageFor(INTERNAL_ERROR_CODE, language) ?? 'internal server error' },
})

/**
 * The catalogue is authoritative for wording (`conventions.md` §8). An error's
 * own `message` is only a fallback, for a code not yet catalogued — which the
 * per-module coverage test is there to stop happening. The language is the
 * request's (`language.ts`); the code is the same in every language.
 */
function wordingFor(error: AppError, language: Language): string {
  return messageFor(error.code, language) ?? error.message
}

/** Fastify tags its own schema failures; they are the client's fault, not ours. */
function isValidationError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'validation' in error &&
    (error as { validation?: unknown }).validation !== undefined
  )
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: unknown, request: FastifyRequest, reply: FastifyReply) => {
    const language = languageFrom(request.headers['accept-language'])
    // The message varies with the header, so a cache must key on it too.
    void reply.header('Vary', 'Accept-Language')

    if (AppError.is(error)) {
      // Deliberate: the code and status are the contract. Logged at warn —
      // it is a refused request, not a fault.
      request.log.warn({ err: error, code: error.code }, 'request refused')
      void reply.status(error.status).send(error.toResponse(wordingFor(error, language)))
      return
    }

    if (isValidationError(error)) {
      // Fastify's own text ("body/foo must be string") is English-only and
      // for developers: it goes to the log, the client gets the catalogue's.
      const detail = error instanceof Error ? error.message : 'Request validation failed'
      request.log.warn({ err: error }, 'request failed validation')
      const message = messageFor(VALIDATION_FAILED_CODE, language) ?? detail
      void reply.status(400).send({ error: { code: VALIDATION_FAILED_CODE, message } })
      return
    }

    // A declarative constraint the schema still enforces (step 5b). Recognised
    // ones are refusals the client can act on; anything else falls through.
    const translated = translateSqliteError(error, CONSTRAINT_TO_CODE)
    if (translated !== undefined) {
      request.log.warn({ err: error, code: translated.code }, 'constraint refused the write')
      void reply.status(translated.status).send(translated.toResponse(wordingFor(translated, language)))
      return
    }

    // Unexpected. Log everything, send nothing: the message could carry a file
    // path, a SQL fragment, or the contents of a row.
    request.log.error({ err: error }, 'unhandled error')
    void reply.status(500).send(internalResponse(language))
  })

  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    const language = languageFrom(request.headers['accept-language'])
    const wording = messageFor(NOT_FOUND_CODE, language) ?? 'no such route'
    void reply
      .header('Vary', 'Accept-Language')
      .status(404)
      .send({ error: { code: NOT_FOUND_CODE, message: `${wording}: ${request.method} ${request.url}` } })
  })
}
