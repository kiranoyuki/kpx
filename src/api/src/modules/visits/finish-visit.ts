/**
 * "Kết thúc": the patient goes home, in one entry. `close-visit.ts` and its
 * rules, plus the two things the desk had to do by hand first:
 *
 * - a desk handover nobody answered is accepted (rule 95);
 * - money still owed gets its payment follow-up (rule 96), so the debt has an
 *   owner and a day instead of stopping the patient at the door;
 * - work done on this visit with no invoice asks why (`notInvoicedReason`), and
 *   the answer goes on the same follow-up. Without one it is refused
 *   (`VISIT_WORK_NOT_INVOICED`): the usual answer is to make the invoice.
 *
 * A wait that is still open keeps refusing (`VISIT_CLOSE_BLOCKED`): something
 * was promised to this patient and nobody has said what came of it.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { addDays, clinicDateOf, instantOfSlot, toLocalTime } from '../../shared/time.js'
import { closeFactsOf } from './checkout.repository.js'
import { closeVisitWithin, type ClosedVisit } from './close-visit.js'
import { insertTask, patientProfileOf, visitPerson } from './follow-ups.repository.js'
import { acceptHandoverRow, getVisit, pendingHandover } from './visits.repository.js'

/** The day after, mid-morning: when the desk calls about money by default. */
const CALL_AT = toLocalTime('09:00')

export interface FinishVisitDeps {
  visitId: string
  /** Why the work done goes home without an invoice; read only when nobody owns invoicing it yet. */
  notInvoicedReason: string | null
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface FinishedVisit extends ClosedVisit {
  /** The payment follow-up opened for what is still owed or not invoiced. */
  followUpId: string | null
  owedVnd: number
}

const titleOf = (owed: boolean, uninvoiced: boolean): string =>
  !uninvoiced ? 'Thu phần còn lại của lượt khám' : owed ? 'Thu phần còn lại và lập hoá đơn cho việc đã làm' : 'Lập hoá đơn cho việc đã làm'

export function finishVisit({ visitId, notInvoicedReason, tx, clock, ids, staffId }: FinishVisitDeps): FinishedVisit {
  return tx.write((t) => {
    const visit = getVisit(t, visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    const at = clock.now()
    const waiting = pendingHandover(t, visit.id, 'ToDesk')
    if (waiting !== undefined) acceptHandoverRow(t, waiting.id, staffId, at)

    const facts = closeFactsOf(t, visit.id, visit.status)
    const unowned = visit.status === 'Checkout' && !facts.paymentFollowUpOpen
    const owed = unowned && facts.balanceVnd > 0
    const uninvoiced = unowned && facts.workNotInvoiced
    const reason = uninvoiced ? notInvoicedReason?.trim() || null : null
    if (uninvoiced && reason === null) {
      throw conflict('VISIT_WORK_NOT_INVOICED', undefined, 'notInvoicedReason')
    }
    let followUpId: string | null = null
    if (owed || uninvoiced) {
      const personId = (visitPerson(t, visit.id) as { person_id: string }).person_id
      const patientId = patientProfileOf(t, personId)
      if (patientId !== undefined) {
        followUpId = ids.next()
        insertTask(t, {
          id: followUpId, visitId: visit.id, patientId, source: 'VisitClose', taskType: 'PaymentFollowUp',
          title: titleOf(owed, uninvoiced), instructions: reason, ownerId: staffId,
          dueAt: instantOfSlot(addDays(clinicDateOf(at), 1), CALL_AT), createdBy: staffId, createdAt: at,
        })
      }
    }
    return { ...closeVisitWithin(t, { visitId: visit.id, at, ids, staffId }), followUpId, owedVnd: Math.max(facts.balanceVnd, 0) }
  })
}
