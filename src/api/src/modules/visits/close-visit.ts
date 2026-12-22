/**
 * The desk lets the patient go (slice S11, TT07): the visit is Closed, with
 * who closed it and when. One statement, gated by `domain/visit-close.ts`:
 * the visit must be at checkout (95: nothing still waiting, the chair's
 * handover accepted) and either paid up or with someone owning the rest (96).
 *
 * Closing also completes what a receptionist earns a bounty for (slice S20.3,
 * `commission/reception-bounty.ts`): a new patient's first visit, and a
 * follow-up they booked. Those are written in this same write.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { creditReception } from '../commission/reception-bounty.js'
import { closeFactsOf, closeVisitRow } from './checkout.repository.js'
import { closeRefusal } from './domain/visit-close.js'
import { getVisit } from './visits.repository.js'

export interface CloseVisitDeps {
  visitId: string
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface ClosedVisit {
  id: string
  status: 'Closed'
  closedAt: string
}

export function closeVisit({ visitId, tx, clock, ids, staffId }: CloseVisitDeps): ClosedVisit {
  return tx.write((t) => closeVisitWithin(t, { visitId, at: clock.now(), ids, staffId }))
}

/** Closing, inside the caller's write (`finish-visit.ts`). */
export function closeVisitWithin(t: Tx, { visitId, at: closedAt, ids, staffId }: { visitId: string; at: Instant; ids: Ids; staffId: string }): ClosedVisit {
  const visit = getVisit(t, visitId)
  if (visit === undefined) throw notFound('NOT_FOUND')
  const refusal = closeRefusal(closeFactsOf(t, visit.id, visit.status))
  if (refusal !== null) throw conflict(refusal, undefined, 'visitId')

  closeVisitRow(t, visit.id, staffId, closedAt)
  creditReception(t, { visitId: visit.id, at: closedAt, ids })
  return { id: visit.id, status: 'Closed', closedAt }
}
