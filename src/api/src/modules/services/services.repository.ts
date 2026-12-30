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
  pricing_basis: string
  resulting_condition_type: string | null
  vat_rate: number
  is_special: number
  is_active: number
  shown_to_patients: number
  added_at: string | null
}

/** What is in a group is on the clinic's list, stopped or not. KPX's retired examples and what was taken off are in none. */
const listed = (tx: Tx) =>
  tx.qb
    .selectFrom('service_category')
    .select(['id', 'code', 'name', 'description', 'service_group', 'tooth_scope', 'pricing_basis', 'resulting_condition_type', 'vat_rate', 'is_special', 'is_active', 'shown_to_patients', 'added_at'])
    .where('service_group', 'is not', null)

/** In the clinic's own order. */
export const listedServices = (tx: Tx): ServiceRow[] => tx.all<ServiceRow>(listed(tx).orderBy('display_order').orderBy('id'))

export const listedService = (tx: Tx, id: string): ServiceRow | undefined => tx.get<ServiceRow>(listed(tx).where('id', '=', id))

/** The services a patient has on a plan, was proposed, or asked for. */
export function servicesHad(tx: Tx): Set<string> {
  const from = (table: 'treatment_procedure' | 'special_procedure_proposal' | 'booking_request') =>
    tx.all<{ id: string | null }>(tx.qb.selectFrom(table).select('service_category_id as id').distinct()).map((r) => r.id)
  return new Set([...from('treatment_procedure'), ...from('special_procedure_proposal'), ...from('booking_request')].filter((id) => id !== null))
}

export const hadByPatient = (tx: Tx, id: string): boolean => servicesHad(tx).has(id)

export const codeTaken = (tx: Tx, code: string, self?: string): boolean =>
  tx.all<{ id: string }>(tx.qb.selectFrom('service_category').select('id').where('code', '=', code)).some((r) => r.id !== self)

export interface GroupRow {
  id: string
  name: string
}

/** On the list, in its order. */
export const groups = (tx: Tx): GroupRow[] =>
  tx.all<GroupRow>(tx.qb.selectFrom('service_group').select(['id', 'name']).where('is_active', '=', 1).orderBy('display_order').orderBy('id'))

export const servicesIn = (tx: Tx, groupId: string): number =>
  tx.all(tx.qb.selectFrom('service_category').select('id').where('service_group', '=', groupId)).length

/** What finished work can leave, by the clinic's own names for it. */
export const conditionNames = (tx: Tx, codes: readonly string[]): Array<{ code: string; name: string }> =>
  tx.all<{ code: string; name: string }>(tx.qb.selectFrom('condition_type').select(['code', 'name_vi as name']).where('code', 'in', [...codes]))

const lastOf = (tx: Tx, table: 'service_category' | 'service_group'): number =>
  tx.get<{ last: number | null }>(tx.qb.selectFrom(table).select(({ fn }) => fn.max('display_order').as('last')))?.last ?? 0

/** Goes last. */
export function insertGroup(tx: Tx, g: GroupRow): void {
  tx.run(tx.qb.insertInto('service_group').values({ ...g, display_order: lastOf(tx, 'service_group') + 1 }))
}

export type GroupColumns = Partial<{ name: string; is_active: number }>
export function updateGroup(tx: Tx, id: string, set: GroupColumns): void {
  tx.run(tx.qb.updateTable('service_group').set(set).where('id', '=', id))
}

export interface NewService {
  id: string
  code: string
  name: string
  group: string
  toothScope: string
  pricingBasis: string
  vatRate: number
  leaves: string | null
  isSpecial: boolean
  by: string
  at: string
}

/** Goes last. */
export function insertService(tx: Tx, s: NewService): void {
  tx.run(
    tx.qb.insertInto('service_category').values({
      id: s.id, code: s.code, name: s.name, service_group: s.group, tooth_scope: s.toothScope, pricing_basis: s.pricingBasis, vat_rate: s.vatRate,
      resulting_condition_type: s.leaves, is_special: s.isSpecial ? 1 : 0, display_order: lastOf(tx, 'service_category') + 1, added_by: s.by, added_at: s.at,
    }),
  )
}

export type ServiceColumns = Partial<{
  name: string
  description: string | null
  code: string | null
  service_group: string | null
  tooth_scope: string
  pricing_basis: string
  resulting_condition_type: string | null
  is_special: number
  is_active: number
}>
export function updateService(tx: Tx, id: string, set: ServiceColumns): void {
  tx.run(tx.qb.updateTable('service_category').set(set).where('id', '=', id))
}

export type NewServiceChange = ({ serviceId: string } | { groupId: string }) & { id: string; field: string; was: string | null; now: string | null; by: string; at: string }
export function insertServiceChange(tx: Tx, c: NewServiceChange): void {
  tx.run(
    tx.qb.insertInto('service_change').values({
      id: c.id, service_category_id: 'serviceId' in c ? c.serviceId : null, service_group_id: 'groupId' in c ? c.groupId : null,
      field: c.field, was: c.was, now: c.now, changed_by: c.by, changed_at: c.at,
    }),
  )
}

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
