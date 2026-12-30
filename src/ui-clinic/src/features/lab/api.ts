/** Work made by an outside labo: what the API says of it, and what follows from that alone. */

import { useClinic } from '../../shared/desk/api'

export interface Lab {
  id: string
  name: string
  phone: string | null
}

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

export interface LabTrip {
  number: number
  reason: string
  instructions: string | null
  sentOn: string
  dueOn: string
  returnedOn: string | null
  costVnd: number | null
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
  lab: Lab
  shade: string | null
  items: LabOrderItem[]
  /** Late is still at the labo, past the day it named. */
  state: 'Late' | 'Out' | 'Back' | 'Fitted' | 'Cancelled'
  daysLate: number
  trips: LabTrip[]
  costVnd: number
  /** A trip has no cost written down yet. */
  costMissing: boolean
  fittedOn: string | null
  cancelReason: string | null
  /** While it is open: when the patient comes next, clinic time. */
  nextVisit: string | null
  nextVisitId: string | null
  /** They come before the labo delivers. */
  missesVisit: boolean
}

export interface LabOrderList {
  orders: LabOrder[]
  page: number
  perPage: number
  total: number
  /** What the search leaves in each; `open` and `late` are of all orders. */
  counts: { open: number; done: number }
  open: number
  late: number
}

export interface LabCosts extends Lab {
  /** Orders there now, whatever the span; `late` is part of `held`. */
  held: number
  late: number
  /** Trips in the span that were its own mistake. */
  redone: number
  costVnd: number
  notWritten: number
  trips: Array<{ orderId: string; planId: string; personId: string; patient: string; items: LabOrderItem[]; number: number; reason: string; sentOn: string; costVnd: number | null }>
}

/** A visit ahead, clinic time, and the service it was booked for, when it was booked for one. */
export interface VisitAhead {
  at: string
  procedureId: string | null
}

/** One plan's, or one patient's. */
export const useLabOrders = (of: { planId: string } | { personId: string }) =>
  useClinic<{ orders: LabOrder[] }>('planId' in of ? `/plans/${of.planId}/lab-orders` : `/patients/${of.personId}/lab-orders`)
/** Everything not fitted yet, whoever's it is. */
export const useOpenOrders = () => useClinic<LabOrderList>('/lab-orders')
export const useLabs = () => useClinic<{ labs: Lab[] }>('/labs')

export const isOpenOrder = (o: LabOrder): boolean => ['Late', 'Out', 'Back'].includes(o.state)
/** Going on after a try-in is part of the first cost, and a labo mends its own mistake for nothing. */
export const mayCost = (t: LabTrip): boolean => t.reason === 'First' || t.reason === 'ClinicFault'
/** Every order has a first trip. */
export const lastTrip = (o: LabOrder): LabTrip => o.trips.at(-1) as LabTrip
