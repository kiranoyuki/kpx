/**
 * The desk lets the patient go (slice S11, TT07): the visit is Closed, with
 * who closed it and when. One statement, gated by `domain/visit-close.ts`:
 * the visit must be at checkout (95: nothing still waiting, the chair's
 * handover accepted) and either paid up or with someone owning the rest (96).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import { closeFactsOf, closeVisitRow } from './checkout.repository.js'
import { closeRefusal } from './domain/visit-close.js'
import { getVisit } from './visits.repository.js'

export interface CloseVisitDeps {
  visitId: string
  tx: Transactor
  clock: Clock
  staffId: string
}

export interface ClosedVisit {
  id: string
  status: 'Closed'
  closedAt: string
}

export function closeVisit({ visitId, tx, clock, staffId }: CloseVisitDeps): ClosedVisit {
  return tx.write((t) => {
    const visit = getVisit(t, visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    const refusal = closeRefusal(closeFactsOf(t, visit.id, visit.status))
    if (refusal !== null) throw conflict(refusal, undefined, 'visitId')

    const closedAt = clock.now()
    closeVisitRow(t, visit.id, staffId, closedAt)
    return { id: visit.id, status: 'Closed', closedAt }
  })
}
