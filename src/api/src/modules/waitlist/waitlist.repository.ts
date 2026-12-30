/** Rows for the public waitlist (slice S17). */

import type { Tx } from '@kpx/db'

import type { Period } from './domain/request.js'

export interface NewRequest {
  id: string
  reference: string
  fullName: string
  phone: string
  email: string | null
  preferredDate: string
  preferredPeriod: Period
  serviceCategoryId: string | null
  note: string | null
  submittedAt: string
}

export function insertRequest(tx: Tx, r: NewRequest): void {
  tx.run(
    tx.qb.insertInto('booking_request').values({
      id: r.id,
      reference_code: r.reference,
      full_name: r.fullName,
      phone: r.phone,
      email: r.email,
      preferred_date: r.preferredDate,
      preferred_period: r.preferredPeriod,
      service_category_id: r.serviceCategoryId,
      note: r.note,
      status: 'Pending',
      submitted_at: r.submittedAt,
    }),
  )
}

/** Rule 139: an open request already in the queue for this phone and window. */
export function openRequestFor(tx: Tx, phone: string, date: string, period: Period): boolean {
  return tx.get(
    tx.qb
      .selectFrom('booking_request')
      .select('id')
      .where('phone', '=', phone)
      .where('preferred_date', '=', date)
      .where('preferred_period', '=', period)
      .where('status', '=', 'Pending'),
  ) !== undefined
}

export function referenceTaken(tx: Tx, reference: string): boolean {
  return tx.get(tx.qb.selectFrom('booking_request').select('id').where('reference_code', '=', reference)) !== undefined
}

export function statusByReference(tx: Tx, reference: string): { status: string } | undefined {
  return tx.get<{ status: string }>(tx.qb.selectFrom('booking_request').select('status').where('reference_code', '=', reference))
}

export interface ServiceRow {
  id: string
  name: string
  description: string | null
  from_price: number | null
}

/** What patients are shown, in the clinic's own order, with the lowest current price ("from"). Having a price does not put a service here: it is marked for them. */
export function servicesForPatients(tx: Tx): ServiceRow[] {
  return tx.all<ServiceRow>(
    tx.qb
      .selectFrom('service_category as sc')
      .innerJoin('v_current_price as p', 'p.service_category_id', 'sc.id')
      .select(['sc.id', 'sc.name', 'sc.description'])
      .select((eb) => eb.fn.min<number>('p.unit_price').as('from_price'))
      .where('sc.is_active', '=', 1)
      .where('sc.shown_to_patients', '=', 1)
      .groupBy(['sc.id', 'sc.name', 'sc.description', 'sc.display_order'])
      .orderBy('sc.display_order'),
  )
}

/** Whether a patient may ask for it. */
export function serviceIsForPatients(tx: Tx, id: string): boolean {
  return tx.get(tx.qb.selectFrom('service_category').select('id').where('id', '=', id).where('is_active', '=', 1).where('shown_to_patients', '=', 1)) !== undefined
}

export interface RequestRow {
  id: string
  reference_code: string
  full_name: string
  phone: string
  email: string | null
  preferred_date: string
  preferred_period: string
  service: string | null
  service_description: string | null
  note: string | null
  status: string
  appointment_id: string | null
  decline_reason: string | null
  handled_by: string | null
  handled_at: string | null
  submitted_at: string
  /** Someone already on file with this phone — shown to reception, never linked automatically. */
  match_id: string | null
  match_name: string | null
}

/** The reception queue: requests in one status, oldest first, each with any phone match. */
export function requestsIn(tx: Tx, status: string): RequestRow[] {
  return tx.all<RequestRow>(
    tx.qb
      .selectFrom('booking_request as r')
      .leftJoin('service_category as sc', 'sc.id', 'r.service_category_id')
      .leftJoin('app_user as h', 'h.id', 'r.handled_by')
      .select([
        'r.id', 'r.reference_code', 'r.full_name', 'r.phone', 'r.email', 'r.preferred_date', 'r.preferred_period',
        'sc.name as service', 'sc.description as service_description', 'r.note', 'r.status', 'r.appointment_id', 'r.decline_reason', 'h.full_name as handled_by',
        'r.handled_at', 'r.submitted_at',
      ])
      .select((eb) => [
        eb.selectFrom('app_user as u').select('u.id').whereRef('u.phone', '=', 'r.phone').where('u.role', '=', 'Patient').orderBy('u.created_at').limit(1).as('match_id'),
        eb.selectFrom('app_user as u').select('u.full_name').whereRef('u.phone', '=', 'r.phone').where('u.role', '=', 'Patient').orderBy('u.created_at').limit(1).as('match_name'),
      ])
      .where('r.status', '=', status)
      .orderBy('r.submitted_at')
      .orderBy('r.id'),
  )
}

export interface PendingCheck { id: string; status: string; full_name: string; phone: string; email: string | null; note: string | null }

export function getRequest(tx: Tx, id: string): PendingCheck | undefined {
  return tx.get<PendingCheck>(tx.qb.selectFrom('booking_request').select(['id', 'status', 'full_name', 'phone', 'email', 'note']).where('id', '=', id))
}

export function markBooked(tx: Tx, id: string, appointmentId: string, by: string, at: string): void {
  tx.run(tx.qb.updateTable('booking_request').set({ status: 'Booked', appointment_id: appointmentId, handled_by: by, handled_at: at }).where('id', '=', id).where('status', '=', 'Pending'))
}

export function markDeclined(tx: Tx, id: string, reason: string, by: string, at: string): void {
  tx.run(tx.qb.updateTable('booking_request').set({ status: 'Declined', decline_reason: reason, handled_by: by, handled_at: at }).where('id', '=', id).where('status', '=', 'Pending'))
}

export function emailTaken(tx: Tx, email: string): boolean {
  return tx.get(tx.qb.selectFrom('app_user').select('id').where('email', '=', email)) !== undefined
}

/** An online requester not yet on file: Provisional, unverified, no care relationship until they arrive (`0101`). */
export function insertProvisionalPerson(tx: Tx, p: { id: string; fullName: string; phone: string; email: string | null; at: string }): void {
  tx.run(tx.qb.insertInto('app_user').values({
    id: p.id, full_name: p.fullName, phone: p.phone, email: p.email, status: 'Provisional',
    verified_at: null, verified_by: null, role: 'Patient', created_at: p.at,
  }))
}
