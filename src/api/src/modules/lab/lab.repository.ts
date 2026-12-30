/** SQL for the labo module (module 15). Nothing here decides a rule. */

import { sql, type Tx } from '@kpx/db'

export interface LabRow {
  id: string
  name: string
  phone: string | null
}

export const labs = (tx: Tx): LabRow[] => tx.all<LabRow>(tx.qb.selectFrom('lab').select(['id', 'name', 'phone']).orderBy('added_at').orderBy('id'))

export function insertLab(tx: Tx, l: LabRow & { by: string; at: string }): void {
  tx.run(tx.qb.insertInto('lab').values({ id: l.id, name: l.name, phone: l.phone, added_by: l.by, added_at: l.at }))
}

export interface OrderRow {
  id: string
  plan_id: string
  plan: string
  plan_status: string
  person_id: string
  patient: string
  doctor_user_id: string
  lab_id: string
  lab: string
  lab_phone: string | null
  shade: string | null
  fitted_on: string | null
  cancelled_at: string | null
  cancel_reason: string | null
}

export interface OrderFilter {
  orderId?: string
  planId?: string
}

/** The orders a filter leaves, the newest first. */
export function ordersWhere(tx: Tx, { orderId, planId }: OrderFilter): OrderRow[] {
  let q = tx.qb
    .selectFrom('lab_order as o')
    .innerJoin('lab as l', 'l.id', 'o.lab_id')
    .innerJoin('treatment_plan as tp', 'tp.id', 'o.treatment_plan_id')
    .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
    .innerJoin('app_user as pu', 'pu.id', 'pp.user_id')
    .innerJoin('staff_profile as sd', 'sd.id', 'tp.doctor_id')
    .select(['o.id as id', 'tp.id as plan_id', 'tp.title as plan', 'tp.status as plan_status', 'pp.user_id as person_id', 'pu.full_name as patient', 'sd.user_id as doctor_user_id'])
    .select(['l.id as lab_id', 'l.name as lab', 'l.phone as lab_phone', 'o.shade as shade'])
    .select(['o.fitted_on as fitted_on', 'o.cancelled_at as cancelled_at', 'o.cancel_reason as cancel_reason'])
  if (orderId !== undefined) q = q.where('o.id', '=', orderId)
  if (planId !== undefined) q = q.where('o.treatment_plan_id', '=', planId)
  return tx.all<OrderRow>(q.orderBy(sql`o.rowid`, 'desc'))
}

export interface TripRow {
  id: string
  lab_order_id: string
  number: number
  reason: string
  instructions: string | null
  sent_on: string
  due_on: string
  returned_on: string | null
  cost_vnd: number | null
}

/** Every trip of these orders, first to last. */
export function tripsOf(tx: Tx, orderIds: readonly string[]): TripRow[] {
  if (orderIds.length === 0) return []
  return tx.all<TripRow>(
    tx.qb.selectFrom('lab_trip')
      .select(['id', 'lab_order_id', 'number', 'reason', 'instructions', 'sent_on', 'due_on', 'returned_on', 'cost_vnd'])
      .where('lab_order_id', 'in', [...orderIds]).orderBy('lab_order_id').orderBy('number'),
  )
}

export interface OrderItemRow {
  lab_order_id: string
  procedure_id: string
  service: string
  service_description: string | null
  tooth_scope: string
  area: string | null
  quantity: number
  material: string | null
}

/** The services in these orders, as the plan lists them. */
export function itemsIn(tx: Tx, orderIds: readonly string[]): OrderItemRow[] {
  if (orderIds.length === 0) return []
  return tx.all<OrderItemRow>(
    tx.qb.selectFrom('lab_order_item as i')
      .innerJoin('treatment_procedure as pr', 'pr.id', 'i.procedure_id')
      .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .leftJoin('material_option as mo', 'mo.id', 'pr.material_option_id')
      .select(['i.lab_order_id as lab_order_id', 'pr.id as procedure_id', 'sc.name as service', 'sc.description as service_description'])
      .select(['sc.tooth_scope as tooth_scope', 'pr.area as area', 'pr.quantity as quantity', 'mo.name as material'])
      .where('i.lab_order_id', 'in', [...orderIds]).orderBy('pr.sequence'),
  )
}

export function insertOrder(tx: Tx, o: { id: string; planId: string; labId: string; shade: string | null; procedureIds: readonly string[] }): void {
  tx.run(tx.qb.insertInto('lab_order').values({ id: o.id, treatment_plan_id: o.planId, lab_id: o.labId, shade: o.shade }))
  tx.run(tx.qb.insertInto('lab_order_item').values(o.procedureIds.map((id) => ({ lab_order_id: o.id, procedure_id: id }))))
}

export type OrderColumns = Partial<{ lab_id: string; shade: string | null; fitted_on: string | null; cancelled_at: string; cancel_reason: string }>
export function updateOrder(tx: Tx, id: string, set: OrderColumns): void {
  tx.run(tx.qb.updateTable('lab_order').set(set).where('id', '=', id))
}

export interface NewTrip {
  id: string
  orderId: string
  number: number
  reason: string
  instructions: string | null
  sentOn: string
  dueOn: string
  costVnd: number | null
}

export function insertTrip(tx: Tx, t: NewTrip): void {
  tx.run(tx.qb.insertInto('lab_trip').values({
    id: t.id, lab_order_id: t.orderId, number: t.number, reason: t.reason, instructions: t.instructions, sent_on: t.sentOn, due_on: t.dueOn, cost_vnd: t.costVnd,
  }))
}

export type TripColumns = Partial<{ due_on: string; returned_on: string; cost_vnd: number | null }>
export function updateTrip(tx: Tx, id: string, set: TripColumns): void {
  tx.run(tx.qb.updateTable('lab_trip').set(set).where('id', '=', id))
}

export interface NewOrderEvent {
  id: string
  orderId: string
  event: 'Sent' | 'Returned' | 'Fitted' | 'LabChanged' | 'ShadeChanged' | 'DueChanged' | 'CostChanged' | 'Cancelled'
  tripNumber: number
  labId: string
  /** What a correction changed. */
  was?: string | null
  now?: string | null
  doneBy: string
  recordedBy: string
  at: string
}

export function insertOrderEvent(tx: Tx, e: NewOrderEvent): void {
  tx.run(tx.qb.insertInto('lab_order_event').values({
    id: e.id, lab_order_id: e.orderId, event: e.event, trip_number: e.tripNumber, lab_id: e.labId, was: e.was ?? null, now: e.now ?? null,
    done_by: e.doneBy, recorded_by: e.recordedBy, recorded_at: e.at,
  }))
}
