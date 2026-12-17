/**
 * SQL for the visit-operations module (module 12). Everything takes a `Tx`, so
 * the caller decides whether it runs inside a transaction (`conventions.md` §3).
 */

import type { Tx } from '@kpx/db'

/** A visit is open until it is Closed or the patient left without being seen. */
export const CLOSED_VISIT_STATUSES = ['Closed', 'LeftWithoutBeingSeen'] as const

export interface PersonRow {
  id: string
  full_name: string
}

export interface AppointmentForVisitRow {
  id: string
  person_id: string
  chair_id: string | null
  status: string
}

export interface NewVisit {
  id: string
  personId: string
  appointmentId: string | null
  chairId: string | null
  source: 'Booked' | 'WalkIn'
  arrivedAt: string
  reason: string
  path: string | null
  waitingArea: string | null
  openedBy: string
  notes: string | null
}

export interface QueueRow {
  visit_id: string
  queue_position: number
  patient: string
  phone: string
  source: string
  arrived_at: string
  status: string
  path: string | null
  waiting_area: string | null
  appointment_id: string | null
  scheduled_at: string | null
  chair: string | null
  blocking_reason: string | null
  blocking_owner: string | null
  expected_ready_at: string | null
}

export function getPerson(tx: Tx, id: string): PersonRow | undefined {
  return tx.get<PersonRow>(tx.qb.selectFrom('app_user').select(['id', 'full_name']).where('id', '=', id))
}

export function getAppointmentForVisit(tx: Tx, id: string): AppointmentForVisitRow | undefined {
  return tx.get<AppointmentForVisitRow>(
    tx.qb.selectFrom('appointment').select(['id', 'person_id', 'chair_id', 'status']).where('id', '=', id),
  )
}

/** The person's open visit, if they are already on the queue. */
export function openVisitOfPerson(tx: Tx, personId: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb
      .selectFrom('visit')
      .select('id')
      .where('person_id', '=', personId)
      .where('status', 'not in', CLOSED_VISIT_STATUSES),
  )
}

/** Any visit, open or closed, that already attended this appointment. */
export function visitOfAppointment(tx: Tx, appointmentId: string): { id: string; status: string } | undefined {
  return tx.get<{ id: string; status: string }>(
    tx.qb.selectFrom('visit').select(['id', 'status']).where('appointment_id', '=', appointmentId),
  )
}

export function insertVisit(tx: Tx, v: NewVisit): void {
  tx.run(
    tx.qb.insertInto('visit').values({
      id: v.id,
      person_id: v.personId,
      appointment_id: v.appointmentId,
      chair_id: v.chairId,
      source: v.source,
      arrived_at: v.arrivedAt,
      reason: v.reason,
      path: v.path,
      waiting_area: v.waitingArea,
      opened_by: v.openedBy,
      notes: v.notes,
    }),
  )
}

/** The reception queue, oldest arrival first (`v_visit_queue`). */
export function listQueue(tx: Tx): QueueRow[] {
  return tx.all<QueueRow>(tx.qb.selectFrom('v_visit_queue').selectAll())
}
