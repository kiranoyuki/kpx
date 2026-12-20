/**
 * Reception declines an online request, saying why (slice S17). The
 * requester sees Declined on their reference; the reason is for the clinic's
 * record and for the phone call that tells them.
 *
 * | Rule | Code                                   | Status |
 * |------|----------------------------------------|--------|
 * | 88   | `BOOKING_REQUEST_ALREADY_HANDLED`      | 409    |
 * | —    | `BOOKING_REQUEST_DECLINE_NEEDS_REASON` | 422    |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { getRequest, markDeclined } from './waitlist.repository.js'

export function declineRequest({ requestId, reason, tx, clock, staffId }: {
  requestId: string
  reason: string
  tx: Transactor
  clock: Clock
  staffId: string
}): { requestId: string; status: 'Declined' } {
  const why = reason.trim()
  if (why === '') throw unprocessable('BOOKING_REQUEST_DECLINE_NEEDS_REASON', undefined, 'reason')
  const at = clock.now()
  return tx.write((t) => {
    const request = getRequest(t, requestId)
    if (request === undefined) throw notFound('NOT_FOUND')
    if (request.status !== 'Pending') throw conflict('BOOKING_REQUEST_ALREADY_HANDLED')
    markDeclined(t, request.id, why, staffId, at)
    return { requestId: request.id, status: 'Declined' as const }
  })
}
