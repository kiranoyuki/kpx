/**
 * Whose work an entry records (`decisions.md`, 2026-12-22).
 *
 * The manager is the only staff login and types everything, so the login no
 * longer says who did the work. A write may name them in the body's `doneBy`
 * (`app_user.id`: a doctor, the desk, the patient who agreed); without it the
 * entry goes down under the manager. It is a fact being written down, never a
 * permission: nothing looks at that person's role, and leaving it out never
 * refuses the entry. An id that is nobody is still a missing reference, which
 * the foreign key on the entry's own column answers.
 *
 * Reads, and decisions that are the manager's own (approving payroll, marking
 * their inbox read), keep using `request.principal`.
 */

import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { unauthorized } from '../../shared/errors/AppError.js'
import { optionalId } from '../http/fields.js'
import { parseRequest } from '../http/request.js'
import { STAFF_AUTH_REQUIRED } from './principal.js'

const attribution = z.object({ doneBy: optionalId })

export function attributedTo(request: FastifyRequest): string {
  if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
  return parseRequest(attribution, request.body ?? {}).doneBy ?? request.principal.userId
}

/** The login itself: who approved, whoever the work belongs to. */
export function loginOf(request: FastifyRequest): string {
  if (request.principal.kind !== 'staff') throw unauthorized(STAFF_AUTH_REQUIRED)
  return request.principal.userId
}
