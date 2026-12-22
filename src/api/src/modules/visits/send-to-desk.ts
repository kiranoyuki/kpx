/**
 * The chair hands the patient back to the desk (slice S11, AT04: one shared
 * ticket). The assistant writes what was done — and what was deferred, added,
 * what happens next and what still needs a person — and the patient leaves
 * the chair: the visit turns Checkout and `left_chair_at` is stamped now.
 *
 * The ticket goes to a named receptionist, or to whoever is on the desk
 * (`to_role = 'Receptionist'`). If the desk declined the ticket (rule 101: it
 * is never re-opened), the chair sends a new one; the patient's first
 * leave-the-chair time is kept.
 *
 * | Rule | Code                       | When |
 * |------|----------------------------|------|
 * | —    | `REQUIRED_FIELD_MISSING`   | no note of the work actually done (`actualWorkNote`) |
 * | —    | `VISIT_NOT_OPEN`           | the visit is closed |
 * | —    | `HANDOVER_ALREADY_PENDING` | a desk ticket is already waiting |
 * | —    | `VISIT_NOT_IN_CHAIR`       | the patient is not in the chair (or the desk already took them) |
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { insertDeskHandover, leaveChair, listDeskHandovers, type DeskNotes } from './checkout.repository.js'
import { CLOSED_VISIT_STATUSES, getVisit, isOwnerEligible, pendingHandover } from './visits.repository.js'

export interface SendToDeskInput extends DeskNotes {
  visitId: string
  /** A named receptionist, or null for whoever is on the desk. */
  toUserId: string | null
}

export interface SendToDeskDeps {
  input: SendToDeskInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface SentDeskHandover {
  id: string
  visitId: string
  kind: 'ToDesk'
  status: 'Pending'
  sentAt: string
  visitStatus: 'Checkout'
}

const CLOSED: ReadonlySet<string> = new Set(CLOSED_VISIT_STATUSES)

const blank = (s: string | null): string | null => (s === null || s.trim() === '' ? null : s.trim())

export function sendToDesk({ input, tx, clock, ids, staffId }: SendToDeskDeps): SentDeskHandover {
  const actualWorkNote = blank(input.actualWorkNote)
  if (actualWorkNote === null) throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'actualWorkNote')
  return tx.write((t) => sendToDeskWithin(t, { input: { ...input, actualWorkNote }, at: clock.now(), ids, staffId }))
}

/** The handover itself, inside the caller's write (`leave-chair.ts` accepts it in the same one). */
export function sendToDeskWithin(t: Tx, { input, at, ids, staffId }: { input: SendToDeskInput & DeskNotes; at: Instant; ids: Ids; staffId: string }): SentDeskHandover {
  const visit = getVisit(t, input.visitId)
  if (visit === undefined) throw notFound('NOT_FOUND')
  if (CLOSED.has(visit.status)) throw conflict('VISIT_NOT_OPEN', undefined, 'visitId')
  if (pendingHandover(t, visit.id, 'ToDesk') !== undefined) {
    throw conflict('HANDOVER_ALREADY_PENDING', undefined, 'visitId')
  }
  // From the chair; or again from checkout, when the desk declined the last ticket.
  const resend = visit.status === 'Checkout' && listDeskHandovers(t, visit.id).every((h) => h.status === 'Declined')
  if (visit.status !== 'InChair' && !resend) throw conflict('VISIT_NOT_IN_CHAIR', undefined, 'visitId')
  if (input.toUserId !== null && !isOwnerEligible(t, input.toUserId)) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'toUserId')
  }

  const sent: SentDeskHandover = {
    id: ids.next(), visitId: visit.id, kind: 'ToDesk', status: 'Pending', sentAt: at, visitStatus: 'Checkout',
  }
  insertDeskHandover(t, {
    id: sent.id,
    visitId: visit.id,
    fromUserId: staffId,
    toUserId: input.toUserId,
    sentAt: sent.sentAt,
    actualWorkNote: input.actualWorkNote,
    deferredNote: blank(input.deferredNote),
    extraWorkNote: blank(input.extraWorkNote),
    nextVisitNote: blank(input.nextVisitNote),
    followUpNote: blank(input.followUpNote),
  })
  leaveChair(t, visit.id, sent.sentAt)
  return sent
}
