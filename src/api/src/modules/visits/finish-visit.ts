/**
 * "Kết thúc": the patient goes home, in one entry. `close-visit.ts` and its
 * rules, plus the two things the desk had to do by hand first:
 *
 * - a desk handover nobody answered is accepted (rule 95);
 * - money still owed gets its payment follow-up (rule 96), so the debt has an
 *   owner and a day instead of stopping the patient at the door.
 *
 * A wait that is still open keeps refusing (`VISIT_CLOSE_BLOCKED`): something
 * was promised to this patient and nobody has said what came of it.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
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
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export interface FinishedVisit extends ClosedVisit {
  /** The payment follow-up opened for what is still owed. */
  followUpId: string | null
  owedVnd: number
}

export function finishVisit({ visitId, tx, clock, ids, staffId }: FinishVisitDeps): FinishedVisit {
  return tx.write((t) => {
    const visit = getVisit(t, visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    const at = clock.now()
    const waiting = pendingHandover(t, visit.id, 'ToDesk')
    if (waiting !== undefined) acceptHandoverRow(t, waiting.id, staffId, at)

    const facts = closeFactsOf(t, visit.id, visit.status)
    let followUpId: string | null = null
    if (visit.status === 'Checkout' && facts.balanceVnd > 0 && !facts.paymentFollowUpOpen) {
      const personId = (visitPerson(t, visit.id) as { person_id: string }).person_id
      const patientId = patientProfileOf(t, personId)
      if (patientId !== undefined) {
        followUpId = ids.next()
        insertTask(t, {
          id: followUpId, visitId: visit.id, patientId, source: 'VisitClose', taskType: 'PaymentFollowUp',
          title: 'Thu phần còn lại của lượt khám', instructions: null, ownerId: staffId,
          dueAt: instantOfSlot(addDays(clinicDateOf(at), 1), CALL_AT), createdBy: staffId, createdAt: at,
        })
      }
    }
    return { ...closeVisitWithin(t, { visitId: visit.id, at, ids, staffId }), followUpId, owedVnd: Math.max(facts.balanceVnd, 0) }
  })
}
