/** Orders at the labos to look at: what is in each, where it stands today, its trips and what they cost. */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf } from '../../shared/time.js'
import { teethFor } from '../planning/planning.repository.js'
import { vietnameseName } from '../services/domain/names.js'
import { costOf, daysLate, isOpenOrder, missesVisit, stateOf, type LabState, type TripPrice } from './domain/lab-order.js'
import { itemsIn, labs, ordersWhere, tripsOf, visitsAhead, type LabRow, type OrderRow } from './lab.repository.js'

export interface LabOrderItem {
  id: string
  service: string
  serviceVi: string | null
  material: string | null
  toothScope: string
  area: string | null
  quantity: number
  teeth: Array<{ toothCode: string; role: string | null }>
}

export interface LabOrder {
  id: string
  planId: string
  plan: string
  planStatus: string
  personId: string
  patient: string
  /** Who leads the plan: the likeliest one to have fitted it. */
  doctorUserId: string
  lab: LabRow
  shade: string | null
  items: LabOrderItem[]
  state: LabState
  daysLate: number
  /** `costVnd` is what is written down so far; `notWritten` counts the services still without a price. */
  trips: Array<{ number: number; reason: string; instructions: string | null; sentOn: string; dueOn: string; returnedOn: string | null; prices: TripPrice[]; costVnd: number; notWritten: number }>
  costVnd: number
  notWritten: number
  fittedOn: string | null
  cancelReason: string | null
  /** While it is open: when the patient comes next, unless that was booked for some other service. Clinic time. */
  nextVisit: string | null
  nextVisitId: string | null
  /** They come before the labo delivers. */
  missesVisit: boolean
}

/** The services in these orders, with their teeth, by order. */
export function itemsByOrder(t: Tx, orderIds: readonly string[]): (orderId: string) => LabOrderItem[] {
  const items = itemsIn(t, orderIds)
  const teeth = teethFor(t, items.map((i) => i.procedure_id))
  return (orderId) => items.filter((i) => i.lab_order_id === orderId).map((i) => ({
    id: i.procedure_id, service: i.service, serviceVi: vietnameseName(i.service_description), material: i.material, toothScope: i.tooth_scope, area: i.area, quantity: i.quantity,
    teeth: teeth.filter((x) => x.procedure_id === i.procedure_id).map((x) => ({ toothCode: x.tooth_code, role: x.role })),
  }))
}

export function toLabOrders(t: Tx, rows: readonly OrderRow[], today: string): LabOrder[] {
  const ids = rows.map((r) => r.id)
  const itemsOf = itemsByOrder(t, ids)
  const trips = tripsOf(t, ids)
  const ahead = visitsAhead(t, [...new Set(rows.filter((r) => r.fitted_on === null && r.cancelled_at === null).map((r) => r.person_id))], today)
  return rows.flatMap((row) => {
    const own = trips.filter((x) => x.lab_order_id === row.id)
    const last = own.at(-1)
    if (last === undefined) return []
    const state = stateOf(row, last, today)
    const items = itemsOf(row.id)
    const next = !isOpenOrder(state) ? undefined
      : ahead.find((v) => v.person_id === row.person_id && (v.procedure_id === null || items.some((i) => i.id === v.procedure_id)))
    return [{
      id: row.id, planId: row.plan_id, plan: row.plan, planStatus: row.plan_status, personId: row.person_id, patient: row.patient, doctorUserId: row.doctor_user_id,
      lab: { id: row.lab_id, name: row.lab, phone: row.lab_phone }, shade: row.shade,
      items,
      state, daysLate: daysLate(state, last, today),
      trips: own.map((x) => ({ number: x.number, reason: x.reason, instructions: x.instructions, sentOn: x.sent_on, dueOn: x.due_on, returnedOn: x.returned_on, prices: x.prices, ...costOf(x.prices) })),
      ...costOf(own.flatMap((x) => x.prices)),
      fittedOn: row.fitted_on, cancelReason: row.cancel_reason,
      nextVisit: next?.scheduled_at ?? null, nextVisitId: next?.id ?? null, missesVisit: next !== undefined && missesVisit(state, last, next.scheduled_at.slice(0, 10)),
    }]
  })
}

/** Those still open first, then by the day they last went to the labo, the latest first. */
function ordersOf(t: Tx, of: { planId: string } | { personId: string }, today: string): LabOrder[] {
  const sentLast = (o: LabOrder) => o.trips.at(-1)?.sentOn ?? ''
  return toLabOrders(t, ordersWhere(t, of), today)
    .sort((a, b) => Number(isOpenOrder(b.state)) - Number(isOpenOrder(a.state)) || sentLast(b).localeCompare(sentLast(a)))
}

export const getPlanLabOrders = (tx: Transactor, clock: Clock, planId: string): { orders: LabOrder[] } =>
  tx.read((t) => ({ orders: ordersOf(t, { planId }, clinicDateOf(clock.now())) }))

/** One patient's orders, and their visits ahead with the service each was booked for: work sent now should be back by then. */
export function getPatientLabOrders(tx: Transactor, clock: Clock, personId: string): { orders: LabOrder[]; visits: Array<{ at: string; procedureId: string | null }> } {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => ({
    orders: ordersOf(t, { personId }, today),
    visits: visitsAhead(t, [personId], today).map((v) => ({ at: v.scheduled_at, procedureId: v.procedure_id })),
  }))
}

export const getLabs = (tx: Transactor): { labs: LabRow[] } => tx.read((t) => ({ labs: labs(t) }))
