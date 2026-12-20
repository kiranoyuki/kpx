/**
 * What the desk reads before the patient leaves (slice S11): the chair's
 * handover ticket, the visit's money (`v_visit_balance`), the waits still
 * open, the tasks opened on the visit, and every reason closing would be
 * refused right now (`domain/visit-close.ts`). A projection; it changes
 * nothing.
 */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { closeFactsOf, getVisitBalance, listDeskHandovers, listVisitTasks } from './checkout.repository.js'
import { closeBlockers, type CloseRefusal } from './domain/visit-close.js'
import { moment, type ClinicMoment } from './get-queue.js'
import { getChoiceVisit, listOpenWaits } from './visits.repository.js'

export interface DeskHandover {
  id: string
  status: string
  from: string
  /** A named receptionist, or null when the ticket went to the desk. */
  to: string | null
  sent: ClinicMoment
  acceptedBy: string | null
  accepted: ClinicMoment | null
  declinedReason: string | null
  actualWorkNote: string
  deferredNote: string | null
  extraWorkNote: string | null
  nextVisitNote: string | null
  followUpNote: string | null
  /** Who the chair suggested should own the open work, and by when. */
  openTaskOwner: string | null
  openTaskDue: ClinicMoment | null
}

export interface Checkout {
  visitId: string
  patient: string
  status: string
  /** Who checked the patient in (slice S14). */
  checkedInBy: string
  leftChair: ClinicMoment | null
  /** The latest desk ticket; earlier, declined ones are history. */
  handover: DeskHandover | null
  balance: { chargedVnd: number; paidVnd: number; depositAppliedVnd: number; balanceVnd: number }
  openWaits: Array<{ id: string; reason: string; owner: string }>
  tasks: Array<{ id: string; taskType: string; title: string; owner: string; due: ClinicMoment; status: string }>
  blockers: CloseRefusal[]
}

export function getCheckout(tx: Transactor, visitId: string): Checkout {
  return tx.read((t) => {
    const visit = getChoiceVisit(t, visitId)
    if (visit === undefined) throw notFound('NOT_FOUND')
    const leftChairAt = t.get<{ left_chair_at: string | null }>(
      t.qb.selectFrom('visit').select('left_chair_at').where('id', '=', visitId),
    )?.left_chair_at ?? null
    const latest = listDeskHandovers(t, visitId)[0]
    const b = getVisitBalance(t, visitId)

    return {
      visitId,
      patient: visit.patient,
      status: visit.status,
      checkedInBy: visit.checked_in_by,
      leftChair: leftChairAt === null ? null : moment(leftChairAt),
      handover: latest === undefined ? null : {
        id: latest.id,
        status: latest.status,
        from: latest.from_name,
        to: latest.to_name,
        sent: moment(latest.sent_at),
        acceptedBy: latest.accepted_by,
        accepted: latest.accepted_at === null ? null : moment(latest.accepted_at),
        declinedReason: latest.declined_reason,
        actualWorkNote: latest.actual_work_note,
        deferredNote: latest.deferred_note,
        extraWorkNote: latest.extra_work_note,
        nextVisitNote: latest.next_visit_note,
        followUpNote: latest.follow_up_note,
        openTaskOwner: latest.open_task_owner,
        openTaskDue: latest.open_task_due_at === null ? null : moment(latest.open_task_due_at),
      },
      balance: { chargedVnd: b.charged_vnd, paidVnd: b.paid_vnd, depositAppliedVnd: b.deposit_applied_vnd, balanceVnd: b.balance_vnd },
      openWaits: listOpenWaits(t)
        .filter((w) => w.visit_id === visitId)
        .map((w) => ({ id: w.id, reason: w.reason, owner: w.owner })),
      tasks: listVisitTasks(t, visitId).map((task) => ({
        id: task.id, taskType: task.task_type, title: task.title, owner: task.owner, due: moment(task.due_at), status: task.status,
      })),
      blockers: closeBlockers(closeFactsOf(t, visitId, visit.status)),
    }
  })
}
