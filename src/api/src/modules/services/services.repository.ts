/** Rows of the clinic's services and their price list. */

import type { Tx } from '@kpx/db'

import type { Price } from './domain/prices.js'

export interface ServicePrice extends Price {
  serviceId: string
}

type Stored<T extends Price> = Omit<T, 'takenBack'> & { takenBack: number }
const read = <T extends { takenBack: number }>(row: T): Omit<T, 'takenBack'> & { takenBack: boolean } => ({ ...row, takenBack: row.takenBack === 1 })

/** Every price these services have had, their materials' too. */
export function pricesFor(tx: Tx, serviceIds: readonly string[]): ServicePrice[] {
  if (serviceIds.length === 0) return []
  return tx.all<Stored<ServicePrice>>(
    tx.qb
      .selectFrom('price_list')
      .select(['service_category_id as serviceId', 'material_option_id as materialOptionId', 'unit_price as unitPriceVnd'])
      .select(['effective_from as effectiveFrom', 'set_at as setAt', 'taken_back as takenBack'])
      .where('service_category_id', 'in', serviceIds),
  ).map(read)
}

export interface ServiceRow {
  id: string
  code: string | null
  name: string
  description: string | null
  service_group: string
  tooth_scope: string
  vat_rate: number
}

/** The clinic's own list, in its order. KPX's retired examples are in no group and not on it. */
export function clinicServices(tx: Tx): ServiceRow[] {
  return tx.all<ServiceRow>(
    tx.qb
      .selectFrom('service_category')
      .select(['id', 'code', 'name', 'description', 'service_group', 'tooth_scope', 'vat_rate'])
      .where('service_group', 'is not', null)
      .where('is_active', '=', 1)
      .orderBy('display_order')
      .orderBy('id'),
  )
}

export interface GroupRow {
  id: string
  name: string
}

/** On the list, in its order. */
export const groups = (tx: Tx): GroupRow[] =>
  tx.all<GroupRow>(tx.qb.selectFrom('service_group').select(['id', 'name']).where('is_active', '=', 1).orderBy('display_order').orderBy('id'))

export function serviceIds(tx: Tx, ids: readonly string[]): Set<string> {
  return new Set(tx.all<{ id: string }>(tx.qb.selectFrom('service_category').select('id').where('id', 'in', [...ids])).map((r) => r.id))
}

export interface PriceEntry extends Price {
  id: string
  setBy: string
}

/** One service's prices with who set each. */
export function priceEntries(tx: Tx, serviceId: string): PriceEntry[] {
  return tx.all<Stored<PriceEntry>>(
    tx.qb
      .selectFrom('price_list as p')
      .innerJoin('app_user as u', 'u.id', 'p.set_by')
      .select(['p.id as id', 'p.material_option_id as materialOptionId', 'p.unit_price as unitPriceVnd'])
      .select(['p.effective_from as effectiveFrom', 'p.set_at as setAt', 'p.taken_back as takenBack', 'u.full_name as setBy'])
      .where('p.service_category_id', '=', serviceId),
  ).map(read)
}

export interface NewPrice {
  id: string
  serviceId: string
  unitPriceVnd: number
  effectiveFrom: string
  setBy: string
  setAt: string
  takenBack?: boolean
}

export function insertPrice(tx: Tx, p: NewPrice): void {
  tx.run(
    tx.qb.insertInto('price_list').values({
      id: p.id, service_category_id: p.serviceId, material_option_id: null, unit_price: p.unitPriceVnd,
      effective_from: p.effectiveFrom, set_by: p.setBy, set_at: p.setAt, taken_back: p.takenBack === true ? 1 : 0,
    }),
  )
}
