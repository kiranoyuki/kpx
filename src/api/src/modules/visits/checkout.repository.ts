/**
 * SQL for the end of the visit (slice S11): the desk handover's content, the
 * visit's balance, what still blocks closing, and the close itself.
 */

import type { Tx } from '@kpx/db'

import { compare, instantOfStored } from '../../shared/time.js'
import { unchargedWork } from '../billing/get-plan-billing.js'
import type { CloseFacts } from './domain/visit-close.js'
import { PAYMENT_TASK_TYPES } from './domain/visit-close.js'

export interface DeskNotes {
  actualWorkNote: string
  deferredNote: string | null
  extraWorkNote: string | null
  nextVisitNote: string | null
  followUpNote: string | null
}

export interface NewDeskHandover extends DeskNotes {
  id: string
  visitId: string
  fromUserId: string
  toUserId: string | null
  sentAt: string
}

export interface DeskHandoverRow {
  id: string
  status: string
  from_name: string
  to_name: string | null
  to_role: string | null
  sent_at: string
  accepted_by: string | null
  accepted_at: string | null
  declined_reason: string | null
  actual_work_note: string
  deferred_note: string | null
  extra_work_note: string | null
  next_visit_note: string | null
  follow_up_note: string | null
  open_task_owner: string | null
  open_task_due_at: string | null
}

export interface BalanceRow {
  charged_vnd: number
  paid_vnd: number
  deposit_applied_vnd: number
  balance_vnd: number
}

export interface VisitTaskRow {
  id: string
  task_type: string
  title: string
  owner: string
  due_at: string
  status: string
}

export function insertDeskHandover(tx: Tx, h: NewDeskHandover): void {
  tx.run(
    tx.qb.insertInto('visit_handover').values({
      id: h.id,
      visit_id: h.visitId,
      kind: 'ToDesk',
      from_user_id: h.fromUserId,
      to_user_id: h.toUserId,
      to_role: h.toUserId === null ? 'Receptionist' : null,
      sent_at: h.sentAt,
      actual_work_note: h.actualWorkNote,
      deferred_note: h.deferredNote,
      extra_work_note: h.extraWorkNote,
      next_visit_note: h.nextVisitNote,
      follow_up_note: h.followUpNote,
    }),
  )
}

/** The patient leaves the chair: Checkout, and the first time they left is kept. */
export function leaveChair(tx: Tx, visitId: string, at: string): void {
  tx.run(
    tx.qb
      .updateTable('visit')
      .set((eb) => ({ status: 'Checkout', left_chair_at: eb.fn.coalesce('left_chair_at', eb.val(at)) }))
      .where('id', '=', visitId),
  )
}

export function closeVisitRow(tx: Tx, visitId: string, by: string, at: string): void {
  tx.run(
    tx.qb.updateTable('visit').set({ status: 'Closed', closed_by: by, closed_at: at })
      .where('id', '=', visitId).where('status', '=', 'Checkout'),
  )
}

/** The visit's desk handovers, newest first: the first is the one that counts. */
export function listDeskHandovers(tx: Tx, visitId: string): DeskHandoverRow[] {
  return tx.all<DeskHandoverRow>(
    tx.qb
      .selectFrom('visit_handover as h')
      .innerJoin('app_user as f', 'f.id', 'h.from_user_id')
      .leftJoin('app_user as t', 't.id', 'h.to_user_id')
      .leftJoin('app_user as a', 'a.id', 'h.accepted_by')
      .leftJoin('app_user as o', 'o.id', 'h.open_task_owner_id')
      .select([
        'h.id', 'h.status', 'f.full_name as from_name', 't.full_name as to_name', 'h.to_role', 'h.sent_at',
        'a.full_name as accepted_by', 'h.accepted_at', 'h.declined_reason', 'h.actual_work_note',
        'h.deferred_note', 'h.extra_work_note', 'h.next_visit_note', 'h.follow_up_note',
        'o.full_name as open_task_owner', 'h.open_task_due_at',
      ])
      .$narrowType<{ actual_work_note: string }>()
      .where('h.visit_id', '=', visitId)
      .where('h.kind', '=', 'ToDesk')
      .orderBy('h.sent_at', 'desc')
      .orderBy('h.id', 'desc'),
  )
}

export function getVisitBalance(tx: Tx, visitId: string): BalanceRow {
  const row = tx.get<BalanceRow>(
    tx.qb.selectFrom('v_visit_balance')
      .select(['charged_vnd', 'paid_vnd', 'deposit_applied_vnd', 'balance_vnd'])
      .where('visit_id', '=', visitId),
  )
  return {
    charged_vnd: Number(row?.charged_vnd ?? 0),
    paid_vnd: Number(row?.paid_vnd ?? 0),
    deposit_applied_vnd: Number(row?.deposit_applied_vnd ?? 0),
    balance_vnd: Number(row?.balance_vnd ?? 0),
  }
}

/** Tasks opened on this visit, open ones first. */
export function listVisitTasks(tx: Tx, visitId: string): VisitTaskRow[] {
  return tx.all<VisitTaskRow>(
    tx.qb
      .selectFrom('follow_up_task as ft')
      .innerJoin('app_user as o', 'o.id', 'ft.owner_id')
      .select(['ft.id', 'ft.task_type', 'ft.title', 'o.full_name as owner', 'ft.due_at', 'ft.status'])
      .where('ft.visit_id', '=', visitId)
      .orderBy((eb) => eb.case().when('ft.status', 'in', ['Open', 'InProgress']).then(0).else(1).end())
      .orderBy('ft.due_at')
      .orderBy('ft.id'),
  )
}

export interface VisitWork {
  /** A session was finished, or something was charged, during this visit. */
  recorded: boolean
  /** The plans with work finished during this visit that is on no invoice. */
  uninvoicedPlanIds: string[]
}

/**
 * What was done on an open visit, and how much of it no invoice knows about.
 * Work finished on an earlier visit is not this one's to answer for; a session
 * started then and finished now is, though it still names the visit it was
 * started on (`complete-session.ts`).
 */
export function visitWorkOf(tx: Tx, visitId: string): VisitWork {
  const done = tx.all<{ session_id: string; procedure_id: string; plan_id: string; payment_mode: string; visit_id: string | null; completed_at: string | null; arrived_at: string }>(
    tx.qb.selectFrom('procedure_session as s')
      .innerJoin('treatment_procedure as p', 'p.id', 's.procedure_id')
      .innerJoin('treatment_plan as tp', 'tp.id', 'p.treatment_plan_id')
      .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
      .innerJoin('visit as v', 'v.person_id', 'pp.user_id')
      .select(['s.id as session_id', 's.procedure_id', 'tp.id as plan_id', 'tp.payment_mode', 's.visit_id', 's.completed_at', 'v.arrived_at'])
      .where('v.id', '=', visitId).where('s.status', '=', 'Completed'),
  ).filter((s) => s.visit_id === visitId
    || (s.completed_at !== null && compare(instantOfStored(s.completed_at), instantOfStored(s.arrived_at)) >= 0))
  const plans = new Map(done.map((d) => [d.plan_id, { id: d.plan_id, payment_mode: d.payment_mode }]))
  const charged = tx.get<{ id: string }>(tx.qb.selectFrom('invoice_line').select('id').where('visit_id', '=', visitId).limit(1))
  return {
    recorded: done.length > 0 || charged !== undefined,
    uninvoicedPlanIds: [...plans.values()]
      .filter((plan) => unchargedWork(tx, plan).some(({ work, session }) =>
        done.some((d) => (session === undefined ? d.procedure_id === work.procedure_id : d.session_id === session.id))))
      .map((plan) => plan.id),
  }
}

/** Someone already owns collecting for this visit: an open payment follow-up on it. */
export function hasPaymentFollowUp(tx: Tx, visitId: string): boolean {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('follow_up_task').select('id')
      .where('visit_id', '=', visitId)
      .where('task_type', 'in', PAYMENT_TASK_TYPES)
      .where('status', 'in', ['Open', 'InProgress']),
  ) !== undefined
}

/** Everything `domain/visit-close.ts` decides on, for one visit. */
export function closeFactsOf(tx: Tx, visitId: string, status: string): CloseFacts {
  const count = (q: { n: number } | undefined): number => Number(q?.n ?? 0)
  const openWaits = tx.get<{ n: number }>(
    tx.qb.selectFrom('visit_wait').select((eb) => eb.fn.countAll<number>().as('n'))
      .where('visit_id', '=', visitId).where('resolved_at', 'is', null),
  )
  const pending = tx.get<{ n: number }>(
    tx.qb.selectFrom('visit_handover').select((eb) => eb.fn.countAll<number>().as('n'))
      .where('visit_id', '=', visitId).where('status', '=', 'Pending'),
  )
  const accepted = tx.get<{ id: string }>(
    tx.qb.selectFrom('visit_handover').select('id')
      .where('visit_id', '=', visitId).where('kind', '=', 'ToDesk').where('status', '=', 'Accepted'),
  )
  return {
    status,
    openWaits: count(openWaits),
    pendingHandovers: count(pending),
    deskHandoverAccepted: accepted !== undefined,
    balanceVnd: getVisitBalance(tx, visitId).balance_vnd,
    workNotInvoiced: visitWorkOf(tx, visitId).uninvoicedPlanIds.length > 0,
    paymentFollowUpOpen: hasPaymentFollowUp(tx, visitId),
  }
}
