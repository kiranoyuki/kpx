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

// ---- Waits (slice S7.3) -----------------------------------------------------

export interface VisitStatusRow {
  id: string
  status: string
}

export interface NewWait {
  id: string
  visitId: string
  reason: string
  detail: string | null
  ownerId: string
  startedAt: string
  expectedReadyAt: string | null
  blocksChair: boolean
}

export interface WaitRow {
  id: string
  visit_id: string
  resolved_at: string | null
}

export interface OpenWaitRow {
  id: string
  visit_id: string
  reason: string
  detail: string | null
  owner: string
  started_at: string
  expected_ready_at: string | null
  blocks_chair: number
}

export interface OwnerRow {
  id: string
  full_name: string
  role: string
}

export function getVisit(tx: Tx, id: string): VisitStatusRow | undefined {
  return tx.get<VisitStatusRow>(tx.qb.selectFrom('visit').select(['id', 'status']).where('id', '=', id))
}

export function insertWait(tx: Tx, w: NewWait): void {
  tx.run(
    tx.qb.insertInto('visit_wait').values({
      id: w.id,
      visit_id: w.visitId,
      reason: w.reason,
      detail: w.detail,
      owner_id: w.ownerId,
      started_at: w.startedAt,
      expected_ready_at: w.expectedReadyAt,
      blocks_chair: w.blocksChair ? 1 : 0,
    }),
  )
}

export function getWait(tx: Tx, id: string): WaitRow | undefined {
  return tx.get<WaitRow>(tx.qb.selectFrom('visit_wait').select(['id', 'visit_id', 'resolved_at']).where('id', '=', id))
}

export function resolveWait(tx: Tx, id: string, by: string, at: string, note: string): void {
  tx.run(
    tx.qb
      .updateTable('visit_wait')
      .set({ resolved_at: at, resolved_by: by, resolution_note: note })
      .where('id', '=', id)
      .where('resolved_at', 'is', null),
  )
}

/** Every unresolved wait on an open visit, oldest first — what the board lists per row. */
export function listOpenWaits(tx: Tx): OpenWaitRow[] {
  return tx.all<OpenWaitRow>(
    tx.qb
      .selectFrom('visit_wait as w')
      .innerJoin('visit as v', 'v.id', 'w.visit_id')
      .innerJoin('app_user as o', 'o.id', 'w.owner_id')
      .select([
        'w.id', 'w.visit_id', 'w.reason', 'w.detail', 'o.full_name as owner',
        'w.started_at', 'w.expected_ready_at', 'w.blocks_chair',
      ])
      .where('w.resolved_at', 'is', null)
      .where('v.status', 'not in', CLOSED_VISIT_STATUSES)
      .orderBy('w.started_at')
      .orderBy('w.id'),
  )
}

/** Who can own a wait: anyone who reaches the staff portal today. */
export function listOwners(tx: Tx): OwnerRow[] {
  return tx.all<OwnerRow>(
    tx.qb
      .selectFrom('v_portal_access')
      .select(['id', 'full_name', 'role'])
      .where('staff_portal', '=', 'yes')
      .orderBy('full_name'),
  )
}

export function isOwnerEligible(tx: Tx, userId: string): boolean {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('v_portal_access').select('id').where('id', '=', userId).where('staff_portal', '=', 'yes'),
  ) !== undefined
}
