/**
 * Clear a wait: the lab item is back, the chair is set (slice S7.3). The row
 * stays as history with who cleared it, when, and how; the queue moves on to
 * the next open blocking wait, if any.
 *
 * The note is required, because the schema requires it: "resolved" alone does
 * not tell the next person what happened.
 *
 * | Code                          | When |
 * |-------------------------------|------|
 * | `VISIT_WAIT_ALREADY_RESOLVED` | someone cleared it first; the first answer stands |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { getWait, resolveWait } from './visits.repository.js'

export interface ResolveVisitWaitInput {
  waitId: string
  note: string
}

export interface ResolveVisitWaitDeps {
  input: ResolveVisitWaitInput
  tx: Transactor
  clock: Clock
  staffId: string
}

export interface ResolvedWait {
  id: string
  visitId: string
  resolvedAt: string
}

export function resolveVisitWait({ input, tx, clock, staffId }: ResolveVisitWaitDeps): ResolvedWait {
  const note = input.note.trim()
  if (note === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'note')

  return tx.write((t) => {
    const wait = getWait(t, input.waitId)
    if (wait === undefined) throw notFound('NOT_FOUND')
    if (wait.resolved_at !== null) throw conflict('VISIT_WAIT_ALREADY_RESOLVED', undefined, 'waitId')

    const at = clock.now()
    resolveWait(t, wait.id, staffId, at, note)
    return { id: wait.id, visitId: wait.visit_id, resolvedAt: at }
  })
}
