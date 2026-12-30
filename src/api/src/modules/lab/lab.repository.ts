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

export function updateLab(tx: Tx, { id, name, phone }: LabRow): void {
  tx.run(tx.qb.updateTable('lab').set({ name, phone }).where('id', '=', id))
}

export interface OrderRow {
  id: string
  plan_id: string
  plan: string
  plan_status: string
  person_id: string
  patient: string
  phone: string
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
  personId?: string
  labId?: string
  /** True: still to be dealt with. False: fitted or cancelled. */
  open?: boolean
}

/** The orders a filter leaves, the newest first. */
export function ordersWhere(tx: Tx, { orderId, planId, personId, labId, open }: OrderFilter): OrderRow[] {
  let q = tx.qb
    .selectFrom('lab_order as o')
    .innerJoin('lab as l', 'l.id', 'o.lab_id')
    .innerJoin('treatment_plan as tp', 'tp.id', 'o.treatment_plan_id')
    .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
    .innerJoin('app_user as pu', 'pu.id', 'pp.user_id')
    .innerJoin('staff_profile as sd', 'sd.id', 'tp.doctor_id')
    .select(['o.id as id', 'tp.id as plan_id', 'tp.title as plan', 'tp.status as plan_status', 'pp.user_id as person_id', 'pu.full_name as patient', 'pu.phone as phone', 'sd.user_id as doctor_user_id'])
    .select(['l.id as lab_id', 'l.name as lab', 'l.phone as lab_phone', 'o.shade as shade'])
    .select(['o.fitted_on as fitted_on', 'o.cancelled_at as cancelled_at', 'o.cancel_reason as cancel_reason'])
  if (orderId !== undefined) q = q.where('o.id', '=', orderId)
  if (planId !== undefined) q = q.where('o.treatment_plan_id', '=', planId)
  if (personId !== undefined) q = q.where('pp.user_id', '=', personId)
  if (labId !== undefined) q = q.where('o.lab_id', '=', labId)
  if (open === true) q = q.where('o.fitted_on', 'is', null).where('o.cancelled_at', 'is', null)
  if (open === false) q = q.where((eb) => eb.or([eb('o.fitted_on', 'is not', null), eb('o.cancelled_at', 'is not', null)]))
  return tx.all<OrderRow>(q.orderBy(sql`o.rowid`, 'desc'))
}

/** How many orders are not fitted yet, and of how many the labo is past the day it named. */
export function openCounts(tx: Tx, today: string): { open: number; late: number } {
  const row = tx.get<{ open: number; late: number | null }>(
    tx.qb.selectFrom('lab_order as o')
      .leftJoin('lab_trip as t', (join) => join.onRef('t.lab_order_id', '=', 'o.id').on('t.returned_on', 'is', null))
      .select((eb) => [eb.fn.countAll<number>().as('open'), sql<number | null>`sum(t.due_on < ${today})`.as('late')])
      .where('o.fitted_on', 'is', null).where('o.cancelled_at', 'is', null),
  )
  return { open: row?.open ?? 0, late: row?.late ?? 0 }
}

export interface VisitAheadRow {
  id: string
  person_id: string
  scheduled_at: string
  /** The service it was booked for, when it was booked for one. */
  procedure_id: string | null
}

/** These people's bookings from today on that nobody has come for yet, soonest first. */
export function visitsAhead(tx: Tx, personIds: readonly string[], today: string): VisitAheadRow[] {
  if (personIds.length === 0) return []
  return tx.all<VisitAheadRow>(
    tx.qb.selectFrom('appointment as a')
      .leftJoin('appointment_procedure as ap', 'ap.appointment_id', 'a.id')
      .leftJoin('visit as v', 'v.appointment_id', 'a.id')
      .select(['a.id as id', 'a.person_id as person_id', 'a.scheduled_at as scheduled_at', 'ap.procedure_id as procedure_id'])
      .where('a.person_id', 'in', [...personIds]).where('a.status', 'in', ['Scheduled', 'Confirmed']).where('v.id', 'is', null).where('a.scheduled_at', '>=', today)
      .orderBy('a.scheduled_at'),
  )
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

export interface SentTripRow {
  lab_id: string
  lab_order_id: string
  plan_id: string
  person_id: string
  patient: string
  number: number
  reason: string
  sent_on: string
  cost_vnd: number | null
}

/** Every trip sent on a day in this span, first to last. A side left out has no limit. Cancelled orders are not in it. */
export function tripsSent(tx: Tx, { from, to }: { from: string | null; to: string | null }): SentTripRow[] {
  let q = tx.qb.selectFrom('lab_trip as t')
    .innerJoin('lab_order as o', 'o.id', 't.lab_order_id')
    .innerJoin('treatment_plan as tp', 'tp.id', 'o.treatment_plan_id')
    .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
    .innerJoin('app_user as pu', 'pu.id', 'pp.user_id')
    .select(['o.lab_id as lab_id', 'o.id as lab_order_id', 'tp.id as plan_id', 'pp.user_id as person_id', 'pu.full_name as patient'])
    .select(['t.number as number', 't.reason as reason', 't.sent_on as sent_on', 't.cost_vnd as cost_vnd'])
    .where('o.cancelled_at', 'is', null)
  if (from !== null) q = q.where('t.sent_on', '>=', from)
  if (to !== null) q = q.where('t.sent_on', '<=', to)
  return tx.all<SentTripRow>(q.orderBy('t.sent_on').orderBy('pu.full_name').orderBy('t.number'))
}

/** How many orders each labo has now, and how many of them are past the day it named. */
export function heldByLabs(tx: Tx, today: string): Map<string, { held: number; late: number }> {
  const rows = tx.all<{ lab_id: string; held: number; late: number }>(
    tx.qb.selectFrom('lab_trip as t').innerJoin('lab_order as o', 'o.id', 't.lab_order_id')
      .select((eb) => ['o.lab_id as lab_id', eb.fn.countAll<number>().as('held'), sql<number>`sum(t.due_on < ${today})`.as('late')])
      .where('t.returned_on', 'is', null).where('o.cancelled_at', 'is', null).groupBy('o.lab_id'),
  )
  return new Map(rows.map(({ lab_id, held, late }) => [lab_id, { held, late }]))
}
