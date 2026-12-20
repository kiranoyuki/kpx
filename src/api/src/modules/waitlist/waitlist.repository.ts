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

/** What the clinic offers, in its own order, with the lowest current price ("from"). */
export function activeServices(tx: Tx): ServiceRow[] {
  return tx.all<ServiceRow>(
    tx.qb
      .selectFrom('service_category as sc')
      .leftJoin('v_current_price as p', 'p.service_category_id', 'sc.id')
      .select(['sc.id', 'sc.name', 'sc.description'])
      .select((eb) => eb.fn.min<number>('p.unit_price').as('from_price'))
      .where('sc.is_active', '=', 1)
      .groupBy(['sc.id', 'sc.name', 'sc.description', 'sc.display_order'])
      .orderBy('sc.display_order'),
  )
}

export function serviceIsActive(tx: Tx, id: string): boolean {
  return tx.get(tx.qb.selectFrom('service_category').select('id').where('id', '=', id).where('is_active', '=', 1)) !== undefined
}
