/**
 * The receiving side says no (slice S8.3). The ticket is Declined with the
 * reason and kept; it is never re-opened (rule 101) — reception raises a new
 * one. A declined ToChair ticket puts the visit back to Waiting.
 *
 * Refusals: `domain/handover.ts` (100, 101 and the addressee checks).
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { handoverAnswerRefusal } from './domain/handover.js'
import { declineHandoverRow, getHandover, getUserRole, getVisit, setVisitStatus } from './visits.repository.js'

export interface DeclineHandoverDeps {
  input: { handoverId: string; reason: string }
  tx: Transactor
  staffId: string
}

export interface DeclinedHandover {
  id: string
  visitId: string
  kind: string
  visitStatus: string
}

export function declineHandover({ input, tx, staffId }: DeclineHandoverDeps): DeclinedHandover {
  const reason = input.reason.trim()
  if (reason === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'reason')

  return tx.write((t) => {
    const ticket = getHandover(t, input.handoverId)
    if (ticket === undefined) throw notFound('NOT_FOUND')
    const answer = handoverAnswerRefusal(ticket, { id: staffId, role: getUserRole(t, staffId) ?? '' })
    if (answer !== null) throw conflict(answer, undefined, 'handoverId')

    declineHandoverRow(t, ticket.id, reason)
    let visitStatus = (getVisit(t, ticket.visitId) as { status: string }).status
    if (ticket.kind === 'ToChair' && visitStatus === 'ReadyForChair') {
      setVisitStatus(t, ticket.visitId, 'Waiting')
      visitStatus = 'Waiting'
    }
    return { id: ticket.id, visitId: ticket.visitId, kind: ticket.kind, visitStatus }
  })
}
