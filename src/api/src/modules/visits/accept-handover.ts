/**
 * The assistant takes the patient (slice S8.3: "đã nhận bệnh nhân"). The
 * ToChair ticket is Accepted and the visit turns InChair, in one write — or
 * neither happens.
 *
 * Accepting is the only road into the chair, so the whole chair gate runs
 * here, after the acceptance is recorded: 92 (the booked chair is Ready), 93
 * (the handover is accepted — true by now) and 94 (any new issue assessed).
 * A refusal rolls the acceptance back and the ticket stays Pending.
 *
 * A ToDesk ticket (S11) is accepted the same way and leaves the visit at
 * Checkout: accepting it is what lets the desk close the visit (rule 95).
 * Refusals: `domain/handover.ts` (100, 101, addressee), then `chair-entry.ts`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import { chairEntryRefusal } from './domain/chair-entry.js'
import { handoverAnswerRefusal } from './domain/handover.js'
import { BEFORE_CHAIR } from './send-to-chair.js'
import {
  acceptHandoverRow,
  chairEntryFactsOf,
  getHandover,
  getUserRole,
  getVisit,
  setVisitStatus,
} from './visits.repository.js'

export interface AcceptHandoverDeps {
  handoverId: string
  tx: Transactor
  clock: Clock
  staffId: string
}

export interface AcceptedHandover {
  id: string
  visitId: string
  kind: string
  acceptedAt: string
  visitStatus: string
}

export function acceptHandover({ handoverId, tx, clock, staffId }: AcceptHandoverDeps): AcceptedHandover {
  return tx.write((t) => {
    const ticket = getHandover(t, handoverId)
    if (ticket === undefined) throw notFound('NOT_FOUND')
    const answer = handoverAnswerRefusal(ticket, { id: staffId, role: getUserRole(t, staffId) ?? '' })
    if (answer !== null) throw conflict(answer, undefined, 'handoverId')

    const at = clock.now()
    acceptHandoverRow(t, ticket.id, staffId, at)

    let visitStatus = (getVisit(t, ticket.visitId) as { status: string }).status
    if (ticket.kind === 'ToChair') {
      if (!BEFORE_CHAIR.has(visitStatus)) throw conflict('VISIT_NOT_WAITING', undefined, 'visitId')
      const refusal = chairEntryRefusal(chairEntryFactsOf(t, ticket.visitId))
      if (refusal !== null) throw conflict(refusal, undefined, 'visitId')
      setVisitStatus(t, ticket.visitId, 'InChair')
      visitStatus = 'InChair'
    }
    return { id: ticket.id, visitId: ticket.visitId, kind: ticket.kind, acceptedAt: at, visitStatus }
  })
}
